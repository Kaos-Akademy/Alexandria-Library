'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import PaperCard from '@/components/papers/PaperCard'
import {
  ALEXANDRIA_V3_1_ADDRESS,
} from '@/lib/alexandriaV3_1'
import {
  PAPERS_PAGE_SIZE,
  collectPaperIds,
  fetchPaperCards,
  initCatalogState,
  type PaperCardData,
  type PapersCatalogState,
} from '@/flow/paperActions'

const CATEGORY_CHIPS = ['All', 'cs.AI', 'cs.CE', 'q-fin', 'astro-ph', 'math'] as const

function PaperCardSkeleton() {
  return (
    <div className="animate-pulse rounded-lg border border-[#e2e1dc] bg-white p-6">
      <div className="space-y-3">
        <div className="flex justify-between">
          <div className="h-3.5 w-24 rounded bg-[#e8e6de]" />
          <div className="h-5 w-14 rounded bg-[#f0eee8]" />
        </div>
        <div className="h-6 w-4/5 rounded bg-[#e8e6de]" />
        <div className="h-3.5 w-3/5 rounded bg-[#f0eee8]" />
        <div className="space-y-2">
          <div className="h-3.5 w-full rounded bg-[#f0eee8]" />
          <div className="h-3.5 w-5/6 rounded bg-[#f0eee8]" />
        </div>
      </div>
    </div>
  )
}

export default function PapersCatalog() {
  const [category, setCategory] = useState<string>('All')
  const [search, setSearch] = useState('')
  const [papers, setPapers] = useState<PaperCardData[]>([])
  const [cursor, setCursor] = useState<PapersCatalogState | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadInitial = useCallback(async (chip: string) => {
    setLoading(true)
    setError(null)
    setPapers([])
    setCursor(null)
    try {
      const state = await initCatalogState(chip === 'All' ? null : chip)
      const { ids, next } = await collectPaperIds(state, PAPERS_PAGE_SIZE)
      const cards = await fetchPaperCards(ids)
      setPapers(cards)
      setCursor(next)
    } catch (e) {
      console.error(e)
      setError(e instanceof Error ? e.message : 'Failed to load papers')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadInitial(category)
  }, [category, loadInitial])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return papers
    return papers.filter((p) => {
      const hay = [
        p.title,
        p.id,
        p.summary,
        ...p.authors,
        ...p.keywords,
      ]
        .join(' ')
        .toLowerCase()
      return hay.includes(q)
    })
  }, [papers, search])

  const loadMore = async () => {
    if (!cursor || loadingMore) return
    setLoadingMore(true)
    try {
      const { ids, next } = await collectPaperIds(cursor, PAPERS_PAGE_SIZE)
      const cards = await fetchPaperCards(ids)
      setPapers((prev) => {
        const seen = new Set(prev.map((p) => p.id))
        return [...prev, ...cards.filter((c) => !seen.has(c.id))]
      })
      setCursor(next)
    } catch (e) {
      console.error(e)
      setError(e instanceof Error ? e.message : 'Failed to load more')
    } finally {
      setLoadingMore(false)
    }
  }

  const countLabel =
    search.trim() && filtered.length !== papers.length
      ? `${filtered.length} of ${papers.length} papers`
      : `${papers.length} papers`

  return (
    <div className="min-h-screen bg-[#f8f7f3]">
      <section className="w-full border-b border-[#e5e4dc] bg-[#f8f7f3]">
        <div className="mx-auto max-w-[1280px] px-4 pt-10 pb-8 md:px-6 lg:px-8 lg:pt-12">
          <p className="mb-3 font-['Space_Mono'] text-[12px] font-bold uppercase tracking-[0.14em] text-[#1e7e48]">
            ON-CHAIN · ALEXANDRIAV2 · {ALEXANDRIA_V3_1_ADDRESS}
          </p>
          <h1 className="mb-3 font-['Playfair_Display'] text-[32px] font-bold leading-[1.15] tracking-tight text-[#111118] md:text-[44px]">
            Scientific papers
          </h1>
          <p className="max-w-2xl text-pretty text-[17px] leading-[1.5] text-[#52525b]">
            Permanent arXiv corpus. Free to read. Citations verified on Flow.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-[1280px] px-4 pt-6 pb-5 md:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex flex-1 flex-col gap-3 md:flex-row md:items-center">
            <div className="flex w-full items-center gap-2 rounded border border-[#e2e1dc] bg-white px-3 py-2 transition-colors focus-within:border-[#2ecc71] md:w-[340px]">
              <Search className="h-[18px] w-[18px] shrink-0 text-[#71717a]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, author, or arXiv id..."
                className="w-full bg-transparent font-sans text-[14px] text-[#111118] outline-none placeholder:text-[#71717a]"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 overflow-x-auto">
              {CATEGORY_CHIPS.map((chip) => {
                const active = category === chip
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setCategory(chip)}
                    className={`min-h-[36px] rounded px-3 py-1.5 font-['Space_Mono'] text-[12px] transition-colors ${
                      active
                        ? 'border border-[#2ecc71] bg-[#2ecc71] font-bold text-[#003919]'
                        : 'border border-[#e2e1dc] bg-white text-[#3f3f46] hover:border-[#2ecc71] hover:text-[#111118]'
                    }`}
                  >
                    {chip}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="whitespace-nowrap font-['Space_Mono'] text-[13px] tabular-nums text-[#52525b]">
            {loading ? 'Loading…' : countLabel}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1280px] px-4 pb-16 md:px-6 lg:px-8">
        {error && !loading && (
          <div className="rounded-lg border border-[#e2e1dc] bg-white px-6 py-14 text-center">
            <p className="font-['Space_Mono'] text-[12px] font-bold uppercase tracking-[0.12em] text-[#52525b]">
              UNABLE TO REACH FLOW MAINNET
            </p>
            <p className="mt-3 text-[15px] leading-[1.6] text-[#52525b]">
              Could not query{' '}
              <span className="font-['Space_Mono'] text-[13px] text-[#111118]">
                {ALEXANDRIA_V3_1_ADDRESS}
              </span>
              .
            </p>
            <button
              type="button"
              onClick={() => loadInitial(category)}
              className="mt-4 rounded border border-[#d4d4d8] bg-white px-5 py-2.5 text-[13px] font-semibold text-[#111118] transition-colors hover:border-[#2ecc71] hover:text-[#1e7e48]"
            >
              Try again
            </button>
          </div>
        )}

        {loading && !error && (
          <div className="grid grid-cols-1 items-stretch gap-5 md:grid-cols-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <PaperCardSkeleton key={i} />
            ))}
          </div>
        )}

        {!loading && !error && filtered.length === 0 && (
          <div className="rounded-lg border border-[#e2e1dc] bg-white px-6 py-14 text-center">
            <h2 className="font-['Playfair_Display'] text-[28px] font-bold leading-[1.25] text-[#111118]">
              No papers match
            </h2>
            <p className="mt-3 text-[15px] leading-[1.6] text-[#52525b]">
              Try arXiv id{' '}
              <span className="font-['Space_Mono'] text-[13px] text-[#111118]">1706.03762</span> or
              select a category chip above.
            </p>
            {search.trim() && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="mt-4 text-[14px] font-semibold text-[#1e7e48] underline underline-offset-4 hover:text-[#111118]"
              >
                Clear search
              </button>
            )}
          </div>
        )}

        {!loading && !error && filtered.length > 0 && (
          <>
            <div className="grid grid-cols-1 items-stretch gap-5 md:grid-cols-2">
              {filtered.map((paper) => (
                <PaperCard key={paper.id} paper={paper} />
              ))}
            </div>
            {cursor && !search.trim() && (
              <div className="mt-10 flex justify-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={loadMore}
                  className="min-h-[44px] rounded border border-[#d4d4d8] bg-white px-6 py-2.5 text-[13px] font-semibold text-[#111118] transition-colors hover:border-[#2ecc71] hover:text-[#1e7e48] disabled:opacity-60"
                >
                  {loadingMore ? 'Loading…' : 'Load more'}
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  )
}