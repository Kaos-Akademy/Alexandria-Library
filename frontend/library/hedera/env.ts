import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  AccountId,
  Client,
  PrivateKey,
} from '@hiero-ledger/sdk'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const libraryRoot = path.resolve(__dirname, '..')

export function loadLibraryEnv(): void {
  const envPath = path.join(libraryRoot, '.env.local')
  if (!fs.existsSync(envPath)) return
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq < 0) continue
    const key = trimmed.slice(0, eq).trim()
    let val = trimmed.slice(eq + 1).trim()
    val = val.replace(/^["']|["']$/g, '')
    if (!key) continue
    if (process.env[key]) continue
    process.env[key] = val
  }
}

export function requireEnv(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new Error(`Missing ${name} — set it in frontend/library/.env.local`)
  }
  return value
}

export function hederaNetwork(): 'testnet' | 'mainnet' | 'previewnet' {
  const raw = (process.env.HEDERA_NETWORK ?? 'testnet').toLowerCase()
  if (raw === 'mainnet') return 'mainnet'
  if (raw === 'previewnet') return 'previewnet'
  return 'testnet'
}

export function mirrorApiBase(network = hederaNetwork()): string {
  const host =
    network === 'mainnet'
      ? 'mainnet.mirrornode.hedera.com'
      : network === 'previewnet'
        ? 'previewnet.mirrornode.hedera.com'
        : 'testnet.mirrornode.hedera.com'
  return `https://${host}/api/v1`
}

export function hashscanBase(network = hederaNetwork()): string {
  const segment =
    network === 'mainnet'
      ? 'mainnet'
      : network === 'previewnet'
        ? 'previewnet'
        : 'testnet'
  return `https://hashscan.io/${segment}`
}

export function parseOperatorPrivateKey(hexKey: string): PrivateKey {
  const normalized = hexKey.trim()
  try {
    return PrivateKey.fromStringECDSA(normalized)
  } catch {
    throw new Error(
      'HEDERA_OPERATOR_KEY must be a HEX-encoded ECDSA private key (0x...)'
    )
  }
}

export function createHederaClient(): Client {
  const operatorId = AccountId.fromString(requireEnv('HEDERA_OPERATOR_ID'))
  const operatorKey = parseOperatorPrivateKey(requireEnv('HEDERA_OPERATOR_KEY'))
  const network = hederaNetwork()
  const client =
    network === 'mainnet'
      ? Client.forMainnet()
      : network === 'previewnet'
        ? Client.forPreviewnet()
        : Client.forTestnet()
  client.setOperator(operatorId, operatorKey)
  return client
}

export async function mirrorGet(
  pathSuffix: string,
  network = hederaNetwork()
): Promise<Response> {
  const url = `${mirrorApiBase(network)}${pathSuffix}`
  const res = await fetch(url, { headers: { Accept: 'application/json' } })
  return res
}