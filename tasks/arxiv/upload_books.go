package arxiv

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/onflow/cadence"

	"alexandria/overflow/tasks/gutenberg/sdksender"
)

// UploadBook sends add_document and index txs for one strategy book entry.
func UploadBook(ctx context.Context, sender *sdksender.Sender, contract string, entry ArxivEntry) (string, error) {
	if contract == "" {
		contract = "AlexandriaV3_1"
	}
	if entry.Title == "" {
		return "", fmt.Errorf("entry %s has no title", entry.ID)
	}

	summary := entry.Abstract
	if len(summary) > 2000 {
		summary = summary[:1997] + "..."
	}
	lang := entry.Language
	if lang == "" {
		lang = "en"
	}

	args := []cadence.Value{
		cadence.String(entry.ID),
		cadence.String(entry.Title),
		cadenceStrings(entry.Authors),
		cadence.String("book"),
		cadence.String(summary),
		optUInt16(entry.Year),
		cadence.String(lang),
		cadenceStrings(entry.Keywords),
	}

	result := sender.Submit(ctx, sdksender.TxRequest{
		Name: contract + "/Admin/add_document",
		Args: args,
	})
	if result.Err != nil {
		return "", result.Err
	}
	docTxID := result.TxID.Hex()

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

	if err := indexTx("type", "book"); err != nil {
		return docTxID, err
	}
	for _, author := range entry.Authors {
		if err := indexTx("author", strings.TrimSpace(author)); err != nil {
			return docTxID, err
		}
	}
	for _, kw := range entry.Keywords {
		if err := indexTx("keyword", strings.TrimSpace(kw)); err != nil {
			return docTxID, err
		}
	}

	return docTxID, nil
}

// UploadBooksAll uploads all ready book entries from a manifest.
func UploadBooksAll(manifestPath, repoRoot, network, signer, contract string) error {
	EnsureConvexSyncEnv(repoRoot)
	WarnIfConvexSyncDisabled()
	if contract == "" {
		contract = "AlexandriaV3_1"
	}
	m, err := LoadManifest(manifestPath)
	if err != nil {
		return err
	}

	ready := 0
	for _, e := range m.Entries {
		if ShouldUpload(e) {
			ready++
		}
	}
	if ready == 0 {
		fmt.Println("No books with status=ready. Run seed-books first.")
		return nil
	}
	fmt.Printf("Uploading %d books to %s via signer %q...\n", ready, network, signer)

	sender, err := sdksender.NewSender(repoRoot, network, signer, nil)
	if err != nil {
		return fmt.Errorf("create sender: %w", err)
	}
	defer sender.Close()

	done := 0
	for i := range m.Entries {
		e := &m.Entries[i]
		if !ShouldUpload(*e) {
			continue
		}

		fmt.Printf("[%d/%d] Uploading book %q (%s)...\n", done+1, ready, e.Title, e.ID)

		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Minute)
		txID, uploadErr := UploadBook(ctx, sender, contract, *e)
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
			fmt.Printf("    [OK] tx=%s\n", txID)
			e.Status = "uploaded"
			e.TxID = txID
			e.Error = ""
			NotifyConvexSync(*e, nil)
		}

		if saveErr := SaveManifest(manifestPath, m); saveErr != nil {
			return fmt.Errorf("save manifest after %s: %w", e.ID, saveErr)
		}
		done++
	}

	counts := m.CountByStatus()
	fmt.Printf("\nBook upload complete. uploaded=%d  failed=%d\n",
		counts["uploaded"], counts["failed"])
	return nil
}