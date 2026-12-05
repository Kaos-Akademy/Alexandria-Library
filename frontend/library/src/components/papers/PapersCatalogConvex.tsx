'use client'

import { useQuery } from 'convex/react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import PaperCard from '@/components/papers/PaperCard'
import {
  CONVEX_CATALOG_LOAD_TIMEOUT_MS,
  PAPERS_CATEGORY_CHIPS,
} from '@/lib/convexCatalog'
import { ALEXANDRIA_V3_1_ADDRESS } from '@/lib/alexandriaV3_1'
import { api } from '../../../convex/_generated/api'

const PAGE_SIZE = 12
const SEARCH_DEBOUNCE_MS = 300

type CatalogItem = {
  docId: string
  title: string
  authors: string[]
  contentType: string
  summary: string
  year: number | null
  keywords: string[]
  txId: string
  citesCount: number
  citedByCount: number
}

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

export default function PapersCatalogConvex({ onFallback }: { onFallback: () => void }) {
  const [category, setCategory] = useState<string>('All')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [offset, setOffset] = useState(0)
  const [items, setItems] = useState<CatalogItem[]>([])

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [searchInput])

  useEffect(() => {
    setOffset(0)
    setItems([])
  }, [category, search])

  const listArgs = useMemo(
    () => ({
      chip: category,
      search: search || undefined,
      offset,
      limit: PAGE_SIZE,
    }),
    [category, search, offset]
  )

  const page = useQuery(api.papers.listCatalog, listArgs)

  const totalCount = useQuery(api.papers.catalogCount, {
    chip: category,
    search: search || undefined,
  })

  const syncStatus = useQuery(api.papers.catalogSyncStatus)
  const [syncBannerDismissed, setSyncBannerDismissed] = useState(false)

  useEffect(() => {
    if (!page?.items) return
    if (offset === 0) {
      setItems(page.items)
    } else {
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.docId))
        const merged = [...prev]
        for (const row of page.items) {
          if (!seen.has(row.docId)) merged.push(row)
        }
        return merged
      })
    }
  }, [page, offset])

  const loadMore = useCallback(() => {
    if (page?.hasMore) setOffset((o) => o + PAGE_SIZE)
  }, [page?.hasMore])

  const loading = page === undefined && offset === 0
  const loadingMore = page === undefined && offset > 0

  useEffect(() => {
    if (!loading) return
    const t = setTimeout(() => onFallback(), CONVEX_CATALOG_LOAD_TIMEOUT_MS)
    return () => clearTimeout(t)
  }, [loading, onFallback])

  const countLabel = useMemo(() => {
    const total = totalCount ?? page?.total ?? items.length
    if (search) {
      return `${total} match${total === 1 ? '' : 'es'} in corpus`
    }
    return `${total} sealed ${category === 'All' ? 'works' : 'matches'}`
  }, [totalCount, page?.total, items.length, search, category])

  return (
    <div className="min-h-screen bg-[#f8f7f3]">
      <section className="w-full border-b border-[#e5e4dc] bg-[#f8f7f3]">
        <div className="mx-auto max-w-[1280px] px-4 pt-10 pb-8 md:px-6 lg:px-8 lg:pt-12">
          <p className="mb-3 font-['Space_Mono'] text-[12px] font-bold uppercase tracking-[0.14em] text-[#1e7e48]">
            INDEXED · FLOW-VERIFIED · {ALEXANDRIA_V3_1_ADDRESS}
          </p>
          <h1 className="mb-3 font-['Playfair_Display'] text-[32px] font-bold leading-[1.15] tracking-tight text-[#111118] md:text-[44px]">
            Scientific papers
          </h1>
          <p className="max-w-2xl text-pretty text-[17px] leading-[1.5] text-[#52525b]">
            Corpus indexed for fast browse. Every listing links to the sealed Flow transaction that
            wrote it.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-[1280px] px-4 pt-6 pb-5 md:px-6 lg:px-8">
        {syncStatus &&
          !syncBannerDismissed &&
          (!syncStatus.healthy ||
            syncStatus.missingInConvex.length > 0 ||
            (syncStatus.manifestSealedCount > syncStatus.convexDocCount &&
              syncStatus.manifestSealedCount > 0)) && (
            <div
              className="mb-5 flex flex-col gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-[14px] text-amber-950 sm:flex-row sm:items-center sm:justify-between"
              role="status"
            >
              <p>
                Catalog index may be out of date
                {syncStatus.missingInConvex.length > 0
                  ? `: ${syncStatus.missingInConvex.length}${syncStatus.missingInConvexTruncated ? '+' : ''} sealed works missing from Convex.`
                  : syncStatus.manifestSealedCount > syncStatus.convexDocCount
                    ? `: manifest has ${syncStatus.manifestSealedCount} sealed rows but Convex lists ${syncStatus.convexDocCount}.`
                    : ': run sync after uploads.'}{' '}
                Use <code className="font-['Space_Mono'] text-[12px]">npm run sync:papers</code> from{' '}
                <code className="font-['Space_Mono'] text-[12px]">frontend/library</code>.
              </p>
              <button
                type="button"
                className="shrink-0 font-['Space_Mono'] text-[12px] font-bold text-amber-900 underline"
                onClick={() => setSyncBannerDismissed(true)}
              >
                Dismiss
              </button>
            </div>
          )}
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex flex-1 flex-col gap-3 md:flex-row md:items-center">
            <div className="flex w-full items-center gap-2 rounded border border-[#e2e1dc] bg-white px-3 py-2 transition-colors focus-within:border-[#2ecc71] md:w-[340px]">
              <Search className="h-[18px] w-[18px] shrink-0 text-[#71717a]" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search title, author, or arXiv id..."
                className="w-full bg-transparent font-sans text-[14px] text-[#111118] outline-none placeholder:text-[#71717a]"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 overflow-x-auto">
              {PAPERS_CATEGORY_CHIPS.map((chip) => {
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
        {loading && items.length === 0 ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <PaperCardSkeleton key={i} />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-lg border border-[#e2e1dc] bg-white px-6 py-14 text-center">
            <p className="font-['Space_Mono'] text-[12px] font-bold uppercase text-[#52525b]">
              No verified works in this view
            </p>
            <p className="mt-3 text-[15px] text-[#52525b]">
              Run the Convex sync after upload, or pick another category.
            </p>
          </div>
        ) : (
          <>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((paper) => (
                <PaperCard key={paper.docId} paper={paper} />
              ))}
            </div>
            {page?.hasMore && (
              <div className="mt-10 flex justify-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={loadMore}
                  className="min-h-[44px] rounded border border-[#2ecc71] bg-white px-6 py-2 font-['Space_Mono'] text-[13px] font-bold text-[#1e7e48] transition-colors hover:bg-[#e8f8ef] disabled:opacity-50"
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