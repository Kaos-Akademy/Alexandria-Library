export const ALEXANDRIA_ENS_NAME = 'alexandrialibrary.eth'

export const PRODUCTION_ORIGIN = 'https://www.alexandrialib.online'

export type AlexandriaEnsTextRecords = {
  'agent-endpoint[mcp]': string
  'agent-endpoint[web]': string
  'agent-context': string
}

export function productionMcpUrl(origin = PRODUCTION_ORIGIN): string {
  const base = origin.replace(/\/$/, '')
  return `${base}/api/mcp`
}

export function productionWebUrl(origin = PRODUCTION_ORIGIN): string {
  return origin.replace(/\/$/, '')
}

export function buildAgentContext(input: {
  operatorId: string
  networkCaip2: string
  origin?: string
}): string {
  const origin = input.origin ?? PRODUCTION_ORIGIN
  return [
    'Alexandria Librarian: agent-reachable archive passages with citations.',
    `Pay HBAR via x402 scheme exact on ${input.networkCaip2} (payTo ${input.operatorId}).`,
    `MCP Streamable HTTP: ${productionMcpUrl(origin)}`,
    `Web: ${productionWebUrl(origin)}`,
    'MCP tools (paid via x402 exact HBAR): resolve, record, getSourcedPassage, checkClaim, brief.',
    'Unpaid MCP calls return a tool error (not HTTP 402); error text is x402 PaymentRequired JSON. Retry the MCP HTTP request with PAYMENT-SIGNATURE or X-PAYMENT after signing.',
    'ENS keys: agent-endpoint[mcp], agent-endpoint[web], agent-context.',
  ].join(' ')
}

export function buildAlexandriaEnsTextRecords(input: {
  operatorId: string
  networkCaip2: string
  origin?: string
}): AlexandriaEnsTextRecords {
  const origin = input.origin ?? PRODUCTION_ORIGIN
  return {
    'agent-endpoint[mcp]': productionMcpUrl(origin),
    'agent-endpoint[web]': productionWebUrl(origin),
    'agent-context': buildAgentContext(input),
  }
}