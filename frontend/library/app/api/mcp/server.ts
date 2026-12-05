import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { HopDeps } from '../hop/handleHop'
import {
  GET_SOURCED_PASSAGE_TOOL,
  invokeGetSourcedPassage,
} from './invokeGetSourcedPassage'

const corpusSchema = z.enum(['book', 'paper'])

const getSourcedPassageInputSchema = {
  corpus: corpusSchema.describe('book or paper archive'),
  hopId: z
    .string()
    .describe('Unique idempotent key for this passage request (max 100 bytes)'),
  bookTitle: z.string().optional().describe('Required when corpus is book'),
  chapterTitleOrIndex: z.string().optional(),
  paperId: z.string().optional().describe('Required when corpus is paper'),
  sectionTitle: z.string().optional(),
  settledTransactionId: z
    .string()
    .optional()
    .describe(
      'After a successful x402 settle, retry without paying again (e.g. corrected title)'
    ),
}

const getSourcedPassageOutputSchema = {
  passage: z.string(),
  citation: z.object({
    title: z.string(),
    author: z.string(),
    documentId: z.string(),
  }),
  flowDocId: z.string(),
  earnSequence: z.string(),
  spendSequence: z.string(),
  settlementTransactionId: z.string(),
  inferenceTransactionId: z.string(),
}

export type CreateMcpServerOptions = {
  deps: HopDeps
  paymentHeader?: string | null
}

export function createMcpServer(options: CreateMcpServerOptions): McpServer {
  const { deps, paymentHeader } = options
  const server = new McpServer(
    {
      name: 'alexandria-librarian',
      version: '1.0.0',
    },
    { capabilities: { tools: {} } }
  )

  server.registerTool(
    GET_SOURCED_PASSAGE_TOOL,
    {
      title: 'Get sourced passage',
      description:
        'Returns a cited passage from the Alexandria archive after Hedera x402 payment (HBAR). Not read-only: settles payment and records earn/spend on HCS.',
      inputSchema: getSourcedPassageInputSchema,
      outputSchema: getSourcedPassageOutputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (args) => {
      const outcome = await invokeGetSourcedPassage(args, deps, {
        paymentHeader,
      })

      if (!outcome.ok) {
        if (outcome.kind === 'payment_required') {
          return {
            content: [
              {
                type: 'text' as const,
                text: JSON.stringify(outcome.paymentRequired),
              },
            ],
            isError: true,
          }
        }
        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify({ status: outcome.status, ...outcome.body }),
            },
          ],
          isError: true,
        }
      }

      return {
        content: [
          {
            type: 'text' as const,
            text: outcome.structured.passage,
          },
        ],
        structuredContent: outcome.structured,
      }
    }
  )

  return server
}