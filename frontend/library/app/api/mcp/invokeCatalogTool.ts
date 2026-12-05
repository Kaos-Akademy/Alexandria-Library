import { handleResolve, type ResolveRequestBody } from '../catalog/resolve'
import { handleRecord, type RecordRequestBody } from '../catalog/record'
import { handleCheckClaim, type CheckClaimRequestBody } from '../catalog/checkClaim'
import { handleBrief, type BriefRequestBody } from '../catalog/brief'
import type { ResolveDeps } from '../catalog/resolve'
import type { RecordDeps } from '../catalog/record'
import type { CheckClaimDeps } from '../catalog/checkClaim'
import type { BriefDeps } from '../catalog/brief'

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

export type McpToolSuccess = {
  ok: true
  structured: Record<string, unknown>
  text: string
}

export type InvokeCatalogResult =
  | McpToolSuccess
  | McpToolPaymentRequired
  | McpToolClientError

function toClientError(
  status: 400 | 404 | 409,
  body: Record<string, unknown>
): McpToolClientError {
  return { ok: false, kind: 'client_error', status, body }
}

export async function invokeResolve(
  args: ResolveRequestBody,
  deps: ResolveDeps,
  context?: { paymentHeader?: string | null }
): Promise<InvokeCatalogResult> {
  const result = await handleResolve(args, deps, context)
  if (result.status === 402) {
    return {
      ok: false,
      kind: 'payment_required',
      paymentRequired: result.body as Record<string, unknown>,
    }
  }
  if (result.status === 400 || result.status === 404 || result.status === 409) {
    return toClientError(result.status, result.body as Record<string, unknown>)
  }
  return {
    ok: true,
    structured: result.body as Record<string, unknown>,
    text: JSON.stringify(result.body, null, 2),
  }
}

export async function invokeRecord(
  args: RecordRequestBody,
  deps: RecordDeps,
  context?: { paymentHeader?: string | null }
): Promise<InvokeCatalogResult> {
  const result = await handleRecord(args, deps, context)
  if (result.status === 402) {
    return {
      ok: false,
      kind: 'payment_required',
      paymentRequired: result.body as Record<string, unknown>,
    }
  }
  if (result.status === 400 || result.status === 404 || result.status === 409) {
    return toClientError(result.status, result.body as Record<string, unknown>)
  }
  return {
    ok: true,
    structured: result.body as Record<string, unknown>,
    text: JSON.stringify(result.body, null, 2),
  }
}

export async function invokeCheckClaim(
  args: CheckClaimRequestBody,
  deps: CheckClaimDeps,
  context?: { paymentHeader?: string | null }
): Promise<InvokeCatalogResult> {
  const result = await handleCheckClaim(args, deps, context)
  if (result.status === 402) {
    return {
      ok: false,
      kind: 'payment_required',
      paymentRequired: result.body as Record<string, unknown>,
    }
  }
  if (result.status === 400 || result.status === 404 || result.status === 409) {
    return toClientError(result.status, result.body as Record<string, unknown>)
  }
  return {
    ok: true,
    structured: result.body as Record<string, unknown>,
    text: JSON.stringify(
      {
        verdict: result.body.verdict,
        rationale: result.body.rationale,
        citedDocIds: result.body.citedDocIds,
      },
      null,
      2
    ),
  }
}

export async function invokeBrief(
  args: BriefRequestBody,
  deps: BriefDeps,
  context?: { paymentHeader?: string | null }
): Promise<InvokeCatalogResult> {
  const result = await handleBrief(args, deps, context)
  if (result.status === 402) {
    return {
      ok: false,
      kind: 'payment_required',
      paymentRequired: result.body as Record<string, unknown>,
    }
  }
  if (result.status === 400 || result.status === 404 || result.status === 409) {
    return toClientError(result.status, result.body as Record<string, unknown>)
  }
  return {
    ok: true,
    structured: result.body as Record<string, unknown>,
    text: result.body.synthesis,
  }
}