package arxiv

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// ArxivManifest is the top-level queue file for arXiv paper uploads.
type ArxivManifest struct {
	Version int           `json:"version"`
	Entries []ArxivEntry  `json:"entries"`
}

// ArxivEntry represents one scientific paper in the upload queue.
// Fields are populated progressively:
//   - After creation: only ID and Status ("pending") are set.
//   - After fetch step: all metadata fields are populated, Status becomes "ready".
//   - After upload step: Status becomes "uploaded", TxID is set.
type ArxivEntry struct {
	// Core identity
	ID            string `json:"id"`             // arXiv ID (e.g., "1706.03762", "astro-ph/9805200")
	Status        string `json:"status"`         // "pending" | "ready" | "uploaded" | "failed"

	// Populated by fetch step
	Title         string   `json:"title,omitempty"`
	Authors       []string `json:"authors,omitempty"`
	Abstract      string   `json:"abstract,omitempty"`
	Year          int      `json:"year,omitempty"`
	Language      string   `json:"language,omitempty"`
	Keywords      []string `json:"keywords,omitempty"`  // derived from arXiv category
	DOI           string   `json:"doi,omitempty"`
	Journal       string   `json:"journal,omitempty"`
	ArxivCategory string   `json:"arxiv_category,omitempty"` // primary arXiv category (e.g., "cs.CL")
	Citations     []string `json:"citations,omitempty"`      // arXiv IDs of referenced papers
	Version       string   `json:"version,omitempty"`        // e.g., "v5"

	// Populated by upload step
	TxID         string        `json:"tx_id,omitempty"`
	CitationTxs  []CitationTx  `json:"citation_txs,omitempty"`
	Error        string        `json:"error,omitempty"`
}

// CitationTx records one sealed add_citation transaction for Convex sync.
type CitationTx struct {
	CitedID string `json:"cited_id"`
	TxID    string `json:"tx_id"`
}

// LoadManifest reads and parses a manifest JSON file.
func LoadManifest(path string) (*ArxivManifest, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("read manifest %s: %w", path, err)
	}
	var m ArxivManifest
	if err := json.Unmarshal(b, &m); err != nil {
		return nil, fmt.Errorf("parse manifest %s: %w", path, err)
	}
	return &m, nil
}

// SaveManifest writes the manifest JSON atomically (write-then-rename).
func SaveManifest(path string, m *ArxivManifest) error {
	b, err := json.MarshalIndent(m, "", "  ")
	if err != nil {
		return fmt.Errorf("marshal manifest: %w", err)
	}
	b = append(b, '\n')
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, b, 0644); err != nil {
		return fmt.Errorf("write tmp manifest: %w", err)
	}
	return os.Rename(tmp, path)
}

// ManifestPath returns the absolute path to a manifest file by name.
// name is the basename without extension (e.g., "first_batch").
// The manifests directory is located at tasks/arxiv/manifests/ relative to repoRoot.
func ManifestPath(repoRoot, name string) string {
	return filepath.Join(repoRoot, "tasks", "arxiv", "manifests", name+".json")
}

// CountByStatus returns a map of status → count.
func (m *ArxivManifest) CountByStatus() map[string]int {
	counts := map[string]int{}
	for _, e := range m.Entries {
		counts[e.Status]++
	}
	return counts
}

// ShouldFetch returns true when an entry is pending and needs metadata fetched.
func ShouldFetch(e ArxivEntry) bool {
	return strings.EqualFold(strings.TrimSpace(e.Status), "pending")
}

// ShouldUpload returns true when an entry is ready and has not yet been uploaded.
func ShouldUpload(e ArxivEntry) bool {
	return strings.EqualFold(strings.TrimSpace(e.Status), "ready")
}

// MatchesArxivID returns true when onlyID is empty or equals the entry id.
func MatchesArxivID(e ArxivEntry, onlyID string) bool {
	onlyID = strings.TrimSpace(onlyID)
	if onlyID == "" {
		return true
	}
	return e.ID == onlyID
}

// ResetFetchFailures sets failed entries with no metadata back to pending for re-fetch.
func ResetFetchFailures(manifestPath string) (int, error) {
	m, err := LoadManifest(manifestPath)
	if err != nil {
		return 0, err
	}
	n := 0
	for i := range m.Entries {
		e := &m.Entries[i]
		if !strings.EqualFold(strings.TrimSpace(e.Status), "failed") {
			continue
		}
		if strings.TrimSpace(e.Title) != "" {
			continue
		}
		e.Status = "pending"
		e.Error = ""
		n++
	}
	if n == 0 {
		return 0, nil
	}
	return n, SaveManifest(manifestPath, m)
}

// ResetFailed flips every failed entry back to ready (clears error and tx_id).
func ResetFailed(manifestPath string) (int, error) {
	m, err := LoadManifest(manifestPath)
	if err != nil {
		return 0, err
	}
	n := 0
	for i := range m.Entries {
		if strings.EqualFold(strings.TrimSpace(m.Entries[i].Status), "failed") {
			m.Entries[i].Status = "ready"
			m.Entries[i].Error = ""
			m.Entries[i].TxID = ""
			n++
		}
	}
	if n == 0 {
		return 0, nil
	}
	return n, SaveManifest(manifestPath, m)
}
