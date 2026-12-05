package arxiv

import (
	"encoding/json"
	"fmt"
	"net/url"
	"os"
	"regexp"
	"strings"
	"time"
)

// StrategyBookTopics are Gutendex topic queries for market-strategy books.
var StrategyBookTopics = []string{
	"speculation",
	"stock exchange",
	"investments",
	"finance",
}

type gutendexResponse struct {
	Count    int            `json:"count"`
	Next     *string        `json:"next"`
	Results  []gutendexBook `json:"results"`
}

type gutendexBook struct {
	ID       int              `json:"id"`
	Title    string           `json:"title"`
	Authors  []gutendexAuthor `json:"authors"`
	Subjects []string         `json:"subjects"`
	Summaries []string        `json:"summaries"`
	Copyright bool            `json:"copyright"`
}

type gutendexAuthor struct {
	Name string `json:"name"`
}

var subjectRejectRE = regexp.MustCompile(`(?i)home economics|cookery|domestic economy|housekeeping`)
var subjectAcceptRE = regexp.MustCompile(`(?i)stock|speculation|investment|exchange|finance`)

// strategyBookSubjectOK returns true when Gutendex subjects look strategy-relevant.
func strategyBookSubjectOK(subjects []string) bool {
	combined := strings.Join(subjects, " ")
	if subjectRejectRE.MatchString(combined) {
		return false
	}
	return subjectAcceptRE.MatchString(combined)
}

func topicSlug(topic string) string {
	s := strings.ToLower(strings.TrimSpace(topic))
	s = strings.ReplaceAll(s, " ", "-")
	return s
}

func matchedTopicKeyword(subjects []string, topics []string) string {
	combined := strings.ToLower(strings.Join(subjects, " "))
	for _, topic := range topics {
		t := strings.ToLower(topic)
		if strings.Contains(combined, t) {
			return topicSlug(topic)
		}
	}
	return "finance"
}

// SeedStrategyBooks adds ready-to-upload book metadata from Gutendex.
func SeedStrategyBooks(manifestPath string, limit int, topics []string) (int, error) {
	if limit <= 0 {
		limit = 8
	}
	if len(topics) == 0 {
		topics = StrategyBookTopics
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

	added := 0
	for _, topic := range topics {
		if added >= limit {
			break
		}
		fmt.Printf("Querying Gutendex topic %q...\n", topic)
		pageURL := "https://gutendex.com/books/?topic=" + url.QueryEscape(topic)
		for pageURL != "" && added < limit {
			body, err := getWithRetry(pageURL, 3)
			if err != nil {
				return added, fmt.Errorf("gutendex %s: %w", topic, err)
			}
			var resp gutendexResponse
			if err := json.Unmarshal(body, &resp); err != nil {
				return added, fmt.Errorf("parse gutendex: %w", err)
			}
			for _, book := range resp.Results {
				if added >= limit {
					break
				}
				if book.Copyright {
					continue
				}
				if !strategyBookSubjectOK(book.Subjects) {
					continue
				}
				id := fmt.Sprintf("pg-%d", book.ID)
				if existing[id] {
					continue
				}
				authors := make([]string, 0, len(book.Authors))
				for _, a := range book.Authors {
					name := strings.TrimSpace(a.Name)
					if name != "" {
						authors = append(authors, name)
					}
				}
				summary := ""
				if len(book.Summaries) > 0 {
					summary = strings.Join(strings.Fields(book.Summaries[0]), " ")
				}
				topicKw := matchedTopicKeyword(book.Subjects, topics)
				keywords := dedupeStrings([]string{"strategy-source", "book", topicKw})

				m.Entries = append(m.Entries, ArxivEntry{
					ID:       id,
					Status:   "ready",
					Title:    strings.Join(strings.Fields(book.Title), " "),
					Authors:  authors,
					Abstract: summary,
					Language: "en",
					Keywords: keywords,
				})
				existing[id] = true
				added++
				fmt.Printf("  + %s — %s\n", id, book.Title)
			}
			if resp.Next != nil && *resp.Next != "" {
				pageURL = *resp.Next
			} else {
				pageURL = ""
			}
			time.Sleep(400 * time.Millisecond)
		}
	}

	if err := SaveManifest(manifestPath, m); err != nil {
		return added, err
	}
	fmt.Printf("\nSeeded %d strategy books (%d total in manifest)\n", added, len(m.Entries))
	return added, nil
}