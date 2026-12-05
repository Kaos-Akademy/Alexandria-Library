package arxiv

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"strings"
	"time"
)

type convexSyncDocument struct {
	DocID          string   `json:"docId"`
	Title          string   `json:"title"`
	Authors        []string `json:"authors"`
	ContentType    string   `json:"contentType"`
	Summary        string   `json:"summary"`
	Year           *int     `json:"year"`
	Language       string   `json:"language"`
	Keywords       []string `json:"keywords"`
	ArxivCategory  *string  `json:"arxivCategory"`
	TxID           string   `json:"txId"`
	ChainDocument  chainDoc `json:"chainDocument"`
}

type chainDoc struct {
	ID          string   `json:"id"`
	Title       string   `json:"title"`
	Authors     []string `json:"authors"`
	ContentType string   `json:"contentType"`
	Summary     string   `json:"summary"`
	Year        *int     `json:"year"`
	Language    string   `json:"language"`
	Keywords    []string `json:"keywords"`
}

type convexSyncEdge struct {
	FromID string `json:"fromId"`
	ToID   string `json:"toId"`
	TxID   string `json:"txId"`
}

type convexIngestBody struct {
	Secret    string               `json:"secret"`
	Documents []convexSyncDocument `json:"documents"`
	Edges     []convexSyncEdge     `json:"edges"`
}

// NotifyConvexSync POSTs one verified document and citation edges to the Convex HTTP action.
func NotifyConvexSync(entry ArxivEntry, citationTxs []CitationTx) {
	base := strings.TrimSpace(os.Getenv("CONVEX_SYNC_URL"))
	secret := strings.TrimSpace(os.Getenv("CONVEX_SYNC_SECRET"))
	if base == "" || secret == "" {
		return
	}
	if entry.TxID == "" {
		return
	}

	summary := entry.Abstract
	if len(summary) > 2000 {
		summary = summary[:1997] + "..."
	}
	lang := entry.Language
	if lang == "" {
		lang = "en"
	}
	contentType := "paper"
	if strings.HasPrefix(entry.ID, "pg-") {
		contentType = "book"
	}

	var yearPtr *int
	if entry.Year != 0 {
		y := entry.Year
		yearPtr = &y
	}

	var arxivCat *string
	if strings.TrimSpace(entry.ArxivCategory) != "" {
		c := entry.ArxivCategory
		arxivCat = &c
	}

	chain := chainDoc{
		ID:          entry.ID,
		Title:       entry.Title,
		Authors:     entry.Authors,
		ContentType: contentType,
		Summary:     summary,
		Year:        yearPtr,
		Language:    lang,
		Keywords:    entry.Keywords,
	}

	edges := make([]convexSyncEdge, 0, len(citationTxs))
	for _, ct := range citationTxs {
		if ct.TxID == "" || ct.CitedID == "" {
			continue
		}
		edges = append(edges, convexSyncEdge{
			FromID: entry.ID,
			ToID:   ct.CitedID,
			TxID:   ct.TxID,
		})
	}

	body := convexIngestBody{
		Secret: secret,
		Documents: []convexSyncDocument{{
			DocID:         entry.ID,
			Title:         entry.Title,
			Authors:       entry.Authors,
			ContentType:   contentType,
			Summary:       summary,
			Year:          yearPtr,
			Language:      lang,
			Keywords:      entry.Keywords,
			ArxivCategory: arxivCat,
			TxID:          entry.TxID,
			ChainDocument: chain,
		}},
		Edges: edges,
	}

	b, err := json.Marshal(body)
	if err != nil {
		fmt.Printf("    [warn] convex sync marshal: %v\n", err)
		return
	}

	url := strings.TrimRight(base, "/") + "/sync/ingest"
	client := &http.Client{Timeout: 45 * time.Second}
	resp, err := client.Post(url, "application/json", bytes.NewReader(b))
	if err != nil {
		fmt.Printf("    [warn] convex sync POST: %v\n", err)
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		fmt.Printf("    [warn] convex sync status %d\n", resp.StatusCode)
		return
	}
	fmt.Printf("    [convex] synced %s\n", entry.ID)
}