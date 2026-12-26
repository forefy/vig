// Package cloud is target adapter six: a customer's cloud. There is no
// repository to clone and no deployment to hash: the subject is a set of
// AWS accounts, a GCP organization or its projects, and the scope is what a
// read-only grant reaches. The adapter checks the shape of what was written
// and nothing else; it holds no credential and calls no cloud API. The
// grant is made in the customer's own console, and the operator's first
// read under it is what shows it works.
package cloud

import (
	"context"
	"fmt"
	"regexp"

	"github.com/forefy/vig/backend/internal/core"
)

// Key is the adapter identifier used in targets.adapter.
const Key = "cloud"

// Kind is the target card's value.
const Kind = "cloud"

// Step keys. The cloud step stands where a chain adapter's source and scope
// steps stand: what is granted is what is reviewed.
const (
	StepTarget = "target"
	StepCloud  = "cloud"
	StepReview = "review"
)

// Field keys on the cloud step.
const (
	FieldAWSRole         = "aws_role"
	FieldAWSAccounts     = "aws_accounts"
	FieldGCPOrganization = "gcp_organization"
	FieldGCPRoles        = "gcp_roles"
	FieldGCPProjects     = "gcp_projects"
)

// Shapes the wizard validates on the client before the adapter does.
const (
	AWSRolePattern         = `^[A-Za-z0-9_+=,.@-]{1,64}$`
	AWSAccountPattern      = `^[0-9]{12}$`
	GCPOrganizationPattern = `^[0-9]{6,20}$`
	GCPRolePattern         = `^[A-Za-z][A-Za-z0-9 ._/-]{1,99}$`
	// A project id, optionally under a legacy domain (example.com:project).
	GCPProjectPattern = `^([a-z0-9.-]+:)?[a-z][a-z0-9-]{4,28}[a-z0-9]$`
)

// Bounds on the lists, far above any real scope.
const (
	MaxAccounts = 1000
	MaxProjects = 5000
	MaxRoles    = 50
)

var (
	awsRoleRE    = regexp.MustCompile(AWSRolePattern)
	awsAccountRE = regexp.MustCompile(AWSAccountPattern)
	gcpOrgRE     = regexp.MustCompile(GCPOrganizationPattern)
	gcpRoleRE    = regexp.MustCompile(GCPRolePattern)
	gcpProjectRE = regexp.MustCompile(GCPProjectPattern)
)

// Adapter implements core.Adapter.
type Adapter struct{}

// New returns the adapter; it needs nothing wired.
func New() *Adapter { return &Adapter{} }

func (a *Adapter) Key() string { return Key }

// IntakeSteps declares the target card, the accounts and projects with the
// grant on them, and the review.
func (a *Adapter) IntakeSteps() []core.StepSpec {
	return []core.StepSpec{
		{Key: StepTarget, Title: "Target", Fields: []core.FieldSpec{
			{Key: "kind", Kind: core.FieldCards, Label: "Target", Required: true, Options: []core.Option{
				{Value: Kind, Label: "Cloud", Hint: "AWS, GCP"},
			}},
		}},
		{Key: StepCloud, Title: "Scope", Fields: []core.FieldSpec{
			{Key: FieldAWSRole, Kind: core.FieldText, Label: "Role", Required: false, Pattern: AWSRolePattern},
			{Key: FieldAWSAccounts, Kind: core.FieldList, Label: "Accounts", Required: false, Pattern: AWSAccountPattern},
			{Key: FieldGCPOrganization, Kind: core.FieldText, Label: "Organization", Required: false, Pattern: GCPOrganizationPattern},
			{Key: FieldGCPRoles, Kind: core.FieldList, Label: "Roles", Required: false, Pattern: GCPRolePattern},
			{Key: FieldGCPProjects, Kind: core.FieldList, Label: "Projects", Required: false, Pattern: GCPProjectPattern},
		}},
		{Key: StepReview, Title: "Review", Fields: []core.FieldSpec{
			{Key: "pin", Kind: core.FieldSummary, Label: "Pin", Required: false},
		}},
	}
}

// Draft is a scope as the intake answers Validate reads.
func Draft(s core.CloudScope) core.IntakeDraft {
	step := map[string]any{}
	if s.AWS != nil {
		step[FieldAWSRole], step[FieldAWSAccounts] = s.AWS.Role, s.AWS.Accounts
	}
	if s.GCP != nil {
		step[FieldGCPOrganization], step[FieldGCPRoles], step[FieldGCPProjects] = s.GCP.Organization, s.GCP.Roles, s.GCP.Projects
	}
	return core.IntakeDraft{StepCloud: step}
}

func scopeOf(draft core.IntakeDraft) core.CloudScope {
	step := draft[StepCloud]
	text := func(k string) string { s, _ := step[k].(string); return s }
	list := func(k string) []string {
		switch v := step[k].(type) {
		case []string:
			return v
		case []any:
			out := make([]string, 0, len(v))
			for _, x := range v {
				if s, ok := x.(string); ok {
					out = append(out, s)
				}
			}
			return out
		}
		return nil
	}
	return core.CloudScope{
		AWS: &core.AWSScope{Role: text(FieldAWSRole), Accounts: list(FieldAWSAccounts)},
		GCP: &core.GCPScope{Organization: text(FieldGCPOrganization), Roles: list(FieldGCPRoles), Projects: list(FieldGCPProjects)},
	}.Normalize()
}

// Validate checks the shapes and that each provider written about is whole:
// accounts come with the role assumed in them, an organization or projects
// with the roles held on them.
func (a *Adapter) Validate(ctx context.Context, draft core.IntakeDraft) ([]core.Issue, error) {
	s := scopeOf(draft)
	var issues []core.Issue
	say := func(field, msg string) {
		issues = append(issues, core.Issue{Step: StepCloud, Field: field, Msg: msg})
	}
	each := func(field string, values []string, max int, re *regexp.Regexp, what string) {
		if len(values) > max {
			say(field, fmt.Sprintf("%d entries, %d at most", len(values), max))
			return
		}
		for _, v := range values {
			if !re.MatchString(v) {
				say(field, "not "+what+": "+v)
			}
		}
	}
	if s.AWS == nil && s.GCP == nil {
		say(FieldAWSAccounts, "name an AWS account, a GCP organization or a GCP project")
		return issues, nil
	}
	if s.AWS != nil {
		if len(s.AWS.Accounts) == 0 {
			say(FieldAWSAccounts, "at least one account for the role")
		}
		if !awsRoleRE.MatchString(s.AWS.Role) {
			say(FieldAWSRole, "the name of the role granted in every account")
		}
		each(FieldAWSAccounts, s.AWS.Accounts, MaxAccounts, awsAccountRE, "a twelve-digit account id")
	}
	if s.GCP != nil {
		if s.GCP.Organization == "" && len(s.GCP.Projects) == 0 {
			say(FieldGCPOrganization, "an organization or at least one project for the roles")
		}
		if s.GCP.Organization != "" && !gcpOrgRE.MatchString(s.GCP.Organization) {
			say(FieldGCPOrganization, "not a numeric organization id: "+s.GCP.Organization)
		}
		if len(s.GCP.Roles) == 0 {
			say(FieldGCPRoles, "at least one role")
		}
		each(FieldGCPRoles, s.GCP.Roles, MaxRoles, gcpRoleRE, "a role")
		each(FieldGCPProjects, s.GCP.Projects, MaxProjects, gcpProjectRE, "a project id")
	}
	return issues, nil
}

// Verify has nothing to show: the grant is the customer's word until the
// operator reads under it, and the adapter holds no credential to try it.
func (a *Adapter) Verify(ctx context.Context, draft core.IntakeDraft) ([]core.VerificationPanel, error) {
	return nil, nil
}

// Preflight has no checkout to read.
func (a *Adapter) Preflight(ctx context.Context, clone core.Clone, draft core.IntakeDraft) (core.Preflight, error) {
	return core.Preflight{Adapter: Key, Panels: []core.VerificationPanel{}, Tree: []core.TreeNode{}, Advisories: []core.Advisory{}}, nil
}

func (a *Adapter) LocationKinds() []core.LocationKind {
	return []core.LocationKind{"resource"}
}

// OwnershipProof: only an account's own administrator can put the role
// there, so the grant is the proof and there is no nonce to place.
func (a *Adapter) OwnershipProof() core.OwnershipProofSpec {
	return core.OwnershipProofSpec{Method: "read_only_grant"}
}
