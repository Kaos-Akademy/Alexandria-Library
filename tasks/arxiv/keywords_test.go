package arxiv

import (
	"slices"
	"testing"
)

func TestKeywordsForCategory_qFinTR(t *testing.T) {
	got := keywordsForCategory("q-fin.TR")
	want := []string{"q-fin.TR", "q-fin", "strategy-source", "trading"}
	if !slices.Equal(got, want) {
		t.Fatalf("keywordsForCategory(q-fin.TR) = %v, want %v", got, want)
	}
}

func TestKeywordsForCategory_qFinOther(t *testing.T) {
	got := keywordsForCategory("q-fin.PM")
	want := []string{"q-fin.PM", "q-fin", "strategy-source", "portfolio"}
	if !slices.Equal(got, want) {
		t.Fatalf("keywordsForCategory(q-fin.PM) = %v, want %v", got, want)
	}
}

func TestKeywordsForCategory_csUnchanged(t *testing.T) {
	got := keywordsForCategory("cs.CL")
	if got[0] != "cs.CL" {
		t.Fatalf("expected raw category first, got %v", got)
	}
	for _, kw := range []string{"strategy-source", "q-fin"} {
		if slices.Contains(got, kw) {
			t.Fatalf("cs.CL should not include %q: %v", kw, got)
		}
	}
}