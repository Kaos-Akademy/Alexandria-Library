import { http } from 'viem'

/** Prefer ETH_MAINNET_RPC_URL; viem's default is often rate-limited for CI/agents. */
export function ethMainnetRpcUrl(): string {
  return (
    process.env.ETH_MAINNET_RPC_URL?.trim() ||
    'https://ethereum.publicnode.com'
  )
}

export function ethMainnetHttpTransport() {
  return http(ethMainnetRpcUrl())
}