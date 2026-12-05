import Link from 'next/link'
import { ArrowRight, ExternalLink } from 'lucide-react'
import type { PaperCardData } from '@/flow/paperActions'
import { flowscanTxUrl, shortTxId } from '@/lib/flowscan'

export type PaperCardModel = {
  docId: string
  title: string
  authors: string[]
  contentType: string
  summary: string
  year: number | null
  keywords: string[]
  citesCount: number
  citedByCount: number
  txId?: string
  categoryLabel?: string | null
}

export function paperCardFromFlowData(p: PaperCardData): PaperCardModel {
  return {
    docId: p.id,
    title: p.title,
    authors: p.authors,
    contentType: p.contentType,
    summary: p.summary,
    year: p.year,
    keywords: p.keywords,
    citesCount: p.citesCount,
    citedByCount: p.citedByCount,
    categoryLabel: p.categoryLabel,
  }
}

function categoryLabel(contentType: string, keywords: string[], preset?: string | null): string | null {
  if (preset) return preset
  if (contentType.toLowerCase() === 'book') return 'Book'
  return keywords.find((k) => /^(cs\.|q-fin|astro-ph|math)/i.test(k)) ?? null
}

export default function PaperCard({ paper }: { paper: PaperCardModel }) {
  const authorLine =
    paper.authors.length > 0
      ? `${paper.authors.slice(0, 4).join(', ')}${paper.authors.length > 4 ? ' et al.' : ''}${paper.year != null ? ` · ${paper.year}` : ''}`
      : paper.year != null
        ? String(paper.year)
        : ''

  const cat = categoryLabel(paper.contentType, paper.keywords, paper.categoryLabel)
  const txUrl = paper.txId ? flowscanTxUrl(paper.txId) : null

  return (
    <article className="flex h-full flex-col justify-between gap-4 rounded-lg border border-[#e2e1dc] bg-white p-6 transition-colors hover:border-[#2ecc71]">
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-['Space_Mono'] text-[12px] font-bold tracking-wide text-[#1e7e48]">
            {paper.docId}
          </span>
          {cat && (
            <span className="rounded border border-[#e5e4dc] bg-[#f8f7f3] px-2 py-0.5 font-['Space_Mono'] text-[11px] text-[#52525b]">
              {cat}
            </span>
          )}
        </div>
        <h2 className="font-['Playfair_Display'] text-[21px] font-bold leading-[1.3] text-balance text-[#111118]">
          <Link
            href={`/papers/${encodeURIComponent(paper.docId)}`}
            className="hover:text-[#1e7e48]"
          >
            {paper.title}
          </Link>
        </h2>
        {authorLine && <p className="text-[13px] text-[#52525b]">{authorLine}</p>}
        {paper.summary && (
          <p className="line-clamp-2 text-[14px] leading-[1.55] text-[#3f3f46]">{paper.summary}</p>
        )}
        {paper.keywords.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {paper.keywords.slice(0, 4).map((kw) => (
              <span
                key={kw}
                className="rounded border border-[#e5e4dc] bg-[#f8f7f3] px-2 py-0.5 text-[11px] text-[#52525b]"
              >
                {kw}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="space-y-3 border-t border-[#f0efe9] pt-3.5">
        <CiteCountsLine cites={paper.citesCount} citedBy={paper.citedByCount} />
        <div className="flex items-center justify-between gap-2">
          {txUrl ? (
            <a
              href={txUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[36px] flex-1 items-center gap-1.5 rounded border border-[#e2e1dc] bg-[#f8f7f3] px-2.5 py-1.5 font-['Space_Mono'] text-[11px] font-bold text-[#1e7e48] transition-colors hover:border-[#2ecc71] hover:bg-white"
            >
              Sealed · {shortTxId(paper.txId!)}
              <ExternalLink className="h-3 w-3 shrink-0" />
            </a>
          ) : (
            <span className="flex-1 font-['Space_Mono'] text-[11px] text-[#71717a]">On-chain</span>
          )}
          <Link
            href={`/papers/${encodeURIComponent(paper.docId)}`}
            className="inline-flex shrink-0 items-center gap-1 font-['Space_Mono'] text-[12px] font-bold text-[#1e7e48] transition-colors hover:text-[#111118]"
          >
            Read
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </article>
  )
}

function CiteCountsLine({ cites, citedBy }: { cites: number; citedBy: number }) {
  return (
    <p className="font-['Space_Mono'] text-[12px] tabular-nums text-[#52525b]">
      Cites {cites} · Cited by {citedBy}
    </p>
  )
}