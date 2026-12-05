import { handleHop, type HopRequestBody } from './handleHop'
import { createHopDeps } from './wire'

export const maxDuration = 60

function jsonResponse(status: number, body: unknown): Response {
  return Response.json(body, { status })
}

function readPaymentHeader(req: Request): string | null {
  return (
    req.headers.get('payment-signature') ??
    req.headers.get('PAYMENT-SIGNATURE') ??
    req.headers.get('x-payment') ??
    req.headers.get('X-PAYMENT')
  )
}

export async function POST(req: Request): Promise<Response> {
  let body: HopRequestBody
  try {
    body = (await req.json()) as HopRequestBody
  } catch {
    return jsonResponse(400, { error: 'Invalid JSON body' })
  }

  const resourceUrl = new URL(req.url).origin + '/api/hop'
  try {
    const deps = createHopDeps(resourceUrl)
    const result = await handleHop(body, deps, {
      paymentHeader: readPaymentHeader(req),
    })
    return jsonResponse(result.status, result.body)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
  if (message.includes('Missing ') || message.includes('must be')) {
      return jsonResponse(503, {
        error: 'hop_not_configured',
        detail: message,
      })
    }
    throw err
  }
}