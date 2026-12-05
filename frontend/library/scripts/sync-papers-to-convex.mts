/**
 * Backfill verified AlexandriaV2 documents (+ citation edges with known tx ids)
 * into Convex via the /sync/ingest HTTP action.
 *
 * Usage (from frontend/library):
 *   CONVEX_SYNC_URL=https://<deployment>.convex.site \
 *   CONVEX_SYNC_SECRET=... \
 *   REPO_ROOT=../../ \
 *   npx tsx scripts/sync-papers-to-convex.mts
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const libraryRoot = path.resolve(__dirname, '..')
const repoRoot = path.resolve(process.env.REPO_ROOT ?? path.join(libraryRoot, '../..'))

const FLOW_REST = 'https://rest-mainnet.onflow.org/v1'
const ACCOUNT = '0x544cb99cda05301a'

type ManifestEntry = {
  id: string
  status?: string
  tx_id?: string
  title?: string
  authors?: string[]
  abstract?: string
  year?: number
  language?: string
  keywords?: string[]
  arxiv_category?: string
  citation_txs?: { cited_id: string; tx_id: string }[]
}

type ChainDoc = {
  id: string
  title: string
  authors: string[]
  contentType: string
  summary: string
  year: number | null
  language: string
  keywords: string[]
}

async function fetchTxSealed(txId: string): Promise<boolean> {
  const hex = txId.replace(/^0x/i, '')
  const res = await fetch(`${FLOW_REST}/transaction_results/${hex}`)
  if (!res.ok) return false
  const body = (await res.json()) as { execution?: string; status?: number }
  return body.execution === 'Success' || body.status === 3 || body.status === 4
}

function flowScriptGetDocument(id: string): ChainDoc | null {
  const scriptPath = path.join(repoRoot, 'scripts/v2/get_document.cdc')
  const args = JSON.stringify([{ type: 'String', value: id }])
  try {
    const out = execFileSync(
      'flow',
      ['scripts', 'execute', scriptPath, '-n', 'mainnet', '--args-json', args],
      { cwd: repoRoot, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 }
    )
    if (out.includes('Result: nil') || !out.includes('title:')) {
      return null
    }
    return parseFlowDocument(out, id)
  } catch {
    return null
  }
}

function parseFlowDocument(raw: string, fallbackId: string): ChainDoc | null {
  const titleMatch = raw.match(/title: "([^"]*)"/)
  const typeMatch = raw.match(/contentType: "([^"]*)"/)
  const summaryMatch = raw.match(/summary: "((?:[^"\\]|\\.)*)"/)
  const langMatch = raw.match(/language: "([^"]*)"/)
  const yearMatch = raw.match(/year: (\d+)/)
  const authorsBlock = raw.match(/authors: \[([^\]]*)\]/)
  const keywordsBlock = raw.match(/keywords: \[([^\]]*)\]/)

  if (!titleMatch) return null

  const authors =
    authorsBlock?.[1]
      ?.split(',')
      .map((s) => s.replace(/^"|"$/g, '').trim())
      .filter(Boolean) ?? []

  const keywords =
    keywordsBlock?.[1]
      ?.match(/"([^"]*)"/g)
      ?.map((s) => s.slice(1, -1)) ?? []

  const summary = summaryMatch
    ? summaryMatch[1].replace(/\\"/g, '"').replace(/\\n/g, '\n')
     : ''

  return {
    id: fallbackId,
    title: titleMatch[1],
    authors,
    contentType: typeMatch?.[1] ?? 'paper',
    summary,
    year: yearMatch ? parseInt(yearMatch[1], 10) : null,
    language: langMatch?.[1] ?? 'en',
    keywords,
  }
}

function loadManifestTxIndex(): Map<string, ManifestEntry> {
  const dir = path.join(repoRoot, 'tasks/arxiv/manifests')
  const index = new Map<string, ManifestEntry>()
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.json')) continue
    const raw = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as {
      entries?: ManifestEntry[]
    }
    for (const e of raw.entries ?? []) {
      if (e.id && e.tx_id && String(e.status).toLowerCase() === 'uploaded') {
        index.set(e.id, e)
      }
    }
  }
  return index
}

function collectOnChainIds(): string[] {
  const scriptBuckets = path.join(repoRoot, 'scripts/v2/get_documents_by_type_bucketed.cdc')
  const ids = new Set<string>()

  const bucketsOut = execFileSync(
    'flow',
    [
      'scripts',
      'execute',
      path.join(repoRoot, 'scripts/v2/list_index_buckets.cdc'),
      '-n',
      'mainnet',
      '--args-json',
      JSON.stringify([
        { type: 'String', value: 'type' },
        { type: 'String', value: 'paper' },
      ]),
    ],
    { cwd: repoRoot, encoding: 'utf8' }
  )

  const bucketMatches = bucketsOut.match(/"([^"]+)"/g) ?? []
  const buckets = bucketMatches.map((s) => s.slice(1, -1))

  for (const bucket of buckets) {
    const out = execFileSync(
      'flow',
      [
        'scripts',
        'execute',
        scriptBuckets,
        '-n',
        'mainnet',
        '--args-json',
        JSON.stringify([
          { type: 'String', value: 'paper' },
          { type: 'String', value: bucket },
        ]),
      ],
      { cwd: repoRoot, encoding: 'utf8' }
    )
    for (const m of out.matchAll(/"([^"]+)"/g)) {
      const id = m[1]
      if (id && id !== 'paper' && id !== bucket) ids.add(id)
    }
  }

  return [...ids]
}

async function main() {
  const syncUrl = process.env.CONVEX_SYNC_URL?.replace(/\/$/, '')
  const secret = process.env.CONVEX_SYNC_SECRET
  if (!syncUrl || !secret) {
    console.error('Set CONVEX_SYNC_URL and CONVEX_SYNC_SECRET')
    process.exit(1)
  }

  const txIndex = loadManifestTxIndex()
  const onChainIds = collectOnChainIds()
  console.log(`Found ${onChainIds.length} on-chain paper ids, ${txIndex.size} manifest tx ids`)

  const documents: unknown[] = []
  const edges: unknown[] = []

  for (const id of onChainIds) {
    const manifest = txIndex.get(id)
    const txId = manifest?.tx_id
    if (!txId) {
      console.log(`  skip ${id} (no manifest tx_id)`)
      continue
    }
    if (!(await fetchTxSealed(txId))) {
      console.log(`  skip ${id} (tx not sealed)`)
      continue
    }
    const chain = flowScriptGetDocument(id)
    if (!chain) {
      console.log(`  skip ${id} (not on chain)`)
      continue
    }

    const proposed: ChainDoc = {
      id,
      title: manifest.title ?? chain.title,
      authors: manifest.authors?.length ? manifest.authors : chain.authors,
      contentType: chain.contentType,
      summary: (manifest.abstract ?? chain.summary).slice(0, 2000),
      year: manifest.year ?? chain.year,
      language: manifest.language ?? chain.language,
      keywords: manifest.keywords?.length ? manifest.keywords : chain.keywords,
    }

    if (proposed.title !== chain.title || proposed.summary !== chain.summary) {
      proposed.title = chain.title
      proposed.summary = chain.summary
      proposed.authors = chain.authors
      proposed.keywords = chain.keywords
      proposed.year = chain.year
      proposed.language = chain.language
    }

    documents.push({
      docId: id,
      title: proposed.title,
      authors: proposed.authors,
      contentType: proposed.contentType,
      summary: proposed.summary,
      year: proposed.year,
      language: proposed.language,
      keywords: proposed.keywords,
      arxivCategory: manifest.arxiv_category ?? null,
      txId,
      chainDocument: { ...proposed },
    })

    for (const ct of manifest.citation_txs ?? []) {
      if (!ct.tx_id || !ct.cited_id) continue
      if (!(await fetchTxSealed(ct.tx_id))) continue
      edges.push({
        fromId: id,
        toId: ct.cited_id,
        txId: ct.tx_id,
      })
    }
  }

  const bookManifest = path.join(repoRoot, 'tasks/arxiv/manifests/strategy_books.json')
  if (fs.existsSync(bookManifest)) {
    const books = JSON.parse(fs.readFileSync(bookManifest, 'utf8')) as { entries: ManifestEntry[] }
    for (const e of books.entries ?? []) {
      if (!e.tx_id || e.status !== 'uploaded') continue
      const chain = flowScriptGetDocument(e.id)
      if (!chain) continue
      if (!(await fetchTxSealed(e.tx_id))) continue
      documents.push({
        docId: e.id,
        title: chain.title,
        authors: chain.authors,
        contentType: chain.contentType,
        summary: chain.summary,
        year: chain.year,
        language: chain.language,
        keywords: chain.keywords,
        arxivCategory: null,
        txId: e.tx_id,
        chainDocument: chain,
      })
    }
  }

  const chunk = 25
  for (let i = 0; i < documents.length; i += chunk) {
    const docChunk = documents.slice(i, i + chunk)
    const res = await fetch(`${syncUrl}/sync/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        secret,
        documents: docChunk,
        edges: [],
      }),
    })
    const text = await res.text()
    console.log(`docs batch ${i / chunk + 1}: ${res.status} ${text}`)
    if (!res.ok) process.exit(1)
  }

  if (edges.length > 0) {
    const edgeChunk = 50
    for (let i = 0; i < edges.length; i += edgeChunk) {
      const res = await fetch(`${syncUrl}/sync/ingest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          secret,
          documents: [],
          edges: edges.slice(i, i + edgeChunk),
        }),
      })
      const text = await res.text()
      console.log(`edges batch ${i / edgeChunk + 1}: ${res.status} ${text}`)
      if (!res.ok) process.exit(1)
    }
  }

  if (documents.length === 0) {
    console.log('No documents to sync')
  } else {
    console.log(`Synced ${documents.length} documents, ${edges.length} edges`)
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})