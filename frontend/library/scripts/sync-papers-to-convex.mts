/**
 * Backfill verified manifest rows (uploaded + tx_id) into Convex via /sync/ingest.
 *
 * Usage (from frontend/library):
 *   npm run sync:papers
 *
 * Loads frontend/library/.env.local automatically.
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const libraryRoot = path.resolve(__dirname, '..')
const repoRoot = path.resolve(process.env.REPO_ROOT ?? path.join(libraryRoot, '../..'))

const FLOW_REST = 'https://rest-mainnet.onflow.org/v1'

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

function loadEnvFile(filePath: string, override: boolean) {
  if (!fs.existsSync(filePath)) return
  for (const line of fs.readFileSync(filePath, 'utf8').split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq < 0) continue
    const key = trimmed.slice(0, eq).trim()
    let val = trimmed.slice(eq + 1).trim()
    val = val.replace(/^["']|["']$/g, '')
    if (!key) continue
    if (!override && process.env[key]) continue
    process.env[key] = val
  }
}

function ensureSyncEnv() {
  loadEnvFile(path.join(libraryRoot, '.env.local'), false)
  if (!process.env.CONVEX_SYNC_URL && process.env.NEXT_PUBLIC_CONVEX_SITE_URL) {
    process.env.CONVEX_SYNC_URL = process.env.NEXT_PUBLIC_CONVEX_SITE_URL
  }
  if (!process.env.CONVEX_SYNC_URL && process.env.NEXT_PUBLIC_CONVEX_URL) {
    process.env.CONVEX_SYNC_URL = process.env.NEXT_PUBLIC_CONVEX_URL.replace(
      '.convex.cloud',
      '.convex.site'
    )
  }
}

function clampSummary(text: string) {
  if (text.length > 2000) return text.slice(0, 1997) + '...'
  return text
}

async function fetchTxSealed(txId: string): Promise<boolean> {
  const hex = txId.replace(/^0x/i, '')
  const res = await fetch(`${FLOW_REST}/transaction_results/${hex}`)
  if (!res.ok) return false
  const body = (await res.json()) as { execution?: string; status?: number }
  return body.execution === 'Success' || body.status === 3 || body.status === 4
}

function flowScriptGetDocument(id: string, scriptRel: string): ChainDoc | null {
  const scriptPath = path.join(repoRoot, scriptRel)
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

function getChainDocument(id: string): ChainDoc | null {
  return (
    flowScriptGetDocument(id, 'scripts/v2/get_document.cdc') ??
    flowScriptGetDocument(id, 'scripts/v3_1/get_document.cdc')
  )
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

function manifestDocFromEntry(e: ManifestEntry): ChainDoc {
  const contentType = e.id.startsWith('pg-') || e.id.startsWith('pd-') ? 'book' : 'paper'
  return {
    id: e.id,
    title: e.title ?? e.id,
    authors: e.authors ?? [],
    contentType,
    summary: clampSummary(e.abstract ?? ''),
    year: e.year ?? null,
    language: e.language ?? 'en',
    keywords: e.keywords ?? [],
  }
}

type PdManifestEntry = {
  gutenberg_id: number
  title?: string
  author?: string
  summary?: string
  language?: string
  subjects?: string
  publication_year?: number
  status?: string
  tx_id?: string
}

function loadPdDefiStrategyEntries(): ManifestEntry[] {
  const manifestPath = path.join(repoRoot, 'tasks/gutenberg/manifests/pd_defi_strategy.json')
  if (!fs.existsSync(manifestPath)) return []
  const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
    entries?: PdManifestEntry[]
  }
  return (raw.entries ?? []).map((e) => ({
    id: `pd-${e.gutenberg_id}`,
    status: e.status,
    tx_id: e.tx_id,
    title: e.title,
    authors: e.author ? [e.author] : [],
    abstract: e.summary,
    year: e.publication_year,
    language: e.language,
    keywords: (e.subjects ?? '')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean),
  }))
}

function loadAllUploadedEntries(): ManifestEntry[] {
  const dir = path.join(repoRoot, 'tasks/arxiv/manifests')
  const seen = new Set<string>()
  const out: ManifestEntry[] = []

  const addEntry = (e: ManifestEntry) => {
    if (!e.id || !e.tx_id) return
    if (String(e.status).toLowerCase() !== 'uploaded') return
    if (seen.has(e.id)) return
    seen.add(e.id)
    out.push(e)
  }

  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.json')) continue
    const raw = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as {
      entries?: ManifestEntry[]
    }
    for (const e of raw.entries ?? []) addEntry(e)
  }
  for (const e of loadPdDefiStrategyEntries()) addEntry(e)
  return out
}

function collectOnChainIdsForType(docType: 'paper' | 'book'): string[] {
  const scriptBuckets = path.join(repoRoot, 'scripts/v2/list_index_buckets.cdc')
  const scriptBucketed = path.join(repoRoot, 'scripts/v2/get_documents_by_type_bucketed.cdc')
  const ids = new Set<string>()
  try {
    const bucketsOut = execFileSync(
      'flow',
      [
        'scripts',
        'execute',
        scriptBuckets,
        '-n',
        'mainnet',
        '--args-json',
        JSON.stringify([
          { type: 'String', value: 'type' },
          { type: 'String', value: docType },
        ]),
      ],
      { cwd: repoRoot, encoding: 'utf8' }
    )
    const buckets = (bucketsOut.match(/"([^"]+)"/g) ?? []).map((s) => s.slice(1, -1))
    for (const bucket of buckets) {
      if (bucket === docType || bucket === 'type') continue
      const out = execFileSync(
        'flow',
        [
          'scripts',
          'execute',
          scriptBucketed,
          '-n',
          'mainnet',
          '--args-json',
          JSON.stringify([
            { type: 'String', value: docType },
            { type: 'String', value: bucket },
          ]),
        ],
        { cwd: repoRoot, encoding: 'utf8' }
      )
      for (const m of out.matchAll(/"([^"]+)"/g)) {
        const id = m[1]
        if (id && id !== docType && id !== bucket) ids.add(id)
      }
    }
  } catch {
    return []
  }
  return [...ids]
}

function collectOnChainDocIds(): string[] {
  const ids = new Set<string>()
  for (const t of ['paper', 'book'] as const) {
    for (const id of collectOnChainIdsForType(t)) ids.add(id)
  }
  return [...ids]
}

function catalogDocFromChainOrManifest(chain: ChainDoc | null, manifest: ChainDoc): ChainDoc {
  return chain ? { ...chain } : manifest
}

async function main() {
  ensureSyncEnv()
  const syncUrl = process.env.CONVEX_SYNC_URL?.replace(/\/$/, '')
  const secret = process.env.CONVEX_SYNC_SECRET
  if (!syncUrl || !secret) {
    console.error(
      'Set CONVEX_SYNC_URL (https://<deployment>.convex.site) and CONVEX_SYNC_SECRET in .env.local'
    )
    process.exit(1)
  }

  const candidates = loadAllUploadedEntries()
  const txByDocId = new Map(candidates.map((e) => [e.id, e]))
  const convexCloud = syncUrl.replace(/\.convex\.site$/, '.convex.cloud')
  console.log(`Convex sync target: ${syncUrl} (${convexCloud})`)
  console.log(`Manifest candidates: ${candidates.length}`)

  let onChainDocIds: string[] = []
  try {
    onChainDocIds = collectOnChainDocIds()
    if (onChainDocIds.length > 0) {
      console.log(`On-chain V2 index (paper + book): ${onChainDocIds.length} ids`)
    }
    for (const id of onChainDocIds) {
      const row = txByDocId.get(id)
      if (!row?.tx_id) {
        console.log(`  on-chain ${id}: no sealed manifest tx_id (skipped)`)
      }
    }
  } catch {
    console.log('On-chain index scan skipped')
  }

  const documents: unknown[] = []
  const edges: unknown[] = []
  const manifestSealedIds: string[] = []
  const skipReasons: Record<string, number> = {}

  const skip = (reason: string) => {
    skipReasons[reason] = (skipReasons[reason] ?? 0) + 1
  }

  for (const e of candidates) {
    const txId = e.tx_id!
    if (!(await fetchTxSealed(txId))) {
      console.log(`  skip ${e.id} (tx not sealed)`)
      skip('tx_not_sealed')
      continue
    }

    const chain = getChainDocument(e.id)
    const fromManifest = manifestDocFromEntry(e)
    const doc = catalogDocFromChainOrManifest(chain, fromManifest)
    if (!chain) {
      console.log(`  ${e.id}: using manifest metadata (no on-chain read)`)
    }

    manifestSealedIds.push(e.id)
    const chainPayload = { ...doc }
    documents.push({
      docId: e.id,
      title: doc.title,
      authors: doc.authors,
      contentType: doc.contentType,
      summary: doc.summary,
      year: doc.year,
      language: doc.language,
      keywords: doc.keywords,
      arxivCategory: e.arxiv_category ?? null,
      txId,
      chainDocument: chainPayload,
    })

    for (const ct of e.citation_txs ?? []) {
      if (!ct.tx_id || !ct.cited_id) continue
      if (!(await fetchTxSealed(ct.tx_id))) continue
      edges.push({
        fromId: e.id,
        toId: ct.cited_id,
        txId: ct.tx_id,
      })
    }
  }

  console.log(`Accepted ${documents.length} documents, ${edges.length} edges`)
  if (Object.keys(skipReasons).length > 0) {
    console.log('Skipped:', skipReasons)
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
    console.log(`docs batch ${Math.floor(i / chunk) + 1}: ${res.status} ${text}`)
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
      console.log(`edges batch ${Math.floor(i / edgeChunk) + 1}: ${res.status} ${text}`)
      if (!res.ok) process.exit(1)
    }
  }

  const reconcileRes = await fetch(`${syncUrl}/sync/ingest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      secret,
      documents: [],
      edges: [],
      reconcile: {
        manifestSealedIds,
        onChainPaperIds: onChainDocIds.length > 0 ? onChainDocIds : undefined,
        lastSyncRun: 'npm-sync-papers',
      },
    }),
  })
  const reconcileText = await reconcileRes.text()
  console.log(`reconcile: ${reconcileRes.status} ${reconcileText}`)
  if (!reconcileRes.ok) process.exit(1)

  let healthy = true
  try {
    const body = JSON.parse(reconcileText) as {
      health?: { healthy?: boolean; missingInConvexCount?: number; notOnChainCount?: number }
    }
    if (body.health?.healthy === false) {
      healthy = false
      console.error(
        `Catalog unhealthy: missingInConvex=${body.health.missingInConvexCount ?? '?'} notOnChain=${body.health.notOnChainCount ?? '?'}`
      )
    }
  } catch {
    /* ignore */
  }

  if (documents.length === 0) {
    console.log('No documents to sync')
  } else {
    console.log(`Synced ${documents.length} documents, ${edges.length} edges`)
  }

  if (!healthy) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})