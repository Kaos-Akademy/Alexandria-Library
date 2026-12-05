import { defaultResolveSearch } from './resolve'
import { fetchPaperDocument } from '@/flow/paperActions'
import type { SourceReceipt } from './types'

export type OpenedDocument = SourceReceipt & {
  excerpt: string
}

export async function resolveTopDocuments(
  query: string,
  limit: number
): Promise<OpenedDocument[]> {
  const hits = await defaultResolveSearch(query)
  const opened: OpenedDocument[] = []
  for (const hit of hits.slice(0, limit)) {
    const excerpt = await excerptForPaper(hit.docId, hit.summary)
    if (!excerpt) continue
    opened.push({
      docId: hit.docId,
      title: hit.title,
      contentType: hit.contentType,
      txId: hit.txId,
      excerpt,
    })
  }
  return opened
}

async function excerptForPaper(
  paperId: string,
  summaryFallback: string | null
): Promise<string | null> {
  const doc = await fetchPaperDocument(paperId)
  let excerpt = doc?.summary?.trim() || summaryFallback?.trim() || ''
  if (excerpt.length > 12_000) excerpt = excerpt.slice(0, 12_000)
  return excerpt ? excerpt : null
}