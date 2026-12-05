import AgentsContent from '@/components/agents/AgentsContent'
import {
  CATALOG_TOOL_DESCRIPTIONS,
  CATALOG_TOOL_IDS,
  catalogToolPriceHbarLabel,
} from '../../hedera/catalog'
import { hederaCaip2Network } from '../../hedera/x402'

export const metadata = {
  title: 'Agent API & MCP | Alexandria Library',
  description:
    'Paid MCP tools with verifiable receipts — resolve, record, checkClaim, brief, and getSourcedPassage.',
}

function siteOrigin(): string {
  const env = process.env.NEXT_PUBLIC_SITE_ORIGIN?.trim()
  if (env) return env.replace(/\/$/, '')
  return 'https://www.alexandrialib.online'
}

export default function AgentsPage() {
  const origin = siteOrigin()
  const networkLabel = hederaCaip2Network()

  const tools = CATALOG_TOOL_IDS.map((id) => ({
    id,
    priceLabel: catalogToolPriceHbarLabel(id),
    description: CATALOG_TOOL_DESCRIPTIONS[id],
    live: true,
  }))

  const sampleReceipt = JSON.stringify(
    {
      passage: '…',
      flowDocId: '1706.03762',
      sources: [
        {
          docId: '1706.03762',
          title: 'Attention Is All You Need',
          contentType: 'paper',
          txId: 'a1b2c3d4e5f6789012345678901234567890abcdef1234567890abcdef123456',
        },
      ],
      earnSequence: '12840',
      spendSequence: '12841',
      settlementTransactionId: '0.0.123456@1709123456.123456789',
      inferenceTransactionId: '0.0.123456@1709123457.987654321',
    },
    null,
    2
  )

  const mcpJson = JSON.stringify(
    {
      mcpServers: {
        alexandria: {
          url: `${origin}/api/mcp`,
        },
      },
    },
    null,
    2
  )

  const tryItArgs = JSON.stringify(
    {
      corpus: 'paper',
      hopId: 'team-demo-001',
      paperId: '1706.03762',
      sectionTitle: 'Abstract',
    },
    null,
    2
  )

  return (
    <AgentsContent
      tools={tools}
      networkLabel={networkLabel}
      origin={origin}
      sampleReceipt={sampleReceipt}
      mcpJson={mcpJson}
      tryItArgs={tryItArgs}
    />
  )
}