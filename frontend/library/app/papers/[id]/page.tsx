import PaperDetail from '@/components/papers/PaperDetail'

export default async function PaperPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const paperId = decodeURIComponent(id)
  return <PaperDetail paperId={paperId} />
}