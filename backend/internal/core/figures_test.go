package core

import "testing"

func TestFigures(t *testing.T) {
	text := "First.\n\n![1]\n\nSecond, with ![2] inline, which is not a figure.\n\n  ![3]  "
	got := Figures(text)
	if len(got) != 2 || got[0] != 1 || got[1] != 3 {
		t.Fatalf("figures = %v", got)
	}
	if s := StripFigures(text); len(Figures(s)) != 0 {
		t.Fatalf("strip left figures in %q", s)
	}
	f := Finding{Description: "a\n\n![1]\n\n![2]", Impact: "![1]", Visuals: []Visual{{Caption: "shown"}, {Caption: "held", Role: VisualProof}}}
	errs := f.figureErrors(0)
	if len(errs) != 2 {
		t.Fatalf("want one missing and one repeated, got %v", errs)
	}
}

func TestTraceExhaustion(t *testing.T) {
	web := Finding{Location: Location{URL: "https://example.com/a"}}
	if ExhaustionItems(web)[0].Key != "entry" {
		t.Fatal("a web finding keeps the common items")
	}
	tr := Finding{Location: Location{URL: "https://mempool.space/tx/00"}, Sites: []Site{{Location: Location{URL: "https://mempool.space/tx/00", Chain: "bitcoin"}}}}
	items := ExhaustionItems(tr)
	if len(items) != len(exhaustionTrace) || items[0].Key != "source" {
		t.Fatalf("a finding with a chain on a step answers the trace's list, got %v", items)
	}
}

func TestStripWebLinks(t *testing.T) {
	got := StripWebLinks("It [sent 9 USDT0](https://arbiscan.io/tx/0xff) to [the hub](http://x.test) and [[Another finding]].")
	want := "It sent 9 USDT0 to [the hub](http://x.test) and [[Another finding]]."
	if got != want {
		t.Fatalf("got %q", got)
	}
}
