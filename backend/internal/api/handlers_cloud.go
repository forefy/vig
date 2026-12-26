package api

import (
	"context"

	"github.com/danielgtaylor/huma/v2"

	"github.com/forefy/vig/backend/internal/adapter/cloud"
	"github.com/forefy/vig/backend/internal/core"
	"github.com/forefy/vig/backend/internal/store"
)

// A cloud target: the adapter declares a cloud step where a chain adapter
// declares a source step, and the scope the customer writes on it is the
// whole target. Nothing is fetched and nothing is held: vig stores which
// accounts and projects a grant reaches, never the grant's credentials.

// StepCloud is the step key that marks an adapter's target as a cloud.
const StepCloud = "cloud"

// isCloud says whether a stored target is a cloud.
func (d *Deps) isCloud(t store.Target) bool {
	a, ok := d.Adapters[t.Adapter]
	return ok && hasStep(a, StepCloud)
}

// createCloudTarget stores the accounts and projects a grant reaches.
func (d *Deps) createCloudTarget(ctx context.Context, u store.User, adapter core.Adapter, in *createTargetIn) (*body[Target], error) {
	if in.Body.Cloud == nil {
		return nil, huma.Error400BadRequest("cloud: a cloud target needs its accounts or projects")
	}
	scope := in.Body.Cloud.Normalize()
	issues, err := adapter.Validate(ctx, cloud.Draft(scope))
	if err != nil {
		return nil, fail(err)
	}
	if err := firstIssue(issues); err != nil {
		return nil, err
	}
	t, err := d.Store.CreateTarget(ctx, store.Target{Adapter: adapter.Key(), OwnerUserID: u.ID, SourceKind: "public", Repo: scope.Label(), Cloud: &scope, Selector: "commit"})
	if err != nil {
		return nil, fail(err)
	}
	out, err := d.toTarget(ctx, t)
	if err != nil {
		return nil, fail(err)
	}
	return &body[Target]{Body: out}, nil
}

// pinCloud writes the authorised scope on a report's pin from the target,
// whatever the document said, so a report never claims an account the
// customer did not grant; on any other target it clears it.
func (d *Deps) pinCloud(ctx context.Context, a store.Audit, doc *core.FindingsDocument) error {
	doc.Report.Pin.Cloud = nil
	t, err := d.Store.GetTarget(ctx, a.TargetID)
	if err != nil {
		return fail(err)
	}
	doc.Report.Pin.Cloud = t.Cloud
	return nil
}
