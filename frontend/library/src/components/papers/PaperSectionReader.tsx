'use client'

import { useEffect, useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { fetchPaperSection } from '@/flow/paperActions'

export default function PaperSectionReader({
  paperId,
  sectionTitles,
  graphCollapsed,
  onToggleGraph,
  citesCount,
  citedByCount,
}: {
  paperId: string
  sectionTitles: string[]
  graphCollapsed: boolean
  onToggleGraph: () => void
  citesCount: number
  citedByCount: number
}) {
  const defaultSection =
    sectionTitles.find((t) => /model architecture/i.test(t)) ??
    sectionTitles.find((t) => /introduction/i.test(t)) ??
    sectionTitles[0] ??
    null

  const [activeSection, setActiveSection] = useState<string | null>(defaultSection)
  const [paragraphs, setParagraphs] = useState<string[]>([])
  const [loadingSection, setLoadingSection] = useState(false)

  useEffect(() => {
    setActiveSection(defaultSection)
  }, [paperId, defaultSection])

  useEffect(() => {
    if (!activeSection) {
      setParagraphs([])
      return
    }
    let cancelled = false
    setLoadingSection(true)
    fetchPaperSection(paperId, activeSection)
      .then((p) => {
        if (!cancelled) setParagraphs(p)
      })
      .catch(() => {
        if (!cancelled) setParagraphs([])
      })
      .finally(() => {
        if (!cancelled) setLoadingSection(false)
      })
    return () => {
      cancelled = true
    }
  }, [paperId, activeSection])

  if (sectionTitles.length === 0) return null

  return (
    <>
      {graphCollapsed && (
        <div className="mx-auto max-w-[1280px] px-4 pb-8 md:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-4 rounded border border-[#e2e1dc] bg-white px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2 font-['Space_Mono'] text-[12px] tabular-nums text-[#52525b]">
              <span className="font-bold text-[#111118]">Citation graph</span>
              <span>·</span>
              <span>Cites {citesCount}</span>
              <span>·</span>
              <span>Cited by {citedByCount}</span>
            </div>
            <button
              type="button"
              onClick={onToggleGraph}
              className="inline-flex items-center gap-1 font-['Space_Mono'] text-[12px] font-bold text-[#1e7e48] hover:text-[#111118]"
            >
              Expand
              <ChevronDown className="h-[15px] w-[15px]" />
            </button>
          </div>
        </div>
      )}

      <section className="mx-auto max-w-[1280px] px-4 pb-16 md:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[240px_1fr]">
          <aside className="lg:sticky lg:top-[84px]">
            <h2 className="text-[12px] font-bold uppercase tracking-wider text-[#111118]">
              Contents
            </h2>
            <nav className="mt-3 space-y-1.5 max-lg:flex max-lg:gap-2 max-lg:space-y-0 max-lg:overflow-x-auto max-lg:pb-2">
              {sectionTitles.map((title) => {
                const active = title === activeSection
                return (
                  <button
                    key={title}
                    type="button"
                    onClick={() => setActiveSection(title)}
                    className={`block max-lg:min-h-[44px] max-lg:shrink-0 max-lg:rounded-full max-lg:border max-lg:px-3 max-lg:py-2 max-lg:text-[13px] lg:w-full lg:py-1 lg:text-left lg:text-[14px] ${
                      active
                        ? 'max-lg:border-[#2ecc71] max-lg:bg-[#e8f8ef] lg:border-l-2 lg:border-[#2ecc71] lg:pl-2.5 lg:font-semibold text-[#111118]'
                        : 'max-lg:border-[#e2e1dc] text-[#52525b] hover:text-[#111118]'
                    }`}
                  >
                    {title}
                  </button>
                )
              })}
            </nav>
            {!graphCollapsed && (
              <button
                type="button"
                onClick={onToggleGraph}
                className="mt-4 hidden items-center gap-1 font-['Space_Mono'] text-[11px] text-[#1e7e48] hover:text-[#111118] lg:inline-flex"
              >
                Collapse citation graph
                <ChevronUp className="h-3 w-3" />
              </button>
            )}
          </aside>

          <article className="max-w-[680px] space-y-6">
            <header className="space-y-2 border-b border-[#e5e4dc] pb-5">
              <p className="font-['Space_Mono'] text-[12px] font-bold tracking-wide text-[#1e7e48]">
                On-chain section · AlexandriaV3_1
              </p>
              <h2 className="font-['Playfair_Display'] text-[28px] font-bold leading-[1.2] text-[#111118] md:text-[36px]">
                {activeSection ?? 'Section'}
              </h2>
            </header>
            {loadingSection && (
              <p className="text-[14px] text-[#71717a]">Loading section…</p>
            )}
            {!loadingSection &&
              paragraphs.map((p, i) => (
                <p
                  key={i}
                  className="font-['Newsreader'] text-pretty text-[18px] leading-[1.78] text-[#1f1f26] md:text-[19px]"
                >
                  {p}
                </p>
              ))}
            {!loadingSection && paragraphs.length === 0 && activeSection && (
              <p className="text-[14px] text-[#71717a]">No paragraphs in this section yet.</p>
            )}
          </article>
        </div>
      </section>
    </>
  )
}