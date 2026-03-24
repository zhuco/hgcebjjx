import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { App } from '../../../src/renderer/src/App'

describe('App shell', () => {
  it('renders the primary navigation labels', () => {
    render(<App />)
    expect(screen.getByText('首页仪表盘')).toBeInTheDocument()
    expect(screen.getByText('采集中心')).toBeInTheDocument()
    expect(screen.getByText('商品库')).toBeInTheDocument()
    expect(screen.getByText('发布中心')).toBeInTheDocument()
  })
})
