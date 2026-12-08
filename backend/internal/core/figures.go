package core

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

// A figure is one of the finding's own attachments set inside its prose
// instead of at the end of the chain: a line that is only ![n] places the
// n-th of them there, counting from one and leaving out the proof ones a
// reader never gets. A picture the words lean on sits where they lean.

var figureRE = regexp.MustCompile(`^!\[(\d+)\]$`)

// Figures lists the attachments a text places, in order.
func Figures(text string) []int {
	var out []int
	for _, l := range strings.Split(text, "\n") {
		if m := figureRE.FindStringSubmatch(strings.TrimSpace(l)); m != nil {
			n, _ := strconv.Atoi(m[1])
			out = append(out, n)
		}
	}
	return out
}

// StripFigures removes the figure lines, for a rendering that cannot set
// a picture inside prose.
func StripFigures(text string) string {
	lines := strings.Split(text, "\n")
	out := lines[:0]
	for _, l := range lines {
		if !figureRE.MatchString(strings.TrimSpace(l)) {
			out = append(out, l)
		}
	}
	return strings.Join(out, "\n")
}

// figureErrors checks that every figure names an attachment the finding
// carries for its reader, and that none is placed twice.
func (f *Finding) figureErrors(i int) []string {
	shown := 0
	for _, v := range f.Visuals {
		if v.Role != VisualProof {
			shown++
		}
	}
	var errs []string
	seen := map[int]bool{}
	for _, text := range []string{f.Description, f.NormalUse, f.Expected, f.Impact} {
		for _, n := range Figures(text) {
			switch {
			case n < 1 || n > shown:
				errs = append(errs, fmt.Sprintf("findings[%d]: ![%d] names no attachment; the finding carries %d for its reader", i, n, shown))
			case seen[n]:
				errs = append(errs, fmt.Sprintf("findings[%d]: ![%d] is placed twice", i, n))
			}
			seen[n] = true
		}
	}
	return errs
}

// A web link in prose is [words](https://address): the words are what the
// reader sees and the address is where they go, for a statement that has
// a public page behind it, such as a transaction or a wallet. Only https
// is a link; anything else stays as written.

var webLinkRE = regexp.MustCompile(`\[([^\[\]\n]+)\]\((https://[^\s()]+)\)`)

// StripWebLinks leaves each web link as its words, for measuring prose by
// what is read and for a rendering that cannot set a link.
func StripWebLinks(text string) string {
	return webLinkRE.ReplaceAllString(text, "$1")
}
