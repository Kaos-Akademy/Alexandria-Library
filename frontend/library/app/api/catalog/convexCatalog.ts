import { ConvexHttpClient } from 'convex/browser'
import { api } from '../../../convex/_generated/api'
import type { ResolveHit } from './types'

function convexUrl(): string | null {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL?.trim()
  return url || null
}

let client: ConvexHttpClient | null = null

function getClient(): ConvexHttpClient | null {
  const url = convexUrl()
  if (!url) return null
  if (!client) client = new ConvexHttpClient(url)
  return client
}

export function isConvexConfigured(): boolean {
  return convexUrl() != null
}

export async function searchCatalogDocuments(
  query: string,
  limit = 10
): Promise<ResolveHit[] | null> {
  const c = getClient()
  if (!c) return null
  const result = await c.query(api.papers.listCatalog, {
    chip: 'All',
    search: query,
    offset: 0,
    limit,
  })
  return result.items.map((row) => ({
    docId: row.docId,
    title: row.title,
    contentType: row.contentType,
    txId: row.txId ?? null,
    authors: row.authors,
    year: row.year,
    summary: row.summary ?? null,
  }))
}

export async function lookupDocumentTxId(docId: string): Promise<string | null> {
  const c = getClient()
  if (!c) return null
  const doc = await c.query(api.papers.getDocument, { docId })
  return doc?.txId ?? null
}

export async function lookupDocumentMeta(
  docId: string
): Promise<{
  docId: string
  title: string
  contentType: string
  txId: string | null
  authors: string[]
  year: number | null
  summary: string
  keywords: string[]
  cites: Array<{ peerId: string; txId: string | null; peerInCatalog: boolean }>
  citedBy: Array<{ peerId: string; txId: string | null; peerInCatalog: boolean }>
} | null> {
  const c = getClient()
  if (!c) return null
  const doc = await c.query(api.papers.getDocument, { docId })
  if (!doc) return null
  return {
    docId: doc.docId,
    title: doc.title,
    contentType: doc.contentType,
    txId: doc.txId ?? null,
    authors: doc.authors,
    year: doc.year,
    summary: doc.summary,
    keywords: doc.keywords,
    cites: doc.cites.map((e) => ({
      peerId: e.peerId,
      txId: e.txId ?? null,
      peerInCatalog: e.peerInCatalog,
    })),
    citedBy: doc.citedBy.map((e) => ({
      peerId: e.peerId,
      txId: e.txId ?? null,
      peerInCatalog: e.peerInCatalog,
    })),
  }
}

export async function peerTitles(
  peerIds: string[]
): Promise<Map<string, string>> {
  const c = getClient()
  const map = new Map<string, string>()
  if (!c) return map
  const unique = [...new Set(peerIds)]
  await Promise.all(
    unique.map(async (id) => {
      const doc = await c.query(api.papers.getDocument, { docId: id })
      if (doc?.title) map.set(id, doc.title)
    })
  )
  return map
}