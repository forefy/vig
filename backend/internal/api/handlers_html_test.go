package api

import (
	"bytes"
	"encoding/json"
	"strings"
	"testing"

	"github.com/forefy/vig/backend/internal/core"
)

func TestVisualIDsOnceInReadingOrder(t *testing.T) {
	doc := core.FindingsDocument{Findings: []core.Finding{
		{Visuals: []core.Visual{{ID: "a"}}, Sites: []core.Site{{Visuals: []core.Visual{{ID: "b"}}}, {Visuals: []core.Visual{{ID: "a"}}}}},
		{Sites: []core.Site{{Visuals: []core.Visual{{ID: "c"}}}}},
	}}
	got := strings.Join(visualIDs(doc), ",")
	if got != "a,b,c" {
		t.Fatalf("visualIDs = %s, want a,b,c", got)
	}
}

// What a finding says is somebody else's text: nothing in it may end the
// data element or start one of its own.
func TestComposeExportKeepsDataInsideItsElement(t *testing.T) {
	hostile := `</script><script>alert(1)</script><!-- & ` + " "
	data := embedded{
		Report:  Report{ID: "r", Document: core.FindingsDocument{Findings: []core.Finding{{Title: hostile, Description: hostile}}}},
		Visuals: map[string]embeddedVisual{"v": {Mime: "image/png", Data: []byte{0, 1, 2, 255}}},
	}
	parts := exportParts{js: []byte(`var s="</script>";var c="<!--";`), css: []byte(`a{content:"</style>"}`), theme: []byte(`/*t*/`)}
	out, err := composeExport(parts, `x</title><script>`, data)
	if err != nil {
		t.Fatal(err)
	}
	s := string(out)
	if n := strings.Count(s, "</script>"); n != 3 {
		t.Fatalf("%d closing script tags, want the 3 the template writes", n)
	}
	if strings.Count(s, "<script") != 3 || strings.Count(s, "</style>") != 1 || strings.Contains(s, "<!--") {
		t.Fatalf("a part broke out of its element:\n%s", s)
	}
	if strings.Contains(s, "<title>x</title>") {
		t.Fatal("title not escaped")
	}
	// The data reads back as it went in.
	open := `<script id="vig-report" type="application/json">`
	i := strings.Index(s, open)
	j := strings.Index(s[i:], "</script>")
	var back embedded
	if err := json.Unmarshal([]byte(s[i+len(open):i+j]), &back); err != nil {
		t.Fatal(err)
	}
	if back.Report.Document.Findings[0].Title != hostile || !bytes.Equal(back.Visuals["v"].Data, []byte{0, 1, 2, 255}) {
		t.Fatal("embedded data did not survive the round trip")
	}
}
