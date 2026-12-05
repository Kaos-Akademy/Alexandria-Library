package arxiv

import "testing"

func TestStrategyBookSubjectOK_acceptsFinance(t *testing.T) {
	if !strategyBookSubjectOK([]string{"Finance -- Great Britain", "Stock exchanges"}) {
		t.Fatal("expected finance/stock subject to pass")
	}
}

func TestStrategyBookSubjectOK_rejectsHomeEconomics(t *testing.T) {
	if strategyBookSubjectOK([]string{"Home economics -- Fiction"}) {
		t.Fatal("expected home economics to be rejected")
	}
	if strategyBookSubjectOK([]string{"Cookery", "Investments"}) {
		t.Fatal("expected cookery to be rejected even with investment keyword")
	}
}

func TestMatchedTopicKeyword(t *testing.T) {
	got := matchedTopicKeyword(
		[]string{"Speculation -- Fiction", "Stock exchange"},
		StrategyBookTopics,
	)
	if got != "speculation" && got != "stock-exchange" {
		t.Fatalf("unexpected topic keyword %q", got)
	}
}