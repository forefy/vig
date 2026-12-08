package api

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/forefy/vig/backend/internal/core"
)

// An exported file opens with no network: the faces it is set in and the
// icons of the tools it names are fetched once by the server and written
// into the file. Either fetch failing leaves the file whole, set in the
// system's faces or with a plain mark in an icon's place.

const (
	fontSheetHost = "fonts.googleapis.com"
	fontFileHost  = "fonts.gstatic.com"
	iconIndex     = "https://icons.duckduckgo.com/ip3/"

	exportFetchBudget = 8 * time.Second
	fontSheetCap      = 256 << 10
	fontFileCap       = 512 << 10
	iconCap           = 128 << 10
	iconsAtOnce       = 4
	// A sheet asked for as a current browser is answered in woff2.
	fontAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"
)

var (
	exportHTTP = &http.Client{Timeout: exportFetchBudget}

	fontHref  = regexp.MustCompile(`href="(https://fonts\.googleapis\.com/css2?\?[^"]+)"`)
	fontBlock = regexp.MustCompile(`(?s)/\*\s*([a-z-]+)\s*\*/\s*(@font-face\s*\{.*?\})`)
	fontURL   = regexp.MustCompile(`url\((https://fonts\.gstatic\.com/[^)\s]+)\)`)
	iconHost  = regexp.MustCompile(`^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?$`)

	// The report is written in Latin script; the other subsets a sheet
	// offers would only add weight.
	fontSubsets = map[string]bool{"latin": true, "latin-ext": true}

	assetMu   sync.Mutex
	fontCache = map[string][]byte{}
	iconCache = map[string]string{}

	// The explorers a finding may name without the report listing them,
	// the same ones the page knows by name.
	knownExplorerHosts = []string{
		"etherscan.io", "arbiscan.io", "polygonscan.com", "bscscan.com",
		"basescan.org", "solscan.io", "tronscan.org", "www.blockscout.com",
	}
)

// errNoSuchAsset is the far side saying it has nothing under that name,
// which is worth remembering; any other failure may pass.
var errNoSuchAsset = errors.New("no such asset")

// fetchCapped reads one public resource, refusing an answer that is not
// a 200 or runs past its cap.
func fetchCapped(ctx context.Context, address, agent string, limit int64) ([]byte, string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
	if err != nil {
		return nil, "", err
	}
	if agent != "" {
		req.Header.Set("User-Agent", agent)
	}
	res, err := exportHTTP.Do(req)
	if err != nil {
		return nil, "", err
	}
	defer res.Body.Close()
	if res.StatusCode == http.StatusNotFound {
		return nil, "", errNoSuchAsset
	}
	if res.StatusCode != http.StatusOK {
		return nil, "", io.ErrUnexpectedEOF
	}
	body, err := io.ReadAll(io.LimitReader(res.Body, limit+1))
	if err != nil || int64(len(body)) > limit {
		return nil, "", io.ErrUnexpectedEOF
	}
	return body, res.Header.Get("Content-Type"), nil
}

// inlineFonts turns the page's font tags into one sheet with every face
// inside it. It answers nil when the faces cannot be had, and the file
// then falls back to the system's.
func inlineFonts(ctx context.Context, tags []byte) []byte {
	m := fontHref.FindSubmatch(tags)
	if m == nil {
		return nil
	}
	href := strings.ReplaceAll(string(m[1]), "&amp;", "&")
	assetMu.Lock()
	have, ok := fontCache[href]
	assetMu.Unlock()
	if ok {
		return have
	}
	ctx, cancel := context.WithTimeout(ctx, exportFetchBudget)
	defer cancel()
	sheet, _, err := fetchCapped(ctx, href, fontAgent, fontSheetCap)
	if err != nil {
		return nil
	}
	var blocks [][]byte
	for _, b := range fontBlock.FindAllSubmatch(sheet, -1) {
		if fontSubsets[string(b[1])] {
			blocks = append(blocks, b[2])
		}
	}
	if len(blocks) == 0 {
		return nil
	}
	css := bytes.Join(blocks, []byte("\n"))
	files := map[string]string{}
	for _, u := range fontURL.FindAllSubmatch(css, -1) {
		files[string(u[1])] = ""
	}
	var wg sync.WaitGroup
	var mu sync.Mutex
	for address := range files {
		wg.Add(1)
		go func() {
			defer wg.Done()
			body, _, err := fetchCapped(ctx, address, "", fontFileCap)
			if err != nil {
				return
			}
			mu.Lock()
			files[address] = "data:font/woff2;base64," + base64.StdEncoding.EncodeToString(body)
			mu.Unlock()
		}()
	}
	wg.Wait()
	for address, data := range files {
		// One face missing would leave an address in the file.
		if data == "" {
			return nil
		}
		css = bytes.ReplaceAll(css, []byte("url("+address+")"), []byte("url("+data+")"))
	}
	assetMu.Lock()
	fontCache[href] = css
	assetMu.Unlock()
	return css
}

// iconHosts lists the sites whose icon the read view may show: each tool
// the report names, and the explorers a finding can name on its own.
func iconHosts(doc core.FindingsDocument) []string {
	seen := map[string]bool{}
	var out []string
	add := func(h string) {
		h = strings.ToLower(h)
		if h != "" && !seen[h] && iconHost.MatchString(h) {
			seen[h] = true
			out = append(out, h)
		}
	}
	if m := doc.Report.Methods; m != nil {
		for _, t := range m.Tools {
			if u, err := url.Parse(t.URL); err == nil {
				add(u.Hostname())
			}
		}
	}
	for _, h := range knownExplorerHosts {
		add(h)
	}
	return out
}

// fetchIcons answers each host's icon as an address that carries its own
// bytes. A host with no icon is left out, and the page draws a mark.
func fetchIcons(ctx context.Context, hosts []string) map[string]string {
	ctx, cancel := context.WithTimeout(ctx, exportFetchBudget)
	defer cancel()
	out := map[string]string{}
	var wg sync.WaitGroup
	var mu sync.Mutex
	// A few at a time: the index turns away a burst.
	gate := make(chan struct{}, iconsAtOnce)
	for _, h := range hosts {
		assetMu.Lock()
		have, ok := iconCache[h]
		assetMu.Unlock()
		if ok {
			if have != "" {
				out[h] = have
			}
			continue
		}
		wg.Add(1)
		go func() {
			defer wg.Done()
			gate <- struct{}{}
			defer func() { <-gate }()
			body, kind, err := fetchCapped(ctx, iconIndex+h+".ico", "", iconCap)
			data := ""
			if err == nil && len(body) > 0 {
				if i := strings.IndexByte(kind, ';'); i >= 0 {
					kind = kind[:i]
				}
				kind = strings.TrimSpace(kind)
				// The index answers in whatever format the site published.
				if !strings.HasPrefix(kind, "image/") || strings.Contains(kind, "svg") {
					kind = http.DetectContentType(body)
				}
				if strings.HasPrefix(kind, "image/") && !strings.Contains(kind, "svg") {
					data = "data:" + kind + ";base64," + base64.StdEncoding.EncodeToString(body)
				}
			}
			// Only an icon, or the index saying it has none, is remembered;
			// a failure on the way is tried again by the next export.
			if err == nil || errors.Is(err, errNoSuchAsset) {
				assetMu.Lock()
				iconCache[h] = data
				assetMu.Unlock()
			}
			if data != "" {
				mu.Lock()
				out[h] = data
				mu.Unlock()
			}
		}()
	}
	wg.Wait()
	return out
}
