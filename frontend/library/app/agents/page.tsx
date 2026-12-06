import AgentsContent from '@/components/agents/AgentsContent'
import {
  HOL_REGISTRY_PROFILE_URL,
  HOL_STATUS_BADGE_IMAGE_URL,
  HOL_TRUST_BADGE_IMAGE_URL,
} from '@/lib/holRegistry'
import {
  CATALOG_TOOL_DESCRIPTIONS,
  CATALOG_TOOL_IDS,
  catalogToolPriceHbarLabel,
} from '../../hedera/catalog'
import { hederaCaip2Network } from '../../hedera/x402'
import { listPublicHederaProfiles } from '../../hedera/profiles'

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

  const publicProfiles = listPublicHederaProfiles()
  const testnetProfile = publicProfiles.find((p) => p.network === 'testnet')
  const testnetSignerSnippet = testnetProfile
    ? `import { PrivateKey } from '@hiero-ledger/sdk'
import { x402Client } from '@x402/core/client'
import { x402HTTPClient } from '@x402/core/http'
import { createClientHederaSigner } from '@x402/hedera'
import { ExactHederaScheme } from '@x402/hedera/exact/client'

const signer = createClientHederaSigner(accountId, privateKey, {
  network: '${testnetProfile.caip2}',
})
const http = new x402HTTPClient(
  new x402Client()
    .setSpendControls(false)
    .register('hedera:*', new ExactHederaScheme(signer))
)
// Unpaid MCP call → parse PaymentRequired from tool error.
// Pick accepts[] where network === '${testnetProfile.caip2}' (not mainnet accepts[0]).
// Retry POST ${origin}/api/mcp with PAYMENT-SIGNATURE or X-PAYMENT.`
    : ''

  return (
    <AgentsContent
      tools={tools}
      networkLabel={networkLabel}
      testnetProfile={testnetProfile ?? null}
      testnetSignerSnippet={testnetSignerSnippet}
      origin={origin}
      holRegistryProfileUrl={HOL_REGISTRY_PROFILE_URL}
      holTrustBadgeImageUrl={HOL_TRUST_BADGE_IMAGE_URL}
      holStatusBadgeImageUrl={HOL_STATUS_BADGE_IMAGE_URL}
      sampleReceipt={sampleReceipt}
      mcpJson={mcpJson}
      tryItArgs={tryItArgs}
    />
  )
}