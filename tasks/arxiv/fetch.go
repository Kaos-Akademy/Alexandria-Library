package arxiv

import (
	"encoding/json"
	"encoding/xml"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// ── arXiv Atom API XML structs ────────────────────────────────────────────────

type arxivFeed struct {
	XMLName xml.Name      `xml:"feed"`
	Entries []arxivEntry  `xml:"entry"`
}

type arxivEntry struct {
	ID        string        `xml:"id"`
	Published string        `xml:"published"`
	Title     string        `xml:"title"`
	Summary   string        `xml:"summary"`
	Authors   []arxivAuthor `xml:"author"`
	// arxiv: namespace elements must be matched by local name since Go's xml
	// decoder strips namespace prefixes; we match any element named "doi" or
	// "primary_category" regardless of namespace URI.
	Categories []arxivCategory `xml:"category"`
	Links      []arxivLink     `xml:"link"`
}

type arxivAuthor struct {
	Name string `xml:"name"`
}

type arxivCategory struct {
	Term   string `xml:"term,attr"`
	Scheme string `xml:"scheme,attr"`
}

type arxivLink struct {
	Href  string `xml:"href,attr"`
	Rel   string `xml:"rel,attr"`
	Title string `xml:"title,attr"`
	Type  string `xml:"type,attr"`
}

// ── Semantic Scholar API structs ──────────────────────────────────────────────

type s2Response struct {
	PaperID    string        `json:"paperId"`
	References []s2Reference `json:"references"`
}

type s2Reference struct {
	PaperID     string      `json:"paperId"`
	ExternalIds s2ExternalIds `json:"externalIds"`
}

type s2ExternalIds struct {
	ArXiv string `json:"ArXiv"`
	DOI   string `json:"DOI"`
}

// ── category → keyword mapping ────────────────────────────────────────────────

var categoryKeywords = map[string][]string{
	"cs.CL":    {"nlp", "machine-learning", "deep-learning"},
	"cs.CV":    {"computer-vision", "deep-learning", "machine-learning"},
	"cs.LG":    {"machine-learning", "deep-learning", "artificial-intelligence"},
	"cs.AI":    {"artificial-intelligence", "machine-learning"},
	"cs.NE":    {"neural-networks", "machine-learning", "deep-learning"},
	"cs.CR":    {"cryptography", "security"},
	"cs.DS":    {"algorithms", "data-structures"},
	"cs.IT":    {"information-theory"},
	"cs.RO":    {"robotics", "machine-learning"},
	"cs.CE":    {"computational-finance", "trading", "strategy-source"},
	"astro-ph": {"astrophysics", "cosmology"},
	"hep-ex":   {"particle-physics", "high-energy-physics"},
	"hep-ph":   {"particle-physics", "theoretical-physics"},
	"hep-th":   {"theoretical-physics", "string-theory"},
	"quant-ph": {"quantum-physics", "quantum-computing"},
	"math.AG":  {"algebraic-geometry", "mathematics"},
	"math.NT":  {"number-theory", "mathematics"},
	"math.CO":  {"combinatorics", "mathematics"},
	"math.GT":  {"geometric-topology", "mathematics"},
	"q-bio":    {"biology", "computational-biology"},
	"econ":     {"economics"},
	"stat.ML":  {"machine-learning", "statistics"},
}

var qFinFamilyTag = map[string]string{
	"q-fin.TR": "trading",
	"q-fin.PM": "portfolio",
	"q-fin.ST": "statistical-finance",
	"q-fin.CP": "computational-finance",
}

// keywordsForCategory returns a keyword set for an arXiv primary category.
// Always includes the raw category string itself (e.g., "cs.CL").
func keywordsForCategory(cat string) []string {
	// Normalize: "astro-ph.CO" → look for "astro-ph.CO" then "astro-ph"
	kws := []string{cat}
	if strings.HasPrefix(cat, "q-fin") {
		kws = append(kws, "q-fin", "strategy-source")
		if tag, ok := qFinFamilyTag[cat]; ok {
			kws = append(kws, tag)
		}
		return dedupeStrings(kws)
	}
	if mapped, ok := categoryKeywords[cat]; ok {
		kws = append(kws, mapped...)
		return dedupeStrings(kws)
	}
	// Try parent category (e.g., "astro-ph.CO" → "astro-ph")
	if idx := strings.Index(cat, "."); idx != -1 {
		parent := cat[:idx]
		if mapped, ok := categoryKeywords[parent]; ok {
			kws = append(kws, mapped...)
		}
	}
	return dedupeStrings(kws)
}

func dedupeStrings(ss []string) []string {
	out := make([]string, 0, len(ss))
	seen := map[string]bool{}
	for _, s := range ss {
		s = strings.TrimSpace(s)
		if s == "" || seen[s] {
			continue
		}
		seen[s] = true
		out = append(out, s)
	}
	return out
}

// ── helpers ───────────────────────────────────────────────────────────────────

var yearRE = regexp.MustCompile(`^(\d{4})`)

func parseYear(published string) int {
	m := yearRE.FindStringSubmatch(strings.TrimSpace(published))
	if len(m) < 2 {
		return 0
	}
	y, _ := strconv.Atoi(m[1])
	return y
}

// parseArxivIDFromAbsURL extracts the arXiv ID from a canonical abs URL.
// "http://arxiv.org/abs/1706.03762v5" → "1706.03762"
var absURLIDRE = regexp.MustCompile(`arxiv\.org/abs/([^\s]+?)(?:v\d+)?$`)

func versionFromAbsURL(u string) string {
	// e.g., "http://arxiv.org/abs/1706.03762v5"
	if idx := strings.LastIndex(u, "v"); idx != -1 {
		v := u[idx:]
		if regexp.MustCompile(`^v\d+$`).MatchString(v) {
			return v
		}
	}
	return ""
}

// primaryCategory picks the main category from the entry's category list.
// arXiv always puts the primary_category first or marks it with the arXiv scheme.
func primaryCategory(cats []arxivCategory) string {
	const arxivScheme = "http://arxiv.org/schemas/atom"
	for _, c := range cats {
		if c.Scheme == arxivScheme {
			return c.Term
		}
	}
	if len(cats) > 0 {
		return cats[0].Term
	}
	return ""
}

// ── HTTP helpers ──────────────────────────────────────────────────────────────

var httpClient = &http.Client{Timeout: 60 * time.Second}

func get(url string) ([]byte, error) {
	resp, err := httpClient.Get(url)
	if err != nil {
		return nil, fmt.Errorf("GET %s: %w", url, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("GET %s: status %d", url, resp.StatusCode)
	}
	return io.ReadAll(resp.Body)
}

func getWithRetry(url string, attempts int) ([]byte, error) {
	if attempts < 1 {
		attempts = 1
	}
	var last error
	for i := 0; i < attempts; i++ {
		body, err := get(url)
		if err == nil {
			return body, nil
		}
		last = err
		if i+1 < attempts && strings.Contains(last.Error(), "429") {
			time.Sleep(time.Duration(i+1) * 5 * time.Second)
		} else if i+1 < attempts {
			time.Sleep(time.Duration(i+1) * 2 * time.Second)
		}
	}
	return nil, last
}

// ── arXiv fetch ───────────────────────────────────────────────────────────────

// FetchArxiv retrieves paper metadata for the given arXiv ID using the public Atom API.
// id can be a new-style ID ("1706.03762") or legacy ("astro-ph/9805200").
func FetchArxiv(id string) (arxivEntry, error) {
	url := "https://export.arxiv.org/api/query?id_list=" + id + "&max_results=1"
	body, err := getWithRetry(url, 6)
	if err != nil {
		return arxivEntry{}, err
	}
	var feed arxivFeed
	if err := xml.Unmarshal(body, &feed); err != nil {
		return arxivEntry{}, fmt.Errorf("parse arXiv XML for %s: %w", id, err)
	}
	if len(feed.Entries) == 0 {
		return arxivEntry{}, fmt.Errorf("arXiv returned no entries for id=%s", id)
	}
	return feed.Entries[0], nil
}

// ── Semantic Scholar citations ─────────────────────────────────────────────────

// DefaultMaxCitations is the upper bound on citation IDs stored per paper when not overridden.
// Each citation ID is ~15 chars; 100 citations ≈ 1,500 chars — well within tx limit.
const DefaultMaxCitations = 100

// FetchCitations retrieves arXiv IDs of papers cited by the given paper.
// Uses the Semantic Scholar public API (no key required, ~1 req/sec).
// Returns only references that have an arXiv ID; non-arXiv refs are skipped.
func FetchCitations(arxivID string, limit int) ([]string, error) {
	if limit <= 0 {
		limit = DefaultMaxCitations
	}
	url := fmt.Sprintf(
		"https://api.semanticscholar.org/graph/v1/paper/arXiv:%s?fields=references.externalIds",
		arxivID,
	)
	body, err := getWithRetry(url, 4)
	if err != nil {
		// 404 means Semantic Scholar doesn't have this paper — not fatal
		if strings.Contains(err.Error(), "status 404") {
			return nil, nil
		}
		return nil, fmt.Errorf("semantic scholar for %s: %w", arxivID, err)
	}
	var resp s2Response
	if err := json.Unmarshal(body, &resp); err != nil {
		return nil, fmt.Errorf("parse semantic scholar response for %s: %w", arxivID, err)
	}
	var ids []string
	seen := map[string]bool{}
	for _, ref := range resp.References {
		if ref.ExternalIds.ArXiv == "" {
			continue
		}
		cid := ref.ExternalIds.ArXiv
		if !seen[cid] {
			ids = append(ids, cid)
			seen[cid] = true
		}
		if len(ids) >= limit {
			break
		}
	}
	return ids, nil
}

// ── main public function ──────────────────────────────────────────────────────

// FetchPaper fetches all metadata for a single paper and returns a populated ArxivEntry.
// It calls the arXiv Atom API first (always succeeds for valid IDs) and then
// Semantic Scholar for citation data (failure is non-fatal).
// Callers should call time.Sleep(1 * time.Second) between calls to respect rate limits.
func FetchPaper(id string, maxCitations int) (ArxivEntry, error) {
	if maxCitations <= 0 {
		maxCitations = DefaultMaxCitations
	}
	// 1. arXiv metadata
	raw, err := FetchArxiv(id)
	if err != nil {
		return ArxivEntry{}, fmt.Errorf("fetch arXiv %s: %w", id, err)
	}

	// Clean up title (arXiv sometimes has trailing whitespace/newlines)
	title := strings.Join(strings.Fields(raw.Title), " ")

	// Authors
	authors := make([]string, 0, len(raw.Authors))
	for _, a := range raw.Authors {
		name := strings.TrimSpace(a.Name)
		if name != "" {
			authors = append(authors, name)
		}
	}

	// Abstract
	abstract := strings.Join(strings.Fields(raw.Summary), " ")

	// Year
	year := parseYear(raw.Published)

	// Category / keywords (prefer primary; also index any q-fin secondary category)
	cat := primaryCategory(raw.Categories)
	keywords := keywordsForCategory(cat)
	for _, c := range raw.Categories {
		term := strings.TrimSpace(c.Term)
		if strings.HasPrefix(term, "q-fin") && term != cat {
			keywords = dedupeStrings(append(keywords, keywordsForCategory(term)...))
		}
	}

	// Version from the abs URL (the feed <id> element)
	version := versionFromAbsURL(raw.ID)

	// 2. Semantic Scholar citations (1 sec rate limit — caller handles sleep)
	citeIDs, citErr := FetchCitations(id, maxCitations)
	if citErr != nil {
		// Non-fatal: log and continue without citations
		fmt.Printf("    [warn] citations for %s: %v\n", id, citErr)
	}

	return ArxivEntry{
		ID:            id,
		Status:        "ready",
		Title:         title,
		Authors:       authors,
		Abstract:      abstract,
		Year:          year,
		Language:      "en",
		Keywords:      keywords,
		ArxivCategory: cat,
		Citations:     citeIDs,
		Version:       version,
	}, nil
}

// FetchAll fetches metadata for all "pending" entries in the manifest.
// When onlyID is non-empty, only that arXiv id is fetched.
// Saves progress to disk after each successful fetch (so a partial run is resumable).
// Obeys a 1-second inter-request delay to respect both APIs' rate limits.
func FetchAll(manifestPath string, maxCitations int, onlyID string) error {
	if maxCitations <= 0 {
		maxCitations = DefaultMaxCitations
	}
	m, err := LoadManifest(manifestPath)
	if err != nil {
		return err
	}

	pending := 0
	for _, e := range m.Entries {
		if ShouldFetch(e) && MatchesArxivID(e, onlyID) {
			pending++
		}
	}
	if onlyID != "" && pending == 0 {
		return fmt.Errorf("no pending entry with id %q in manifest", onlyID)
	}
	fmt.Printf("Fetching metadata for %d pending papers...\n", pending)

	done := 0
	for i := range m.Entries {
		e := &m.Entries[i]
		if !ShouldFetch(*e) || !MatchesArxivID(*e, onlyID) {
			continue
		}

		fmt.Printf("[%d/%d] Fetching %s...\n", done+1, pending, e.ID)
		paper, err := FetchPaper(e.ID, maxCitations)
		if err != nil {
			fmt.Printf("    [FAIL] %v\n", err)
			e.Status = "failed"
			e.Error = err.Error()
		} else {
			// Preserve the original ID exactly as specified in the manifest
			paper.ID = e.ID
			*e = paper
			fmt.Printf("    OK: %q (%d citations)\n", e.Title, len(e.Citations))
		}

		// Save after every entry so progress is not lost if the process is interrupted
		if saveErr := SaveManifest(manifestPath, m); saveErr != nil {
			return fmt.Errorf("save manifest after %s: %w", e.ID, saveErr)
		}

		done++
		// Rate-limit: arXiv asks for ≤3 req/sec; Semantic Scholar ~1 req/sec.
		// We make 2 requests per paper (arXiv + S2), so 1s sleep keeps us safe.
		if done < pending {
			time.Sleep(3500 * time.Millisecond)
		}
	}

	counts := m.CountByStatus()
	fmt.Printf("\nFetch complete. ready=%d  failed=%d\n", counts["ready"], counts["failed"])
	return nil
}
