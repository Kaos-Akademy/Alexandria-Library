// tasks/arxiv/main.go — arXiv paper ingestion pipeline for the Alexandria Library.
//
// Usage (run from the repo root):
//
//	# Step 1: fetch metadata + citations from arXiv and Semantic Scholar
//	go run tasks/arxiv/cmd/main.go fetch --manifest first_batch
//
//	# Step 2: upload all "ready" papers to mainnet
//	go run tasks/arxiv/cmd/main.go upload --manifest first_batch
//
//	# Optional flags
//	  --manifest   manifest name under tasks/arxiv/manifests/ (default: first_batch)
//	  --signer     flow.json account alias              (default: mainnet-Alexandria-II)
//	  --network    Flow network                         (default: mainnet)
//	  --repo-root  absolute path to repo root           (default: current directory)
//
// The pipeline is idempotent:
//   - fetch skips entries that are not "pending"
//   - upload skips entries that are not "ready"
//   - progress is saved after each entry; interrupted runs can be resumed as-is

package main

import (
	"flag"
	"fmt"
	"os"
	"path/filepath"

	arxiv "alexandria/overflow/tasks/arxiv"
)

func main() {
	if len(os.Args) < 2 {
		printUsage()
		os.Exit(1)
	}
	cmd := os.Args[1]

	fs := flag.NewFlagSet(cmd, flag.ExitOnError)
	manifestName := fs.String("manifest", "first_batch", "manifest filename (without .json)")
	signer       := fs.String("signer", "mainnet-Alexandria-II", "flow.json account alias (0x544cb99cda05301a)")
	network      := fs.String("network", "mainnet", "Flow network")
	contract     := fs.String("contract", "AlexandriaV2", "Cadence contract on mainnet II (AlexandriaV2; not legacy Alexandria V1)")
	repoRootFlag := fs.String("repo-root", "", "absolute path to repo root (defaults to cwd)")
	limit        := fs.Int("limit", 0, "max entries to seed (papers default 15, books default 8)")
	maxCitations := fs.Int("max-citations", arxiv.DefaultMaxCitations, "max citation edges per paper on fetch")
	arxivID      := fs.String("arxiv-id", "", "only process this arXiv id (fetch/upload)")
	_ = fs.Parse(os.Args[2:])

	// Resolve repo root
	repoRoot := *repoRootFlag
	if repoRoot == "" {
		cwd, err := os.Getwd()
		if err != nil {
			fmt.Fprintf(os.Stderr, "error: getwd: %v\n", err)
			os.Exit(1)
		}
		repoRoot = cwd
	}
	// Verify we're in the right directory by checking for flow.json
	if _, err := os.Stat(filepath.Join(repoRoot, "flow.json")); err != nil {
		fmt.Fprintf(os.Stderr, "error: flow.json not found in %q — run from the repo root or pass --repo-root\n", repoRoot)
		os.Exit(1)
	}

	manifestPath := arxiv.ManifestPath(repoRoot, *manifestName)
	syncAllManifests := *manifestName == "all"

	switch cmd {
	case "seed":
		seedLimit := *limit
		if seedLimit <= 0 {
			seedLimit = 15
		}
		fmt.Printf("Seeding papers into %s (limit %d)\n\n", manifestPath, seedLimit)
		if _, err := arxiv.SeedStrategySources(manifestPath, seedLimit, nil); err != nil {
			fmt.Fprintf(os.Stderr, "seed error: %v\n", err)
			os.Exit(1)
		}

	case "seed-books":
		bookLimit := *limit
		if bookLimit <= 0 {
			bookLimit = 8
		}
		fmt.Printf("Seeding strategy books into %s (limit %d)\n\n", manifestPath, bookLimit)
		if _, err := arxiv.SeedStrategyBooks(manifestPath, bookLimit, nil); err != nil {
			fmt.Fprintf(os.Stderr, "seed-books error: %v\n", err)
			os.Exit(1)
		}

	case "fetch":
		fmt.Printf("Fetching manifest: %s\n\n", manifestPath)
		if err := arxiv.FetchAll(manifestPath, *maxCitations, *arxivID); err != nil {
			fmt.Fprintf(os.Stderr, "fetch error: %v\n", err)
			os.Exit(1)
		}

	case "sync-convex":
		name := *manifestName
		if syncAllManifests {
			name = ""
		}
		if err := arxiv.SyncConvexRepo(repoRoot, name); err != nil {
			fmt.Fprintf(os.Stderr, "sync-convex error: %v\n", err)
			os.Exit(1)
		}

	case "upload":
		arxiv.EnsureConvexSyncEnv(repoRoot)
		arxiv.WarnIfConvexSyncDisabled()
		fmt.Printf("Uploading manifest: %s\n", manifestPath)
		fmt.Printf("Network: %s  Signer: %s\n\n", *network, *signer)
		if err := arxiv.UploadAll(manifestPath, repoRoot, *network, *signer, *contract, *arxivID); err != nil {
			fmt.Fprintf(os.Stderr, "upload error: %v\n", err)
			os.Exit(1)
		}

	case "upload-books":
		arxiv.EnsureConvexSyncEnv(repoRoot)
		arxiv.WarnIfConvexSyncDisabled()
		fmt.Printf("Uploading books manifest: %s\n", manifestPath)
		fmt.Printf("Network: %s  Signer: %s\n\n", *network, *signer)
		if err := arxiv.UploadBooksAll(manifestPath, repoRoot, *network, *signer, *contract); err != nil {
			fmt.Fprintf(os.Stderr, "upload-books error: %v\n", err)
			os.Exit(1)
		}

	case "reset":
		n, err := arxiv.ResetFailed(manifestPath)
		if err != nil {
			fmt.Fprintf(os.Stderr, "reset error: %v\n", err)
			os.Exit(1)
		}
		fmt.Printf("Reset %d failed entries to ready in %s\n", n, manifestPath)

	case "reset-fetch":
		n, err := arxiv.ResetFetchFailures(manifestPath)
		if err != nil {
			fmt.Fprintf(os.Stderr, "reset-fetch error: %v\n", err)
			os.Exit(1)
		}
		fmt.Printf("Reset %d fetch-failed entries to pending in %s\n", n, manifestPath)

	case "prune":
		n, err := arxiv.PruneStrategySources(manifestPath)
		if err != nil {
			fmt.Fprintf(os.Stderr, "prune error: %v\n", err)
			os.Exit(1)
		}
		fmt.Printf("Pruned %d ready entries to skipped in %s\n", n, manifestPath)
		_ = arxiv.PrintStrategyGap(manifestPath, 100)

	case "gap":
		target := 100
		if *limit > 0 {
			target = *limit
		}
		if err := arxiv.PrintStrategyGap(manifestPath, target); err != nil {
			fmt.Fprintf(os.Stderr, "gap error: %v\n", err)
			os.Exit(1)
		}

	case "status":
		m, err := arxiv.LoadManifest(manifestPath)
		if err != nil {
			fmt.Fprintf(os.Stderr, "error: %v\n", err)
			os.Exit(1)
		}
		counts := m.CountByStatus()
		fmt.Printf("Manifest: %s (%d entries)\n", manifestPath, len(m.Entries))
		for _, status := range []string{"pending", "ready", "uploaded", "failed"} {
			if n := counts[status]; n > 0 {
				fmt.Printf("  %-10s %d\n", status, n)
			}
		}
		fmt.Println()
		for _, e := range m.Entries {
			fmt.Printf("  [%-8s] %s — %s\n", e.Status, e.ID, e.Title)
		}

	default:
		fmt.Fprintf(os.Stderr, "unknown command %q\n\n", cmd)
		printUsage()
		os.Exit(1)
	}
}

func printUsage() {
	fmt.Println(`arXiv ingestion pipeline for the Alexandria Library

Commands:
  seed          Query arXiv q-fin categories and append pending ids to a manifest
  seed-books    Query Gutendex for strategy-relevant books (status=ready)
  fetch         Fetch metadata from arXiv + Semantic Scholar for all pending papers
  upload        Send add_paper transactions for all ready papers
  upload-books  Send add_document transactions for all ready books
  sync-convex   POST uploaded manifest rows (tx_id) to Convex; use --manifest all for every manifest
  reset         Set status failed -> ready for every failed manifest entry
  status        Print current status of every entry in the manifest

Flags (all optional):
  --manifest       manifest name under tasks/arxiv/manifests/ (default: first_batch)
  --signer         flow.json account alias                   (default: mainnet-Alexandria-II)
  --network        Flow network                              (default: mainnet)
  --contract       Cadence contract on mainnet II            (default: AlexandriaV2)
  --limit          seed / seed-books cap                     (default: 15 papers / 8 books)
  --max-citations  citation cap per paper on fetch           (default: 100)
  --repo-root      absolute path to repo root                (default: cwd)

Examples:
  go run tasks/arxiv/cmd/main.go seed --manifest strategy_sources --limit 15
  go run tasks/arxiv/cmd/main.go fetch --manifest strategy_sources --max-citations 20
  go run tasks/arxiv/cmd/main.go upload --manifest strategy_sources
  go run tasks/arxiv/cmd/main.go seed-books --manifest strategy_books --limit 8
  go run tasks/arxiv/cmd/main.go upload-books --manifest strategy_books
  go run tasks/arxiv/cmd/main.go sync-convex --manifest all
  go run tasks/arxiv/cmd/main.go status`)
}
