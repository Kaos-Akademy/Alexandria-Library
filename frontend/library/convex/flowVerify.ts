const FLOW_REST = 'https://rest-mainnet.onflow.org/v1'

export type FlowTxStatus = {
  sealed: boolean
  sealedAt: string | null
}

export async function fetchTxStatus(txId: string): Promise<FlowTxStatus> {
  const hex = txId.replace(/^0x/i, '')
  const res = await fetch(`${FLOW_REST}/transaction_results/${hex}`, {
    headers: { Accept: 'application/json' },
  })
  if (!res.ok) {
    return { sealed: false, sealedAt: null }
  }
  const body = (await res.json()) as {
    status?: number
    execution?: string
    block_timestamp?: string
  }
  const sealed =
    body.execution === 'Success' ||
    body.status === 3 ||
    body.status === 4
  return {
    sealed,
    sealedAt: body.block_timestamp ?? new Date().toISOString(),
  }
}

export function normalizeTxId(txId: string): string {
  return txId.replace(/^0x/i, '').toLowerCase()
}

export function flowscanTxUrl(txId: string): string {
  const hex = normalizeTxId(txId)
  return `https://flowscan.org/tx/${hex}`
}

export type ChainDocument = {
  id: string
  title: string
  authors: string[]
  contentType: string
  summary: string
  year: number | null
  language: string
  keywords: string[]
}

export function documentsMatch(
  chain: ChainDocument,
  proposed: ChainDocument
): boolean {
  if (chain.id !== proposed.id) return false
  if (chain.title.trim() !== proposed.title.trim()) return false
  if (chain.contentType !== proposed.contentType) return false
  if (chain.summary.trim() !== proposed.summary.trim()) return false
  if (chain.language !== proposed.language) return false
  if ((chain.year ?? null) !== (proposed.year ?? null)) return false
  const a = [...chain.authors].map((s) => s.trim()).sort().join('|')
  const b = [...proposed.authors].map((s) => s.trim()).sort().join('|')
  if (a !== b) return false
  const ka = [...chain.keywords].sort().join('|')
  const kb = [...proposed.keywords].sort().join('|')
  return ka === kb
}