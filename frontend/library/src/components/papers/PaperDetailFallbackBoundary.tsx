'use client'

import React from 'react'
import CatalogFallbackBanner from '@/components/papers/CatalogFallbackBanner'
import PaperDetailFlow from '@/components/papers/PaperDetailFlow'

type Props = {
  children: React.ReactNode
  paperId: string
  onError?: () => void
}

type State = { hasError: boolean }

export default class PaperDetailFallbackBoundary extends React.Component<Props, State> {
  state: State = { hasError: false }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  componentDidCatch(error: Error) {
    console.error('Convex paper detail error', error)
    this.props.onError?.()
  }

  render() {
    if (this.state.hasError) {
      return (
        <>
          <CatalogFallbackBanner />
          <PaperDetailFlow paperId={this.props.paperId} />
        </>
      )
    }
    return this.props.children
  }
}