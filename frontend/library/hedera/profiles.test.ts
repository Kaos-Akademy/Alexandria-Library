import { describe, it, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import {
  listHederaProfiles,
  resetHederaProfilesCache,
  hederaNetFromCaip2,
} from './profiles.js'
import { resetX402ResourceServers } from './x402.js'
import { createHopPaymentRequired } from './x402.js'

describe('hedera profiles', () => {
  const envSnapshot = { ...process.env }

  beforeEach(() => {
    resetHederaProfilesCache()
    resetX402ResourceServers()
  })

  afterEach(() => {
    process.env = { ...envSnapshot }
    resetHederaProfilesCache()
    resetX402ResourceServers()
  })

  it('hederaNetFromCaip2 maps mainnet and testnet', () => {
    assert.equal(hederaNetFromCaip2('hedera:mainnet'), 'mainnet')
    assert.equal(hederaNetFromCaip2('hedera:testnet'), 'testnet')
  })

  it('lists mainnet first when primary is mainnet and testnet prefix is set', () => {
    process.env.HEDERA_NETWORK = 'mainnet'
    process.env.HEDERA_OPERATOR_ID = '0.0.10978614'
    process.env.HEDERA_OPERATOR_KEY = '0x' + '11'.repeat(32)
    process.env.HEDERA_TOPIC_ID = '0.0.10978663'
    process.env.TESTNET_HEDERA_OPERATOR_ID = '0.0.11750471'
    process.env.TESTNET_HEDERA_OPERATOR_KEY = '0x' + '22'.repeat(32)
    process.env.TESTNET_HEDERA_TOPIC_ID = '0.0.11751354'

    const profiles = listHederaProfiles()
    assert.equal(profiles.length, 2)
    assert.equal(profiles[0].network, 'mainnet')
    assert.equal(profiles[1].network, 'testnet')
    assert.equal(profiles[0].operatorId, '0.0.10978614')
    assert.equal(profiles[1].operatorId, '0.0.11750471')
  })

  it('createHopPaymentRequired includes both accepts with mainnet first', async () => {
    process.env.HEDERA_NETWORK = 'mainnet'
    process.env.HEDERA_OPERATOR_ID = '0.0.10978614'
    process.env.HEDERA_OPERATOR_KEY = '0x' + '11'.repeat(32)
    process.env.HEDERA_TOPIC_ID = '0.0.10978663'
    process.env.HOP_PRICE_HBAR = '0.1'
    process.env.TESTNET_HEDERA_OPERATOR_ID = '0.0.11750471'
    process.env.TESTNET_HEDERA_OPERATOR_KEY = '0x' + '22'.repeat(32)
    process.env.TESTNET_HEDERA_TOPIC_ID = '0.0.11751354'

    const pr = await createHopPaymentRequired('https://example.test/api/hop', 10_000_000)
    const accepts = pr.accepts as { network?: string; payTo?: string }[]
    assert.ok(accepts.length >= 2)
    assert.equal(accepts[0]?.network, 'hedera:mainnet')
    assert.equal(accepts[0]?.payTo, '0.0.10978614')
    const testnet = accepts.find((a) => a.network === 'hedera:testnet')
    assert.equal(testnet?.payTo, '0.0.11750471')
  })
})