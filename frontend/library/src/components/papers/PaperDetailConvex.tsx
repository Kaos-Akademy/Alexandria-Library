'use client'

import Link from 'next/link'
import { useQuery } from 'convex/react'
import { useEffect } from 'react'
import { ExternalLink } from 'lucide-react'
import PaperSectionReader from '@/components/papers/PaperSectionReader'
import { CONVEX_CATALOG_LOAD_TIMEOUT_MS } from '@/lib/convexCatalog'
import { ALEXANDRIA_V3_1_ADDRESS } from '@/lib/alexandriaV3_1'
import { flowscanTxUrl, shortTxId } from '@/lib/flowscan'
import { api } from '../../../convex/_generated/api'

function categoryLabel(contentType: string, keywords: string[]): string | null {
  if (contentType.toLowerCase() === 'book') return 'Book'
  return keywords.find((k) => /^(cs\.|q-fin|astro-ph|math)/i.test(k)) ?? null
}

export default function PaperDetailConvex({
  paperId,
  onFallback,
}: {
  paperId: string
  onFallback: () => void
}) {
  const doc = useQuery(api.papers.getDocument, { docId: paperId })

  const loading = doc === undefined

  useEffect(() => {
    if (!loading) return
    const t = setTimeout(() => onFallback(), CONVEX_CATALOG_LOAD_TIMEOUT_MS)
    return () => clearTimeout(t)
  }, [loading, onFallback])

  if (doc === undefined) {
    return (
      <div className="min-h-screen bg-[#f8f7f3] px-4 py-16 text-center text-[#52525b]">
        Loading verified document…
      </div>
    )
  }

  if (!doc) {
    return (
      <div className="min-h-screen bg-[#f8f7f3] px-4 py-16">
        <div className="mx-auto max-w-lg rounded-lg border border-[#e2e1dc] bg-white px-6 py-14 text-center">
          <p className="font-['Space_Mono'] text-[12px] font-bold uppercase text-[#52525b]">
            Not in verified index
          </p>
          <p className="mt-3 text-[15px] text-[#52525b]">
            This id is not in the Convex catalog with a sealed transaction. Run sync after upload.
          </p>
          <Link href="/papers" className="mt-4 inline-block text-[#1e7e48] underline">
            Back to papers
          </Link>
        </div>
      </div>
    )
  }

  const cat = categoryLabel(doc.contentType, doc.keywords)
  const docTxUrl = flowscanTxUrl(doc.txId)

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
          <span className="font-bold text-[#111118]">{doc.docId}</span>
        </nav>
      </div>

      <section className="mx-auto max-w-[1280px] border-b border-[#e5e4dc] px-4 pt-6 pb-10 md:px-6 lg:px-8">
        <div className="max-w-[680px]">
          <p className="mb-3 font-['Space_Mono'] text-[12px] font-bold tracking-wide text-[#1e7e48]">
            {doc.contentType === 'book' ? 'Book' : `arXiv ${doc.docId}`}
            {doc.year != null ? ` · ${doc.year}` : ''}
            {cat ? ` · ${cat}` : ''} · Sealed on Flow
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
          <CiteCountsLine cites={doc.citesCount} citedBy={doc.citedByCount} />
          <KeywordChips keywords={doc.keywords} />

          <div className="mt-6 rounded-lg border border-[#e2e1dc] bg-white p-4">
            <p className="mb-2 font-['Space_Mono'] text-[11px] font-bold uppercase tracking-[0.12em] text-[#52525b]">
              Provenance
            </p>
            <a
              href={docTxUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 font-['Space_Mono'] text-[13px] font-bold text-[#1e7e48] hover:text-[#111118]"
            >
              Sealed transaction {shortTxId(doc.txId, 12, 10)}
              <ExternalLink className="h-4 w-4" />
            </a>
            <p className="mt-2 font-['Space_Mono'] text-[11px] text-[#71717a]">
              Contract account {ALEXANDRIA_V3_1_ADDRESS}
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1280px] px-4 py-10 md:px-6 lg:px-8">
        <CitationEdgeList label="Cites" edges={doc.cites} direction="outgoing" />
        <CitationEdgeList
          label="Cited by"
          edges={doc.citedBy}
          direction="incoming"
          className="mt-10"
        />
      </section>

      <section className="mx-auto max-w-[1280px] border-t border-[#e5e4dc] px-4 py-10 md:px-6 lg:px-8">
        <p className="mb-4 font-['Space_Mono'] text-[12px] font-bold uppercase tracking-[0.12em] text-[#52525b]">
          On-chain sections (Flow)
        </p>
        <PaperSectionReader paperId={paperId} />
      </section>
    </div>
  )
}

function CiteCountsLine({ cites, citedBy }: { cites: number; citedBy: number }) {
  return (
    <p className="mb-4 font-['Space_Mono'] text-[13px] tabular-nums text-[#52525b]">
      Cites {cites} · Cited by {citedBy}
    </p>
  )
}

function KeywordChips({ keywords }: { keywords: string[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {keywords.slice(0, 10).map((kw) => (
        <span
          key={kw}
          className="rounded border border-[#e2e1dc] bg-white px-2.5 py-1 text-[12px] text-[#52525b]"
        >
          {kw}
        </span>
      ))}
    </div>
  )
}

function CitationEdgeList({
  label,
  edges,
  direction,
  className = '',
}: {
  label: string
  edges: Array<{ peerId: string; txId: string; peerInCatalog: boolean }>
  direction: 'outgoing' | 'incoming'
  className?: string
}) {
  return (
    <div className={className}>
      <h2 className="mb-4 font-['Playfair_Display'] text-[24px] font-bold text-[#111118]">
        {label}{' '}
        <span className="font-['Space_Mono'] text-[14px] font-normal text-[#52525b]">
          ({edges.length})
        </span>
      </h2>
      {edges.length === 0 ? (
        <p className="text-[14px] text-[#52525b]">No verified edges in the index.</p>
      ) : (
        <ul className="divide-y divide-[#f0efe9] rounded-lg border border-[#e2e1dc] bg-white">
          {edges.map((edge) => (
            <li
              key={edge.txId}
              className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="font-['Space_Mono'] text-[13px] text-[#111118]">
                {direction === 'outgoing' ? '→' : '←'}{' '}
                {edge.peerInCatalog ? (
                  <Link
                    href={`/papers/${encodeURIComponent(edge.peerId)}`}
                    className="font-bold text-[#1e7e48] hover:text-[#111118]"
                  >
                    {edge.peerId}
                  </Link>
                ) : (
                  <span>{edge.peerId}</span>
                )}
              </div>
              <a
                href={flowscanTxUrl(edge.txId)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-['Space_Mono'] text-[11px] font-bold text-[#1e7e48] hover:text-[#111118]"
              >
                add_citation · {shortTxId(edge.txId)}
                <ExternalLink className="h-3 w-3" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}