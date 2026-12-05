import { v } from 'convex/values'
import { internalMutation } from './_generated/server'

const documentInput = v.object({
  docId: v.string(),
  title: v.string(),
  authors: v.array(v.string()),
  contentType: v.string(),
  summary: v.string(),
  year: v.union(v.number(), v.null()),
  language: v.string(),
  keywords: v.array(v.string()),
  arxivCategory: v.union(v.string(), v.null()),
  txId: v.string(),
  txSealedAt: v.string(),
})

const edgeInput = v.object({
  fromId: v.string(),
  toId: v.string(),
  txId: v.string(),
  txSealedAt: v.string(),
})

function searchText(doc: {
  docId: string
  title: string
  authors: string[]
  summary: string
}) {
  return [doc.docId, doc.title, ...doc.authors, doc.summary]
    .join(' ')
    .toLowerCase()
}

const CHIP_KEYS = [
  'All',
  'strategy-source',
  'q-fin',
  'cs.AI',
  'cs.CE',
  'astro-ph',
  'math',
] as const

export const upsertDocument = internalMutation({
  args: { document: documentInput },
  handler: async (ctx, { document }) => {
    const existing = await ctx.db
      .query('documents')
      .withIndex('by_docId', (q) => q.eq('docId', document.docId))
      .unique()

    const row = {
      ...document,
      searchText: searchText(document),
    }

    if (existing) {
      await ctx.db.patch(existing._id, row)
      await ctx.db
        .query('documentKeywords')
        .withIndex('by_docId', (q) => q.eq('docId', document.docId))
        .collect()
        .then((rows) => Promise.all(rows.map((r) => ctx.db.delete(r._id))))
    } else {
      await ctx.db.insert('documents', row)
    }

    for (const keyword of document.keywords) {
      const kw = keyword.trim()
      if (!kw) continue
      await ctx.db.insert('documentKeywords', { keyword: kw, docId: document.docId })
    }
  },
})

export const upsertCitationEdge = internalMutation({
  args: { edge: edgeInput },
  handler: async (ctx, { edge }) => {
    const existing = await ctx.db
      .query('citationEdges')
      .withIndex('by_txId', (q) => q.eq('txId', edge.txId))
      .unique()
    if (existing) {
      await ctx.db.patch(existing._id, edge)
    } else {
      await ctx.db.insert('citationEdges', edge)
    }
  },
})

export const rebuildCatalogStats = internalMutation({
  args: {},
  handler: async (ctx) => {
    const allDocs = await ctx.db.query('documents').collect()
    const now = new Date().toISOString()

    for (const chip of CHIP_KEYS) {
      let total = 0
      if (chip === 'All') {
        total = allDocs.length
      } else {
        const links = await ctx.db
          .query('documentKeywords')
          .withIndex('by_keyword', (q) => q.eq('keyword', chip))
          .collect()
        total = links.length
      }

      const existing = await ctx.db
        .query('catalogStats')
        .withIndex('by_key', (q) => q.eq('key', chip))
        .unique()
      if (existing) {
        await ctx.db.patch(existing._id, { total, updatedAt: now })
      } else {
        await ctx.db.insert('catalogStats', { key: chip, total, updatedAt: now })
      }
    }
  },
})

export const ingestBatch = internalMutation({
  args: {
    documents: v.array(documentInput),
    edges: v.array(edgeInput),
  },
  handler: async (ctx, { documents, edges }) => {
    for (const document of documents) {
      const existing = await ctx.db
        .query('documents')
        .withIndex('by_docId', (q) => q.eq('docId', document.docId))
        .unique()
      const row = { ...document, searchText: searchText(document) }
      if (existing) {
        await ctx.db.patch(existing._id, row)
        const oldKw = await ctx.db
          .query('documentKeywords')
          .withIndex('by_docId', (q) => q.eq('docId', document.docId))
          .collect()
        await Promise.all(oldKw.map((r) => ctx.db.delete(r._id)))
      } else {
        await ctx.db.insert('documents', row)
      }
      for (const keyword of document.keywords) {
        const kw = keyword.trim()
        if (!kw) continue
        await ctx.db.insert('documentKeywords', { keyword: kw, docId: document.docId })
      }
    }
    for (const edge of edges) {
      const existing = await ctx.db
        .query('citationEdges')
        .withIndex('by_txId', (q) => q.eq('txId', edge.txId))
        .unique()
      if (existing) {
        await ctx.db.patch(existing._id, edge)
      } else {
        await ctx.db.insert('citationEdges', edge)
      }
    }
    const allDocs = await ctx.db.query('documents').collect()
    const now = new Date().toISOString()
    for (const chip of CHIP_KEYS) {
      let total = 0
      if (chip === 'All') {
        total = allDocs.length
      } else {
        const links = await ctx.db
          .query('documentKeywords')
          .withIndex('by_keyword', (q) => q.eq('keyword', chip))
          .collect()
        total = links.length
      }
      const stat = await ctx.db
        .query('catalogStats')
        .withIndex('by_key', (q) => q.eq('key', chip))
        .unique()
      if (stat) {
        await ctx.db.patch(stat._id, { total, updatedAt: now })
      } else {
        await ctx.db.insert('catalogStats', { key: chip, total, updatedAt: now })
      }
    }
  },
})

const CAP = 50

function capIds(ids: string[]): { list: string[]; truncated: boolean } {
  if (ids.length <= CAP) return { list: ids, truncated: false }
  return { list: ids.slice(0, CAP), truncated: true }
}

export const recordSyncHealth = internalMutation({
  args: {
    manifestSealedIds: v.array(v.string()),
    onChainPaperIds: v.optional(v.array(v.string())),
    lastSyncRun: v.string(),
  },
  handler: async (ctx, { manifestSealedIds, onChainPaperIds, lastSyncRun }) => {
    const allDocs = await ctx.db.query('documents').collect()
    const convexIds = new Set(allDocs.map((d) => d.docId))
    const manifestSet = new Set(manifestSealedIds)

    const missingInConvex = manifestSealedIds.filter((id) => !convexIds.has(id))
    const orphanInConvex = [...convexIds].filter((id) => !manifestSet.has(id))

    let notOnChain: string[] = []
    if (onChainPaperIds !== undefined) {
      const onChain = new Set(onChainPaperIds)
      notOnChain = manifestSealedIds.filter((id) => !onChain.has(id))
    }

    const missingC = capIds(missingInConvex)
    const orphanC = capIds(orphanInConvex)
    const notOnChainC = capIds(notOnChain)

    const healthy = missingInConvex.length === 0 && notOnChain.length === 0

    const now = new Date().toISOString()
    const row = {
      key: 'catalog',
      updatedAt: now,
      manifestSealedCount: manifestSealedIds.length,
      convexDocCount: allDocs.length,
      onChainPaperCount:
        onChainPaperIds !== undefined ? onChainPaperIds.length : null,
      missingInConvex: missingC.list,
      missingInConvexTruncated: missingC.truncated,
      orphanInConvex: orphanC.list,
      orphanInConvexTruncated: orphanC.truncated,
      notOnChain: notOnChainC.list,
      notOnChainTruncated: notOnChainC.truncated,
      healthy,
      lastSyncRun,
    }

    const existing = await ctx.db
      .query('catalogSyncHealth')
      .withIndex('by_key', (q) => q.eq('key', 'catalog'))
      .unique()
    if (existing) {
      await ctx.db.patch(existing._id, row)
    } else {
      await ctx.db.insert('catalogSyncHealth', row)
    }

    return {
      healthy,
      manifestSealedCount: manifestSealedIds.length,
      convexDocCount: allDocs.length,
      missingInConvexCount: missingInConvex.length,
      notOnChainCount: notOnChain.length,
    }
  },
})