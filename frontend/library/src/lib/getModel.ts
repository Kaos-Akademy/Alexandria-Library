import { google } from '@ai-sdk/google'
import { xai } from '@ai-sdk/xai'

export function getModel() {
  const provider = process.env.AI_PROVIDER?.toLowerCase() || 'auto'
  const hasGoogle = !!process.env.GOOGLE_GENERATIVE_AI_API_KEY
  const hasXai = !!process.env.XAI_API_KEY

  if (provider === 'grok' || provider === 'xai') {
    if (!hasXai) {
      throw new Error('XAI_API_KEY is required when AI_PROVIDER=grok')
    }
    const grokModel = process.env.GROK_MODEL || 'grok-4-1-fast-reasoning'
    return xai(grokModel)
  }
  if (provider === 'google') {
    if (!hasGoogle) {
      throw new Error(
        'GOOGLE_GENERATIVE_AI_API_KEY is required when AI_PROVIDER=google'
      )
    }
    return google('gemini-2.0-flash')
  }
  if (hasXai) {
    const grokModel = process.env.GROK_MODEL || 'grok-4-1-fast-reasoning'
    return xai(grokModel)
  }
  if (hasGoogle) return google('gemini-2.0-flash')
  throw new Error(
    'Set either XAI_API_KEY (Grok) or GOOGLE_GENERATIVE_AI_API_KEY (Gemini) in .env.local'
  )
}