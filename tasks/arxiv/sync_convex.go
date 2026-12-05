package arxiv

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

const convexBatchSize = 25

// SyncConvexRepo posts all manifest rows with status=uploaded and tx_id to Convex.
// manifestName is optional (basename without .json); empty or "all" syncs every manifest.
func SyncConvexRepo(repoRoot, manifestName string) error {
	EnsureConvexSyncEnv(repoRoot)
	if !ConvexSyncConfigured() {
		return fmt.Errorf("convex sync not configured — set CONVEX_SYNC_URL and CONVEX_SYNC_SECRET in frontend/library/.env.local")
	}

	manifestSealed, err := loadAllManifestSealedIDs(repoRoot)
	if err != nil {
		return err
	}

	entries, err := loadUploadedManifestEntries(repoRoot, manifestName)
	if err != nil {
		return err
	}
	if len(entries) == 0 && len(manifestSealed) == 0 {
		fmt.Println("No uploaded manifest entries with tx_id to sync")
		return nil
	}

	fmt.Printf("Syncing %d manifest entries to Convex (%d sealed ids in manifests)...\n",
		len(entries), len(manifestSealed))

	var docs []convexSyncDocument
	var edges []convexSyncEdge
	seen := map[string]bool{}

	for _, e := range entries {
		if e.TxID == "" || seen[e.ID] {
			continue
		}
		seen[e.ID] = true
		_, doc, eEdges := chainDocFromEntry(e)
		docs = append(docs, doc)
		edges = append(edges, eEdges...)
	}

	totalDocs, totalEdges := 0, 0
	secret := strings.TrimSpace(os.Getenv("CONVEX_SYNC_SECRET"))
	var lastHealth *struct {
		Healthy              bool
		MissingInConvexCount int
		NotOnChainCount      int
	}

	for i := 0; i < len(docs); i += convexBatchSize {
		end := i + convexBatchSize
		if end > len(docs) {
			end = len(docs)
		}
		res, err := postConvexIngest(convexIngestBody{
			Secret:    secret,
			Documents: docs[i:end],
			Edges:     []convexSyncEdge{},
		})
		if err != nil {
			return fmt.Errorf("documents batch %d: %w", i/convexBatchSize+1, err)
		}
		totalDocs += res.Documents
		fmt.Printf("  documents batch %d: accepted %d\n", i/convexBatchSize+1, res.Documents)
	}

	edgeChunk := 50
	for i := 0; i < len(edges); i += edgeChunk {
		end := i + edgeChunk
		if end > len(edges) {
			end = len(edges)
		}
		res, err := postConvexIngest(convexIngestBody{
			Secret:    secret,
			Documents: []convexSyncDocument{},
			Edges:     edges[i:end],
		})
		if err != nil {
			return fmt.Errorf("edges batch %d: %w", i/edgeChunk+1, err)
		}
		totalEdges += res.Edges
	}

	// Reconcile-only POST updates catalogSyncHealth
	reconcileRes, err := postConvexIngest(convexIngestBody{
		Secret:    secret,
		Documents: []convexSyncDocument{},
		Edges:     []convexSyncEdge{},
		Reconcile: &convexReconcile{
			ManifestSealedIds: manifestSealed,
			LastSyncRun:       "go-sync-convex",
		},
	})
	if err != nil {
		return fmt.Errorf("reconcile: %w", err)
	}
	if reconcileRes.Health != nil {
		lastHealth = &struct {
			Healthy              bool
			MissingInConvexCount int
			NotOnChainCount      int
		}{
			Healthy:              reconcileRes.Health.Healthy,
			MissingInConvexCount: reconcileRes.Health.MissingInConvexCount,
			NotOnChainCount:      reconcileRes.Health.NotOnChainCount,
		}
		fmt.Printf("  reconcile: healthy=%v missingInConvex=%d notOnChain=%d\n",
			reconcileRes.Health.Healthy,
			reconcileRes.Health.MissingInConvexCount,
			reconcileRes.Health.NotOnChainCount,
		)
	}

	fmt.Printf("Convex sync complete. documents=%d edges=%d\n", totalDocs, totalEdges)

	if lastHealth != nil && !lastHealth.Healthy {
		return fmt.Errorf("catalog sync unhealthy: %d missing in Convex, %d not on chain",
			lastHealth.MissingInConvexCount, lastHealth.NotOnChainCount)
	}
	return nil
}

func loadAllManifestSealedIDs(repoRoot string) ([]string, error) {
	dir := filepath.Join(repoRoot, "tasks", "arxiv", "manifests")
	matches, err := filepath.Glob(filepath.Join(dir, "*.json"))
	if err != nil {
		return nil, err
	}
	seen := map[string]bool{}
	var ids []string
	for _, path := range matches {
		m, err := LoadManifest(path)
		if err != nil {
			return nil, err
		}
		for _, e := range m.Entries {
			if !strings.EqualFold(strings.TrimSpace(e.Status), "uploaded") {
				continue
			}
			if strings.TrimSpace(e.TxID) == "" {
				continue
			}
			if seen[e.ID] {
				continue
			}
			seen[e.ID] = true
			ids = append(ids, e.ID)
		}
	}
	return ids, nil
}

func loadUploadedManifestEntries(repoRoot, manifestName string) ([]ArxivEntry, error) {
	dir := filepath.Join(repoRoot, "tasks", "arxiv", "manifests")
	var files []string
	if manifestName != "" && manifestName != "all" {
		files = []string{filepath.Join(dir, manifestName+".json")}
	} else {
		matches, err := filepath.Glob(filepath.Join(dir, "*.json"))
		if err != nil {
			return nil, err
		}
		files = matches
	}

	var out []ArxivEntry
	seen := map[string]bool{}
	for _, path := range files {
		m, err := LoadManifest(path)
		if err != nil {
			return nil, err
		}
		for _, e := range m.Entries {
			if !strings.EqualFold(strings.TrimSpace(e.Status), "uploaded") {
				continue
			}
			if strings.TrimSpace(e.TxID) == "" {
				continue
			}
			if seen[e.ID] {
				continue
			}
			seen[e.ID] = true
			out = append(out, e)
		}
	}
	return out, nil
}