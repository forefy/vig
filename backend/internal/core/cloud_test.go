package core

import (
	"strings"
	"testing"
)

func TestCloudFindingNeedsNoFile(t *testing.T) {
	f := ExampleFinding()
	CloudExample(&f)
	f.Title = "Role trusted by every account"
	doc := ExampleDocument(Pin{Repo: "aws/000000000012", Commit: "0197a100-0000-7000-8000-000000000001"})
	doc.Report.AuditID, doc.Report.Methods, doc.Findings = "a", nil, []Finding{f}
	if err := doc.Validate(); err != nil {
		t.Fatal(err)
	}
	keys := []string{}
	for _, it := range ExhaustionItems(f) {
		keys = append(keys, it.Key)
	}
	if got := strings.Join(keys, " "); !strings.HasSuffix(got, "effective elsewhere") {
		t.Fatalf("items: %s", got)
	}
	doc.Findings[0].Location = Location{File: "main.tf"}
	if err := doc.Validate(); err == nil || !strings.Contains(err.Error(), "line_start") {
		t.Fatalf("a file without a line passed: %v", err)
	}
}

func TestCloudScopeLeavesWithTheScopePart(t *testing.T) {
	doc := FindingsDocument{Report: ReportHeader{Pin: Pin{Cloud: &CloudScope{}}}, Findings: []Finding{{Location: Location{Account: "111122223333", Resource: "arn:aws:s3:::demo"}}}}
	if err := doc.Without([]string{"scope"}); err != nil {
		t.Fatal(err)
	}
	if doc.Report.Pin.Cloud != nil || doc.Findings[0].Location.Account != "" || doc.Findings[0].Location.Resource == "" {
		t.Fatalf("%+v", doc)
	}
}
