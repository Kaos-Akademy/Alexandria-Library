import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { HCS_MESSAGE_MAX_BYTES } from '../../../hedera/ledger.js'
import { handleHop, type HopDeps, type HopRequestBody } from './handleHop.js'

const OPERATOR = '0.0.1'
const INFERENCE_PAYEE = '0.0.inference'
const PRICE = 100_000_000
const INFERENCE = 10_000_000
const TX = '0.0.1@1.1'
const PAYMENT_HEADER = 'base64-payment'

const paymentRequiredBody = {
  x402Version: 2,
  resource: { url: '/api/hop', description: 'hop', mimeType: 'application/json' },
  accepts: [
    {
      scheme: 'exact',
      network: 'hedera:testnet',
      asset: '0.0.0',
      amount: String(PRICE),
      payTo: OPERATOR,
      maxTimeoutSeconds: 180,
      extra: { feePayer: '0.0.9' },
    },
  ],
}

function makeDeps(overrides: Partial<HopDeps> = {}): HopDeps & {
  counts: {
    settle: number
    verifyMirror: number
    findEarn: number
    fetchBook: number
    fetchPaper: number
    generate: number
    payInference: number
    writeLedgerPair: number
  }
  order: string[]
  spendCounterparty?: string
} {
  const counts = {
    settle: 0,
    verifyMirror: 0,
    findEarn: 0,
    fetchBook: 0,
    fetchPaper: 0,
    generate: 0,
    payInference: 0,
    writeLedgerPair: 0,
  }
  const order: string[] = []
  let spendCounterparty: string | undefined

  const base: HopDeps = {
    operatorId: OPERATOR,
    priceTinybars: PRICE,
    inferenceCostTinybars: INFERENCE,
    getPaymentRequired: async () => paymentRequiredBody,
    settlePayment: async () => {
      counts.settle++
      order.push('settle')
      return {
        ok: true,
        transactionId: TX,
        payer: '0.0.payer',
        network: 'testnet',
      }
    },
    verifyMirror: async () => {
      counts.verifyMirror++
      order.push('verifyMirror')
      return {
        ok: true,
        payment: {
          payerAccountId: '0.0.payer',
          amountTinybars: PRICE,
        },
        network: 'testnet',
        operatorId: OPERATOR,
        inferencePayeeAccountId: INFERENCE_PAYEE,
      }
    },
    findEarn: async () => {
      counts.findEarn++
      order.push('findEarn')
      return null
    },
    fetchBook: async () => {
      counts.fetchBook++
      order.push('fetchBook')
      return {
        bookTitle: 'Pride and Prejudice',
        author: 'Jane Austen',
        excerpt: 'It is a truth universally acknowledged.',
      }
    },
    fetchPaper: async () => {
      counts.fetchPaper++
      order.push('fetchPaper')
      return null
    },
    generate: async ({ flowDocId, title }) => {
      counts.generate++
      order.push('generate')
      return {
        passage: 'Synthesized passage.',
        citation: {
          title,
          author: 'Jane Austen',
          documentId: flowDocId,
        },
      }
    },
    payInference: async () => {
      counts.payInference++
      order.push('payInference')
      return { ok: true, transactionId: '0.0.1@2.2' }
    },
    inferencePayeeAccountId: INFERENCE_PAYEE,
    writeLedgerPair: async (earn, spend) => {
      counts.writeLedgerPair++
      order.push('writeLedgerPair')
      spendCounterparty = spend.counterparty
      void earn
      return { earnSequence: '101', spendSequence: '102' }
    },
    lookupDocumentTxId: async () => null,
    ...overrides,
  }

  return { ...base, counts, order, get spendCounterparty() { return spendCounterparty } }
}

const bookBody: HopRequestBody = {
  corpus: 'book',
  hopId: 'hop-1',
  bookTitle: 'Pride and Prejudice',
}

describe('handleHop', () => {
  it('returns x402 PaymentRequired without header and skips side effects', async () => {
    const deps = makeDeps()
    const r = await handleHop(
      { corpus: 'book', hopId: 'hop-1', bookTitle: 'X' },
      deps
    )
    assert.equal(r.status, 402)
    if (r.status === 402) {
      assert.equal(r.body.x402Version, 2)
      assert.equal(r.body.accepts[0]?.scheme, 'exact')
      assert.equal(r.body.accepts[0]?.network, 'hedera:testnet')
    }
    assert.equal(deps.counts.settle, 0)
    assert.equal(deps.counts.fetchBook, 0)
    assert.equal(deps.counts.generate, 0)
    assert.equal(deps.counts.payInference, 0)
    assert.equal(deps.counts.writeLedgerPair, 0)
  })

  it('returns 402 when settle fails', async () => {
    const deps = makeDeps({
      settlePayment: async () => ({ ok: false, reason: 'settle_failed' }),
    })
    const r = await handleHop(bookBody, deps, {
      paymentHeader: PAYMENT_HEADER,
    })
    assert.equal(r.status, 402)
    if (r.status === 402) assert.equal(r.body.error, 'settle_failed')
    assert.equal(deps.counts.fetchBook, 0)
  })

  it('returns 404 when archive missing without ledger writes', async () => {
    const deps = makeDeps({
      fetchBook: async () => {
        deps.counts.fetchBook++
        return null
      },
    })
    const r = await handleHop(bookBody, deps, {
      paymentHeader: PAYMENT_HEADER,
    })
    assert.equal(r.status, 404)
    if (r.status === 404) {
      assert.equal(r.body.paid, true)
      assert.equal(r.body.transactionId, TX)
    }
    assert.equal(deps.counts.generate, 0)
    assert.equal(deps.counts.payInference, 0)
    assert.equal(deps.counts.writeLedgerPair, 0)
  })

  it('allows retry after 404 when document appears', async () => {
    let hits = 0
    const deps = makeDeps({
      fetchBook: async () => {
        deps.counts.fetchBook++
        hits++
        return hits < 2
          ? null
          : {
              bookTitle: 'Pride and Prejudice',
              author: 'Jane Austen',
              excerpt: 'Hello',
            }
      },
    })
    const missing = await handleHop(bookBody, deps, {
      paymentHeader: PAYMENT_HEADER,
    })
    assert.equal(missing.status, 404)
    const ok = await handleHop(
      { ...bookBody, settledTransactionId: TX },
      deps
    )
    assert.equal(ok.status, 200)
    assert.equal(deps.counts.settle, 1)
  })

  it('returns 409 when earn already exists', async () => {
    const deps = makeDeps({
      findEarn: async () => ({ type: 'earn', hopId: 'hop-1' }),
    })
    const r = await handleHop(bookBody, deps, {
      paymentHeader: PAYMENT_HEADER,
    })
    assert.equal(r.status, 409)
    assert.equal(deps.counts.generate, 0)
    assert.equal(deps.counts.payInference, 0)
  })

  it('happy path: settle, mirror, fetch, generate, ledger pair', async () => {
    const deps = makeDeps()
    const r = await handleHop(bookBody, deps, {
      paymentHeader: PAYMENT_HEADER,
    })
    assert.equal(r.status, 200)
    assert.deepEqual(deps.order, [
      'settle',
      'verifyMirror',
      'findEarn',
      'fetchBook',
      'generate',
      'payInference',
      'writeLedgerPair',
    ])
    assert.equal(deps.spendCounterparty, INFERENCE_PAYEE)
    const earnJson = JSON.stringify({
      type: 'earn',
      hopId: 'hop-1',
      timestamp: new Date().toISOString(),
      agentId: OPERATOR,
      amount: PRICE,
      hbar: '1.00000000',
      counterparty: '0.0.payer',
      flowDocId: 'Pride and Prejudice',
    })
    assert.ok(Buffer.byteLength(earnJson, 'utf8') < HCS_MESSAGE_MAX_BYTES)
  })

  it('happy path paper uses fetchPaper only', async () => {
    const deps = makeDeps({
      fetchBook: async () => {
        throw new Error('fetchBook should not run')
      },
      fetchPaper: async () => {
        deps.counts.fetchPaper++
        return {
          paperId: 'arxiv:1234',
          title: 'Paper',
          authors: ['Einstein'],
          contentType: 'paper',
          excerpt: 'E=mc^2',
        }
      },
    })
    const r = await handleHop(
      {
        corpus: 'paper',
        hopId: 'hop-p',
        paperId: 'arxiv:1234',
      },
      deps,
      { paymentHeader: PAYMENT_HEADER }
    )
    assert.equal(r.status, 200)
    assert.equal(deps.counts.fetchBook, 0)
    assert.equal(deps.counts.fetchPaper, 1)
  })

  it('rejects overlong hopId with 400 without settle', async () => {
    const deps = makeDeps()
    const longId = 'x'.repeat(101)
    const r = await handleHop(
      {
        corpus: 'book',
        hopId: longId,
        bookTitle: 'X',
      },
      deps,
      { paymentHeader: PAYMENT_HEADER }
    )
    assert.equal(r.status, 400)
    assert.equal(deps.counts.settle, 0)
  })
})