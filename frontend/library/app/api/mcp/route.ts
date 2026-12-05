import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { createHopDeps, MCP_RESOURCE_URL } from '../hop/wire'
import {
  createBriefDeps,
  createCheckClaimDeps,
  createRecordDeps,
  createResolveDeps,
} from '../catalog/wire'
import { createMcpServer } from './server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id, PAYMENT-SIGNATURE, X-PAYMENT',
}

function withCors(response: Response): Response {
  const headers = new Headers(response.headers)
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    headers.set(key, value)
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

function readPaymentHeader(req: Request): string | null {
  return (
    req.headers.get('PAYMENT-SIGNATURE')?.trim() ||
    req.headers.get('X-PAYMENT')?.trim() ||
    null
  )
}

async function handleMcpRequest(req: Request): Promise<Response> {
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  })
  const deps = createHopDeps(MCP_RESOURCE_URL)
  const server = createMcpServer({
    deps,
    catalogDeps: {
      resolve: createResolveDeps(MCP_RESOURCE_URL),
      record: createRecordDeps(MCP_RESOURCE_URL),
      checkClaim: createCheckClaimDeps(MCP_RESOURCE_URL),
      brief: createBriefDeps(MCP_RESOURCE_URL),
    },
    paymentHeader: readPaymentHeader(req),
  })
  await server.connect(transport)
  const response = await transport.handleRequest(req)
  return withCors(response)
}

export async function GET(req: Request): Promise<Response> {
  return handleMcpRequest(req)
}

export async function POST(req: Request): Promise<Response> {
  return handleMcpRequest(req)
}

export async function DELETE(req: Request): Promise<Response> {
  return handleMcpRequest(req)
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, { status: 204, headers: CORS_HEADERS })
}