import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { HopDeps } from '../hop/handleHop'
import {
  GET_SOURCED_PASSAGE_TOOL,
  invokeGetSourcedPassage,
} from './invokeGetSourcedPassage'
import type { ResolveDeps } from '../catalog/resolve'
import type { RecordDeps } from '../catalog/record'
import type { CheckClaimDeps } from '../catalog/checkClaim'
import type { BriefDeps } from '../catalog/brief'
import {
  invokeBrief,
  invokeCheckClaim,
  invokeRecord,
  invokeResolve,
  type InvokeCatalogResult,
} from './invokeCatalogTool'

const corpusSchema = z.enum(['book', 'paper'])

const jobIdSchema = z
  .string()
  .describe('Unique idempotent key for this paid tool call (max 100 bytes)')

const settledTxSchema = z
  .string()
  .optional()
  .describe(
    'After a successful x402 settle, retry without paying again (e.g. corrected input)'
  )

const getSourcedPassageInputSchema = {
  corpus: corpusSchema.describe('book or paper archive'),
  hopId: jobIdSchema,
  bookTitle: z.string().optional().describe('Required when corpus is book'),
  chapterTitleOrIndex: z.string().optional(),
  paperId: z.string().optional().describe('Required when corpus is paper'),
  sectionTitle: z.string().optional(),
  settledTransactionId: settledTxSchema,
}

const sourceSchema = z.object({
  docId: z.string(),
  title: z.string(),
  contentType: z.string(),
  txId: z.string().nullable(),
})

const getSourcedPassageOutputSchema = {
  passage: z.string(),
  citation: z.object({
    title: z.string(),
    author: z.string(),
    documentId: z.string(),
  }),
  flowDocId: z.string(),
  sources: z.array(sourceSchema),
  earnSequence: z.string(),
  spendSequence: z.string(),
  settlementTransactionId: z.string(),
  inferenceTransactionId: z.string(),
}

export type CatalogDeps = {
  resolve: ResolveDeps
  record: RecordDeps
  checkClaim: CheckClaimDeps
  brief: BriefDeps
}

export type CreateMcpServerOptions = {
  deps: HopDeps
  catalogDeps: CatalogDeps
  paymentHeader?: string | null
}

function catalogToolResponse(outcome: InvokeCatalogResult) {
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
    content: [{ type: 'text' as const, text: outcome.text }],
    structuredContent: outcome.structured,
  }
}

export function createMcpServer(options: CreateMcpServerOptions): McpServer {
  const { deps, catalogDeps, paymentHeader } = options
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

  server.registerTool(
    'resolve',
    {
      title: 'Resolve catalog query',
      description:
        'Search the Alexandria archive (up to 10 hits) with sealed Flow tx ids. Paid via Hedera x402.',
      inputSchema: {
        jobId: jobIdSchema,
        query: z.string().describe('Search query'),
        settledTransactionId: settledTxSchema,
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (args) =>
      catalogToolResponse(
        await invokeResolve(args, catalogDeps.resolve, { paymentHeader })
      )
  )

  server.registerTool(
    'record',
    {
      title: 'Paper record and citations',
      description:
        'Paper metadata plus depth-1 citation graph with sealed edge tx ids when available.',
      inputSchema: {
        jobId: jobIdSchema,
        paperId: z.string(),
        settledTransactionId: settledTxSchema,
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (args) =>
      catalogToolResponse(
        await invokeRecord(args, catalogDeps.record, { paymentHeader })
      )
  )

  server.registerTool(
    'checkClaim',
    {
      title: 'Check claim against archive',
      description:
        'Verdict (supported, contradicted, not_in_archive) from up to three archive excerpts.',
      inputSchema: {
        jobId: jobIdSchema,
        claim: z.string(),
        settledTransactionId: settledTxSchema,
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (args) =>
      catalogToolResponse(
        await invokeCheckClaim(args, catalogDeps.checkClaim, { paymentHeader })
      )
  )

  server.registerTool(
    'brief',
    {
      title: 'Brief from archive excerpts',
      description:
        'Synthesis answering a question using up to five archive excerpts, with receipt sources.',
      inputSchema: {
        jobId: jobIdSchema,
        question: z.string(),
        settledTransactionId: settledTxSchema,
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (args) =>
      catalogToolResponse(
        await invokeBrief(args, catalogDeps.brief, { paymentHeader })
      )
  )

  return server
}