package api

import (
	"bytes"
	"context"
	"encoding/json"
	"html"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/danielgtaylor/huma/v2"

	"github.com/forefy/vig/backend/internal/core"
	"github.com/forefy/vig/backend/internal/store"
)

// htmlOut is a report as one document: the read view of the page with the
// report's data and attachments written into it, named after the repository.
type htmlOut struct {
	ContentType        string `header:"Content-Type"`
	ContentDisposition string `header:"Content-Disposition"`
	Body               []byte
}

// htmlOp describes the response as an HTML file rather than opaque bytes.
func htmlOp(o huma.Operation) huma.Operation {
	o.Responses = map[string]*huma.Response{"200": {
		Description: "The report as one self-contained HTML file",
		Content:     map[string]*huma.MediaType{"text/html": {Schema: &huma.Schema{Type: "string", Format: "binary"}}},
	}}
	return o
}

// exportReportHTML is the owner's report as a file that opens from disk:
// the same document the page shows, exploit paths included when they are
// shown there.
func (d *Deps) exportReportHTML(ctx context.Context, in *exportPath) (*htmlOut, error) {
	r, _, owner, err := d.reportFor(ctx, in.ID)
	if err != nil {
		return nil, err
	}
	return d.htmlFor(ctx, r, owner, in.selection())
}

// getPublishedReportHTML is the public page as a file: never exploit paths.
func (d *Deps) getPublishedReportHTML(ctx context.Context, in *exportSlugPath) (*htmlOut, error) {
	if err := d.ready(); err != nil {
		return nil, err
	}
	r, err := d.Store.GetReportBySlug(ctx, in.Slug)
	if err != nil {
		return nil, fail(err)
	}
	return d.htmlFor(ctx, r, false, in.selection())
}

// embeddedVisual is one attachment's bytes inside the file; the page turns
// it back into something it can show.
type embeddedVisual struct {
	Mime string `json:"mime"`
	Data []byte `json:"data"`
}

// embedded is what the read view starts from in place of the API. Icons
// holds each tool site's icon under its host name, as an address that
// carries its own bytes.
type embedded struct {
	Report  Report                    `json:"report"`
	Visuals map[string]embeddedVisual `json:"visuals"`
	Icons   map[string]string         `json:"icons"`
}

// htmlExportCap bounds the attachments one file carries; a report past it
// is exported without the ones that did not fit, which then show as missing.
const htmlExportCap = 200 << 20

func (d *Deps) htmlFor(ctx context.Context, r store.Report, owner bool, sel selection) (*htmlOut, error) {
	if d.Config.StaticDir == "" {
		return nil, huma.Error503ServiceUnavailable("the HTML export needs the built frontend, which this server does not serve")
	}
	parts, err := readExportParts(d.Config.StaticDir)
	if err != nil {
		return nil, huma.Error503ServiceUnavailable("the HTML export is not built")
	}
	rep, _, err := sel.cut(r, owner)
	if err != nil {
		return nil, err
	}
	// The file stands alone: it names no page to go back to.
	rep.PublishedSlug = ""
	rep.IsOwner = false
	rep.Revisions = nil
	data := embedded{Report: rep, Visuals: map[string]embeddedVisual{}, Icons: map[string]string{}}
	total := 0
	for _, id := range visualIDs(rep.Document) {
		v, err := d.Store.GetVisual(ctx, id)
		// Attachments are report evidence, read by id and only for this audit.
		if err != nil || v.AuditID != r.AuditID || total+len(v.Bytes) > htmlExportCap {
			continue
		}
		total += len(v.Bytes)
		data.Visuals[id] = embeddedVisual{Mime: v.Mime, Data: v.Bytes}
	}
	// The file asks nothing of the network when it is opened.
	parts.fonts = inlineFonts(ctx, parts.fontTags)
	data.Icons = fetchIcons(ctx, iconHosts(rep.Document))
	out, err := composeExport(parts, r.Pin.Repo+" report", data)
	if err != nil {
		return nil, huma.Error500InternalServerError("render failed")
	}
	name := strings.ReplaceAll(r.Pin.Repo, "/", "-") + "-findings.html"
	return &htmlOut{ContentType: "text/html; charset=utf-8", ContentDisposition: `attachment; filename="` + name + `"`, Body: out}, nil
}

// visualIDs lists every attachment the document shows, once each, in
// reading order.
func visualIDs(doc core.FindingsDocument) []string {
	seen := map[string]bool{}
	var out []string
	add := func(vs []core.Visual) {
		for _, v := range vs {
			if v.ID != "" && !seen[v.ID] {
				seen[v.ID] = true
				out = append(out, v.ID)
			}
		}
	}
	for _, f := range doc.Findings {
		add(f.Visuals)
		for _, st := range f.Sites {
			add(st.Visuals)
		}
	}
	return out
}

// exportParts are the built pieces of the read view: its script, its sheet
// the script that picks the theme before first paint, the page's font tags
// and the sheet made from them that carries the faces themselves.
type exportParts struct {
	js, css, theme, fontTags, fonts []byte
}

// fontLinks finds the page's font tags, which name the faces the file is
// set in; the faces themselves are written into the file.
var fontLinks = regexp.MustCompile(`(?s)<link\b[^>]*fonts\.(?:googleapis|gstatic)\.com[^>]*>`)

func readExportParts(staticDir string) (exportParts, error) {
	var p exportParts
	var err error
	if p.js, err = os.ReadFile(filepath.Join(staticDir, "export", "report.js")); err != nil {
		return p, err
	}
	if p.css, err = os.ReadFile(filepath.Join(staticDir, "export", "report.css")); err != nil {
		return p, err
	}
	// The theme script is small and optional: without it the file opens dark.
	p.theme, _ = os.ReadFile(filepath.Join(staticDir, "theme.js"))
	if index, err := os.ReadFile(filepath.Join(staticDir, "index.html")); err == nil {
		p.fontTags = bytes.Join(fontLinks.FindAll(index, -1), []byte("\n"))
	}
	return p, nil
}

// composeExport writes the one document. The data goes in as JSON, which
// encoding/json escapes for HTML; the script and the sheet are our own build
// output, with the two sequences that would end their element early broken.
func composeExport(p exportParts, title string, data embedded) ([]byte, error) {
	payload, err := json.Marshal(data)
	if err != nil {
		return nil, err
	}
	var b bytes.Buffer
	b.Grow(len(payload) + len(p.js) + len(p.css) + len(p.fonts) + 2048)
	b.WriteString("<!doctype html>\n<html lang=\"en\" class=\"dark\">\n<head>\n<meta charset=\"UTF-8\" />\n")
	b.WriteString("<meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\" />\n")
	b.WriteString("<meta name=\"color-scheme\" content=\"dark light\" />\n<meta name=\"robots\" content=\"noindex\" />\n")
	b.WriteString("<meta name=\"referrer\" content=\"no-referrer\" />\n")
	b.WriteString("<link rel=\"icon\" href=\"data:,\" />\n")
	b.WriteString("<title>" + html.EscapeString(title) + "</title>\n")
	if len(p.fonts) > 0 {
		b.WriteString("<style>")
		b.Write(bytes.ReplaceAll(p.fonts, []byte("</style"), []byte(`<\/style`)))
		b.WriteString("</style>\n")
	}
	if len(p.theme) > 0 {
		b.WriteString("<script>")
		b.Write(inScript(p.theme))
		b.WriteString("</script>\n")
	}
	b.WriteString("<style>")
	b.Write(bytes.ReplaceAll(p.css, []byte("</style"), []byte(`<\/style`)))
	b.WriteString("</style>\n</head>\n<body>\n<div id=\"root\"></div>\n")
	b.WriteString("<script id=\"vig-report\" type=\"application/json\">")
	b.Write(payload)
	b.WriteString("</script>\n<script>")
	b.Write(inScript(p.js))
	b.WriteString("</script>\n</body>\n</html>\n")
	return b.Bytes(), nil
}

// inScript makes a script safe to sit inside a script element: neither
// sequence can appear in running code, only inside strings and patterns,
// where the added backslash changes nothing.
func inScript(js []byte) []byte {
	js = bytes.ReplaceAll(js, []byte("</script"), []byte(`<\/script`))
	return bytes.ReplaceAll(js, []byte("<!--"), []byte(`<\!--`))
}
