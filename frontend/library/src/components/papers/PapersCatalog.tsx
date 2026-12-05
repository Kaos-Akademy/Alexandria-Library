'use client'

import { useCallback, useState } from 'react'
import CatalogFallbackBanner from '@/components/papers/CatalogFallbackBanner'
import PapersCatalogConvex from '@/components/papers/PapersCatalogConvex'
import PapersCatalogFallbackBoundary from '@/components/papers/PapersCatalogFallbackBoundary'
import PapersCatalogFlow from '@/components/papers/PapersCatalogFlow'
import { isConvexCatalogConfigured } from '@/lib/convexCatalog'

export default function PapersCatalog() {
  const [useFlow, setUseFlow] = useState(() => !isConvexCatalogConfigured())
  const forceFlow = useCallback(() => setUseFlow(true), [])

  if (useFlow) {
    return (
      <>
        {isConvexCatalogConfigured() && <CatalogFallbackBanner />}
        <PapersCatalogFlow />
      </>
    )
  }

  return (
    <PapersCatalogFallbackBoundary onError={forceFlow}>
      <PapersCatalogConvex onFallback={forceFlow} />
    </PapersCatalogFallbackBoundary>
  )
}