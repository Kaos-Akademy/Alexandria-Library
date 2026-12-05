import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'

export default defineSchema({
  documents: defineTable({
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
    searchText: v.string(),
  })
    .index('by_docId', ['docId'])
    .index('by_contentType', ['contentType'])
    .index('by_year', ['year']),

  documentKeywords: defineTable({
    keyword: v.string(),
    docId: v.string(),
  })
    .index('by_keyword', ['keyword'])
    .index('by_docId', ['docId'])
    .index('by_keyword_docId', ['keyword', 'docId']),

  citationEdges: defineTable({
    fromId: v.string(),
    toId: v.string(),
    txId: v.string(),
    txSealedAt: v.string(),
  })
    .index('by_from', ['fromId'])
    .index('by_to', ['toId'])
    .index('by_txId', ['txId']),

  catalogStats: defineTable({
    key: v.string(),
    total: v.number(),
    updatedAt: v.string(),
  }).index('by_key', ['key']),
})