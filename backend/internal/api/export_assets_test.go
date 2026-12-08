package api

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/forefy/vig/backend/internal/core"
)

// stubNet answers the export's fetches from a table, so no test reaches
// the network, and counts what was asked.
type stubNet struct {
	answers map[string]stubAnswer
	asked   []string
}

type stubAnswer struct {
	status int
	kind   string
	body   string
}

func (s *stubNet) RoundTrip(r *http.Request) (*http.Response, error) {
	s.asked = append(s.asked, r.URL.String())
	a, ok := s.answers[r.URL.String()]
	if !ok {
		a = stubAnswer{status: http.StatusNotFound}
	}
	return &http.Response{StatusCode: a.status, Header: http.Header{"Content-Type": {a.kind}}, Body: io.NopCloser(strings.NewReader(a.body)), Request: r}, nil
}

func withStubNet(t *testing.T, answers map[string]stubAnswer) *stubNet {
	t.Helper()
	s := &stubNet{answers: answers}
	old := exportHTTP.Transport
	exportHTTP.Transport = s
	assetMu.Lock()
	fontCache, iconCache = map[string][]byte{}, map[string]string{}
	assetMu.Unlock()
	t.Cleanup(func() { exportHTTP.Transport = old })
	return s
}

const stubTags = `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=A&amp;display=swap" />`

const stubSheet = `/* cyrillic */
@font-face { font-family: 'A'; src: url(https://fonts.gstatic.com/s/a/cyr.woff2) format('woff2'); }
/* latin */
@font-face { font-family: 'A'; src: url(https://fonts.gstatic.com/s/a/lat.woff2) format('woff2'); }
`

func TestInlineFontsCarriesTheLatinFacesAndNoAddress(t *testing.T) {
	net := withStubNet(t, map[string]stubAnswer{
		"https://fonts.googleapis.com/css2?family=A&display=swap": {200, "text/css", stubSheet},
		"https://fonts.gstatic.com/s/a/lat.woff2":                 {200, "font/woff2", "FACE"},
	})
	css := string(inlineFonts(context.Background(), []byte(stubTags)))
	if !strings.Contains(css, "url(data:font/woff2;base64,RkFDRQ==)") {
		t.Fatalf("face not inlined:\n%s", css)
	}
	if strings.Contains(css, "https://") || strings.Contains(css, "cyr") {
		t.Fatalf("sheet still names the network or a subset we do not carry:\n%s", css)
	}
	asked := len(net.asked)
	inlineFonts(context.Background(), []byte(stubTags))
	if len(net.asked) != asked {
		t.Fatal("a second export fetched the faces again")
	}
}

func TestInlineFontsGivesNothingWhenAFaceIsMissing(t *testing.T) {
	withStubNet(t, map[string]stubAnswer{
		"https://fonts.googleapis.com/css2?family=A&display=swap": {200, "text/css", stubSheet},
	})
	if css := inlineFonts(context.Background(), []byte(stubTags)); css != nil {
		t.Fatalf("want no sheet when a face cannot be had, got:\n%s", css)
	}
	if css := inlineFonts(context.Background(), nil); css != nil {
		t.Fatal("want no sheet when the page names no faces")
	}
}

func TestIconHostsAreToolSitesAndKnownExplorersOnce(t *testing.T) {
	doc := core.FindingsDocument{}
	doc.Report.Methods = &core.Methods{Tools: []core.Tool{
		{Name: "Arkham", URL: "https://arkm.com/explorer"},
		{Name: "Etherscan", URL: "https://Etherscan.io"},
		{Name: "No site"},
		{Name: "Odd", URL: "https://bad_host!/x"},
	}}
	got := strings.Join(iconHosts(doc), ",")
	if !strings.HasPrefix(got, "arkm.com,etherscan.io,") || strings.Count(got, "etherscan.io") != 1 || strings.Contains(got, "bad") {
		t.Fatalf("iconHosts = %s", got)
	}
}

func TestFetchIconsKeepsImagesOnly(t *testing.T) {
	png := "\x89PNG\r\n\x1a\n0000"
	withStubNet(t, map[string]stubAnswer{
		iconIndex + "arkm.com.ico":     {200, "image/x-icon", "ICO"},
		iconIndex + "etherscan.io.ico": {200, "application/octet-stream", png},
		iconIndex + "evil.example.ico": {200, "image/svg+xml", "<svg onload=alert(1)>"},
	})
	got := fetchIcons(context.Background(), []string{"arkm.com", "etherscan.io", "evil.example", "gone.example"})
	if got["arkm.com"] != "data:image/x-icon;base64,SUNP" || !strings.HasPrefix(got["etherscan.io"], "data:image/png;base64,") {
		t.Fatalf("icons = %v", got)
	}
	if _, ok := got["evil.example"]; ok {
		t.Fatal("a scriptable image was embedded")
	}
	if _, ok := got["gone.example"]; ok {
		t.Fatal("a missing icon was embedded")
	}
	assetMu.Lock()
	_, gone := iconCache["gone.example"]
	assetMu.Unlock()
	if !gone {
		t.Fatal("an icon the index does not have was not remembered")
	}
}

func TestFetchIconsTriesAgainAfterAPassingFailure(t *testing.T) {
	net := withStubNet(t, map[string]stubAnswer{iconIndex + "busy.example.ico": {429, "text/plain", "slow down"}})
	fetchIcons(context.Background(), []string{"busy.example"})
	net.answers[iconIndex+"busy.example.ico"] = stubAnswer{200, "image/x-icon", "ICO"}
	if got := fetchIcons(context.Background(), []string{"busy.example"}); got["busy.example"] == "" {
		t.Fatal("a turned-away fetch was remembered as no icon")
	}
}

func TestComposeExportWritesFacesInsideTheFile(t *testing.T) {
	parts := exportParts{js: []byte(`1`), css: []byte(`a{}`), fontTags: []byte(stubTags), fonts: []byte(`@font-face{src:url(data:font/woff2;base64,RkFDRQ==)}</style>`)}
	out, err := composeExport(parts, "t", embedded{Icons: map[string]string{"arkm.com": "data:image/x-icon;base64,SUNP"}})
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(out, []byte("fonts.googleapis.com")) || bytes.Contains(out, []byte("<link rel=\"stylesheet\"")) {
		t.Fatal("the file still asks the network for its faces")
	}
	if !bytes.Contains(out, []byte("RkFDRQ==")) || bytes.Count(out, []byte("</style>")) != 2 || !bytes.Contains(out, []byte(`"icons":{"arkm.com"`)) {
		t.Fatalf("faces or icons missing, or a sheet broke out of its element:\n%s", out)
	}
}
