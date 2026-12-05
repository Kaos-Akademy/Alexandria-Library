package arxiv

import (
	"fmt"
	"strings"
)

// PruneStrategySources marks ready entries that are not strategy-agent material as skipped.
// Uploaded entries are never changed.
func PruneStrategySources(manifestPath string) (int, error) {
	m, err := LoadManifest(manifestPath)
	if err != nil {
		return 0, err
	}
	n := 0
	for i := range m.Entries {
		e := &m.Entries[i]
		if !strings.EqualFold(strings.TrimSpace(e.Status), "ready") {
			continue
		}
		if strategyPaperRelevant(*e) {
			continue
		}
		e.Status = "skipped"
		e.Error = "pruned: not a concrete trading/portfolio strategy source"
		n++
	}
	if n == 0 {
		return 0, nil
	}
	return n, SaveManifest(manifestPath, m)
}

func strategyPaperRelevant(e ArxivEntry) bool {
	cat := strings.TrimSpace(e.ArxivCategory)
	hasQFin := strings.HasPrefix(cat, "q-fin")
	for _, k := range e.Keywords {
		if k == "q-fin" || strings.HasPrefix(k, "q-fin.") {
			hasQFin = true
			break
		}
	}
	if !hasQFin {
		return false
	}

	combined := strings.ToLower(e.Title + " " + e.Abstract)

	policyOnly := []string{
		"public randomness",
		"graded kilobyte",
		"commodity market for ai inference",
		"cftc section 16.03",
		"disclosure record can identify",
	}
	for _, p := range policyOnly {
		if strings.Contains(combined, p) {
			return false
		}
	}

	signals := []string{
		"portfolio", "trading", "trade", "return", "sharpe", "backtest",
		"allocation", "forecast", "market", "stock", "volatility", "option",
		"execution", "liquidity", "alpha", "signal", "regime", "risk", "hedge",
		"etf", "crypto", "futures", "order", "invest", "specul", "momentum",
		"factor", "pairs", "spread", "microstructure", "rebalance",
	}
	for _, s := range signals {
		if strings.Contains(combined, s) {
			return true
		}
	}
	return false
}

// CountUploadedPapers returns uploaded entries with a non-empty tx_id.
func (m *ArxivManifest) CountUploadedPapers() int {
	n := 0
	for _, e := range m.Entries {
		if strings.EqualFold(e.Status, "uploaded") && strings.TrimSpace(e.TxID) != "" {
			n++
		}
	}
	return n
}

// StrategyUploadGap returns how many more successful paper uploads are needed to reach target.
func (m *ArxivManifest) StrategyUploadGap(target int) int {
	if target <= 0 {
		target = 100
	}
	gap := target - m.CountUploadedPapers()
	if gap < 0 {
		return 0
	}
	return gap
}

func PrintStrategyGap(manifestPath string, target int) error {
	m, err := LoadManifest(manifestPath)
	if err != nil {
		return err
	}
	fmt.Printf("Uploaded papers with tx_id: %d / %d (ready=%d pending=%d skipped=%d)\n",
		m.CountUploadedPapers(), target,
		m.CountByStatus()["ready"],
		m.CountByStatus()["pending"],
		m.CountByStatus()["skipped"],
	)
	return nil
}