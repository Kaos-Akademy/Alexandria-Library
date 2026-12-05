export const PAPERS_CATEGORY_CHIPS = [
  'All',
  'strategy-source',
  'q-fin',
  'cs.AI',
  'cs.CE',
  'astro-ph',
  'math',
] as const

export const CONVEX_CATALOG_LOAD_TIMEOUT_MS = 9_000

export function isConvexCatalogConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL
  return typeof url === 'string' && url.trim().length > 0
}