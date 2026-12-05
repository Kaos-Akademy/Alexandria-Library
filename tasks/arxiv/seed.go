package arxiv

import (
	"encoding/xml"
	"fmt"
	"net/url"
	"os"
	"regexp"
	"strings"
	"time"
)

// StrategyQFinCategories are arXiv categories searched by the strategy-sources seed.
var StrategyQFinCategories = []string{
	"q-fin.TR",
	"q-fin.PM",
	"q-fin.ST",
	"q-fin.CP",
}

var arxivAbsIDRE = regexp.MustCompile(`arxiv\.org/abs/(.+)$`)

// arxivIDFromEntry extracts the bare arXiv id from a feed entry's <id> URL.
func arxivIDFromEntry(entryID string) string {
	entryID = strings.TrimSpace(entryID)
	m := arxivAbsIDRE.FindStringSubmatch(entryID)
	if len(m) < 2 {
		return ""
	}
	raw := m[1]
	if idx := strings.LastIndex(raw, "v"); idx > 0 {
		suffix := raw[idx:]
		if regexp.MustCompile(`^v\d+$`).MatchString(suffix) {
			raw = raw[:idx]
		}
	}
	return raw
}

// SearchArxivByCategory queries the arXiv Atom API for the newest papers in a category.
func SearchArxivByCategory(cat string, maxResults int) ([]string, error) {
	if maxResults <= 0 {
		maxResults = 10
	}
	q := url.QueryEscape("cat:" + cat)
	apiURL := fmt.Sprintf(
		"https://export.arxiv.org/api/query?search_query=%s&sortBy=submittedDate&sortOrder=descending&max_results=%d",
		q, maxResults,
	)
	body, err := get(apiURL)
	if err != nil {
		return nil, err
	}
	var feed arxivFeed
	if err := xml.Unmarshal(body, &feed); err != nil {
		return nil, fmt.Errorf("parse arXiv search for %s: %w", cat, err)
	}
	ids := make([]string, 0, len(feed.Entries))
	seen := map[string]bool{}
	for _, e := range feed.Entries {
		id := arxivIDFromEntry(e.ID)
		if id == "" || seen[id] {
			continue
		}
		seen[id] = true
		ids = append(ids, id)
	}
	return ids, nil
}

// SeedStrategySources adds pending paper ids from q-fin strategy categories to a manifest.
func SeedStrategySources(manifestPath string, limit int, categories []string) (int, error) {
	if limit <= 0 {
		limit = 15
	}
	if len(categories) == 0 {
		categories = StrategyQFinCategories
	}

	var m *ArxivManifest
	if _, statErr := os.Stat(manifestPath); os.IsNotExist(statErr) {
		m = &ArxivManifest{Version: 1}
	} else if statErr != nil {
		return 0, statErr
	} else {
		var loadErr error
		m, loadErr = LoadManifest(manifestPath)
		if loadErr != nil {
			return 0, loadErr
		}
	}
	existing := map[string]bool{}
	for _, e := range m.Entries {
		existing[e.ID] = true
	}

	perCat := (limit / len(categories)) + 1
	added := 0
	for _, cat := range categories {
		if added >= limit {
			break
		}
		fmt.Printf("Searching arXiv category %s...\n", cat)
		ids, err := SearchArxivByCategory(cat, perCat*2)
		if err != nil {
			return added, fmt.Errorf("search %s: %w", cat, err)
		}
		for _, id := range ids {
			if added >= limit {
				break
			}
			if existing[id] {
				continue
			}
			m.Entries = append(m.Entries, ArxivEntry{ID: id, Status: "pending"})
			existing[id] = true
			added++
			fmt.Printf("  + %s\n", id)
		}
		time.Sleep(1100 * time.Millisecond)
	}

	if err := SaveManifest(manifestPath, m); err != nil {
		return added, err
	}
	fmt.Printf("\nSeeded %d new pending entries (%d total in manifest)\n", added, len(m.Entries))
	return added, nil
}