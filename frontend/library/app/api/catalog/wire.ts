import { generateObject } from 'ai'
import { z } from 'zod'
import { getModel } from '@/lib/getModel'
import type { CatalogToolId } from '../../../hedera/catalog'
import { catalogToolPricing } from '../../../hedera/catalog'
import {
  findEarnByHopId,
  hopInferencePayeeAccountId,
  verifyHopPayment,
} from '../../../hedera/payment'
import { payHopInference } from '../../../hedera/inference-pay'
import { writeLedgerEntryPair } from '../../../hedera/ledger'
import {
  createHopPaymentRequired,
  settleHopPayment,
} from '../../../hedera/x402'
import type { HederaNet } from '../../../hedera/env'
import { loadLibraryEnv } from '../../../hedera/env'
import { getHederaProfile, listHederaProfiles } from '../../../hedera/profiles'
import { lookupDocumentTxId } from './convexCatalog'
import { MCP_RESOURCE_URL } from '../hop/wire'
import type { ResolveDeps } from './resolve'
import { defaultResolveSearch } from './resolve'
import type { RecordDeps } from './record'
import { defaultLoadCitations, defaultLoadRecord } from './record'
import type { CheckClaimDeps } from './checkClaim'
import {
  checkClaimModelSchema,
  defaultCheckClaimRetrieve,
} from './checkClaim'
import type { BriefDeps } from './brief'
import { briefModelSchema, defaultBriefRetrieve } from './brief'
import type { OpenedDocument } from './retrieval'

const TOOL_RESOURCE_DESCRIPTION: Record<CatalogToolId, string> = {
  resolve: 'Alexandria resolve — catalog search with sealed tx ids',
  record: 'Alexandria record — paper plus citation graph',
  getSourcedPassage: 'Alexandria paid hop — Hedera x402 exact scheme (native HBAR)',
  checkClaim: 'Alexandria checkClaim — archive-grounded claim verdict',
  brief: 'Alexandria brief — multi-excerpt synthesis',
}

function buildPaidGateDeps(
  tool: CatalogToolId,
  resourceUrl: string
): {
  operatorId: string
  priceTinybars: number
  inferenceCostTinybars: number
  inferencePayeeAccountId: string
  getPaymentRequired: ResolveDeps['getPaymentRequired']
  settlePayment: ResolveDeps['settlePayment']
  verifyMirror: ResolveDeps['verifyMirror']
  findEarn: ResolveDeps['findEarn']
  writeLedgerPair: ResolveDeps['writeLedgerPair']
  payInference: CheckClaimDeps['payInference']
  lookupDocumentTxId: (docId: string) => Promise<string | null>
} {
  loadLibraryEnv()
  const primary = listHederaProfiles()[0]
  const operatorId = primary?.operatorId ?? ''
  const { priceTinybars, inferenceCostTinybars } = catalogToolPricing(tool)

  return {
    operatorId,
    priceTinybars,
    inferenceCostTinybars,
    inferencePayeeAccountId: primary?.inferencePayeeAccountId ?? hopInferencePayeeAccountId(),
    getPaymentRequired: () =>
      createHopPaymentRequired(
        resourceUrl,
        priceTinybars,
        TOOL_RESOURCE_DESCRIPTION[tool]
      ),
    settlePayment: settleHopPayment,
    verifyMirror: async (transactionId, hintNetwork?: HederaNet) => {
      const profiles = hintNetwork
        ? [getHederaProfile(hintNetwork)]
        : listHederaProfiles()
      for (const profile of profiles) {
        const result = await verifyHopPayment(
          transactionId,
          profile.operatorId,
          priceTinybars,
          hintNetwork ? 24 : 1,
          2500,
          profile.network
        )
        if (result.ok) {
          return {
            ok: true as const,
            payment: result,
            network: profile.network,
            operatorId: profile.operatorId,
            inferencePayeeAccountId: profile.inferencePayeeAccountId,
          }
        }
      }
      return { ok: false as const, reason: 'not_success' }
    },
    findEarn: (jobId, network) => {
      const profile = getHederaProfile(network)
      return findEarnByHopId(jobId, profile.topicId, network)
    },
    writeLedgerPair: (earn, spend, network) =>
      writeLedgerEntryPair(earn, spend, network),
    payInference: (hopId, network) => payHopInference(hopId, network),
    lookupDocumentTxId,
  }
}

async function generateCheckClaim(input: {
  claim: string
  documents: OpenedDocument[]
}) {
  const ids = input.documents.map((d) => d.docId)
  const blocks = input.documents
    .map(
      (d) =>
        `--- docId: ${d.docId}\nTitle: ${d.title}\n${d.excerpt.slice(0, 4000)}`
    )
    .join('\n\n')
  const { object } = await generateObject({
    model: getModel(),
    schema: checkClaimModelSchema,
    prompt: `You verify claims ONLY against the excerpts below. Verdict must be exactly one of: supported, contradicted, not_in_archive. citedDocIds must only contain ids from this list: ${ids.join(', ')}. Do not cite any other document.

Claim: ${input.claim}

${blocks}`,
  })
  return object
}

async function generateBrief(input: {
  question: string
  documents: OpenedDocument[]
}) {
  const ids = input.documents.map((d) => d.docId)
  const blocks = input.documents
    .map(
      (d) =>
        `--- docId: ${d.docId}\nTitle: ${d.title}\n${d.excerpt.slice(0, 4000)}`
    )
    .join('\n\n')
  const { object } = await generateObject({
    model: getModel(),
    schema: briefModelSchema,
    prompt: `Answer the question using ONLY the excerpts below. citedDocIds must only contain ids from this list: ${ids.join(', ')}.

Question: ${input.question}

${blocks}`,
  })
  return object
}

export function createResolveDeps(resourceUrl = MCP_RESOURCE_URL): ResolveDeps {
  const base = buildPaidGateDeps('resolve', resourceUrl)
  return {
    ...base,
    search: defaultResolveSearch,
  }
}

export function createRecordDeps(resourceUrl = MCP_RESOURCE_URL): RecordDeps {
  const base = buildPaidGateDeps('record', resourceUrl)
  return {
    ...base,
    loadRecord: defaultLoadRecord,
    loadCitations: defaultLoadCitations,
  }
}

export function createCheckClaimDeps(
  resourceUrl = MCP_RESOURCE_URL
): CheckClaimDeps {
  const base = buildPaidGateDeps('checkClaim', resourceUrl)
  return {
    ...base,
    retrieve: defaultCheckClaimRetrieve,
    generate: generateCheckClaim,
  }
}

export function createBriefDeps(resourceUrl = MCP_RESOURCE_URL): BriefDeps {
  const base = buildPaidGateDeps('brief', resourceUrl)
  return {
    ...base,
    retrieve: defaultBriefRetrieve,
    generate: generateBrief,
  }
}

export function createHopWireExtras(resourceUrl = MCP_RESOURCE_URL) {
  const base = buildPaidGateDeps('getSourcedPassage', resourceUrl)
  return {
    ...base,
    getPaymentRequired: () =>
      createHopPaymentRequired(
        resourceUrl,
        base.priceTinybars,
        TOOL_RESOURCE_DESCRIPTION.getSourcedPassage
      ),
  }
}