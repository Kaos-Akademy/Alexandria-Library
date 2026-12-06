/** House of Legends registry — Alexandria Librarian (agent listing + README badges). */

export const HOL_AGENT_UAID =
  'uaid:aid:3e7HYwoJ16MSDeEEBHKs3F3NQmASCwJnmNfbLsSkn4MzTAGy8awhUGLb8KiBHLengH'

export const HOL_REGISTRY_PROFILE_URL = `https://hol.org/registry/agent/${HOL_AGENT_UAID}`

function holBadgeEndpointUrl(metric: 'trust' | 'status'): string {
  const api = new URL(`https://hol.org/api/registry/badges/agent/${HOL_AGENT_UAID}`)
  api.searchParams.set('metric', metric)
  api.searchParams.set('style', 'flat')
  return `https://img.shields.io/endpoint?url=${encodeURIComponent(api.toString())}`
}

export const HOL_TRUST_BADGE_IMAGE_URL = holBadgeEndpointUrl('trust')
export const HOL_STATUS_BADGE_IMAGE_URL = holBadgeEndpointUrl('status')