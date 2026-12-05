import { v } from 'convex/values'
import { query } from './_generated/server'

export const catalogCount = query({
  args: {
    chip: v.string(),
    search: v.optional(v.string()),
  },
  handler: async (ctx, { chip, search }) => {
    const q = search?.trim().toLowerCase() ?? ''
    let docIds: Set<string> | null = null

    if (chip !== 'All') {
      const links = await ctx.db
        .query('documentKeywords')
        .withIndex('by_keyword', (idx) => idx.eq('keyword', chip))
        .collect()
      docIds = new Set(links.map((l) => l.docId))
    }

    const docs = await ctx.db.query('documents').collect()
    let filtered = docs
    if (docIds) {
      filtered = filtered.filter((d) => docIds!.has(d.docId))
    }
    if (q) {
      filtered = filtered.filter((d) => d.searchText.includes(q))
    }
    return filtered.length
  },
})

import type { QueryCtx } from './_generated/server'

async function citesCount(ctx: QueryCtx, docId: string) {
  const out = await ctx.db
    .query('citationEdges')
    .withIndex('by_from', (q) => q.eq('fromId', docId))
    .collect()
  return out.length
}

async function citedByCount(ctx: QueryCtx, docId: string) {
  const out = await ctx.db
    .query('citationEdges')
    .withIndex('by_to', (q) => q.eq('toId', docId))
    .collect()
  return out.length
}

export const listCatalog = query({
  args: {
    chip: v.string(),
    search: v.optional(v.string()),
    offset: v.number(),
    limit: v.number(),
  },
  handler: async (ctx, { chip, search, offset, limit }) => {
    const q = search?.trim().toLowerCase() ?? ''
    let docIds: Set<string> | null = null

    if (chip !== 'All') {
      const links = await ctx.db
        .query('documentKeywords')
        .withIndex('by_keyword', (idx) => idx.eq('keyword', chip))
        .collect()
      docIds = new Set(links.map((l) => l.docId))
    }

    let docs = await ctx.db.query('documents').collect()
    if (docIds) {
      docs = docs.filter((d) => docIds!.has(d.docId))
    }
    if (q) {
      docs = docs.filter((d) => d.searchText.includes(q))
    }

    docs.sort((a, b) => {
      const ya = a.year ?? 0
      const yb = b.year ?? 0
      if (yb !== ya) return yb - ya
      return a.title.localeCompare(b.title)
    })

    const page = docs.slice(offset, offset + limit)
    const rows = await Promise.all(
      page.map(async (d) => ({
        docId: d.docId,
        title: d.title,
        authors: d.authors,
        contentType: d.contentType,
        summary: d.summary,
        year: d.year,
        language: d.language,
        keywords: d.keywords,
        arxivCategory: d.arxivCategory,
        txId: d.txId,
        txSealedAt: d.txSealedAt,
        citesCount: await citesCount(ctx, d.docId),
        citedByCount: await citedByCount(ctx, d.docId),
      }))
    )

    return {
      items: rows,
      offset,
      limit,
      hasMore: offset + limit < docs.length,
      total: docs.length,
    }
  },
})

export const getDocument = query({
  args: { docId: v.string() },
  handler: async (ctx, { docId }) => {
    const doc = await ctx.db
      .query('documents')
      .withIndex('by_docId', (q) => q.eq('docId', docId))
      .unique()
    if (!doc) return null

    const cites = await ctx.db
      .query('citationEdges')
      .withIndex('by_from', (q) => q.eq('fromId', docId))
      .collect()
    const citedBy = await ctx.db
      .query('citationEdges')
      .withIndex('by_to', (q) => q.eq('toId', docId))
      .collect()

    const verifiedIds = new Set(
      (await ctx.db.query('documents').collect()).map((d) => d.docId)
    )

    return {
      ...doc,
      citesCount: cites.length,
      citedByCount: citedBy.length,
      cites: cites.map((e) => ({
        peerId: e.toId,
        txId: e.txId,
        peerInCatalog: verifiedIds.has(e.toId),
      })),
      citedBy: citedBy.map((e) => ({
        peerId: e.fromId,
        txId: e.txId,
        peerInCatalog: verifiedIds.has(e.fromId),
      })),
    }
  },
})

export const statsSnapshot = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query('catalogStats').collect()
    const map: Record<string, number> = {}
    for (const r of rows) {
      map[r.key] = r.total
    }
    return map
  },
})

export const catalogSyncStatus = query({
  args: {},
  handler: async (ctx) => {
    const row = await ctx.db
      .query('catalogSyncHealth')
      .withIndex('by_key', (q) => q.eq('key', 'catalog'))
      .unique()
    if (!row) {
      const docs = await ctx.db.query('documents').collect()
      return {
        healthy: true,
        updatedAt: null as string | null,
        manifestSealedCount: 0,
        convexDocCount: docs.length,
        onChainPaperCount: null as number | null,
        missingInConvex: [] as string[],
        missingInConvexTruncated: false,
        orphanInConvex: [] as string[],
        notOnChain: [] as string[],
        notOnChainTruncated: false,
        lastSyncRun: null as string | null,
      }
    }
    return {
      healthy: row.healthy,
      updatedAt: row.updatedAt,
      manifestSealedCount: row.manifestSealedCount,
      convexDocCount: row.convexDocCount,
      onChainPaperCount: row.onChainPaperCount,
      missingInConvex: row.missingInConvex,
      missingInConvexTruncated: row.missingInConvexTruncated,
      orphanInConvex: row.orphanInConvex,
      notOnChain: row.notOnChain,
      notOnChainTruncated: row.notOnChainTruncated,
      lastSyncRun: row.lastSyncRun,
    }
  },
})