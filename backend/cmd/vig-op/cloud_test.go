package main

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/forefy/vig/backend/internal/core"
)

func TestWriteCloudScope(t *testing.T) {
	w := &workspace{Home: t.TempDir()}
	if err := writeCloudScope(w, nil); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(w.Home, "scope.txt")); err == nil {
		t.Fatal("a job with no cloud wrote a scope")
	}
	s := core.CloudScope{GCP: &core.GCPScope{Organization: "123456789012", Roles: []string{"Viewer"}, Projects: []string{"demo-billing", "demo-ingest"}}}
	if err := writeCloudScope(w, &s); err != nil {
		t.Fatal(err)
	}
	if b, _ := os.ReadFile(filepath.Join(w.Home, "gcp", "coverage-projects.txt")); string(b) != "demo-billing\ndemo-ingest\n" {
		t.Fatalf("projects: %q", b)
	}
	if b, _ := os.ReadFile(filepath.Join(w.Home, "scope.txt")); string(b) != s.Text() {
		t.Fatalf("scope: %q", b)
	}
}
