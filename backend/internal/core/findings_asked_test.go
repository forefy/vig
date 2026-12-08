package core

import (
	"strings"
	"testing"
)

func TestAskedValidation(t *testing.T) {
	d := FindingsDocument{}
	d.Report.Asked = []Asked{
		{Item: "Ties to exchanges", Met: true, Answer: "Three accounts found."},
		{Item: "Names a finding that is not there", Met: true, Answer: "See the finding.", Findings: []int{9}},
		{Item: "No answer"},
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
		t.Fatalf("an item with no answer passed: %s", errs)
	}
	if err := d.Without([]string{"asked"}); err != nil || len(d.Report.Asked) != 0 {
		t.Fatalf("export did not drop asked: %v", err)
	}
}
