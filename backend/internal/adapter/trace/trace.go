// Package trace is target adapter five: an incident followed on public
// chains. There is no repository to clone and no deployment to verify: the
// subject is the incident, the pin is the time the chains were last read,
// and a finding points at explorer pages, each on a named chain. An
// operator opens a trace; the wizard does not offer it.
package trace

import (
	"context"

	"github.com/forefy/vig/backend/internal/core"
)

// Key is the adapter identifier used in targets.adapter.
const Key = "trace"

// Kind is the target card's value.
const Kind = "incident"

// Adapter implements core.Adapter.
type Adapter struct{}

// New returns the adapter; it needs nothing wired.
func New() *Adapter { return &Adapter{} }

func (a *Adapter) Key() string { return Key }

// IntakeSteps declares the two things a trace is opened with: the incident
// it follows and the review of its pin.
func (a *Adapter) IntakeSteps() []core.StepSpec {
	return []core.StepSpec{
		{Key: "target", Title: "Target", Fields: []core.FieldSpec{
			{Key: "kind", Kind: core.FieldCards, Label: "Target", Required: true, Options: []core.Option{
				{Value: Kind, Label: "Incident", Hint: "funds followed on public chains"},
			}},
			{Key: "subject", Kind: core.FieldText, Label: "Subject", Required: true},
		}},
		{Key: "review", Title: "Review", Fields: []core.FieldSpec{
			{Key: "pin", Kind: core.FieldSummary, Label: "Pin", Required: false},
		}},
	}
}

// Validate asks only for a subject.
func (a *Adapter) Validate(ctx context.Context, draft core.IntakeDraft) ([]core.Issue, error) {
	if s, _ := draft["target"]["subject"].(string); s == "" {
		return []core.Issue{{Step: "target", Field: "subject", Msg: "name the incident"}}, nil
	}
	return nil, nil
}

// Verify has nothing to look at: an incident has no deployed subject.
func (a *Adapter) Verify(ctx context.Context, draft core.IntakeDraft) ([]core.VerificationPanel, error) {
	return nil, nil
}

// Preflight has no checkout to read.
func (a *Adapter) Preflight(ctx context.Context, clone core.Clone, draft core.IntakeDraft) (core.Preflight, error) {
	return core.Preflight{Adapter: Key, Panels: []core.VerificationPanel{}, Tree: []core.TreeNode{}, Advisories: []core.Advisory{}}, nil
}

func (a *Adapter) LocationKinds() []core.LocationKind {
	return []core.LocationKind{"url"}
}

// OwnershipProof: nobody owns a public chain's history.
func (a *Adapter) OwnershipProof() core.OwnershipProofSpec {
	return core.OwnershipProofSpec{Method: "none"}
}
