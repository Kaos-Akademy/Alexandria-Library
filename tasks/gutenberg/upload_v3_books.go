package gutenberg

import (
	"context"
	"fmt"
	"path/filepath"
	"strings"
	"time"

	"github.com/onflow/cadence"

	"alexandria/overflow/tasks/arxiv"
	"alexandria/overflow/tasks/gutenberg/sdksender"
)

// AlexandriaV2 is the contract deployed on mainnet 0x544cb99cda05301a (flow.json alias).
// AlexandriaV3_1 is aliased to that address in flow.json but is not deployed there.
const v3Contract = "AlexandriaV2"

// maxSectionTxBytes matches upload_sdk chapter batch budget for add_section paragraph arrays.
const maxSectionTxBytes = 1_200_000

func optUInt16Year(y int) cadence.Optional {
	if y <= 0 {
		return cadence.Optional{}
	}
	return cadence.Optional{Value: cadence.UInt16(uint16(y))}
}

func cadenceStringArray(ss []string) cadence.Value {
	vals := make([]cadence.Value, len(ss))
	for i, s := range ss {
		vals[i] = cadence.String(s)
	}
	return cadence.NewArray(vals).WithType(cadence.NewVariableSizedArrayType(cadence.StringType))
}

func isDuplicateDocumentErr(err error) bool {
	return err != nil && strings.Contains(err.Error(), "Document already exists")
}

func isDuplicateSectionErr(err error) bool {
	return err != nil && strings.Contains(err.Error(), "Section already exists")
}

func splitParagraphsForSectionTx(documentID, sectionTitle string, paragraphs []string) (first []string, overflow []string) {
	used := 20_000 + len(documentID)*2 + len(sectionTitle)*2 + 40
	for i, p := range paragraphs {
		cost := len(p)*2 + 25
		if used+cost > maxSectionTxBytes {
			return paragraphs[:i], paragraphs[i:]
		}
		used += cost
	}
	return paragraphs, nil
}

func sectionChunkTitle(base string, chunk int) string {
	if chunk == 0 {
		return base
	}
	return fmt.Sprintf("%s-%d", base, chunk+1)
}

// UploadPDEntryV3 registers metadata and uploads all section files for one manifest row.
func UploadPDEntryV3(ctx context.Context, sender *sdksender.Sender, entry ManifestEntry, cacheRoot string) (lastTxID string, err error) {
	docID := entry.PDDocumentID()
	if strings.TrimSpace(entry.Title) == "" {
		return "", fmt.Errorf("missing title for pg %d", entry.GutenbergID)
	}
	summary := strings.TrimSpace(entry.Summary)
	if len(summary) > 2000 {
		summary = summary[:1997] + "..."
	}
	lang := entry.Language
	if lang == "" {
		lang = "en"
	}
	authors := []string{strings.TrimSpace(entry.Author)}
	if authors[0] == "" {
		authors = []string{"Unknown"}
	}
	keywords := entry.ParseSubjectsKeywords()

	docArgs := []cadence.Value{
		cadence.String(docID),
		cadence.String(entry.Title),
		cadenceStringArray(authors),
		cadence.String("book"),
		cadence.String(summary),
		optUInt16Year(entry.PublicationYear),
		cadence.String(lang),
		cadenceStringArray(keywords),
	}
	docRes := sender.Submit(ctx, sdksender.TxRequest{
		Name: v3Contract + "/Admin/add_document",
		Args: docArgs,
	})
	if docRes.Err != nil {
		if !isDuplicateDocumentErr(docRes.Err) {
			return "", fmt.Errorf("add_document: %w", docRes.Err)
		}
	} else {
		lastTxID = docRes.TxID.Hex()
	}

	indexTx := func(indexType, value string) error {
		if strings.TrimSpace(value) == "" {
			return nil
		}
		res := sender.Submit(ctx, sdksender.TxRequest{
			Name: v3Contract + "/Admin/add_to_index",
			Args: []cadence.Value{
				cadence.String(docID),
				cadence.String(indexType),
				cadence.String(value),
			},
		})
		if res.Err != nil {
			return fmt.Errorf("add_to_index %s=%q: %w", indexType, value, res.Err)
		}
		lastTxID = res.TxID.Hex()
		return nil
	}

	if err := indexTx("type", "book"); err != nil {
		return lastTxID, err
	}
	for _, a := range authors {
		if err := indexTx("author", a); err != nil {
			return lastTxID, err
		}
	}
	for _, kw := range keywords {
		if err := indexTx("keyword", kw); err != nil {
			return lastTxID, err
		}
	}

	entry.EnsureSectionPrefix()
	booksDir := entry.BooksDir(cacheRoot)
	sections, err := FindSections(booksDir, entry.SectionFileRegex(), 1)
	if err != nil {
		return lastTxID, err
	}
	if len(sections) == 0 {
		return lastTxID, fmt.Errorf("no section files in %s", booksDir)
	}

	for _, sec := range sections {
		paragraphs, err := readParagraphsFileRaw(sec.Path)
		if err != nil {
			return lastTxID, fmt.Errorf("read %s: %w", sec.Path, err)
		}
		if len(paragraphs) == 0 {
			continue
		}
		baseTitle := fmt.Sprintf("S%d", sec.Index)
		remaining := paragraphs
		chunk := 0
		for len(remaining) > 0 {
			batch, overflow := splitParagraphsForSectionTx(docID, baseTitle, remaining)
			if len(batch) == 0 {
				return lastTxID, fmt.Errorf("section %s chunk %d: paragraph batch empty (oversized line?)", baseTitle, chunk)
			}
			sectionTitle := sectionChunkTitle(baseTitle, chunk)
			nameRes := sender.Submit(ctx, sdksender.TxRequest{
				Name: v3Contract + "/Admin/add_section_name",
				Args: []cadence.Value{
					cadence.String(docID),
					cadence.String(sectionTitle),
				},
			})
			if nameRes.Err != nil && !strings.Contains(nameRes.Err.Error(), "already registered") {
				return lastTxID, fmt.Errorf("add_section_name %q: %w", sectionTitle, nameRes.Err)
			}
			if nameRes.Err == nil {
				lastTxID = nameRes.TxID.Hex()
			}
			secRes := sender.Submit(ctx, sdksender.TxRequest{
				Name: v3Contract + "/Admin/add_section",
				Args: []cadence.Value{
					cadence.String(docID),
					cadence.String(sectionTitle),
					cadence.NewInt(sec.Index*100 + chunk),
					cadence.String("body"),
					cadenceStringArray(batch),
				},
			})
			if secRes.Err != nil {
				if isDuplicateSectionErr(secRes.Err) {
					break
				}
				return lastTxID, fmt.Errorf("add_section %q: %w", sectionTitle, secRes.Err)
			}
			lastTxID = secRes.TxID.Hex()
			remaining = overflow
			chunk++
		}
	}
	return lastTxID, nil
}

// UploadPDManifestV3 uploads all manifest entries with status=split to AlexandriaV3_1.
func UploadPDManifestV3(manifestPath, repoRoot, network, signer, cacheRoot string, onlyGutenbergID int) error {
	arxiv.EnsureConvexSyncEnv(repoRoot)
	arxiv.WarnIfConvexSyncDisabled()

	m, err := LoadManifest(manifestPath)
	if err != nil {
		return err
	}
	absCache, err := filepath.Abs(cacheRoot)
	if err != nil {
		return err
	}

	sender, err := sdksender.NewSender(repoRoot, network, signer, nil)
	if err != nil {
		return fmt.Errorf("sender: %w", err)
	}
	defer sender.Close()

	total := 0
	for _, e := range m.Entries {
		if onlyGutenbergID > 0 && e.GutenbergID != onlyGutenbergID {
			continue
		}
		if ShouldUploadManifestEntry(e) {
			total++
		}
	}
	if total == 0 {
		fmt.Println("No entries with status=split to upload (use -only-id to target one book).")
		return nil
	}
	fmt.Printf("V3_1 upload: %d book(s) via %q on %s\n", total, signer, network)

	done := 0
	for i := range m.Entries {
		e := &m.Entries[i]
		if onlyGutenbergID > 0 && e.GutenbergID != onlyGutenbergID {
			continue
		}
		if !ShouldUploadManifestEntry(*e) {
			continue
		}
		done++
		fmt.Printf("[%d/%d] %s (%s) ...\n", done, total, e.Title, e.PDDocumentID())
		ctx, cancel := context.WithTimeout(context.Background(), 60*time.Minute)
		txID, uploadErr := UploadPDEntryV3(ctx, sender, *e, absCache)
		cancel()
		if uploadErr != nil {
			fmt.Printf("    FAIL: %v\n", uploadErr)
			e.Status = "failed"
			e.Error = uploadErr.Error()
		} else {
			fmt.Printf("    OK lastTx=%s\n", txID)
			e.Status = "uploaded"
			e.TxID = txID
			e.Error = ""
			summary := strings.TrimSpace(e.Summary)
			if len(summary) > 2000 {
				summary = summary[:1997] + "..."
			}
			year := e.PublicationYear
			arxiv.NotifyConvexSync(arxiv.ArxivEntry{
				ID:       e.PDDocumentID(),
				Title:    e.Title,
				Authors:  []string{strings.TrimSpace(e.Author)},
				Abstract: summary,
				Year:     year,
				Language: e.Language,
				Keywords: e.ParseSubjectsKeywords(),
				TxID:     txID,
			}, nil)
		}
		if err := SaveManifest(manifestPath, m); err != nil {
			return fmt.Errorf("save manifest: %w", err)
		}
		if uploadErr != nil {
			return uploadErr
		}
	}
	m.UploadBlocker = ""
	if err := SaveManifest(manifestPath, m); err != nil {
		return err
	}
	fmt.Println("V3_1 PD upload complete.")
	return nil
}