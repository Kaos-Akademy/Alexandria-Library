export function normalizeFlowTxId(txId: string): string {
  return txId.replace(/^0x/i, '').toLowerCase()
}

export function flowscanTxUrl(txId: string): string {
  return `https://flowscan.org/tx/${normalizeFlowTxId(txId)}`
}

export function shortTxId(txId: string, head = 8, tail = 6): string {
  const hex = normalizeFlowTxId(txId)
  if (hex.length <= head + tail + 1) return hex
  return `${hex.slice(0, head)}…${hex.slice(-tail)}`
}