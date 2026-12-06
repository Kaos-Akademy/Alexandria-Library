'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ExternalLink, ChevronUp } from 'lucide-react'
import CitationList from '@/components/papers/CitationList'
import CitationLineage from '@/components/papers/CitationLineage'
import PaperSectionReader from '@/components/papers/PaperSectionReader'
import {
  ALEXANDRIA_V3_1_ADDRESS,
  ALEXANDRIA_V3_1_FLOW_EXPLORER,
} from '@/lib/alexandriaV3_1'
import {
  fetchPaperCitationGraph,
  fetchPaperDetail,
  hydrateCitationNeighbors,
  type PaperDetailBundle,
} from '@/flow/paperActions'

function categoryFromKeywords(keywords: string[]): string | null {
  return keywords.find((k) => /^(cs\.|q-fin|astro-ph|math)/i.test(k)) ?? null
}

export default function PaperDetailFlow({ paperId }: { paperId: string }) {
  const [bundle, setBundle] = useState<PaperDetailBundle | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showAllCites, setShowAllCites] = useState(false)
  const [showAllCitedBy, setShowAllCitedBy] = useState(false)
  const [graphCollapsed, setGraphCollapsed] = useState(false)
  const [hopDepth, setHopDepth] = useState<1 | 2>(1)
  const [mobileTab, setMobileTab] = useState<'cites' | 'citedBy'>('cites')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    fetchPaperDetail(paperId)
      .then((b) => {
        if (!cancelled) {
          if (!b) setError('Paper not found on-chain')
          else setBundle(b)
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Failed to load paper')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [paperId])

  const onHopDepthChange = async (d: 1 | 2) => {
    setHopDepth(d)
    if (d === 2 && bundle) {
      const graph = await fetchPaperCitationGraph(paperId, 2)
      if (!graph) return
      const neighborIds = [...graph.cites, ...graph.citedBy]
      for (const level of graph.depth) {
        for (const nid of level) neighborIds.push(nid)
      }
      const extra = await hydrateCitationNeighbors(neighborIds)
      setBundle((prev) => {
        if (!prev) return prev
        const neighbors = new Map(prev.neighbors)
        extra.forEach((v, k) => neighbors.set(k, v))
        return { ...prev, graph, neighbors }
      })
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f8f7f3] px-4 py-16 text-center text-[#52525b]">
        Loading paper from the archive…
      </div>
    )
  }

  if (error || !bundle) {
    return (
      <div className="min-h-screen bg-[#f8f7f3] px-4 py-16">
        <div className="mx-auto max-w-lg rounded-lg border border-[#e2e1dc] bg-white px-6 py-14 text-center">
          <p className="font-['Space_Mono'] text-[12px] font-bold uppercase text-[#52525b]">
            {error ?? 'Not found'}
          </p>
          <Link href="/papers" className="mt-4 inline-block text-[#1e7e48] underline">
            Back to papers
          </Link>
        </div>
      </div>
    )
  }

  const { document: doc, graph, neighbors } = bundle
  const cat = categoryFromKeywords(doc.keywords)

  return (
    <div className="min-h-screen bg-[#f8f7f3]">
      <div className="mx-auto max-w-[1280px] px-4 pt-6 pb-2 md:px-6 lg:px-8">
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-2 font-['Space_Mono'] text-[12px] text-[#71717a]"
        >
          <Link href="/papers" className="text-[#1e7e48] hover:text-[#111118]">
            Papers
          </Link>
          <span>/</span>
          <span className="font-bold text-[#111118]">{doc.id}</span>
        </nav>
      </div>

      <section className="mx-auto max-w-[1280px] border-b border-[#e5e4dc] px-4 pt-6 pb-10 md:px-6 lg:px-8">
        <div className="max-w-[680px]">
          <p className="mb-3 font-['Space_Mono'] text-[12px] font-bold tracking-wide text-[#1e7e48]">
            {doc.contentType === 'book' ? 'Book' : `arXiv ${doc.id}`}
            {doc.year != null ? ` · ${doc.year}` : ''}
            {cat ? ` · ${cat}` : ''} · On-chain
          </p>
          <h1 className="mb-4 text-balance font-['Playfair_Display'] text-[30px] font-bold leading-[1.18] tracking-tight text-[#111118] md:text-[40px]">
            {doc.title}
          </h1>
          <p className="mb-6 text-[15px] leading-[1.55] text-[#52525b]">{doc.authors.join(', ')}</p>
          {doc.summary && (
            <p className="mb-6 text-pretty font-['Newsreader'] text-[18px] leading-[1.72] text-[#1f1f26]">
              {doc.summary}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <div className="flex flex-wrap gap-1.5">
              {doc.keywords.slice(0, 6).map((kw) => (
                <span
                  key={kw}
                  className="rounded border border-[#e2e1dc] bg-white px-2.5 py-1 text-[12px] text-[#52525b]"
                >
                  {kw}
                </span>
              ))}
            </div>
            <a
              href={ALEXANDRIA_V3_1_FLOW_EXPLORER}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-['Space_Mono'] text-[12px] text-[#1e7e48] hover:text-[#111118]"
            >
              View account
              <span className="text-[#52525b]">
                {ALEXANDRIA_V3_1_ADDRESS.slice(0, 6)}…{ALEXANDRIA_V3_1_ADDRESS.slice(-4)}
              </span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </section>

      {!graphCollapsed && (
        <section className="mx-auto max-w-[1280px] border-b border-[#e5e4dc] px-4 py-10 md:px-6 lg:px-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-['Playfair_Display'] text-[26px] font-bold text-[#111118]">
                Citation graph
              </h2>
              <span className="rounded border border-[#e2e1dc] bg-white px-2.5 py-1 font-['Space_Mono'] text-[12px] font-bold tabular-nums text-[#111118]">
                Cites {graph.cites.length}
              </span>
              <span className="rounded border border-[#2ecc71]/40 bg-[#e8f8ef] px-2.5 py-1 font-['Space_Mono'] text-[12px] font-bold tabular-nums text-[#1e7e48]">
                Cited by {graph.citedBy.length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setGraphCollapsed(true)}
              className="hidden items-center gap-1 font-['Space_Mono'] text-[12px] text-[#1e7e48] hover:text-[#111118] md:inline-flex"
            >
              Collapse
              <ChevronUp className="h-4 w-4" />
            </button>
          </div>

          <div className="mb-8 hidden md:grid md:grid-cols-2 md:items-start md:gap-6">
            <CitationList
              label="Cites"
              ids={graph.cites}
              neighbors={neighbors}
              showAll={showAllCites}
              onShowAll={() => setShowAllCites(true)}
            />
            <CitationList
              label="Cited by"
              ids={graph.citedBy}
              neighbors={neighbors}
              showAll={showAllCitedBy}
              onShowAll={() => setShowAllCitedBy(true)}
            />
          </div>

          <div className="mb-8 md:hidden">
            <div
              className="mb-4 grid grid-cols-2 rounded-lg border border-[#e2e1dc] bg-white p-1"
              role="tablist"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mobileTab === 'cites'}
                onClick={() => setMobileTab('cites')}
                className={`min-h-[44px] rounded font-['Space_Mono'] text-[12px] ${
                  mobileTab === 'cites'
                    ? 'bg-[#2ecc71] font-bold text-[#003919]'
                    : 'text-[#52525b]'
                }`}
              >
                Cites {graph.cites.length}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mobileTab === 'citedBy'}
                onClick={() => setMobileTab('citedBy')}
                className={`min-h-[44px] rounded font-['Space_Mono'] text-[12px] ${
                  mobileTab === 'citedBy'
                    ? 'bg-[#2ecc71] font-bold text-[#003919]'
                    : 'text-[#52525b]'
                }`}
              >
                Cited by {graph.citedBy.length}
              </button>
            </div>
            {mobileTab === 'cites' ? (
              <CitationList
                label="Cites"
                ids={graph.cites}
                neighbors={neighbors}
                showAll={showAllCites}
                onShowAll={() => setShowAllCites(true)}
              />
            ) : (
              <CitationList
                label="Cited by"
                ids={graph.citedBy}
                neighbors={neighbors}
                showAll={showAllCitedBy}
                onShowAll={() => setShowAllCitedBy(true)}
              />
            )}
          </div>

          <CitationLineage
            document={doc}
            graph={graph}
            neighbors={neighbors}
            hopDepth={hopDepth}
            onHopDepthChange={onHopDepthChange}
          />
        </section>
      )}

      <section className="mx-auto max-w-[1280px] border-t border-[#e5e4dc] px-4 py-10 md:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <p className="font-['Space_Mono'] text-[12px] font-bold uppercase tracking-[0.12em] text-[#52525b]">
            On-chain sections
          </p>
          {graphCollapsed && (
            <button
              type="button"
              onClick={() => setGraphCollapsed(false)}
              className="font-['Space_Mono'] text-[12px] text-[#1e7e48] hover:text-[#111118]"
            >
              Show citation graph
            </button>
          )}
        </div>
        <PaperSectionReader paperId={paperId} />
      </section>
    </div>
  )
}