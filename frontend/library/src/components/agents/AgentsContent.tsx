'use client'

import { useCallback, useState } from 'react'
import Link from 'next/link'
type ToolRow = {
  id: string
  priceLabel: string
  description: string
  live: boolean
}

type AgentsContentProps = {
  tools: ToolRow[]
  networkLabel: string
  origin: string
  sampleReceipt: string
  mcpJson: string
  tryItArgs: string
}

function CopyBlock({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false)
  const copy = useCallback(async () => {
    await navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }, [text])

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
          {label}
        </span>
        <button
          type="button"
          onClick={copy}
          className="text-xs font-medium text-[#2ecc71] hover:text-[#27ae60] transition-colors"
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto rounded-lg border border-black/10 bg-[#0d0d14] p-4 text-xs leading-relaxed text-gray-200 font-['Share_Tech_Mono']">
        {text}
      </pre>
    </div>
  )
}

export default function AgentsContent({
  tools,
  networkLabel,
  origin,
  sampleReceipt,
  mcpJson,
  tryItArgs,
}: AgentsContentProps) {
  return (
    <div className="min-h-screen bg-[#0d0d14] text-gray-100">
      <section className="border-b border-white/10 bg-gradient-to-b from-[#13131a] to-[#0d0d14]">
        <div className="max-w-[960px] mx-auto px-4 md:px-8 py-16 md:py-24 space-y-8">
          <h1 className="text-3xl md:text-5xl font-bold tracking-tight text-white">
            Give your agent sources it can prove.
          </h1>
          <p className="text-lg text-gray-400 max-w-2xl">
            Paid MCP tools on Flow-sealed documents. Every successful call returns a
            receipt listing exactly which archive rows were opened and their sealed
            transaction ids.
          </p>
          <div className="flex flex-wrap gap-2">
            {['alexandrialibrary.eth', 'POST /api/mcp', networkLabel].map((chip) => (
              <span
                key={chip}
                className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-['Share_Tech_Mono'] text-gray-300"
              >
                {chip}
              </span>
            ))}
          </div>
          <div className="flex flex-wrap gap-4 text-sm">
            <a href="#connect" className="text-[#2ecc71] hover:underline">
              Connect MCP
            </a>
            <a href="#tools" className="text-[#2ecc71] hover:underline">
              Tool catalog
            </a>
          </div>
        </div>
      </section>

      <section id="tools" className="max-w-[960px] mx-auto px-4 md:px-8 py-16 space-y-6">
        <h2 className="text-2xl font-semibold text-white">Tools</h2>
        <p className="text-gray-400 text-sm">
          One <code className="text-gray-300">tools/call</code> is one x402 payment.
          Prices are tinybar-backed env defaults on the server.
        </p>
        <div className="overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full text-left text-sm">
            <thead className="bg-white/5 text-xs uppercase tracking-wider text-gray-400">
              <tr>
                <th className="px-4 py-3 font-medium">Tool</th>
                <th className="px-4 py-3 font-medium">Price (HBAR)</th>
                <th className="px-4 py-3 font-medium hidden md:table-cell">Description</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {tools.map((tool) => (
                <tr key={tool.id} className="hover:bg-white/[0.03]">
                  <td className="px-4 py-3 font-['Share_Tech_Mono'] text-[#2ecc71]">
                    {tool.id}
                  </td>
                  <td className="px-4 py-3">{tool.priceLabel}</td>
                  <td className="px-4 py-3 text-gray-400 hidden md:table-cell">
                    {tool.description}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={
                        tool.live
                          ? 'text-[#2ecc71] text-xs font-semibold uppercase'
                          : 'text-gray-500 text-xs uppercase'
                      }
                    >
                      {tool.live ? 'Live' : 'Soon'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="md:hidden space-y-4">
          {tools.map((tool) => (
            <p key={tool.id} className="text-sm text-gray-400">
              <span className="text-[#2ecc71] font-mono">{tool.id}</span>
              {' — '}
              {tool.description}
            </p>
          ))}
        </div>
      </section>

      <section className="max-w-[960px] mx-auto px-4 md:px-8 py-16 space-y-4 border-t border-white/10">
        <h2 className="text-2xl font-semibold text-white">The receipt is the product.</h2>
        <p className="text-gray-400 text-sm max-w-2xl">
          <code className="text-gray-300">docId</code> is the archive id (for example{' '}
          <code className="text-gray-300">1706.03762</code>).{' '}
          <code className="text-gray-300">txId</code> is the sealed Flow transaction on
          the Convex document row — never invented server-side.
        </p>
        <CopyBlock label="Example success receipt" text={sampleReceipt} />
      </section>

      <section
        id="connect"
        className="max-w-[960px] mx-auto px-4 md:px-8 py-16 space-y-8 border-t border-white/10"
      >
        <h2 className="text-2xl font-semibold text-white">Connect &amp; pay</h2>
        <CopyBlock label="Cursor mcp.json" text={mcpJson} />
        <div className="text-sm text-gray-400 space-y-2">
          <p>
            Cadence and archive contracts:{' '}
            <Link href="/docs" className="text-[#2ecc71] hover:underline">
              /docs
            </Link>
          </p>
          <ol className="list-decimal list-inside space-y-2 text-gray-300">
            <li>Call an MCP tool without a payment header — the tool error body is x402 JSON.</li>
            <li>Sign an exact HBAR transfer to the operator account from the accepts array.</li>
            <li>Retry the HTTP request to {origin}/api/mcp with PAYMENT-SIGNATURE or X-PAYMENT.</li>
            <li>
              On archive miss after payment, retry the tool with{' '}
              <code className="text-gray-400">settledTransactionId</code> and corrected args.
            </li>
          </ol>
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-amber-100/90">
            Not building an agent? You can still verify settlements on{' '}
            <a
              href="https://hashscan.io"
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              HashScan
            </a>{' '}
            using the settlement transaction id in the receipt.
          </p>
        </div>
      </section>

      <section className="max-w-[960px] mx-auto px-4 md:px-8 py-16 space-y-4 border-t border-white/10 pb-24">
        <h2 className="text-2xl font-semibold text-white">Try it</h2>
        <p className="text-gray-400 text-sm">
          Example <code className="text-gray-300">getSourcedPassage</code> arguments for the
          Attention paper.
        </p>
        <CopyBlock label="getSourcedPassage args" text={tryItArgs} />
      </section>
    </div>
  )
}