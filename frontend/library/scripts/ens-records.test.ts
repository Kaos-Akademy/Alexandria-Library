import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  ALEXANDRIA_ENS_NAME,
  buildAlexandriaEnsTextRecords,
  PRODUCTION_ORIGIN,
} from './ens-records.js'

describe('ENS record shape (offline)', () => {
  it('uses alexandrialibrary.eth name constant', () => {
    assert.equal(ALEXANDRIA_ENS_NAME, 'alexandrialibrary.eth')
  })

  it('agent-context includes payTo and x402', () => {
    const records = buildAlexandriaEnsTextRecords({
      operatorId: '0.0.12345',
      networkCaip2: 'hedera:testnet',
    })
    assert.ok(records['agent-context'].includes('0.0.12345'))
    assert.ok(records['agent-context'].toLowerCase().includes('x402'))
    assert.equal(
      records['agent-endpoint[mcp]'],
      `${PRODUCTION_ORIGIN}/api/mcp`
    )
    assert.equal(records['agent-endpoint[web]'], PRODUCTION_ORIGIN)
    assert.ok(records['agent-context'].includes('tool error'))
    assert.ok(records['agent-context'].includes('PaymentRequired'))
    assert.ok(records['agent-context'].includes('PAYMENT-SIGNATURE'))
  })
})