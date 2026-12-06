import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { catalogReadPriceTinybars } from '../../../hedera/catalog.js'
import { handleResolve, type ResolveDeps } from './resolve.js'
import { handleCheckClaim, type CheckClaimDeps } from './checkClaim.js'
import type { PaidGateDeps } from './paidGate.js'

const OPERATOR = '0.0.1'
const READ_PRICE = catalogReadPriceTinybars()
const HOP_PRICE = 100_000_000
const INFERENCE = 10_000_000
const TX = '0.0.1@9.9'
const PAYMENT_HEADER = 'base64-payment'

const paymentRequiredBody = {
  x402Version: 2,
  accepts: [{ scheme: 'exact', amount: String(READ_PRICE) }],
}

function baseGate(overrides: Partial<PaidGateDeps> = {}): PaidGateDeps {
  return {
    getPaymentRequired: async () => paymentRequiredBody,
    settlePayment: async () => ({
      ok: true as const,
      transactionId: TX,
      payer: '0.0.payer',
      network: 'testnet' as const,
    }),
    verifyMirror: async () => ({
      ok: true as const,
      payment: {
        payerAccountId: '0.0.payer',
        amountTinybars: READ_PRICE,
      },
      network: 'testnet' as const,
      operatorId: OPERATOR,
      inferencePayeeAccountId: '0.0.inf',
    }),
    findEarn: async () => null,
    ...overrides,
  }
}

function makeResolveDeps(overrides: Partial<ResolveDeps> = {}): ResolveDeps {
  return {
    ...baseGate(),
    operatorId: OPERATOR,
    inferencePayeeAccountId: '0.0.inf',
    inferenceCostTinybars: 0,
    writeLedgerPair: async () => ({
      earnSequence: '1',
      spendSequence: '2',
    }),
    search: async () => [
      {
        docId: '1706.03762',
        title: 'Attention',
        contentType: 'paper',
        txId: 'abc',
        authors: ['Vaswani'],
        year: 2017,
        summary: 'Transformers',
      },
    ],
    ...overrides,
  }
}

describe('catalog tools', () => {
  it('resolve returns 402 without payment and skips search', async () => {
    let searched = 0
    const deps = makeResolveDeps({
      search: async () => {
        searched++
        return []
      },
    })
    const r = await handleResolve(
      { jobId: 'job-1', query: 'attention' },
      deps
    )
    assert.equal(r.status, 402)
    assert.equal(searched, 0)
  })

  it('resolve paid miss writes no ledger', async () => {
    let ledger = 0
    const deps = makeResolveDeps({
      search: async () => [],
      writeLedgerPair: async () => {
        ledger++
        return { earnSequence: '1', spendSequence: '2' }
      },
    })
    const r = await handleResolve(
      { jobId: 'job-miss', query: 'nothing' },
      deps,
      { paymentHeader: PAYMENT_HEADER }
    )
    assert.equal(r.status, 404)
    assert.equal(ledger, 0)
  })

  it('checkClaim rejects model citations outside opened docs', async () => {
    const deps: CheckClaimDeps = {
      ...baseGate({
        verifyMirror: async () => ({
          ok: true,
          payment: {
            payerAccountId: '0.0.payer',
            amountTinybars: HOP_PRICE,
          },
          network: 'testnet' as const,
          operatorId: OPERATOR,
          inferencePayeeAccountId: '0.0.inf',
        }),
      }),
      operatorId: OPERATOR,
      inferencePayeeAccountId: '0.0.inf',
      inferenceCostTinybars: INFERENCE,
      payInference: async () => ({ ok: true, transactionId: '0.0.1@2.2' }),
      writeLedgerPair: async () => ({
        earnSequence: '1',
        spendSequence: '2',
      }),
      retrieve: async () => [
        {
          docId: '1706.03762',
          title: 'Attention',
          contentType: 'paper',
          txId: null,
          excerpt: 'We propose transformers.',
        },
      ],
      generate: async () => ({
        verdict: 'supported',
        rationale: 'Matches excerpt.',
        citedDocIds: ['9999.99999'],
      }),
    }
    const r = await handleCheckClaim(
      { jobId: 'claim-1', claim: 'Transformers work.' },
      deps,
      { paymentHeader: PAYMENT_HEADER }
    )
    assert.equal(r.status, 400)
    if (r.status === 400) {
      assert.match(r.body.error, /not opened/)
    }
  })
})