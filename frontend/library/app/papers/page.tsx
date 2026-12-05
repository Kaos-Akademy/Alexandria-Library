import { Suspense } from 'react'
import PapersCatalog from '@/components/papers/PapersCatalog'

export const dynamic = 'force-dynamic'

export default function PapersPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f8f7f3]" />}>
      <PapersCatalog />
    </Suspense>
  )
}