import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { HopDeps } from '../hop/handleHop.js'
import {
  GET_SOURCED_PASSAGE_TOOL,
  invokeGetSourcedPassage,
} from './invokeGetSourcedPassage.js'
import { createMcpServer, type CatalogDeps } from './server.js'
import type { ResolveDeps } from '../catalog/resolve.js'
import type { RecordDeps } from '../catalog/record.js'
import type { CheckClaimDeps } from '../catalog/checkClaim.js'
import type { BriefDeps } from '../catalog/brief.js'

const OPERATOR = '0.0.1'
const PRICE = 50_000_000
const INFERENCE = 5_000_000

const paymentRequiredBody = {
  x402Version: 2,
  accepts: [
    {
      scheme: 'exact',
      network: 'hedera:testnet',
      asset: '0.0.0',
      amount: String(PRICE),
      payTo: OPERATOR,
    },
  ],
}

function makeDeps(overrides: Partial<HopDeps> = {}): HopDeps {
  return {
    operatorId: OPERATOR,
    priceTinybars: PRICE,
    inferenceCostTinybars: INFERENCE,
    getPaymentRequired: async () => paymentRequiredBody,
    settlePayment: async () => ({
      ok: true as const,
      transactionId: '0.0.1@1.1',
      payer: '0.0.payer',
      network: 'testnet' as const,
    }),
    verifyMirror: async () => ({
      ok: true as const,
      payment: {
        payerAccountId: '0.0.payer',
        amountTinybars: PRICE,
      },
      network: 'testnet' as const,
      operatorId: OPERATOR,
      inferencePayeeAccountId: '0.0.inf',
    }),
    findEarn: async () => null,
    fetchBook: async () => ({
      bookTitle: 'Test Book',
      author: 'Author',
      excerpt: 'Excerpt text.',
    }),
    fetchPaper: async () => null,
    generate: async ({ flowDocId, title }) => ({
      passage: 'Passage.',
      citation: { title, author: 'Author', documentId: flowDocId },
    }),
    payInference: async () => ({ ok: true, transactionId: '0.0.1@2.2' }),
    inferencePayeeAccountId: '0.0.inf',
    writeLedgerPair: async () => ({
      earnSequence: '1',
      spendSequence: '2',
    }),
    lookupDocumentTxId: async () => null,
    ...overrides,
  }
}

function stubCatalogDeps(): CatalogDeps {
  const gate = {
    getPaymentRequired: async () => paymentRequiredBody,
    settlePayment: async () => ({
      ok: true as const,
      transactionId: '0.0.1@1.1',
      payer: '0.0.payer',
      network: 'testnet' as const,
    }),
    verifyMirror: async () => ({
      ok: true as const,
      payment: {
        payerAccountId: '0.0.payer',
        amountTinybars: PRICE,
      },
      network: 'testnet' as const,
      operatorId: OPERATOR,
      inferencePayeeAccountId: '0.0.inf',
    }),
    findEarn: async () => null,
    writeLedgerPair: async () => ({
      earnSequence: '1',
      spendSequence: '2',
    }),
  }
  const shared = {
    operatorId: OPERATOR,
    inferencePayeeAccountId: '0.0.inf',
    inferenceCostTinybars: INFERENCE,
    priceTinybars: PRICE,
    payInference: async () => ({ ok: true, transactionId: '0.0.1@2.2' }),
    ...gate,
  }
  return {
    resolve: {
      ...shared,
      inferenceCostTinybars: 0,
      search: async () => [],
    } as ResolveDeps,
    record: {
      ...shared,
      inferenceCostTinybars: 0,
      loadRecord: async () => null,
      loadCitations: async () => [],
    } as RecordDeps,
    checkClaim: {
      ...shared,
      retrieve: async () => [],
      generate: async () => ({
        verdict: 'not_in_archive',
        rationale: 'n/a',
        citedDocIds: [],
      }),
    } as CheckClaimDeps,
    brief: {
      ...shared,
      retrieve: async () => [],
      generate: async () => ({ synthesis: 'n/a', citedDocIds: [] }),
    } as BriefDeps,
  }
}

describe('getSourcedPassage MCP tool', () => {
  it('exports tool name getSourcedPassage', () => {
    assert.equal(GET_SOURCED_PASSAGE_TOOL, 'getSourcedPassage')
  })

  it('unpaid invoke returns payment_required x402 shape', async () => {
    let settleCalls = 0
    const deps = makeDeps({
      settlePayment: async () => {
        settleCalls++
        return {
          ok: true,
          transactionId: 'x',
          payer: 'p',
          network: 'testnet' as const,
        }
      },
    })
    const r = await invokeGetSourcedPassage(
      { corpus: 'book', hopId: 'mcp-1', bookTitle: 'X' },
      deps
    )
    assert.equal(r.ok, false)
    if (!r.ok) {
      assert.equal(r.kind, 'payment_required')
      const body = r.paymentRequired
      assert.equal(body.x402Version, 2)
      const accept = (body.accepts as { scheme: string; network: string }[])[0]
      assert.equal(accept.scheme, 'exact')
      assert.equal(accept.network, 'hedera:testnet')
    }
    assert.equal(settleCalls, 0)
  })

  it('createMcpServer registers getSourcedPassage', () => {
    const server = createMcpServer({
      deps: makeDeps(),
      catalogDeps: stubCatalogDeps(),
    })
    assert.ok(server)
  })
})