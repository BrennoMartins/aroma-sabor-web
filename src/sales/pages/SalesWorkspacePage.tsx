import { useState, type KeyboardEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { SalesPage } from './SalesPage'
import { SalesReportPage } from './SalesReportPage'
import styles from './SalesWorkspacePage.module.css'

type SalesTab = 'sales' | 'report'

export function SalesWorkspacePage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const tabValues = searchParams.getAll('tab')
  const activeTab: SalesTab = tabValues.length === 1 && tabValues[0] === 'report' ? 'report' : 'sales'
  const [visitedTabs, setVisitedTabs] = useState<SalesTab[]>([activeTab])
  if (!visitedTabs.includes(activeTab)) {
    setVisitedTabs([...visitedTabs, activeTab])
  }

  const selectTab = (tab: SalesTab) => {
    if (tab === activeTab) return

    setSearchParams((currentParams) => {
      const nextParams = new URLSearchParams(currentParams)
      if (tab === 'sales') {
        nextParams.delete('tab')
      } else {
        nextParams.set('tab', 'report')
      }
      return nextParams
    })
  }

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentTab: SalesTab) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return

    event.preventDefault()
    const nextTab = event.key === 'Home'
      ? 'sales'
      : event.key === 'End'
        ? 'report'
        : currentTab === 'sales' ? 'report' : 'sales'
    event.currentTarget.parentElement
      ?.querySelector<HTMLButtonElement>(`#sales-${nextTab}-tab`)?.focus()
    selectTab(nextTab)
  }

  return (
    <div className={styles.page}>
      <div className={styles.tabs} role="tablist" aria-label="Gestão de vendas">
        {([
          { id: 'sales', label: 'Vendas' },
          { id: 'report', label: 'Relatório de vendas' },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            id={`sales-${tab.id}-tab`}
            className={styles.tab}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            aria-controls={`sales-${tab.id}-panel`}
            tabIndex={activeTab === tab.id ? 0 : -1}
            onClick={() => selectTab(tab.id)}
            onKeyDown={(event) => handleTabKeyDown(event, tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <section
        id="sales-sales-panel"
        className={styles.panel}
        role="tabpanel"
        aria-labelledby="sales-sales-tab"
        hidden={activeTab !== 'sales'}
        tabIndex={0}
      >
        {visitedTabs.includes('sales') ? <SalesPage /> : null}
      </section>
      <section
        id="sales-report-panel"
        className={styles.panel}
        role="tabpanel"
        aria-labelledby="sales-report-tab"
        hidden={activeTab !== 'report'}
        tabIndex={0}
      >
        {visitedTabs.includes('report') ? <SalesReportPage /> : null}
      </section>
    </div>
  )
}
