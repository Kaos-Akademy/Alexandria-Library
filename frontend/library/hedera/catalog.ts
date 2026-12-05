import {
  hopInferenceCostTinybars,
  hopPriceTinybars,
  hbarToTinybars,
  tinybarsToHbarString,
  TINYBARS_PER_HBAR,
} from './payment.js'

function hopStylePricing(): {
  priceTinybars: number
  inferenceCostTinybars: number
} {
  const priceTinybars = hopPriceTinybars()
  const inferenceCostTinybars = hopInferenceCostTinybars()
  if (inferenceCostTinybars >= priceTinybars) {
    throw new Error(
      'HOP_INFERENCE_COST_HBAR must be strictly below HOP_PRICE_HBAR'
    )
  }
  return { priceTinybars, inferenceCostTinybars }
}

export const CATALOG_READ_PRICE_HBAR = 0.02

export type CatalogToolId =
  | 'resolve'
  | 'record'
  | 'getSourcedPassage'
  | 'checkClaim'
  | 'brief'

export const CATALOG_TOOL_IDS: CatalogToolId[] = [
  'resolve',
  'record',
  'getSourcedPassage',
  'checkClaim',
  'brief',
]

export function catalogReadPriceTinybars(): number {
  return hbarToTinybars(CATALOG_READ_PRICE_HBAR)
}

export function catalogToolPricing(tool: CatalogToolId): {
  priceTinybars: number
  inferenceCostTinybars: number
} {
  switch (tool) {
    case 'resolve':
    case 'record':
      return {
        priceTinybars: catalogReadPriceTinybars(),
        inferenceCostTinybars: 0,
      }
    case 'getSourcedPassage':
    case 'checkClaim':
      return hopStylePricing()
    case 'brief': {
      const { priceTinybars, inferenceCostTinybars } = hopStylePricing()
      return {
        priceTinybars: priceTinybars * 3,
        inferenceCostTinybars: inferenceCostTinybars * 3,
      }
    }
    default: {
      const _exhaustive: never = tool
      return _exhaustive
    }
  }
}

export function catalogToolPriceHbarLabel(tool: CatalogToolId): string {
  switch (tool) {
    case 'resolve':
    case 'record':
      return CATALOG_READ_PRICE_HBAR.toFixed(2)
    case 'getSourcedPassage':
    case 'checkClaim': {
      const hbar = hopPriceTinybars() / TINYBARS_PER_HBAR
      const rounded = Math.round(hbar * 10) / 10
      return String(rounded)
    }
    case 'brief': {
      const hbar = (hopPriceTinybars() * 3) / TINYBARS_PER_HBAR
      const rounded = Math.round(hbar * 10) / 10
      return `~${rounded}`
    }
    default: {
      const _exhaustive: never = tool
      return _exhaustive
    }
  }
}

export function catalogToolInferenceHbarLabel(tool: CatalogToolId): string | null {
  if (tool === 'resolve' || tool === 'record') return null
  const { inferenceCostTinybars } = catalogToolPricing(tool)
  return tinybarsToHbarString(inferenceCostTinybars)
}

export const CATALOG_TOOL_DESCRIPTIONS: Record<CatalogToolId, string> = {
  resolve: 'Search the archive catalog (up to 10 matches with sealed tx ids).',
  record: 'Paper metadata plus depth-1 citation graph with sealed edge tx ids.',
  getSourcedPassage: 'Cited passage synthesized from one archive excerpt.',
  checkClaim: 'Verdict on a claim using up to three archive excerpts.',
  brief: 'Synthesis answering a question from up to five excerpts.',
}