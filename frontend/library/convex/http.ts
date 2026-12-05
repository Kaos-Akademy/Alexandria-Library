import { httpRouter } from 'convex/server'
import { httpAction } from './_generated/server'
import { internal } from './_generated/api'
import { documentsMatch, fetchTxStatus } from './flowVerify'

const http = httpRouter()

type SyncBody = {
  secret?: string
  documents?: Array<{
    docId: string
    title: string
    authors: string[]
    contentType: string
    summary: string
    year: number | null
    language: string
    keywords: string[]
    arxivCategory: string | null
    txId: string
    chainDocument: {
      id: string
      title: string
      authors: string[]
      contentType: string
      summary: string
      year: number | null
      language: string
      keywords: string[]
    }
  }>
  edges?: Array<{
    fromId: string
    toId: string
    txId: string
  }>
  reconcile?: {
    manifestSealedIds: string[]
    onChainPaperIds?: string[]
    lastSyncRun?: string
  }
}

http.route({
  path: '/sync/ingest',
  method: 'POST',
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.CONVEX_SYNC_SECRET
    if (!secret) {
      return new Response('Sync not configured', { status: 503 })
    }

    let body: SyncBody
    try {
      body = (await request.json()) as SyncBody
    } catch {
      return new Response('Invalid JSON', { status: 400 })
    }

    if (body.secret !== secret) {
      return new Response('Unauthorized', { status: 401 })
    }

    const acceptedDocs: NonNullable<SyncBody['documents']> = []
    const acceptedEdges: NonNullable<SyncBody['edges']> = []

    for (const doc of body.documents ?? []) {
      if (!doc.txId?.trim() || !doc.chainDocument) continue
      const status = await fetchTxStatus(doc.txId)
      if (!status.sealed) continue
      if (
        !documentsMatch(doc.chainDocument, {
          ...doc,
          id: doc.docId,
        })
      ) {
        continue
      }
      acceptedDocs.push(doc)
    }

    for (const edge of body.edges ?? []) {
      if (!edge.txId?.trim()) continue
      const status = await fetchTxStatus(edge.txId)
      if (!status.sealed) continue
      acceptedEdges.push(edge)
    }

    const docsPayload = await Promise.all(
      acceptedDocs.map(async (doc) => {
        const status = await fetchTxStatus(doc.txId)
        return {
          docId: doc.docId,
          title: doc.title,
          authors: doc.authors,
          contentType: doc.contentType,
          summary: doc.summary,
          year: doc.year,
          language: doc.language,
          keywords: doc.keywords,
          arxivCategory: doc.arxivCategory,
          txId: doc.txId.replace(/^0x/i, '').toLowerCase(),
          txSealedAt: status.sealedAt ?? new Date().toISOString(),
        }
      })
    )

    const edgesPayload = await Promise.all(
      acceptedEdges.map(async (edge) => {
        const status = await fetchTxStatus(edge.txId)
        return {
          fromId: edge.fromId,
          toId: edge.toId,
          txId: edge.txId.replace(/^0x/i, '').toLowerCase(),
          txSealedAt: status.sealedAt ?? new Date().toISOString(),
        }
      })
    )

    if (docsPayload.length > 0 || edgesPayload.length > 0) {
      await ctx.runMutation(internal.ingest.ingestBatch, {
        documents: docsPayload,
        edges: edgesPayload,
      })
    }

    let health: {
      healthy: boolean
      manifestSealedCount: number
      convexDocCount: number
      missingInConvexCount: number
      notOnChainCount: number
    } | null = null

    if (body.reconcile) {
      health = await ctx.runMutation(internal.ingest.recordSyncHealth, {
        manifestSealedIds: body.reconcile.manifestSealedIds,
        onChainPaperIds: body.reconcile.onChainPaperIds,
        lastSyncRun: body.reconcile.lastSyncRun ?? 'http',
      })
    }

    return Response.json({
      ok: true,
      documents: docsPayload.length,
      edges: edgesPayload.length,
      health,
    })
  }),
})

export default http