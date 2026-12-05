package arxiv

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/onflow/cadence"

	"alexandria/overflow/tasks/gutenberg/sdksender"
)

// ── Cadence value helpers ─────────────────────────────────────────────────────

// optString converts a Go string to a Cadence Optional<String>.
// Empty string → Optional.none; non-empty → Optional.some(String).
func optString(s string) cadence.Optional {
	if strings.TrimSpace(s) == "" {
		return cadence.Optional{}
	}
	return cadence.Optional{Value: cadence.String(s)}
}

// optUInt16 converts a year int to a Cadence Optional<UInt16>.
// Zero → Optional.none; non-zero → Optional.some(UInt16).
func optUInt16(n int) cadence.Optional {
	if n == 0 {
		return cadence.Optional{}
	}
	return cadence.Optional{Value: cadence.UInt16(uint16(n))}
}

// cadenceStrings converts a Go []string to a Cadence Array<String>.
func cadenceStrings(ss []string) cadence.Value {
	vals := make([]cadence.Value, len(ss))
	for i, s := range ss {
		vals[i] = cadence.String(s)
	}
	return cadence.NewArray(vals).WithType(cadence.NewVariableSizedArrayType(cadence.StringType))
}

// ── UploadPaper ───────────────────────────────────────────────────────────────

// UploadPaperResult is the outcome of uploading one paper entry.
type UploadPaperResult struct {
	PaperTxID    string
	CitationTxs  []CitationTx
}

// UploadPaper sends add_paper, citations, and index shard txs for one entry.
// contract is the flow transactions folder name (e.g. "AlexandriaV3").
func UploadPaper(ctx context.Context, sender *sdksender.Sender, contract string, entry ArxivEntry) (UploadPaperResult, error) {
	if contract == "" {
		contract = "AlexandriaV2"
	}
	if entry.Title == "" {
		return UploadPaperResult{}, fmt.Errorf("entry %s has no title — run fetch first", entry.ID)
	}

	// Clamp abstract to 2000 chars to avoid bloated transactions.
	abstract := entry.Abstract
	if len(abstract) > 2000 {
		abstract = abstract[:1997] + "..."
	}

	// Language defaults to "en" when not set (all papers in this batch are English).
	lang := entry.Language
	if lang == "" {
		lang = "en"
	}

	// Build Cadence args matching add_paper.cdc parameter order exactly:
	// id, title, authors, summary, year, language, keywords,
	// doi, journal, arxivId, arxivCategory, citations, version
	args := []cadence.Value{
		cadence.String(entry.ID),
		cadence.String(entry.Title),
		cadenceStrings(entry.Authors),
		cadence.String(abstract),
		optUInt16(entry.Year),
		cadence.String(lang),
		cadenceStrings(entry.Keywords),
		optString(entry.DOI),
		optString(entry.Journal),
		optString(entry.ID),           // arxivId = document id for arXiv papers
		optString(entry.ArxivCategory),
		cadenceStrings(entry.Citations),
		optString(entry.Version),
	}

	result := sender.Submit(ctx, sdksender.TxRequest{
		Name: contract + "/Admin/add_paper",
		Args: args,
	})
	if result.Err != nil {
		return UploadPaperResult{}, result.Err
	}
	paperTxID := result.TxID.Hex()
	var citationTxs []CitationTx

	for _, citedID := range entry.Citations {
		citedID = strings.TrimSpace(citedID)
		if citedID == "" {
			continue
		}
		citResult := sender.Submit(ctx, sdksender.TxRequest{
			Name: contract + "/Admin/add_citation",
			Args: []cadence.Value{
				cadence.String(entry.ID),
				cadence.String(citedID),
			},
		})
		if citResult.Err != nil {
			return UploadPaperResult{PaperTxID: paperTxID, CitationTxs: citationTxs}, fmt.Errorf("add_citation %s -> %s: %w", entry.ID, citedID, citResult.Err)
		}
		citationTxs = append(citationTxs, CitationTx{
			CitedID: citedID,
			TxID:    citResult.TxID.Hex(),
		})
	}

	indexTx := func(indexType, value string) error {
		if strings.TrimSpace(value) == "" {
			return nil
		}
		res := sender.Submit(ctx, sdksender.TxRequest{
			Name: contract + "/Admin/add_to_index",
			Args: []cadence.Value{
				cadence.String(entry.ID),
				cadence.String(indexType),
				cadence.String(value),
			},
		})
		if res.Err != nil {
			return fmt.Errorf("add_to_index %s=%q: %w", indexType, value, res.Err)
		}
		return nil
	}

	if err := indexTx("type", "paper"); err != nil {
		return UploadPaperResult{PaperTxID: paperTxID, CitationTxs: citationTxs}, err
	}
	for _, author := range entry.Authors {
		if err := indexTx("author", strings.TrimSpace(author)); err != nil {
			return UploadPaperResult{PaperTxID: paperTxID, CitationTxs: citationTxs}, err
		}
	}
	for _, kw := range entry.Keywords {
		if err := indexTx("keyword", strings.TrimSpace(kw)); err != nil {
			return UploadPaperResult{PaperTxID: paperTxID, CitationTxs: citationTxs}, err
		}
	}

	return UploadPaperResult{PaperTxID: paperTxID, CitationTxs: citationTxs}, nil
}

// ── UploadAll ─────────────────────────────────────────────────────────────────

// UploadAll uploads all "ready" entries from the manifest to mainnet.
// Saves progress after each transaction so a partial run is resumable.
// signer is the flow.json account alias (e.g., "mainnet-Prime-librarian").
func UploadAll(manifestPath, repoRoot, network, signer, contract, onlyID string) error {
	EnsureConvexSyncEnv(repoRoot)
	WarnIfConvexSyncDisabled()
	if contract == "" {
		contract = "AlexandriaV2"
	}
	m, err := LoadManifest(manifestPath)
	if err != nil {
		return err
	}

	ready := 0
	for _, e := range m.Entries {
		if ShouldUpload(e) && MatchesArxivID(e, onlyID) {
			ready++
		}
	}
	if ready == 0 {
		fmt.Println("No papers with status=ready. Run the fetch step first.")
		return nil
	}
	fmt.Printf("Uploading %d papers to %s via signer %q...\n", ready, network, signer)

	sender, err := sdksender.NewSender(repoRoot, network, signer, nil)
	if err != nil {
		return fmt.Errorf("create sender: %w", err)
	}
	defer sender.Close()

	done := 0
	for i := range m.Entries {
		e := &m.Entries[i]
		if !ShouldUpload(*e) || !MatchesArxivID(*e, onlyID) {
			continue
		}

		fmt.Printf("[%d/%d] Uploading %q (%s)...\n", done+1, ready, e.Title, e.ID)

		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Minute)
		uploadResult, uploadErr := UploadPaper(ctx, sender, contract, *e)
		cancel()

		if uploadErr != nil {
			if isDuplicateDocumentErr(uploadErr) {
				fmt.Printf("    [SKIP] already on-chain\n")
				e.Status = "uploaded"
				e.Error = ""
			} else {
				fmt.Printf("    [FAIL] %v\n", uploadErr)
				e.Status = "failed"
				e.Error = uploadErr.Error()
			}
		} else {
			fmt.Printf("    [OK] tx=%s\n", uploadResult.PaperTxID)
			e.Status = "uploaded"
			e.TxID = uploadResult.PaperTxID
			e.CitationTxs = uploadResult.CitationTxs
			e.Error = ""
			NotifyConvexSync(*e, uploadResult.CitationTxs)
		}

		// Save after every entry
		if saveErr := SaveManifest(manifestPath, m); saveErr != nil {
			return fmt.Errorf("save manifest after %s: %w", e.ID, saveErr)
		}

		done++
	}

	counts := m.CountByStatus()
	fmt.Printf("\nUpload complete. uploaded=%d  failed=%d\n",
		counts["uploaded"], counts["failed"])
	return nil
}

func isDuplicateDocumentErr(err error) bool {
	return err != nil && strings.Contains(err.Error(), "Document already exists")
}
