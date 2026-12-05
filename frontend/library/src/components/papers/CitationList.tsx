import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import type { CitationNeighbor } from '@/flow/paperActions'

const LIST_CAP = 6

export function CitationRow({
  id,
  neighbor,
}: {
  id: string
  neighbor?: CitationNeighbor
}) {
  if (!neighbor?.inArchive) {
    return (
      <div className="bg-[#fcfbf8] px-5 py-3.5 text-[#71717a]">
        <div className="mb-1 text-[14px] italic">Not in archive yet</div>
        <div className="flex items-center justify-between gap-2 text-[12px]">
          <span className="text-[#71717a]">External reference</span>
          <span className="font-['Space_Mono'] text-[#71717a]">{id}</span>
        </div>
      </div>
    )
  }

  const author = neighbor.authors?.[0] ?? 'Unknown'
  return (
    <Link
      href={`/papers/${encodeURIComponent(id)}`}
      className="group flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-[#f8f7f3]"
    >
      <div className="min-w-0">
        <div className="mb-1 font-['Playfair_Display'] text-[16px] font-semibold leading-[1.35] text-[#111118] transition-colors group-hover:text-[#1e7e48]">
          {neighbor.title}
        </div>
        <div className="flex items-center gap-3 text-[12px]">
          <span className="text-[#52525b]">
            {author}
            {neighbor.year != null ? ` · ${neighbor.year}` : ''}
          </span>
          <span className="font-['Space_Mono'] text-[#1e7e48]">{id}</span>
        </div>
      </div>
      <ChevronRight className="h-[18px] w-[18px] shrink-0 text-[#71717a] transition-colors group-hover:text-[#1e7e48]" />
    </Link>
  )
}

export default function CitationList({
  label,
  ids,
  neighbors,
  showAll,
  onShowAll,
}: {
  label: string
  ids: string[]
  neighbors: Map<string, CitationNeighbor>
  showAll: boolean
  onShowAll?: () => void
}) {
  const visible = showAll ? ids : ids.slice(0, LIST_CAP)
  const hidden = ids.length - LIST_CAP

  return (
    <div className="overflow-hidden rounded-lg border border-[#e2e1dc] bg-white">
      <div className="flex items-center justify-between border-b border-[#e5e4dc] bg-[#fcfbf8] px-5 py-3.5">
        <span className="text-[12px] font-bold uppercase tracking-wider text-[#111118]">
          {label}
        </span>
        <span className="font-['Space_Mono'] text-[11px] tabular-nums text-[#71717a]">
          {showAll ? `${ids.length} of ${ids.length}` : `Showing ${Math.min(LIST_CAP, ids.length)} of ${ids.length}`}
        </span>
      </div>
      <div className="divide-y divide-[#f0efe9]">
        {visible.map((id) => (
          <CitationRow key={id} id={id} neighbor={neighbors.get(id)} />
        ))}
      </div>
      {!showAll && hidden > 0 && onShowAll && (
        <div className="border-t border-[#f0efe9] px-5 py-3">
          <button
            type="button"
            onClick={onShowAll}
            className="font-['Space_Mono'] text-[12px] font-bold text-[#1e7e48] hover:text-[#111118]"
          >
            Show all ({ids.length})
          </button>
        </div>
      )}
    </div>
  )
}