package core

import (
	"fmt"
	"strings"
)

// CloudScope is what the customer authorised on their cloud: the AWS
// accounts a read-only role was granted in, and the GCP organization or
// projects the review's principal holds viewer roles on. It names access,
// never carries it: no key, token or credential belongs here.
type CloudScope struct {
	AWS *AWSScope `json:"aws,omitempty" doc:"AWS accounts and the role assumed in each"`
	GCP *GCPScope `json:"gcp,omitempty" doc:"GCP organization or projects and the roles held on them"`
}

// AWSScope is one role, present under the same name in every account.
type AWSScope struct {
	Role     string   `json:"role" doc:"Name of the read-only role the review assumes in every account" example:"external-audit"`
	Accounts []string `json:"accounts" doc:"Twelve-digit account ids, leading zeros kept"`
}

// GCPScope is an organization, the projects under it the review covers, or
// both. An organization without projects is every project under it.
type GCPScope struct {
	Organization string   `json:"organization,omitempty" doc:"Numeric organization id"`
	Roles        []string `json:"roles" doc:"Roles the review holds, e.g. Viewer, Security Reviewer"`
	Projects     []string `json:"projects,omitempty" doc:"Project ids the review covers; none with an organization means every project in it"`
}

// CoverageProjectsFile is where the operator's sandbox keeps the project
// list, one id per line, relative to the work directory.
const CoverageProjectsFile = "gcp/coverage-projects.txt"

// Normalize trims and dedupes every list, keeping the order the customer
// wrote, and drops a provider nothing was written for.
func (s CloudScope) Normalize() CloudScope {
	var out CloudScope
	if s.AWS != nil {
		a := AWSScope{Role: strings.TrimSpace(s.AWS.Role), Accounts: uniqueTrimmed(s.AWS.Accounts)}
		if a.Role != "" || len(a.Accounts) > 0 {
			out.AWS = &a
		}
	}
	if s.GCP != nil {
		g := GCPScope{Organization: strings.TrimSpace(s.GCP.Organization), Roles: uniqueTrimmed(s.GCP.Roles), Projects: uniqueTrimmed(s.GCP.Projects)}
		if g.Organization != "" || len(g.Roles) > 0 || len(g.Projects) > 0 {
			out.GCP = &g
		}
	}
	return out
}

func uniqueTrimmed(in []string) []string {
	seen := map[string]bool{}
	out := make([]string, 0, len(in))
	for _, v := range in {
		if v = strings.TrimSpace(v); v == "" || seen[v] {
			continue
		}
		seen[v] = true
		out = append(out, v)
	}
	return out
}

// Label names the target where a repository's owner/name stands: the first
// account and the organization (or first project). It carries no counts, so
// adding an account keeps the target's name and the lessons kept under it.
func (s CloudScope) Label() string {
	var parts []string
	if s.AWS != nil && len(s.AWS.Accounts) > 0 {
		parts = append(parts, "aws/"+s.AWS.Accounts[0])
	}
	if s.GCP != nil {
		switch {
		case s.GCP.Organization != "":
			parts = append(parts, "gcp/"+s.GCP.Organization)
		case len(s.GCP.Projects) > 0:
			parts = append(parts, "gcp/"+s.GCP.Projects[0])
		}
	}
	return strings.Join(parts, " ")
}

// Places lists the scope one boundary per entry, which is what an audit of
// it is pinned to: each account, and each project, or the organization as a
// whole when no project narrows it.
func (s CloudScope) Places() []string {
	out := []string{}
	if s.AWS != nil {
		for _, a := range s.AWS.Accounts {
			out = append(out, "aws/accounts/"+a)
		}
	}
	if s.GCP != nil {
		for _, p := range s.GCP.Projects {
			out = append(out, "gcp/projects/"+p)
		}
		if len(s.GCP.Projects) == 0 && s.GCP.Organization != "" {
			out = append(out, "gcp/organizations/"+s.GCP.Organization)
		}
	}
	return out
}

// Text is the scope as the operator reads it.
func (s CloudScope) Text() string {
	var b strings.Builder
	b.WriteString("Scope type: cloud\n")
	if s.AWS != nil {
		fmt.Fprintf(&b, "\nAWS accounts (role %s, read-only)\n", s.AWS.Role)
		for _, a := range s.AWS.Accounts {
			b.WriteString("  " + a + "\n")
		}
	}
	if s.GCP != nil {
		roles := strings.Join(s.GCP.Roles, ", ")
		if s.GCP.Organization != "" {
			fmt.Fprintf(&b, "\nGCP organization %s (%s)\n", s.GCP.Organization, roles)
		} else {
			fmt.Fprintf(&b, "\nGCP projects (%s)\n", roles)
		}
		switch n := len(s.GCP.Projects); n {
		case 0:
			b.WriteString("  every project\n")
		case 1:
			fmt.Fprintf(&b, "  1 project, listed in %s\n", CoverageProjectsFile)
		default:
			fmt.Fprintf(&b, "  %d projects, listed in %s\n", n, CoverageProjectsFile)
		}
	}
	return b.String()
}

// CloudExample turns the example finding into one on a cloud resource: a
// resource where a file stood, and fixes that carry no patch.
func CloudExample(f *Finding) {
	loc := Location{Account: "<account id or project>", Resource: "<ARN or GCP full resource name>"}
	f.Location = loc
	f.Sites = []Site{{Location: loc, Note: "what this resource allows", Visuals: []Visual{}}}
	f.FixKind = FixOperational
	f.Fix = "- one bullet per change\n```json\n{\"the\": \"correct policy or setting\"}\n```\n\n- a bullet with no definite code stands alone"
	f.Exhaustion = nil
	AnswerAll(f, true, "")
	Answer(f, "negative", false, "read-only grant: the change that would block it was not applied")
}
