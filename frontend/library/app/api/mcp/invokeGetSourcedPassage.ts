import type { HopDeps, HopRequestBody } from '../hop/handleHop'
import { handleHop, validateHopBody } from '../hop/handleHop'

export const GET_SOURCED_PASSAGE_TOOL = 'getSourcedPassage'

export type GetSourcedPassageArgs = HopRequestBody

export type McpToolSuccess = {
  ok: true
  structured: {
    passage: string
    citation: { title: string; author: string; documentId: string }
    flowDocId: string
    sources: Array<{
      docId: string
      title: string
      contentType: string
      txId: string | null
    }>
    earnSequence: string
    spendSequence: string
    settlementTransactionId: string
    inferenceTransactionId: string
  }
}

export type McpToolPaymentRequired = {
  ok: false
  kind: 'payment_required'
  paymentRequired: Record<string, unknown>
}

export type McpToolClientError = {
  ok: false
  kind: 'client_error'
  status: 400 | 404 | 409
  body: Record<string, unknown>
}

export type InvokeGetSourcedPassageResult =
  | McpToolSuccess
  | McpToolPaymentRequired
  | McpToolClientError

export async function invokeGetSourcedPassage(
  args: GetSourcedPassageArgs,
  deps: HopDeps,
  context?: { paymentHeader?: string | null }
): Promise<InvokeGetSourcedPassageResult> {
  const validation = validateHopBody(args)
  if (!validation.ok) {
    return {
      ok: false,
      kind: 'client_error',
      status: 400,
      body: { error: validation.error },
    }
  }

  const result = await handleHop(args, deps, context)

  if (result.status === 402) {
    return {
      ok: false,
      kind: 'payment_required',
      paymentRequired: result.body as Record<string, unknown>,
    }
  }
  if (result.status === 404 || result.status === 409 || result.status === 400) {
    return {
      ok: false,
      kind: 'client_error',
      status: result.status,
      body: result.body as Record<string, unknown>,
    }
  }

  return {
    ok: true,
    structured: {
      passage: result.body.passage,
      citation: result.body.citation,
      flowDocId: result.body.flowDocId,
      sources: result.body.sources,
      earnSequence: result.body.earnSequence,
      spendSequence: result.body.spendSequence,
      settlementTransactionId: result.body.settlementTransactionId,
      inferenceTransactionId: result.body.inferenceTransactionId,
    },
  }
}