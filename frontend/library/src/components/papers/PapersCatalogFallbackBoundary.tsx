'use client'

import React from 'react'
import CatalogFallbackBanner from '@/components/papers/CatalogFallbackBanner'
import PapersCatalogFlow from '@/components/papers/PapersCatalogFlow'

type Props = {
  children: React.ReactNode
  onError?: () => void
}

type State = { hasError: boolean }

export default class PapersCatalogFallbackBoundary extends React.Component<Props, State> {
  state: State = { hasError: false }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  componentDidCatch(error: Error) {
    console.error('Convex papers catalog error', error)
    this.props.onError?.()
  }

  render() {
    if (this.state.hasError) {
      return (
        <>
          <CatalogFallbackBanner />
          <PapersCatalogFlow />
        </>
      )
    }
    return this.props.children
  }
}