'use client'

import { useCallback, useState } from 'react'
import CatalogFallbackBanner from '@/components/papers/CatalogFallbackBanner'
import PaperDetailConvex from '@/components/papers/PaperDetailConvex'
import PaperDetailFallbackBoundary from '@/components/papers/PaperDetailFallbackBoundary'
import PaperDetailFlow from '@/components/papers/PaperDetailFlow'
import { isConvexCatalogConfigured } from '@/lib/convexCatalog'

export default function PaperDetail({ paperId }: { paperId: string }) {
  const [useFlow, setUseFlow] = useState(() => !isConvexCatalogConfigured())
  const forceFlow = useCallback(() => setUseFlow(true), [])

  if (useFlow) {
    return (
      <>
        {isConvexCatalogConfigured() && <CatalogFallbackBanner />}
        <PaperDetailFlow paperId={paperId} />
      </>
    )
  }

  return (
    <PaperDetailFallbackBoundary paperId={paperId} onError={forceFlow}>
      <PaperDetailConvex paperId={paperId} onFallback={forceFlow} />
    </PaperDetailFallbackBoundary>
  )
}