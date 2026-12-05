export default function CatalogFallbackBanner() {
  return (
    <div
      role="status"
      className="border-b border-amber-200/80 bg-amber-50 px-4 py-2.5 text-center font-['Space_Mono'] text-[11px] leading-snug text-amber-950"
    >
      Showing on-chain catalog; indexed Convex catalog unavailable.
    </div>
  )
}