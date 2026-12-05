import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  assessPayment,
  findEarnInMessages,
  mirrorTransactionQueryPath,
  normalizeTransactionId,
  NETWORK_FEE_ACCOUNTS,
  type MirrorTransaction,
} from './payment.js'

const OPERATOR = '0.0.11750471'
const PAYER = '0.0.99990001'
const HOP = 'hop-test-1'
const MIN = 100_000_000

function tx(
  overrides: Partial<MirrorTransaction> & {
    creditTinybars?: number
    payer?: string
  }
): MirrorTransaction {
  const {
    creditTinybars = MIN,
    payer = PAYER,
    transfers: overrideTransfers,
    ...rest
  } = overrides

  const transfers = overrideTransfers ?? [
    { account: OPERATOR, amount: creditTinybars },
    { account: payer, amount: -creditTinybars },
    { account: '0.0.802', amount: 50_000 },
  ]

  return {
    result: 'SUCCESS',
    name: 'CRYPTOTRANSFER',
    transfers,
    ...rest,
  }
}

describe('normalizeTransactionId', () => {
  it('maps @ form to mirror hyphen form', () => {
    assert.equal(
      normalizeTransactionId('0.0.14806@1702504203.153278487'),
      '0.0.14806-1702504203-153278487'
    )
  })
})

describe('mirrorTransactionQueryPath', () => {
  it('includes nonce=0', () => {
    assert.match(
      mirrorTransactionQueryPath('0.0.1@1.1'),
      /\?nonce=0$/
    )
  })
})

describe('assessPayment', () => {
  it('accepts external payer with operator credit', () => {
    const r = assessPayment(tx({}), {
      operatorId: OPERATOR,
      minTinybars: MIN,
    })
    assert.equal(r.ok, true)
    if (r.ok) {
      assert.equal(r.payerAccountId, PAYER)
      assert.equal(r.amountTinybars, MIN)
    }
  })

  it('rejects underpaid payer debit', () => {
    const r = assessPayment(
      tx({
        transfers: [
          { account: OPERATOR, amount: MIN - 1 },
          { account: PAYER, amount: -(MIN - 1) },
        ],
      }),
      { operatorId: OPERATOR, minTinybars: MIN }
    )
    assert.equal(r.ok, false)
    if (!r.ok) assert.equal(r.reason, 'underpaid')
  })

  it('rejects short operator credit', () => {
    const r = assessPayment(
      tx({
        transfers: [
          { account: OPERATOR, amount: MIN - 1 },
          { account: PAYER, amount: -MIN },
        ],
      }),
      { operatorId: OPERATOR, minTinybars: MIN }
    )
    assert.equal(r.ok, false)
    if (!r.ok) assert.equal(r.reason, 'no_credit')
  })

  it('does not treat network fee account as payer', () => {
    const feeAccount = [...NETWORK_FEE_ACCOUNTS][0]
    const r = assessPayment(
      tx({
        transfers: [
          { account: OPERATOR, amount: MIN },
          { account: feeAccount, amount: -MIN },
          { account: PAYER, amount: -50_000 },
        ],
      }),
      { operatorId: OPERATOR, minTinybars: MIN }
    )
    assert.equal(r.ok, false)
    if (!r.ok) assert.equal(r.reason, 'underpaid')
  })

  it('ignores memo (x402 does not require hop memo on chain)', () => {
    const r = assessPayment(
      tx({
        memo_base64: Buffer.from('unrelated', 'utf8').toString('base64'),
      }),
      { operatorId: OPERATOR, minTinybars: MIN }
    )
    assert.equal(r.ok, true)
  })

  it('rejects non-success result', () => {
    const r = assessPayment(tx({ result: 'INSUFFICIENT_PAYER_BALANCE' }), {
      operatorId: OPERATOR,
      minTinybars: MIN,
    })
    assert.equal(r.ok, false)
    if (!r.ok) assert.equal(r.reason, 'not_success')
  })

  it('rejects non-transfer name', () => {
    const r = assessPayment(tx({ name: 'CONSENSUS_SUBMIT_MESSAGE' }), {
      operatorId: OPERATOR,
      minTinybars: MIN,
    })
    assert.equal(r.ok, false)
    if (!r.ok) assert.equal(r.reason, 'not_transfer')
  })
})

describe('findEarnInMessages', () => {
  const earnPayload = {
    type: 'earn' as const,
    hopId: HOP,
    timestamp: new Date().toISOString(),
    agentId: OPERATOR,
    amount: MIN,
    hbar: '1.00000000',
    counterparty: PAYER,
  }

  it('finds earn in second page batch', () => {
    const spend = {
      type: 'spend' as const,
      hopId: 'other',
      timestamp: new Date().toISOString(),
      agentId: OPERATOR,
      amount: 1,
      hbar: '0.00000001',
      counterparty: 'inference',
    }
    const spendMsg = Buffer.from(JSON.stringify(spend), 'utf8').toString(
      'base64'
    )
    const earnMsg = Buffer.from(JSON.stringify(earnPayload), 'utf8').toString(
      'base64'
    )
    const page1 = [{ message: spendMsg }]
    const page2 = [{ message: earnMsg }]
    assert.equal(findEarnInMessages(page1, HOP), null)
    assert.ok(findEarnInMessages(page2, HOP))
  })
})