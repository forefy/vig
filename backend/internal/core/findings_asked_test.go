package core

import (
	"strings"
	"testing"
)

func TestAskedValidation(t *testing.T) {
	d := FindingsDocument{}
	d.Report.Asked = []Asked{
		{Item: "Ties to exchanges", Met: true},
		{Item: "Names a finding that is not there", Met: true, Findings: []int{9}},
		{Item: ""},
		{Item: "Points at a lead that is not there", Met: true, Closed: []int{3}},
	}
	errs := ""
	if err := d.Validate(); err != nil {
		errs = err.Error()
	}
	if strings.Contains(errs, "asked[0]") {
		t.Fatalf("a complete item was refused: %s", errs)
	}
	if !strings.Contains(errs, "asked[1].findings names ordinal 9") {
		t.Fatalf("an unknown ordinal passed: %s", errs)
	}
	if !strings.Contains(errs, "asked[2] needs") {
		t.Fatalf("an empty item passed: %s", errs)
	}
	if !strings.Contains(errs, "asked[3].closed_leads names lead 3") {
		t.Fatalf("an unknown closed lead passed: %s", errs)
	}
	if err := d.Without([]string{"asked"}); err != nil || len(d.Report.Asked) != 0 {
		t.Fatalf("export did not drop asked: %v", err)
	}
}
