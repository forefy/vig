package api

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/forefy/vig/backend/internal/adapter/cloud"
	"github.com/forefy/vig/backend/internal/core"
	"github.com/forefy/vig/backend/internal/store"
)

// A cloud from the wizard's request to the stored report, over the real
// routes and a real database. Every id is invented.
func TestCloudTargetToReport(t *testing.T) {
	h := newIndexHarness(t)
	h.d.Adapters[cloud.Key] = cloud.New()
	call := func(method, path, token, body string, want int, out any) string {
		t.Helper()
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("Authorization", "Bearer "+token)
		rr := httptest.NewRecorder()
		h.h.ServeHTTP(rr, r)
		if rr.Code != want {
			t.Fatalf("%s %s: %d, want %d: %s", method, path, rr.Code, want, rr.Body)
		}
		if out != nil {
			if err := json.Unmarshal(rr.Body.Bytes(), out); err != nil {
				t.Fatal(err)
			}
		}
		return rr.Body.String()
	}

	if msg := call("POST", "/v1/targets", h.ownerK, `{"adapter":"cloud"}`, 400, nil); !strings.Contains(msg, "accounts or projects") {
		t.Fatalf("no scope: %s", msg)
	}
	if msg := call("POST", "/v1/targets", h.ownerK, `{"adapter":"cloud","cloud":{"aws":{"role":"external-audit","accounts":["42"]}}}`, 400, nil); !strings.Contains(msg, "twelve-digit") {
		t.Fatalf("short account: %s", msg)
	}

	var tg Target
	call("POST", "/v1/targets", h.ownerK, `{"adapter":"cloud","cloud":{"aws":{"role":"external-audit","accounts":["000000000012","111122223333"]},"gcp":{"organization":"123456789012","roles":["Viewer","Security Reviewer"],"projects":["demo-billing","demo-ingest"]}}}`, 200, &tg)
	if tg.Repo != "aws/000000000012 gcp/123456789012" || tg.Cloud == nil || len(tg.Cloud.GCP.Projects) != 2 || !tg.Scanned {
		t.Fatalf("target: %+v", tg)
	}
	call("GET", "/v1/targets/"+tg.ID, h.otherK, "", 404, nil)
	// Its name is never asked of GitHub as a repository.
	h.d.GitHub = nil
	call("POST", "/v1/audits", h.ownerK, `{"target_id":"`+tg.ID+`","coverage":"diff","program_ids":[],"files":[]}`, 400, nil)
	call("POST", "/v1/audits", h.ownerK, `{"target_id":"`+tg.ID+`","coverage":"full","program_ids":[],"files":["src/lib.rs"]}`, 400, nil)

	if _, err := h.s.AppendLedgerLocked(h.ctx, store.LedgerRow{UserID: h.owner.ID, Kind: core.LedgerGrant, Delta: 1, Reason: "test"}); err != nil {
		t.Fatal(err)
	}
	var a Audit
	call("POST", "/v1/audits", h.ownerK, `{"target_id":"`+tg.ID+`","coverage":"full","program_ids":[],"files":[]}`, 200, &a)
	if a.Adapter != "cloud" || a.HeadSHA != tg.ID || len(a.Scope.Files) != 4 || a.Scope.Lines != 0 {
		t.Fatalf("audit: %+v", a)
	}

	row, err := h.s.GetAudit(h.ctx, a.ID)
	if err != nil {
		t.Fatal(err)
	}
	op := h.opToken(row)
	var job Job
	call("POST", "/v1/op/jobs/claim", op, "", 200, &job)
	if job.CloneURL != "" || job.Target.Cloud == nil || job.Target.Cloud.AWS.Role != "external-audit" {
		t.Fatalf("job: clone %q cloud %+v", job.CloneURL, job.Target.Cloud)
	}

	// The document claims an account nobody granted; the stored pin does not.
	f := core.ExampleFinding()
	core.CloudExample(&f)
	f.Title = "Bucket readable by every account"
	f.Location = core.Location{Account: "111122223333", Resource: "arn:aws:s3:::demo-exports"}
	f.Sites = nil
	f.SitesKind = ""
	doc := core.FindingsDocument{Report: core.ReportHeader{AuditID: a.ID, Pin: core.Pin{Repo: a.Repo, Commit: a.HeadSHA, Programs: []core.ProgramPin{},
		Cloud: &core.CloudScope{AWS: &core.AWSScope{Role: "admin", Accounts: []string{"999999999999"}}}}}, Findings: []core.Finding{f}}
	b, _ := json.Marshal(doc)
	var rep Report
	call("POST", "/v1/op/jobs/"+a.ID+"/report", op, string(b), 200, &rep)
	pin := rep.Document.Report.Pin
	if pin.Cloud == nil || pin.Cloud.AWS.Role != "external-audit" || pin.Cloud.AWS.Accounts[0] != "000000000012" {
		t.Fatalf("pin: %+v", pin.Cloud)
	}
	if got := rep.Document.Findings[0].Location; got.Resource != "arn:aws:s3:::demo-exports" || got.Account != "111122223333" {
		t.Fatalf("location: %+v", got)
	}

	r := httptest.NewRequest(http.MethodGet, "/v1/adapters", nil)
	rr := httptest.NewRecorder()
	h.h.ServeHTTP(rr, r)
	if !strings.Contains(rr.Body.String(), `"label":"Cloud"`) {
		t.Fatalf("no cloud card: %s", rr.Body)
	}
}
