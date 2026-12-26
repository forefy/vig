package cloud

import (
	"context"
	"strings"
	"testing"

	"github.com/forefy/vig/backend/internal/core"
)

// Every id here is invented.
func scope() core.CloudScope {
	return core.CloudScope{
		AWS: &core.AWSScope{Role: "external-audit", Accounts: []string{"000000000012", "111122223333"}},
		GCP: &core.GCPScope{Organization: "123456789012", Roles: []string{"Viewer", "Security Reviewer"}, Projects: []string{"demo-billing", "demo-ingest"}},
	}
}

func fields(t *testing.T, s core.CloudScope) string {
	t.Helper()
	issues, err := New().Validate(context.Background(), Draft(s))
	if err != nil {
		t.Fatal(err)
	}
	var out []string
	for _, i := range issues {
		out = append(out, i.Field)
	}
	return strings.Join(out, ",")
}

func TestValidate(t *testing.T) {
	cases := []struct {
		name string
		edit func(*core.CloudScope)
		want string
	}{
		{"both providers", func(s *core.CloudScope) {}, ""},
		{"aws alone", func(s *core.CloudScope) { s.GCP = nil }, ""},
		{"gcp alone", func(s *core.CloudScope) { s.AWS = nil }, ""},
		{"whole organization", func(s *core.CloudScope) { s.GCP.Projects = nil }, ""},
		{"projects without an organization", func(s *core.CloudScope) { s.GCP.Organization = "" }, ""},
		{"nothing", func(s *core.CloudScope) { *s = core.CloudScope{} }, FieldAWSAccounts},
		{"accounts without a role", func(s *core.CloudScope) { s.AWS.Role = "" }, FieldAWSRole},
		{"role without accounts", func(s *core.CloudScope) { s.AWS.Accounts = nil }, FieldAWSAccounts},
		{"account that lost its leading zeros", func(s *core.CloudScope) { s.AWS.Accounts = []string{"12"} }, FieldAWSAccounts},
		{"role written as an arn", func(s *core.CloudScope) { s.AWS.Role = "arn:aws:iam::111122223333:role/x" }, FieldAWSRole},
		{"organization by name", func(s *core.CloudScope) { s.GCP.Organization = "example.com" }, FieldGCPOrganization},
		{"no gcp roles", func(s *core.CloudScope) { s.GCP.Roles = nil }, FieldGCPRoles},
		{"roles on nothing", func(s *core.CloudScope) { s.GCP.Organization, s.GCP.Projects = "", nil }, FieldGCPOrganization},
		{"bad project", func(s *core.CloudScope) { s.GCP.Projects = []string{"No Spaces"} }, FieldGCPProjects},
	}
	for _, c := range cases {
		s := scope()
		c.edit(&s)
		if got := fields(t, s); got != c.want {
			t.Errorf("%s: issues on %q, want %q", c.name, got, c.want)
		}
	}
}

func TestNormalizeKeepsOrderAndDropsRepeats(t *testing.T) {
	s := core.CloudScope{
		AWS: &core.AWSScope{Role: " external-audit ", Accounts: []string{"111122223333", " 000000000012", "111122223333", ""}},
		GCP: &core.GCPScope{},
	}.Normalize()
	if s.GCP != nil {
		t.Fatal("an empty provider is kept")
	}
	if s.AWS.Role != "external-audit" || strings.Join(s.AWS.Accounts, " ") != "111122223333 000000000012" {
		t.Fatalf("aws: %+v", *s.AWS)
	}
}

func TestLabelPlacesAndText(t *testing.T) {
	s := scope()
	if got := s.Label(); got != "aws/000000000012 gcp/123456789012" {
		t.Fatalf("label %q", got)
	}
	if got := strings.Join(s.Places(), " "); got != "aws/accounts/000000000012 aws/accounts/111122223333 gcp/projects/demo-billing gcp/projects/demo-ingest" {
		t.Fatalf("places %q", got)
	}
	want := `Scope type: cloud

AWS accounts (role external-audit, read-only)
  000000000012
  111122223333

GCP organization 123456789012 (Viewer, Security Reviewer)
  2 projects, listed in gcp/coverage-projects.txt
`
	if got := s.Text(); got != want {
		t.Fatalf("text:\n%s", got)
	}
	s.GCP.Projects = nil
	if p := s.Places(); p[len(p)-1] != "gcp/organizations/123456789012" {
		t.Fatalf("a whole organization is its own place: %v", p)
	}
}
