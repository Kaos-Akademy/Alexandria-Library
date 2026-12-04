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
	signer       := fs.String("signer", "mainnet-Alexandria-II", "flow.json account alias")
	network      := fs.String("network", "mainnet", "Flow network")
	contract     := fs.String("contract", "AlexandriaV3_1", "transaction namespace (AlexandriaV2, AlexandriaV3, or AlexandriaV3_1)")
	repoRootFlag := fs.String("repo-root", "", "absolute path to repo root (defaults to cwd)")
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

	switch cmd {
	case "fetch":
		fmt.Printf("Fetching manifest: %s\n\n", manifestPath)
		if err := arxiv.FetchAll(manifestPath); err != nil {
			fmt.Fprintf(os.Stderr, "fetch error: %v\n", err)
			os.Exit(1)
		}

	case "upload":
		fmt.Printf("Uploading manifest: %s\n", manifestPath)
		fmt.Printf("Network: %s  Signer: %s\n\n", *network, *signer)
		if err := arxiv.UploadAll(manifestPath, repoRoot, *network, *signer, *contract); err != nil {
			fmt.Fprintf(os.Stderr, "upload error: %v\n", err)
			os.Exit(1)
		}

	case "reset":
		n, err := arxiv.ResetFailed(manifestPath)
		if err != nil {
			fmt.Fprintf(os.Stderr, "reset error: %v\n", err)
			os.Exit(1)
		}
		fmt.Printf("Reset %d failed entries to ready in %s\n", n, manifestPath)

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
  fetch   Fetch metadata from arXiv + Semantic Scholar for all pending papers
  upload  Send add_paper transactions to mainnet for all ready papers
  reset   Set status failed -> ready for every failed manifest entry
  status  Print current status of every entry in the manifest

Flags (all optional):
  --manifest    manifest name under tasks/arxiv/manifests/ (default: first_batch)
  --signer      flow.json account alias                   (default: mainnet-Alexandria-II)
  --network     Flow network                              (default: mainnet)
  --repo-root   absolute path to repo root                (default: cwd)

Examples:
  go run tasks/arxiv/main.go fetch
  go run tasks/arxiv/cmd/main.go upload --signer mainnet-Alexandria-II
  go run tasks/arxiv/main.go status`)
}
