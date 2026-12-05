package arxiv

import (
	"bufio"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// LoadLibraryEnv reads frontend/library/.env.local into process env for keys
// that are not already set (does not override the shell).
func LoadLibraryEnv(repoRoot string) {
	path := filepath.Join(repoRoot, "frontend", "library", ".env.local")
	applyEnvFile(path, false)
}

func applyEnvFile(path string, override bool) {
	f, err := os.Open(path)
	if err != nil {
		return
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		key, val, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		key = strings.TrimSpace(key)
		val = strings.TrimSpace(val)
		val = strings.Trim(val, `"'`)
		if key == "" {
			continue
		}
		if !override && os.Getenv(key) != "" {
			continue
		}
		_ = os.Setenv(key, val)
	}
}

// EnsureConvexSyncEnv loads library env and derives CONVEX_SYNC_URL from NEXT_PUBLIC_CONVEX_URL when missing.
func EnsureConvexSyncEnv(repoRoot string) {
	LoadLibraryEnv(repoRoot)
	if strings.TrimSpace(os.Getenv("CONVEX_SYNC_URL")) != "" {
		return
	}
	if site := strings.TrimSpace(os.Getenv("NEXT_PUBLIC_CONVEX_SITE_URL")); site != "" {
		_ = os.Setenv("CONVEX_SYNC_URL", site)
		return
	}
	cloud := strings.TrimSpace(os.Getenv("NEXT_PUBLIC_CONVEX_URL"))
	if cloud == "" {
		return
	}
	site := strings.Replace(cloud, ".convex.cloud", ".convex.site", 1)
	if site != cloud {
		_ = os.Setenv("CONVEX_SYNC_URL", site)
	}
}

// ConvexSyncConfigured reports whether live sync can POST to Convex.
func ConvexSyncConfigured() bool {
	return strings.TrimSpace(os.Getenv("CONVEX_SYNC_URL")) != "" &&
		strings.TrimSpace(os.Getenv("CONVEX_SYNC_SECRET")) != ""
}

// WarnIfConvexSyncDisabled prints a single line when sync env is missing.
func WarnIfConvexSyncDisabled() {
	if ConvexSyncConfigured() {
		return
	}
	fmtMissing := "convex sync disabled (set CONVEX_SYNC_URL + CONVEX_SYNC_SECRET in frontend/library/.env.local)"
	if strings.TrimSpace(os.Getenv("CONVEX_SYNC_SECRET")) != "" &&
		strings.TrimSpace(os.Getenv("CONVEX_SYNC_URL")) == "" {
		fmtMissing = "convex sync disabled (set CONVEX_SYNC_URL to https://<deployment>.convex.site, or NEXT_PUBLIC_CONVEX_URL for auto-derive)"
	}
	fmt.Println(fmtMissing)
}