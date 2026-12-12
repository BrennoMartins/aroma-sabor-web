// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SalesWorkspacePage } from './SalesWorkspacePage'

const { getSalesMock, getSalesReportMock } = vi.hoisted(() => ({
  getSalesMock: vi.fn(),
  getSalesReportMock: vi.fn(),
}))

vi.mock('../services/salesApi', () => ({
  getSales: (...args: unknown[]) => getSalesMock(...args),
  getSaleById: vi.fn(),
}))

vi.mock('../services/salesReportApi', () => ({
  getSalesReport: (...args: unknown[]) => getSalesReportMock(...args),
}))

describe('SalesWorkspacePage', () => {
  let container: HTMLDivElement
  let root: Root
  let queryClient: QueryClient

  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
    getSalesMock.mockReset().mockResolvedValue([{
      id: 41,
      total: 10,
      status: 'COMPLETED',
      createdAt: '2026-10-02T10:00:00',
      grossProfitKnownAmount: 4,
      grossProfitComplete: true,
      itemsWithoutHistoricalCost: 0,
      items: [],
    }])
    getSalesReportMock.mockReset().mockResolvedValue({
      startDate: '2026-10-01',
      endDate: '2026-10-03',
      totalRevenue: 1234.56,
      salesCount: 42,
      averageTicket: 29.39,
      grossProfitKnownAmount: 432.1,
      grossProfitComplete: true,
      itemsWithoutHistoricalCost: 0,
      dailySales: [{ date: '2026-10-01', revenue: 1234.56, salesCount: 42 }],
    })
  })

  afterEach(() => {
    act(() => root.unmount())
    queryClient.clear()
    container.remove()
  })

  async function render(entry = '/sales') {
    await act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={[entry]}>
            <SalesWorkspacePage />
          </MemoryRouter>
        </QueryClientProvider>,
      )
    })
  }

  async function waitForText(element: Element, text: string) {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      if (element.textContent?.includes(text)) return
      await act(async () => {
        await new Promise((resolve) => window.setTimeout(resolve, 5))
      })
    }
    throw new Error(`Timed out waiting for: ${text}`)
  }

  async function click(selector: string) {
    const button = container.querySelector<HTMLButtonElement>(selector)
    if (!button) throw new Error(`Button not found: ${selector}`)
    await act(async () => button.click())
  }

  async function setDate(selector: string, value: string) {
    const field = container.querySelector<HTMLInputElement>(selector)
    if (!field) throw new Error(`Input not found: ${selector}`)
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, value)
      field.dispatchEvent(new Event('input', { bubbles: true }))
      field.dispatchEvent(new Event('change', { bubbles: true }))
    })
  }

  it('mantém filtros e relatório ao alternar abas sem repetir consultas', async () => {
    await render()
    const salesPanel = container.querySelector<HTMLElement>('#sales-sales-panel')!
    const reportPanel = container.querySelector<HTMLElement>('#sales-report-panel')!
    await waitForText(salesPanel, '#41')
    expect(salesPanel.hidden).toBe(false)
    expect(reportPanel.hidden).toBe(true)
    expect(container.querySelector('#sales-report-start-date')).toBeNull()
    expect(getSalesMock).toHaveBeenCalledTimes(1)
    expect(getSalesReportMock).not.toHaveBeenCalled()
    expect(salesPanel.querySelector('a[href="/sales/41"]')).not.toBeNull()
    await setDate('#sales-sales-panel input[name="startDate"]', '2026-10-01')

    await click('#sales-report-tab')
    expect(salesPanel.hidden).toBe(true)
    expect(reportPanel.hidden).toBe(false)
    expect(getSalesReportMock).not.toHaveBeenCalled()
    await setDate('#sales-report-start-date', '2026-10-01')
    await setDate('#sales-report-end-date', '2026-10-03')
    await act(async () => {
      reportPanel.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    await waitForText(reportPanel, 'Evolução diária')
    expect(getSalesReportMock).toHaveBeenCalledWith('2026-10-01', '2026-10-03')
    expect(reportPanel.textContent).toContain('Receita líquida total')
    expect(reportPanel.textContent).toContain('1.234,56')
    expect(reportPanel.querySelectorAll('[role="meter"]')).toHaveLength(2)

    await click('#sales-sales-tab')
    expect(container.querySelector<HTMLInputElement>('#sales-sales-panel input[name="startDate"]')?.value)
      .toBe('2026-10-01')
    await click('#sales-report-tab')
    expect(container.querySelector<HTMLInputElement>('#sales-report-end-date')?.value).toBe('2026-10-03')
    expect(reportPanel.textContent).toContain('Evolução diária')
    expect(getSalesMock).toHaveBeenCalledTimes(1)
    expect(getSalesReportMock).toHaveBeenCalledTimes(1)
  })

  it('abre o relatório diretamente e navega pelo teclado sem carregar vendas antes da seleção', async () => {
    await render('/sales?tab=report')
    const salesTab = container.querySelector<HTMLButtonElement>('#sales-sales-tab')!
    const reportTab = container.querySelector<HTMLButtonElement>('#sales-report-tab')!
    expect(reportTab.getAttribute('aria-selected')).toBe('true')
    expect(container.querySelector<HTMLElement>('#sales-report-panel')?.hidden).toBe(false)
    expect(getSalesMock).not.toHaveBeenCalled()
    expect(getSalesReportMock).not.toHaveBeenCalled()

    await act(async () => {
      reportTab.focus()
      reportTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    expect(document.activeElement).toBe(salesTab)
    expect(salesTab.getAttribute('aria-selected')).toBe('true')
    await waitForText(container.querySelector('#sales-sales-panel')!, '#41')
    expect(getSalesMock).toHaveBeenCalledTimes(1)
    await act(async () => {
      salesTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    })
    expect(document.activeElement).toBe(reportTab)
    expect(reportTab.getAttribute('aria-selected')).toBe('true')
  })
})
