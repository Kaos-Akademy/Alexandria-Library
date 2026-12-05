/**
 * Public production MCP smoke: official Streamable HTTP client + unpaid tool call.
 *
 *   npm run mcp:public
 * Optional: PROD_ORIGIN=https://www.alexandrialib.online
 * Optional: EXPECT_PAY_TO=0.0.xxx (defaults to HEDERA_OPERATOR_ID from .env.local)
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { loadLibraryEnv, requireEnv } from '../hedera/env.js'

const ORIGIN = (
  process.env.PROD_ORIGIN?.trim() || 'https://www.alexandrialib.online'
).replace(/\/$/, '')

const TOOL_NAME = 'getSourcedPassage'

function expectedPayTo(): string | undefined {
  const explicit = process.env.EXPECT_PAY_TO?.trim()
  if (explicit) return explicit
  loadLibraryEnv()
  try {
    return requireEnv('HEDERA_OPERATOR_ID')
  } catch {
    return undefined
  }
}

async function main(): Promise<void> {
  const mcpUrl = `${ORIGIN}/api/mcp`
  const client = new Client(
    { name: 'mcp-public-smoke', version: '1.0.0' },
    { capabilities: {} }
  )

  const transport = new StreamableHTTPClientTransport(new URL(mcpUrl))
  await client.connect(transport)

  const { tools } = await client.listTools()
  const tool = tools?.find((t) => t.name === TOOL_NAME)
  if (!tool) {
    throw new Error(`missing tool ${TOOL_NAME}`)
  }
  if (tool.annotations?.readOnlyHint === true) {
    throw new Error(`${TOOL_NAME} must not be readOnlyHint`)
  }

  const hopId = `mcp-public-${Date.now()}`
  const result = await client.callTool({
    name: TOOL_NAME,
    arguments: {
      corpus: 'book',
      hopId,
      bookTitle: 'Pride and Prejudice',
    },
  })

  if (!result.isError) {
    throw new Error('expected isError true for unpaid getSourcedPassage')
  }

  const firstText = result.content?.find(
    (c): c is { type: 'text'; text: string } =>
      typeof c === 'object' &&
      c !== null &&
      'type' in c &&
      c.type === 'text' &&
      'text' in c &&
      typeof (c as { text: unknown }).text === 'string'
  )
  if (!firstText?.text) {
    throw new Error('tool error missing text content')
  }

  let paymentRequired: {
    x402Version?: number
    accepts?: { scheme?: string; network?: string; payTo?: string }[]
  }
  try {
    paymentRequired = JSON.parse(firstText.text) as typeof paymentRequired
  } catch {
    throw new Error('tool error text is not PaymentRequired JSON')
  }

  if (paymentRequired.x402Version !== 2) {
    throw new Error('PaymentRequired missing x402Version 2')
  }
  const accept = paymentRequired.accepts?.[0]
  if (accept?.scheme !== 'exact') {
    throw new Error('PaymentRequired not exact scheme')
  }
  if (!accept.network?.includes('hedera')) {
    throw new Error('PaymentRequired not hedera network')
  }

  const payTo = expectedPayTo()
  if (payTo && accept.payTo !== payTo) {
    throw new Error(`payTo mismatch: ${accept.payTo} !== ${payTo}`)
  }

  await transport.close()
  console.log(`\nPASS  mcp public  ${mcpUrl}\n`)
}

main().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err)
  console.error(`\nFAIL  mcp public\n${msg}`)
  process.exit(1)
})