import { generateObject } from 'ai'
import { z } from 'zod'
import { getModel } from '@/lib/getModel'
import { fetchBookExcerpt } from '@/flow/actions'
import {
  fetchPaperDocument,
  fetchPaperSection,
} from '@/flow/paperActions'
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
import {
  loadLibraryEnv,
  requireEnv,
} from '../../../hedera/env'
import {
  defaultHopPricing,
  type HopDeps,
  type HopCitation,
} from './handleHop'

const citationSchema = z.object({
  passage: z.string(),
  citation: z.object({
    title: z.string(),
    author: z.string(),
    documentId: z.string(),
  }),
})

export async function generateHopPassage(input: {
  excerpt: string
  flowDocId: string
  author: string
  title: string
}): Promise<{ passage: string; citation: HopCitation }> {
  const excerptSlice = input.excerpt.slice(0, 12_000)
  const { object } = await generateObject({
    model: getModel(),
    schema: citationSchema,
    prompt: `You are the Alexandria Librarian. Using ONLY the archive excerpt below, write one concise passage (2-4 sentences) suitable for citation by an autonomous agent. Include factual grounding in the excerpt. Set citation.documentId to "${input.flowDocId}", citation.title to the work title, citation.author to the author name.

Title: ${input.title}
Author: ${input.author}
Document id: ${input.flowDocId}

--- EXCERPT ---
${excerptSlice}`,
  })
  return object
}

export const HOP_RESOURCE_URL =
  'https://www.alexandrialib.online/api/hop'
export const MCP_RESOURCE_URL =
  'https://www.alexandrialib.online/api/mcp'

export function createHopDeps(resourceUrl = HOP_RESOURCE_URL): HopDeps {
  loadLibraryEnv()
  const operatorId = requireEnv('HEDERA_OPERATOR_ID')
  const topicId = requireEnv('HEDERA_TOPIC_ID')
  const { priceTinybars, inferenceCostTinybars } = defaultHopPricing()

  return {
    operatorId,
    priceTinybars,
    inferenceCostTinybars,
    getPaymentRequired: () => createHopPaymentRequired(resourceUrl),
    settlePayment: settleHopPayment,
    verifyMirror: async (transactionId) => {
      const result = await verifyHopPayment(
        transactionId,
        operatorId,
        priceTinybars
      )
      if (result.ok) return { ok: true, payment: result }
      return { ok: false, reason: result.reason }
    },
    findEarn: (hopId) => findEarnByHopId(hopId, topicId),
    fetchBook: async (bookTitle, chapterTitleOrIndex) => {
      const result = await fetchBookExcerpt(bookTitle, 20, chapterTitleOrIndex)
      if (!result) return null
      return {
        bookTitle: result.bookTitle,
        author: result.author,
        excerpt: result.excerpt,
      }
    },
    fetchPaper: async (paperId, sectionTitle) => {
      const doc = await fetchPaperDocument(paperId)
      if (!doc) return null
      let excerpt = doc.summary
      if (sectionTitle?.trim()) {
        const paragraphs = await fetchPaperSection(paperId, sectionTitle.trim())
        if (paragraphs.length > 0) {
          excerpt = paragraphs.join('\n\n')
        }
      }
      if (!excerpt?.trim()) return null
      return {
        paperId: doc.id,
        title: doc.title,
        authors: doc.authors,
        excerpt,
      }
    },
    generate: generateHopPassage,
    payInference: payHopInference,
    inferencePayeeAccountId: hopInferencePayeeAccountId(),
    writeLedgerPair: writeLedgerEntryPair,
  }
}