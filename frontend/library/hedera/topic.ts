import { mirrorApiBase, hederaNetwork } from './env.js'

type MirrorMessagesResponse = {
  messages?: { sequence_number: number }[]
}

export async function getLatestTopicSequence(topicId: string): Promise<number> {
  const topicPath = encodeURIComponent(topicId)
  const url = `${mirrorApiBase(hederaNetwork())}/topics/${topicPath}/messages?limit=1&order=desc`
  const res = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!res.ok) return 0
  const data = (await res.json()) as MirrorMessagesResponse
  const seq = data.messages?.[0]?.sequence_number
  return typeof seq === 'number' ? seq : 0
}