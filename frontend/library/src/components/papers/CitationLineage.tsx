import Link from 'next/link'
import type { CitationGraphData, CitationNeighbor, PaperDocument } from '@/flow/paperActions'

const LINEAGE_CAP = 6

function shortTitle(title: string, max = 28): string {
  if (title.length <= max) return title
  return `${title.slice(0, max).trim()}…`
}

export default function CitationLineage({
  document,
  graph,
  neighbors,
  hopDepth,
  onHopDepthChange,
}: {
  document: PaperDocument
  graph: CitationGraphData
  neighbors: Map<string, CitationNeighbor>
  hopDepth: 1 | 2
  onHopDepthChange: (d: 1 | 2) => void
}) {
  const cites = graph.cites.slice(0, LINEAGE_CAP)
  const citedBy = graph.citedBy.slice(0, LINEAGE_CAP)

  return (
    <div className="rounded-lg border border-[#e2e1dc] bg-white p-6">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="text-[12px] font-bold uppercase tracking-wider text-[#111118]">
            Citation lineage
          </span>
          <p className="mt-1 text-[13px] text-[#71717a]">
            One hop left (sources), one hop right (descendants).
          </p>
        </div>
        <div
          className="inline-flex rounded border border-[#e2e1dc] bg-[#f8f7f3] p-1"
          role="group"
          aria-label="Citation depth"
        >
          <button
            type="button"
            onClick={() => onHopDepthChange(1)}
            className={`rounded px-3.5 py-1.5 font-['Space_Mono'] text-[12px] transition-colors ${
              hopDepth === 1
                ? 'bg-[#2ecc71] font-bold text-[#003919]'
                : 'text-[#52525b] hover:text-[#111118]'
            }`}
          >
            1 hop
          </button>
          <button
            type="button"
            onClick={() => onHopDepthChange(2)}
            className={`rounded px-3.5 py-1.5 font-['Space_Mono'] text-[12px] transition-colors ${
              hopDepth === 2
                ? 'bg-[#2ecc71] font-bold text-[#003919]'
                : 'text-[#52525b] hover:text-[#111118]'
            }`}
          >
            2 hops
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-[1fr_auto_1fr]">
        <div className="space-y-2">
          <div className="mb-2 font-['Space_Mono'] text-[11px] uppercase tracking-wider text-[#71717a]">
            Sources
          </div>
          {cites.map((id) => {
            const n = neighbors.get(id)
            if (!n?.inArchive) {
              return (
                <div
                  key={id}
                  className="rounded border border-dashed border-[#c8c6bc] bg-[#fcfbf8] px-3.5 py-2 text-[13px] text-[#71717a]"
                >
                  {id} · Not in archive yet
                </div>
              )
            }
            return (
              <Link
                key={id}
                href={`/papers/${encodeURIComponent(id)}`}
                className="block rounded border border-[#e2e1dc] bg-[#f8f7f3] px-3.5 py-2 text-[13px] font-medium text-[#111118] transition-colors hover:border-[#2ecc71]"
              >
                {shortTitle(n.title ?? id)} ·{' '}
                <span className="font-['Space_Mono'] text-[11px] text-[#52525b]">{id}</span>
              </Link>
            )
          })}
          {graph.cites.length > LINEAGE_CAP && (
            <p className="font-['Space_Mono'] text-[11px] text-[#71717a]">
              +{graph.cites.length - LINEAGE_CAP} more
            </p>
          )}
        </div>

        <div className="flex flex-col items-center justify-center px-2">
          <div className="max-w-[260px] rounded-lg border-2 border-[#2ecc71] bg-white px-5 py-4 text-center">
            <div className="mb-1 font-['Space_Mono'] text-[11px] font-bold uppercase tracking-wider text-[#1e7e48]">
              {document.id}
            </div>
            <div className="font-['Playfair_Display'] text-[17px] font-bold leading-[1.3] text-[#111118]">
              {document.title}
            </div>
            <div className="mt-1 text-[12px] text-[#52525b]">
              {document.authors[0] ?? 'Authors'}
              {document.year != null ? ` · ${document.year}` : ''}
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="mb-2 font-['Space_Mono'] text-[11px] uppercase tracking-wider text-[#71717a]">
            Descendants
          </div>
          {citedBy.map((id) => {
            const n = neighbors.get(id)
            if (!n?.inArchive) {
              return (
                <div
                  key={id}
                  className="rounded border border-dashed border-[#c8c6bc] bg-[#fcfbf8] px-3.5 py-2 text-[13px] text-[#71717a]"
                >
                  {id} · Not in archive yet
                </div>
              )
            }
            return (
              <Link
                key={id}
                href={`/papers/${encodeURIComponent(id)}`}
                className="block rounded border border-[#e2e1dc] bg-[#f8f7f3] px-3.5 py-2 text-[13px] font-medium text-[#111118] transition-colors hover:border-[#2ecc71]"
              >
                {shortTitle(n.title ?? id)} ·{' '}
                <span className="font-['Space_Mono'] text-[11px] text-[#52525b]">{id}</span>
              </Link>
            )
          })}
          {graph.citedBy.length > LINEAGE_CAP && (
            <p className="font-['Space_Mono'] text-[11px] text-[#71717a]">
              +{graph.citedBy.length - LINEAGE_CAP} more
            </p>
          )}
        </div>
      </div>

      {hopDepth === 2 && graph.depth.length > 0 && (
        <div className="mt-6 border-t border-[#e5e4dc] pt-4">
          <p className="mb-2 text-[12px] font-semibold text-[#52525b]">Forward depth (BFS)</p>
          <div className="space-y-2">
            {graph.depth.map((level, i) => (
              <div key={i} className="flex flex-wrap gap-2">
                <span className="font-['Space_Mono'] text-[11px] text-[#71717a]">Hop {i + 1}:</span>
                {level.slice(0, 8).map((id) => {
                  const n = neighbors.get(id)
                  return (
                    <Link
                      key={id}
                      href={n?.inArchive ? `/papers/${encodeURIComponent(id)}` : '#'}
                      className={`rounded border px-2 py-0.5 text-[11px] ${
                        n?.inArchive
                          ? 'border-[#e2e1dc] hover:border-[#2ecc71]'
                          : 'border-dashed border-[#c8c6bc] text-[#71717a]'
                      }`}
                    >
                      {n?.inArchive && n.title ? shortTitle(n.title, 20) : id}
                    </Link>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}