/**
 * Confirms production hop/MCP endpoints return Hedera x402 402 without payment.
 *
 *   npm run prod:402
 * Optional: PROD_ORIGIN=https://www.alexandrialib.online
 */
const ORIGIN = (
  process.env.PROD_ORIGIN?.trim() || 'https://www.alexandrialib.online'
).replace(/\/$/, '')

const EXPECTED_NETWORK =
  process.env.PROD_HEDERA_NETWORK?.trim() || 'hedera:mainnet'
const EXPECTED_PAY_TO =
  process.env.PROD_HEDERA_PAY_TO?.trim() || '0.0.10978614'
const EXPECTED_TESTNET_NETWORK = 'hedera:testnet'
const EXPECTED_TESTNET_PAY_TO =
  process.env.PROD_TESTNET_HEDERA_PAY_TO?.trim() || '0.0.11750471'

const HOP_BODY = {
  corpus: 'book',
  hopId: `prod-402-${Date.now()}`,
  bookTitle: 'Pride and Prejudice',
}

async function checkHop(): Promise<void> {
  const res = await fetch(`${ORIGIN}/api/hop`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(HOP_BODY),
  })
  if (res.status !== 402) {
    throw new Error(`/api/hop expected 402, got ${res.status}`)
  }
  const body = (await res.json()) as {
    x402Version?: number
    accepts?: { scheme?: string; network?: string; payTo?: string }[]
  }
  if (body.x402Version !== 2) throw new Error('hop 402 missing x402Version 2')
  const a = body.accepts?.[0]
  if (a?.scheme !== 'exact' || a.network !== EXPECTED_NETWORK) {
    throw new Error(
      `hop 402 expected network ${EXPECTED_NETWORK}, got ${a?.network ?? 'missing'}`
    )
  }
  if (a?.payTo !== EXPECTED_PAY_TO) {
    throw new Error(
      `hop 402 expected payTo ${EXPECTED_PAY_TO}, got ${a?.payTo ?? 'missing'}`
    )
  }
  const testnetAccept = body.accepts?.find(
    (row) => row.network === EXPECTED_TESTNET_NETWORK
  )
  if (testnetAccept?.scheme !== 'exact') {
    throw new Error('hop 402 missing hedera:testnet accept')
  }
  if (testnetAccept.payTo !== EXPECTED_TESTNET_PAY_TO) {
    throw new Error(
      `hop 402 testnet payTo expected ${EXPECTED_TESTNET_PAY_TO}, got ${testnetAccept.payTo ?? 'missing'}`
    )
  }
}

async function checkMcpInit(): Promise<void> {
  const initBody = {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'prod-402', version: '1.0.0' },
    },
  }
  const res = await fetch(`${ORIGIN}/api/mcp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify(initBody),
  })
  if (!res.ok && res.status !== 200) {
    throw new Error(`/api/mcp initialize failed: ${res.status}`)
  }
}

async function main(): Promise<void> {
  await checkHop()
  await checkMcpInit()
  console.log(`\nPASS  prod:402  ${ORIGIN}\n`)
}

main().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err)
  console.error(`\nFAIL  prod:402\n${msg}`)
  process.exit(1)
})