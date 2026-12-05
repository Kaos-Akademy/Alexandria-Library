import { fcl } from '@/lib/flowFclConfig'
import { listBuckets } from './scripts/v3_1/listBuckets'
import { listIdsByType } from './scripts/v3_1/listIdsByType'
import { listIdsByKeyword } from './scripts/v3_1/listIdsByKeyword'
import { getDocument } from './scripts/v3_1/getDocument'
import { getDocumentSectionTitles } from './scripts/v3_1/getDocumentSectionTitles'
import { getSection } from './scripts/v3_1/getSection'
import { getCitationGraph } from './scripts/v3_1/getCitationGraph'
import { documentExists } from './scripts/v3_1/documentExists'

export const PAPERS_PAGE_SIZE = 10

export interface PaperDocument {
  id: string
  title: string
  authors: string[]
  contentType: string
  summary: string
  year: number | null
  language: string
  keywords: string[]
}

export interface PaperCardData extends PaperDocument {
  citesCount: number
  citedByCount: number
  categoryLabel: string | null
}

export interface CitationNeighbor {
  id: string
  inArchive: boolean
  title?: string
  authors?: string[]
  year?: number | null
}

export interface CitationGraphData {
  id: string
  cites: string[]
  citedBy: string[]
  depth: string[][]
}

export interface PapersCatalogCursor {
  buckets: string[]
  bucketIndex: number
  offset: number
  keyword: string | null
}

export type PapersCatalogState =
  | { kind: 'keyword'; buckets: string[]; bucketIndex: number; offset: number; keyword: string }
  | { kind: 'type'; buckets: string[]; bucketIndex: number; offset: number }

function parseStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return []
  return val.filter((x): x is string => typeof x === 'string' && x.length > 0)
}

function parseYear(val: unknown): number | null {
  if (val == null) return null
  if (typeof val === 'number' && !Number.isNaN(val)) return val
  const n = parseInt(String(val), 10)
  return Number.isNaN(n) ? null : n
}

export function normalizePaperDocument(raw: unknown): PaperDocument | null {
  if (raw == null || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const id = String(o.id ?? '').trim()
  const title = String(o.title ?? '').trim()
  if (!id || !title) return null
  return {
    id,
    title,
    authors: parseStringArray(o.authors),
    contentType: String(o.contentType ?? 'paper'),
    summary: String(o.summary ?? ''),
    year: parseYear(o.year),
    language: String(o.language ?? 'en'),
    keywords: parseStringArray(o.keywords),
  }
}

function categoryLabelForDocument(
  contentType: string,
  keywords: string[]
): string | null {
  if (contentType.toLowerCase() === 'book') {
    return 'Book'
  }
  const cat = keywords.find((k) => /^(cs\.|q-fin|astro-ph|math)/i.test(k))
  return cat ?? null
}

export async function fetchPaperBuckets(): Promise<string[]> {
  // #region agent log
  fetch('http://127.0.0.1:7531/ingest/991d1fab-99c7-48eb-98bf-916e79936834',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'8f75e5'},body:JSON.stringify({sessionId:'8f75e5',location:'paperActions.ts:fetchPaperBuckets:entry',message:'fetchPaperBuckets',data:{contract:'AlexandriaV2'},timestamp:Date.now(),hypothesisId:'A',runId:'post-fix'})}).catch(()=>{});
  // #endregion
  try {
    const response = await fcl.query({
      cadence: listBuckets(),
      args: (arg, t) => [arg('type', t.String), arg('paper', t.String)],
    })
    const buckets = parseStringArray(response)
    const sorted = [...buckets].sort((a, b) => a.localeCompare(b))
    // #region agent log
    fetch('http://127.0.0.1:7531/ingest/991d1fab-99c7-48eb-98bf-916e79936834',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'8f75e5'},body:JSON.stringify({sessionId:'8f75e5',location:'paperActions.ts:fetchPaperBuckets:ok',message:'buckets loaded',data:{count:sorted.length,buckets:sorted.slice(0,8)},timestamp:Date.now(),hypothesisId:'A',runId:'post-fix'})}).catch(()=>{});
    // #endregion
    return sorted
  } catch (e) {
    // #region agent log
    fetch('http://127.0.0.1:7531/ingest/991d1fab-99c7-48eb-98bf-916e79936834',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'8f75e5'},body:JSON.stringify({sessionId:'8f75e5',location:'paperActions.ts:fetchPaperBuckets:error',message:'listBuckets failed',data:{error:e instanceof Error?e.message:String(e)},timestamp:Date.now(),hypothesisId:'A',runId:'post-fix'})}).catch(()=>{});
    // #endregion
    throw e
  }
}

export async function fetchKeywordBuckets(keyword: string): Promise<string[]> {
  const response = await fcl.query({
    cadence: listBuckets(),
    args: (arg, t) => [arg('keyword', t.String), arg(keyword, t.String)],
  })
  const buckets = parseStringArray(response)
  return [...buckets].sort((a, b) => a.localeCompare(b))
}

async function listIdsForBucket(
  mode: PapersCatalogState,
  bucket: string,
  offset: number,
  limit: number
): Promise<string[]> {
  let ids: string[]
  if (mode.kind === 'keyword') {
    const response = await fcl.query({
      cadence: listIdsByKeyword(),
      args: (arg, t) => [arg(mode.keyword, t.String), arg(bucket, t.String)],
    })
    ids = parseStringArray(response)
  } else {
    const response = await fcl.query({
      cadence: listIdsByType(),
      args: (arg, t) => [arg('paper', t.String), arg(bucket, t.String)],
    })
    ids = parseStringArray(response)
  }
  return ids.slice(offset, offset + limit)
}

export function initialCatalogState(keyword: string | null): PapersCatalogState {
  return keyword
    ? { kind: 'keyword', buckets: [], bucketIndex: 0, offset: 0, keyword }
    : { kind: 'type', buckets: [], bucketIndex: 0, offset: 0 }
}

export async function initCatalogState(keyword: string | null): Promise<PapersCatalogState> {
  const buckets =
    keyword != null && keyword !== 'All'
      ? await fetchKeywordBuckets(keyword)
      : await fetchPaperBuckets()
  return keyword != null && keyword !== 'All'
    ? { kind: 'keyword', buckets, bucketIndex: 0, offset: 0, keyword }
    : { kind: 'type', buckets, bucketIndex: 0, offset: 0 }
}

export async function collectPaperIds(
  state: PapersCatalogState,
  limit: number
): Promise<{ ids: string[]; next: PapersCatalogState | null }> {
  const ids: string[] = []
  let bucketIndex = state.bucketIndex
  let offset = state.offset
  const buckets = state.buckets

  while (ids.length < limit && bucketIndex < buckets.length) {
    const bucket = buckets[bucketIndex]
    const need = limit - ids.length
    const batch = await listIdsForBucket(state, bucket, offset, need)
    if (batch.length === 0) {
      bucketIndex += 1
      offset = 0
      continue
    }
    for (const id of batch) {
      if (!ids.includes(id)) ids.push(id)
    }
    offset += batch.length
    if (batch.length < need) {
      bucketIndex += 1
      offset = 0
    }
  }

  const hasMore = bucketIndex < buckets.length
  const next: PapersCatalogState | null = hasMore
    ? state.kind === 'keyword'
      ? { ...state, bucketIndex, offset }
      : { ...state, bucketIndex, offset }
    : null

  return { ids, next }
}

export async function fetchPaperDocument(id: string): Promise<PaperDocument | null> {
  const raw = await fcl.query({
    cadence: getDocument(),
    args: (arg, t) => [arg(id, t.String)],
  })
  return normalizePaperDocument(raw)
}

export async function fetchPaperCitationGraph(
  id: string,
  depth = 2
): Promise<CitationGraphData | null> {
  const raw = await fcl.query({
    cadence: getCitationGraph(),
    args: (arg, t) => [arg(id, t.String), arg(depth, t.UInt8)],
  })
  if (raw == null || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  return {
    id: String(o.id ?? id),
    cites: parseStringArray(o.cites),
    citedBy: parseStringArray(o.citedBy),
    depth: Array.isArray(o.depth)
      ? (o.depth as unknown[]).map((level) => parseStringArray(level))
      : [],
  }
}

export async function fetchPaperExists(id: string): Promise<boolean> {
  const raw = await fcl.query({
    cadence: documentExists(),
    args: (arg, t) => [arg(id, t.String)],
  })
  return raw === true
}

export async function hydrateCitationNeighbors(ids: string[]): Promise<Map<string, CitationNeighbor>> {
  const unique = [...new Set(ids.filter(Boolean))]
  const entries = await Promise.all(
    unique.map(async (id): Promise<[string, CitationNeighbor]> => {
      try {
        const exists = await fetchPaperExists(id)
        if (!exists) return [id, { id, inArchive: false }]
        const doc = await fetchPaperDocument(id)
        if (!doc) return [id, { id, inArchive: false }]
        return [
          id,
          {
            id,
            inArchive: true,
            title: doc.title,
            authors: doc.authors,
            year: doc.year,
          },
        ]
      } catch {
        return [id, { id, inArchive: false }]
      }
    })
  )
  return new Map(entries)
}

export async function fetchPaperCardData(id: string): Promise<PaperCardData | null> {
  const [doc, graph] = await Promise.all([
    fetchPaperDocument(id),
    fetchPaperCitationGraph(id, 0),
  ])
  if (!doc) return null
  return {
    ...doc,
    citesCount: graph?.cites.length ?? 0,
    citedByCount: graph?.citedBy.length ?? 0,
    categoryLabel: categoryLabelForDocument(doc.contentType, doc.keywords),
  }
}

export async function fetchPaperCards(ids: string[]): Promise<PaperCardData[]> {
  const cards = await Promise.all(ids.map((id) => fetchPaperCardData(id)))
  return cards.filter((c): c is PaperCardData => c != null)
}

export async function fetchPaperSectionTitles(id: string): Promise<string[]> {
  const raw = await fcl.query({
    cadence: getDocumentSectionTitles(),
    args: (arg, t) => [arg(id, t.String)],
  })
  return parseStringArray(raw)
}

export async function fetchPaperSection(
  id: string,
  sectionTitle: string
): Promise<string[]> {
  const raw = await fcl.query({
    cadence: getSection(),
    args: (arg, t) => [arg(id, t.String), arg(sectionTitle, t.String)],
  })
  if (raw == null || typeof raw !== 'object') return []
  const o = raw as Record<string, unknown>
  return parseStringArray(o.paragraphs)
}

export interface PaperDetailBundle {
  document: PaperDocument
  graph: CitationGraphData
  neighbors: Map<string, CitationNeighbor>
  sectionTitles: string[]
}

export async function fetchPaperDetail(id: string): Promise<PaperDetailBundle | null> {
  const doc = await fetchPaperDocument(id)
  if (!doc) return null
  const graph = (await fetchPaperCitationGraph(id, 2)) ?? {
    id,
    cites: [],
    citedBy: [],
    depth: [],
  }
  const neighborIds = [...graph.cites, ...graph.citedBy]
  for (const level of graph.depth) {
    for (const nid of level) neighborIds.push(nid)
  }
  const [neighbors, sectionTitles] = await Promise.all([
    hydrateCitationNeighbors(neighborIds),
    fetchPaperSectionTitles(id),
  ])
  return { document: doc, graph, neighbors, sectionTitles }
}

export async function fetchPaperSummaryForLibrarian(paperId: string) {
  const bundle = await fetchPaperDetail(paperId)
  if (!bundle) return null
  const { document: doc, graph, neighbors } = bundle
  const citeSummaries = graph.cites.slice(0, 8).map((cid) => {
    const n = neighbors.get(cid)
    return n?.inArchive && n.title
      ? `${n.title} (${cid})`
      : `${cid} (not in archive)`
  })
  const citedBySummaries = graph.citedBy.slice(0, 8).map((cid) => {
    const n = neighbors.get(cid)
    return n?.inArchive && n.title
      ? `${n.title} (${cid})`
      : `${cid} (not in archive)`
  })
  let excerpt = doc.summary
  if (bundle.sectionTitles.length > 0) {
    const paras = await fetchPaperSection(paperId, bundle.sectionTitles[0])
    if (paras.length > 0) {
      excerpt = paras.slice(0, 3).join('\n\n').slice(0, 8000)
    }
  }
  return {
    id: doc.id,
    title: doc.title,
    authors: doc.authors,
    year: doc.year,
    summary: doc.summary,
    excerpt,
    keywords: doc.keywords,
    citesCount: graph.cites.length,
    citedByCount: graph.citedBy.length,
    cites: citeSummaries,
    citedBy: citedBySummaries,
  }
}

/** Keyword-bucket search when Convex catalog is unavailable (no full-text scan). */
export async function fetchPaperIdsForKeywordSearch(
  keyword: string,
  limit: number
): Promise<string[]> {
  const q = keyword.trim()
  if (!q || limit <= 0) return []
  const state = await initCatalogState(q)
  const ids: string[] = []
  for (
    let bucketIndex = 0;
    bucketIndex < state.buckets.length && ids.length < limit;
    bucketIndex++
  ) {
    const bucket = state.buckets[bucketIndex]
    const chunk = await listIdsForBucket(state, bucket, 0, limit - ids.length)
    for (const id of chunk) {
      if (!ids.includes(id)) ids.push(id)
    }
  }
  return ids.slice(0, limit)
}