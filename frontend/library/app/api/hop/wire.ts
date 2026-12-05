import { generateObject } from 'ai'
import { z } from 'zod'
import { getModel } from '@/lib/getModel'
import { fetchBookExcerpt } from '@/flow/actions'
import {
  fetchPaperDocument,
  fetchPaperSection,
} from '@/flow/paperActions'
import { hopInferencePayeeAccountId } from '../../../hedera/payment'
import { payHopInference } from '../../../hedera/inference-pay'
import { createHopWireExtras } from '../catalog/wire'
import { type HopDeps, type HopCitation } from './handleHop'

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
  const wired = createHopWireExtras(resourceUrl)
  const {
    operatorId,
    priceTinybars,
    inferenceCostTinybars,
    lookupDocumentTxId,
  } = wired

  return {
    operatorId,
    priceTinybars,
    inferenceCostTinybars,
    getPaymentRequired: wired.getPaymentRequired,
    settlePayment: wired.settlePayment,
    verifyMirror: wired.verifyMirror,
    findEarn: wired.findEarn,
    lookupDocumentTxId,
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
        contentType: doc.contentType,
        excerpt,
      }
    },
    generate: generateHopPassage,
    payInference: wired.payInference,
    inferencePayeeAccountId: hopInferencePayeeAccountId(),
    writeLedgerPair: wired.writeLedgerPair,
  }
}