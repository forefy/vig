package core

import (
	"strings"
	"testing"
)

func TestClosedLeadsValidation(t *testing.T) {
	d := FindingsDocument{}
	d.Report.Closed = []ClosedLead{
		{Title: "A funder paid by two exchanges", State: ClosedMinor, Followed: "Read back two hops.", Stopped: "The amounts are small."},
		{Title: "No state", Followed: "x y z", Stopped: "x y z"},
		{Title: "No reason", State: ClosedDeadEnd, Followed: "x y z"},
	}
	errs := ""
	if err := d.Validate(); err != nil {
		errs = err.Error()
	}
	if strings.Contains(errs, "closed_leads[0]") {
		t.Fatalf("a complete lead was refused: %s", errs)
	}
	if !strings.Contains(errs, "closed_leads[1].state") {
		t.Fatalf("a lead with no state passed: %s", errs)
	}
	if !strings.Contains(errs, "closed_leads[2] needs") {
		t.Fatalf("a lead with no stopping point passed: %s", errs)
	}
	err := d.Without([]string{"closed_leads"})
	if err != nil || len(d.Report.Closed) != 0 {
		t.Fatalf("export did not drop closed leads: %v", err)
	}
}
