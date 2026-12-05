package arxiv

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"
)

type convexSyncDocument struct {
	DocID         string   `json:"docId"`
	Title         string   `json:"title"`
	Authors       []string `json:"authors"`
	ContentType   string   `json:"contentType"`
	Summary       string   `json:"summary"`
	Year          *int     `json:"year"`
	Language      string   `json:"language"`
	Keywords      []string `json:"keywords"`
	ArxivCategory *string  `json:"arxivCategory"`
	TxID          string   `json:"txId"`
	ChainDocument chainDoc `json:"chainDocument"`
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

type convexReconcile struct {
	ManifestSealedIds []string `json:"manifestSealedIds"`
	OnChainPaperIds   []string `json:"onChainPaperIds,omitempty"`
	LastSyncRun       string   `json:"lastSyncRun,omitempty"`
}

type convexIngestBody struct {
	Secret     string               `json:"secret"`
	Documents  []convexSyncDocument `json:"documents"`
	Edges      []convexSyncEdge     `json:"edges"`
	Reconcile  *convexReconcile     `json:"reconcile,omitempty"`
}

type convexIngestResult struct {
	Documents int
	Edges     int
	Health    *struct {
		Healthy               bool `json:"healthy"`
		ManifestSealedCount   int  `json:"manifestSealedCount"`
		ConvexDocCount        int  `json:"convexDocCount"`
		MissingInConvexCount  int  `json:"missingInConvexCount"`
		NotOnChainCount       int  `json:"notOnChainCount"`
	}
}

func clampSummary(abstract string) string {
	if len(abstract) > 2000 {
		return abstract[:1997] + "..."
	}
	return abstract
}

func chainDocFromEntry(entry ArxivEntry) (chainDoc, convexSyncDocument, []convexSyncEdge) {
	summary := clampSummary(entry.Abstract)
	lang := entry.Language
	if lang == "" {
		lang = "en"
	}
	contentType := "paper"
	if strings.HasPrefix(entry.ID, "pg-") || strings.HasPrefix(entry.ID, "pd-") {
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

	doc := convexSyncDocument{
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
	}

	return chain, doc, citationEdgesFromEntry(entry)
}

func citationEdgesFromEntry(entry ArxivEntry) []convexSyncEdge {
	edges := make([]convexSyncEdge, 0, len(entry.CitationTxs))
	for _, ct := range entry.CitationTxs {
		if ct.TxID == "" || ct.CitedID == "" {
			continue
		}
		edges = append(edges, convexSyncEdge{
			FromID: entry.ID,
			ToID:   ct.CitedID,
			TxID:   ct.TxID,
		})
	}
	return edges
}

func postConvexIngest(body convexIngestBody) (convexIngestResult, error) {
	base := strings.TrimSpace(os.Getenv("CONVEX_SYNC_URL"))
	secret := strings.TrimSpace(os.Getenv("CONVEX_SYNC_SECRET"))
	if base == "" || secret == "" {
		return convexIngestResult{}, fmt.Errorf("CONVEX_SYNC_URL and CONVEX_SYNC_SECRET required")
	}
	body.Secret = secret

	b, err := json.Marshal(body)
	if err != nil {
		return convexIngestResult{}, err
	}

	url := strings.TrimRight(base, "/") + "/sync/ingest"
	client := &http.Client{Timeout: 120 * time.Second}
	resp, err := client.Post(url, "application/json", bytes.NewReader(b))
	if err != nil {
		return convexIngestResult{}, err
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	if resp.StatusCode >= 300 {
		return convexIngestResult{}, fmt.Errorf("status %d: %s", resp.StatusCode, strings.TrimSpace(string(raw)))
	}

	var parsed struct {
		Documents int `json:"documents"`
		Edges     int `json:"edges"`
		Health    *struct {
			Healthy              bool `json:"healthy"`
			ManifestSealedCount  int  `json:"manifestSealedCount"`
			ConvexDocCount       int  `json:"convexDocCount"`
			MissingInConvexCount int  `json:"missingInConvexCount"`
			NotOnChainCount      int  `json:"notOnChainCount"`
		} `json:"health"`
	}
	_ = json.Unmarshal(raw, &parsed)
	if parsed.Documents == 0 && len(body.Documents) > 0 {
		parsed.Documents = len(body.Documents)
	}
	if parsed.Edges == 0 && len(body.Edges) > 0 {
		parsed.Edges = len(body.Edges)
	}
	out := convexIngestResult{Documents: parsed.Documents, Edges: parsed.Edges, Health: parsed.Health}
	return out, nil
}

// NotifyConvexSync POSTs one verified document and citation edges to the Convex HTTP action.
func NotifyConvexSync(entry ArxivEntry, citationTxs []CitationTx) {
	if !ConvexSyncConfigured() {
		return
	}
	if entry.TxID == "" {
		return
	}
	entry.CitationTxs = citationTxs
	_, doc, edges := chainDocFromEntry(entry)
	_, err := postConvexIngest(convexIngestBody{
		Documents: []convexSyncDocument{doc},
		Edges:     edges,
	})
	if err != nil {
		fmt.Printf("    [warn] convex sync %s: %v\n", entry.ID, err)
		return
	}
	fmt.Printf("    [convex] synced %s\n", entry.ID)
}