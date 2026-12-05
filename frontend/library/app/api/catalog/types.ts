export type SourceReceipt = {
  docId: string
  title: string
  contentType: string
  txId: string | null
}

export type CitationEdgeReceipt = {
  fromId: string
  toId: string
  txId: string | null
}

export type CatalogLedgerBody = {
  earnSequence: string
  spendSequence: string
  settlementTransactionId: string
  inferenceTransactionId: string | null
  sources: SourceReceipt[]
}

export type ResolveHit = SourceReceipt & {
  authors: string[]
  year: number | null
  summary: string | null
}

export type RecordSuccessBody = CatalogLedgerBody & {
  paper: SourceReceipt & {
    authors: string[]
    year: number | null
    summary: string
    keywords: string[]
  }
  citations: Array<{
    direction: 'cites' | 'citedBy'
    peerId: string
    peerTitle: string | null
    edge: CitationEdgeReceipt
  }>
}

export type CheckClaimVerdict = 'supported' | 'contradicted' | 'not_in_archive'

export type CheckClaimSuccessBody = CatalogLedgerBody & {
  claim: string
  verdict: CheckClaimVerdict
  rationale: string
  citedDocIds: string[]
}

export type BriefSuccessBody = CatalogLedgerBody & {
  question: string
  synthesis: string
  citedDocIds: string[]
}