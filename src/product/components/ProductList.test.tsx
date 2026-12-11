// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DASHBOARD_LOW_STOCK_QUERY_KEY,
  DASHBOARD_TOP_PRODUCTS_QUERY_KEY,
} from '../../dashboard/hooks/useDashboardProducts'
import type { CategoryRecord } from '../../category/services/categoryApi'
import type { ProductCatalogParams, ProductCatalogResponse, ProductRecord } from '../services/productApi'
import { PRODUCT_CATALOG_QUERY_KEY } from '../hooks/useProducts'
import { ProductList } from './ProductList'

const {
  getCategoriesMock,
  getCatalogMock,
  updateProductMock,
  deactivateProductMock,
  reactivateProductMock,
  toastErrorMock,
  toastSuccessMock,
} = vi.hoisted(() => ({
  getCategoriesMock: vi.fn(),
  getCatalogMock: vi.fn(),
  updateProductMock: vi.fn(),
  deactivateProductMock: vi.fn(),
  reactivateProductMock: vi.fn(),
  toastErrorMock: vi.fn(),
  toastSuccessMock: vi.fn(),
}))
const scannerState = vi.hoisted(() => {
  const listeners = new Set<(barcode: string) => void>()

  return {
    listeners,
    onScan: vi.fn((listener: (barcode: string) => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }),
  }
})

vi.mock('../../scanner/useBarcodeScanner', () => ({
  useBarcodeScanner: () => ({ onScan: scannerState.onScan }),
}))

vi.mock('../../category/services/categoryApi', () => ({
  getCategories: (...args: unknown[]) => getCategoriesMock(...args),
}))

vi.mock('../services/productApi', () => ({
  getProductCatalog: (...args: unknown[]) => getCatalogMock(...args),
  updateProduct: (...args: unknown[]) => updateProductMock(...args),
  deactivateProduct: (...args: unknown[]) => deactivateProductMock(...args),
  reactivateProduct: (...args: unknown[]) => reactivateProductMock(...args),
}))

vi.mock('../../shared/components/Toast/toast-store', () => ({
  toast: {
    error: (...args: unknown[]) => toastErrorMock(...args),
    success: (...args: unknown[]) => toastSuccessMock(...args),
  },
}))

const categories: CategoryRecord[] = [
  { id: 7, name: 'Mercearia', createdAt: '2026-10-25T16:10:22.410136' },
  { id: 23, name: 'Bebidas', createdAt: '2026-10-25T16:10:22.410136' },
]

const products: ProductRecord[] = [
  {
    id: 1,
    name: 'Café especial',
    barcode: '7891000000001',
    internalCode: null,
    categoryId: 7,
    category: 'Mercearia',
    price: 18.5,
    costPrice: null,
    stockQuantity: 12,
    active: true,
  },
  {
    id: 2,
    name: 'Café gelado',
    barcode: '7892000000002',
    internalCode: null,
    categoryId: 23,
    category: 'Bebidas',
    price: 9.9,
    costPrice: null,
    stockQuantity: 4,
    active: true,
  },
  {
    id: 3,
    name: 'Água mineral',
    barcode: '7893000000003',
    internalCode: null,
    categoryId: 23,
    category: 'Bebidas',
    price: 3.5,
    costPrice: null,
    stockQuantity: 20,
    active: true,
  },
]

const inactiveProducts: ProductRecord[] = [
  {
    id: 4,
    name: 'Produto pausado',
    barcode: '7894000000004',
    internalCode: null,
    categoryId: 7,
    category: 'Mercearia',
    price: 6.25,
    costPrice: null,
    stockQuantity: 8,
    active: false,
  },
]

let activeCatalogProducts = products
let inactiveCatalogProducts = inactiveProducts

function setFieldValue(selector: string, value: string) {
  const field = document.querySelector<HTMLInputElement | HTMLSelectElement>(selector)

  if (!field) {
    throw new Error(`Field not found: ${selector}`)
  }

  act(() => {
    const prototype = field instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
    const valueSetter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
    valueSetter?.call(field, value)
    field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
  })
}

function getCatalogPage(params: ProductCatalogParams): ProductCatalogResponse {
  const source = params.active ? activeCatalogProducts : inactiveCatalogProducts
  const matchingProducts = source.filter((product) => {
    const matchesSearch =
      product.name.toLocaleLowerCase('pt-BR').includes(params.search.toLocaleLowerCase('pt-BR')) ||
      product.barcode === params.search ||
      product.internalCode === params.search
    return matchesSearch && (!params.categoryId || product.categoryId === params.categoryId)
  })
  const start = params.page * params.size

  return {
    content: matchingProducts.slice(start, start + params.size),
    page: params.page,
    size: params.size,
    totalElements: matchingProducts.length,
    totalPages: Math.ceil(matchingProducts.length / params.size),
  }
}

describe('ProductList', () => {
  let container: HTMLDivElement
  let root: Root
  let queryClient: QueryClient

  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 5 * 60 * 1000 },
      },
    })
    getCategoriesMock.mockReset()
    getCatalogMock.mockReset()
    updateProductMock.mockReset()
    deactivateProductMock.mockReset()
    reactivateProductMock.mockReset()
    toastErrorMock.mockReset()
    toastSuccessMock.mockReset()
    scannerState.listeners.clear()
    scannerState.onScan.mockClear()
    getCategoriesMock.mockResolvedValue(categories)
    getCatalogMock.mockImplementation(async (params: ProductCatalogParams) => getCatalogPage(params))
    activeCatalogProducts = products
    inactiveCatalogProducts = inactiveProducts
    queryClient.setQueryData(['products'], products)
    queryClient.setQueryData(['products', 'inactive'], inactiveProducts)
  })

  afterEach(() => {
    vi.useRealTimers()
    act(() => {
      root.unmount()
    })
    queryClient.clear()
    container.remove()
    document.body.innerHTML = ''
  })

  async function render(
    searchInitially = true,
    props: {
      onScannerRead?: (barcode: string) => void
      onRegisterManually?: () => void
      scannerEnabled?: boolean
    } = {},
  ) {
    await act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <ProductList {...props} />
        </QueryClientProvider>,
      )
    })
    if (searchInitially) {
      setFieldValue('input[type="search"]', 'a')
    }
  }

  async function waitForText(text: string) {
    for (let attempt = 0; attempt < 120; attempt += 1) {
      if (document.body.textContent?.includes(text)) {
        return
      }

      await act(async () => {
        await new Promise((resolve) => window.setTimeout(resolve, 5))
      })
    }

    throw new Error(`Timed out waiting for text: ${text}`)
  }

  async function clickButton(button: HTMLButtonElement | null) {
    await act(async () => {
      button?.click()
      await Promise.resolve()
    })
  }

  async function emitScannerRead(barcode: string) {
    await act(async () => {
      scannerState.listeners.forEach((listener) => listener(barcode))
      await Promise.resolve()
    })
  }

  async function waitForEnabledButton(label: string) {
    for (let attempt = 0; attempt < 120; attempt += 1) {
      const button = Array.from(container.querySelectorAll('button')).find((candidate) =>
        candidate.textContent?.includes(label),
      )
      if (button && !button.disabled) {
        return button
      }

      await act(async () => {
        await new Promise((resolve) => window.setTimeout(resolve, 5))
      })
    }

    throw new Error(`Timed out waiting for enabled button: ${label}`)
  }

  it('busca produtos por nome e inclui nome e código de barras na orientação', async () => {
    await render()
    await waitForText('Água mineral')

    const search = container.querySelector<HTMLInputElement>('input[type="search"]')
    expect(search?.labels?.[0]?.textContent).toBe('Buscar produto')
    expect(search?.placeholder).toBe('Digite o nome ou leia um identificador...')

    setFieldValue('input[type="search"]', 'especial')
    expect(container.textContent).not.toContain('Café especial')
    await waitForText('Café especial')

    expect(container.textContent).toContain('Café especial')
    expect(container.textContent).not.toContain('Café gelado')
    expect(container.textContent).not.toContain('Água mineral')
  })

  it('busca por código de barras', async () => {
    await render(false)

    setFieldValue('input[type="search"]', '7892000000002')
    await waitForText('Café gelado')

    expect(container.textContent).toContain('Café gelado')
    expect(container.textContent).not.toContain('Café especial')
    expect(container.textContent).not.toContain('Água mineral')
  })

  it('mantém a pesquisa manual por código no catálogo sem iniciar cadastro inteligente', async () => {
    const onScannerRead = vi.fn()
    await render(false, { onScannerRead })

    setFieldValue('input[type="search"]', '7892000000002')
    await waitForText('Café gelado')

    expect(onScannerRead).not.toHaveBeenCalled()
    expect(getCatalogMock).toHaveBeenLastCalledWith(
      { search: '7892000000002', active: true, page: 0, size: 20 },
      expect.any(AbortSignal),
    )
  })

  it('a leitura atualiza a pesquisa, reseta a página e mantém categoria e situação com uma inscrição', async () => {
    const manyProducts = Array.from({ length: 21 }, (_, index) => ({
      ...products[0],
      id: index + 10,
      name: `Item ${String(index + 1).padStart(2, '0')}`,
    }))
    const onScannerRead = vi.fn()
    getCatalogMock.mockImplementation(async (params: ProductCatalogParams) => {
      const start = params.page * params.size
      return {
        content: manyProducts.slice(start, start + params.size),
        page: params.page,
        size: params.size,
        totalElements: manyProducts.length,
        totalPages: 2,
      }
    })

    await render(false, { onScannerRead })
    setFieldValue('input[type="search"]', 'item')
    await waitForText('Página 1 de 2')
    setFieldValue('#product-category-filter', '7')
    await waitForText('Página 1 de 2')
    await clickButton(
      Array.from(container.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Produtos inativos'),
      ) ?? null,
    )
    await waitForText('Página 1 de 2')
    await clickButton(await waitForEnabledButton('Próxima'))
    await waitForText('Página 2 de 2')

    expect(scannerState.listeners.size).toBe(1)
    await emitScannerRead('0007891000001')
    await waitForText('Página 1 de 2')

    expect(container.querySelector<HTMLInputElement>('input[type="search"]')?.value).toBe('0007891000001')
    expect(onScannerRead).toHaveBeenCalledTimes(1)
    expect(onScannerRead).toHaveBeenCalledWith('0007891000001')
    expect(scannerState.listeners.size).toBe(1)
    expect(getCatalogMock).toHaveBeenLastCalledWith(
      { search: '0007891000001', active: false, categoryId: 7, page: 0, size: 20 },
      expect.any(AbortSignal),
    )
  })

  it('desativa a inscrição do scanner fora da aba de produtos', async () => {
    await render(false, { scannerEnabled: false })

    expect(scannerState.listeners.size).toBe(0)
  })

  it('F2 foca e seleciona a pesquisa principal', async () => {
    await render(false)
    const search = container.querySelector<HTMLInputElement>('input[type="search"]')

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true, cancelable: true }))
    })

    expect(document.activeElement).toBe(search)
  })

  it('carrega categorias da API e filtra pela categoria selecionada', async () => {
    await render()
    await waitForText('Água mineral')

    const categorySelect = container.querySelector<HTMLSelectElement>('#product-category-filter')
    expect(categorySelect?.options[1]?.textContent).toBe('Mercearia')
    expect(categorySelect?.options[2]?.textContent).toBe('Bebidas')

    setFieldValue('#product-category-filter', '7')
    await waitForText('Café especial')

    expect(container.textContent).toContain('Café especial')
    expect(container.textContent).not.toContain('Café gelado')
    expect(container.textContent).not.toContain('Água mineral')
    expect(getCategoriesMock).toHaveBeenCalledTimes(1)
  })

  it('combina busca textual e categoria', async () => {
    await render()
    await waitForText('Água mineral')

    setFieldValue('input[type="search"]', 'café')
    setFieldValue('#product-category-filter', '23')
    await waitForText('Café gelado')

    expect(container.textContent).toContain('Café gelado')
    expect(container.textContent).not.toContain('Café especial')
    expect(container.textContent).not.toContain('Água mineral')
  })

  it('limpa todos os filtros', async () => {
    await render()
    await waitForText('Água mineral')

    setFieldValue('input[type="search"]', 'especial')
    setFieldValue('#product-category-filter', '7')
    const clearButton = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Limpar filtros'),
    )

    await act(async () => {
      clearButton?.click()
    })

    expect(container.querySelector<HTMLInputElement>('input[type="search"]')?.value).toBe('')
    expect(container.querySelector<HTMLSelectElement>('#product-category-filter')?.value).toBe('')
    expect(container.textContent).toContain('Digite o nome ou um identificador para buscar produtos.')
    expect(container.textContent).not.toContain('Café especial')
    expect(getCatalogMock).toHaveBeenCalledTimes(1)
  })

  it('informa quando os filtros não encontram produtos', async () => {
    await render()
    await waitForText('Água mineral')

    setFieldValue('input[type="search"]', 'produto inexistente')
    await waitForText('Nenhum produto encontrado.')

    expect(container.querySelector('[role="status"]')?.textContent).toContain('Nenhum produto encontrado.')
  })

  it('apresenta o estado inicial sem consultar o catálogo', async () => {
    await render(false)

    expect(container.querySelector('[role="status"]')?.textContent).toBe(
      'Digite o nome ou um identificador para buscar produtos.',
    )
    expect(getCatalogMock).not.toHaveBeenCalled()
    expect(container.querySelector('table')).toBeNull()
  })

  it('aguarda aproximadamente 300 ms antes de buscar e envia os filtros paginados', async () => {
    vi.useFakeTimers()
    await render(false)

    setFieldValue('input[type="search"]', 'a')
    setFieldValue('#product-category-filter', '7')
    expect(getCatalogMock).not.toHaveBeenCalled()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(299)
    })
    expect(getCatalogMock).not.toHaveBeenCalled()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
      await Promise.resolve()
    })

    expect(getCatalogMock).toHaveBeenCalledWith(
      { search: 'a', active: true, categoryId: 7, page: 0, size: 20 },
      expect.any(AbortSignal),
    )
  })

  it('esconde a consulta anterior enquanto aguarda a busca mais recente', async () => {
    await render()
    await waitForText('Água mineral')

    setFieldValue('input[type="search"]', 'especial')

    expect(container.textContent).not.toContain('Café especial')
    expect(container.textContent).toContain('Atualizando busca...')
    await waitForText('Café especial')
    expect(container.textContent).not.toContain('Café gelado')
  })

  it('não permite que uma resposta lenta de uma busca antiga substitua a busca atual', async () => {
    let resolveOldSearch: ((response: ProductCatalogResponse) => void) | undefined
    getCatalogMock.mockImplementation((params: ProductCatalogParams) => {
      if (params.search === 'antiga') {
        return new Promise((resolve) => {
          resolveOldSearch = resolve
        })
      }
      return Promise.resolve(getCatalogPage(params))
    })

    await render(false)
    setFieldValue('input[type="search"]', 'antiga')
    for (let attempt = 0; attempt < 100 && !resolveOldSearch; attempt += 1) {
      await act(async () => {
        await new Promise((resolve) => window.setTimeout(resolve, 5))
      })
    }
    expect(resolveOldSearch).toBeDefined()

    setFieldValue('input[type="search"]', 'especial')
    await waitForText('Café especial')
    await act(async () => {
      resolveOldSearch?.({
        content: [{ ...products[2], name: 'Resultado antigo' }],
        page: 0,
        size: 20,
        totalElements: 1,
        totalPages: 1,
      })
      await Promise.resolve()
    })

    expect(container.textContent).toContain('Café especial')
    expect(container.textContent).not.toContain('Resultado antigo')
  })

  it('mostra contagem e navega sem ultrapassar o total de páginas', async () => {
    const manyProducts = Array.from({ length: 21 }, (_, index) => ({
      ...products[0],
      id: index + 10,
      name: `Item ${String(index + 1).padStart(2, '0')}`,
    }))
    getCatalogMock.mockImplementation(async (params: ProductCatalogParams) => {
      const start = params.page * params.size
      return {
        content: manyProducts.slice(start, start + params.size),
        page: params.page,
        size: params.size,
        totalElements: manyProducts.length,
        totalPages: 2,
      }
    })

    await render(false)
    setFieldValue('input[type="search"]', 'item')
    await waitForText('Item 01')

    expect(container.textContent).toContain('21 produtos encontrados')
    expect(container.textContent).toContain('Página 1 de 2')
    await clickButton(await waitForEnabledButton('Próxima'))
    await waitForText('Item 21')

    expect(container.textContent).toContain('Página 2 de 2')
    const lastNextButton = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Próxima'),
    )
    expect(lastNextButton?.disabled).toBe(true)
    await clickButton(await waitForEnabledButton('Anterior'))
    await waitForText('Item 01')
    expect(container.textContent).toContain('Página 1 de 2')

    await clickButton(await waitForEnabledButton('Próxima'))
    await waitForText('Item 21')
    setFieldValue('#product-category-filter', '7')
    await waitForText('Item 01')
    expect(getCatalogMock).toHaveBeenLastCalledWith(
      { search: 'item', active: true, categoryId: 7, page: 0, size: 20 },
      expect.any(AbortSignal),
    )
  })

  it('apresenta estado de carregamento enquanto consulta produtos', async () => {
    getCatalogMock.mockImplementationOnce(() => new Promise(() => undefined))

    await render()
    await waitForText('Buscando produtos...')
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull()
  })

  it('mostra erro e permite tentar novamente ao falhar a consulta', async () => {
    getCatalogMock.mockRejectedValueOnce(new Error('network error'))

    await render()
    await waitForText('Não foi possível carregar os produtos.')

    const visibleRetryButton = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Tentar novamente'),
    )
    await clickButton(visibleRetryButton ?? null)
    await waitForText('Água mineral')

    expect(getCatalogMock).toHaveBeenCalledTimes(2)
  })

  it('encaminha o cadastro manual para o formulário sem uma leitura', async () => {
    const onRegisterManually = vi.fn()
    await render(false, { onRegisterManually })

    await clickButton(Array.from(container.querySelectorAll('button'))
      .find((button) => button.textContent?.includes('Cadastrar produto')) ?? null)

    expect(onRegisterManually).toHaveBeenCalledOnce()
  })

  it('permite tentar novamente quando as categorias falham', async () => {
    getCategoriesMock.mockRejectedValueOnce(new Error('network error')).mockResolvedValueOnce(categories)

    await render()
    await waitForText('Água mineral')
    await waitForText('Não foi possível carregar as categorias.')

    const retryButton = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Tentar novamente'),
    )

    await act(async () => {
      retryButton?.click()
    })
    await waitForText('Bebidas')

    expect(getCategoriesMock).toHaveBeenCalledTimes(2)
  })

  it('abre o formulário preenchido e mostra o estoque sem permitir alterá-lo', async () => {
    await render()
    await waitForText('Água mineral')
    container.querySelector<HTMLButtonElement>('button[aria-label="Editar Café especial"]')?.click()
    await waitForText('Editar produto')

    expect(document.querySelector<HTMLInputElement>('input[name="name"]')?.value).toBe('Café especial')
    expect(document.querySelector<HTMLInputElement>('input[name="barcode"]')?.value).toBe('7891000000001')
    expect(document.querySelector<HTMLSelectElement>('#product-edit-category')?.value).toBe('7')
    expect(document.querySelector<HTMLInputElement>('input[name="price"]')?.value).toBe('18,50')

    const stockInput = document.querySelector<HTMLInputElement>('input[readonly]')
    expect(stockInput?.value).toBe('12')
    expect(stockInput?.labels?.[0]?.textContent).toBe('Estoque atual')
    expect(document.querySelector('[name="stock"]')).toBeNull()
  })

  it('altera os campos, seleciona categoria e salva os dados mantendo o estoque', async () => {
    const updatedProduct: ProductRecord = {
      ...products[0],
      name: 'Café premium',
      barcode: '7891999999999',
      categoryId: 23,
      category: 'Bebidas',
      price: 20.75,
    }
    updateProductMock.mockImplementationOnce(async () => {
      activeCatalogProducts = activeCatalogProducts.map((product) =>
        product.id === updatedProduct.id ? updatedProduct : product,
      )
      return updatedProduct
    })

    await render()
    await waitForText('Água mineral')
    const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries')
    container.querySelector<HTMLButtonElement>('button[aria-label="Editar Café especial"]')?.click()
    await waitForText('Editar produto')

    setFieldValue('[name="name"]', 'Café premium')
    setFieldValue('[name="barcode"]', '7891999999999')
    setFieldValue('#product-edit-category', '23')
    setFieldValue('[name="price"]', '20,75')

    await act(async () => {
      document.querySelector<HTMLFormElement>('#product-edit-form')?.dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true }),
      )
      await new Promise((resolve) => window.setTimeout(resolve, 0))
    })

    expect(updateProductMock).toHaveBeenCalledWith(1, {
      barcode: '7891999999999',
      name: 'Café premium',
      categoryId: 23,
      price: 20.75,
    })
    expect(toastSuccessMock).toHaveBeenCalledWith('Produto atualizado com sucesso.')
    expect(document.body.textContent).not.toContain('Editar produto')
    expect(container.textContent).toContain('Café premium')
    expect(container.textContent).toContain('7891999999999')
    expect(container.textContent).toContain('Bebidas')
    expect(queryClient.getQueryData<ProductRecord[]>(['products'])?.[0]).toEqual(updatedProduct)
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: PRODUCT_CATALOG_QUERY_KEY })
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: DASHBOARD_LOW_STOCK_QUERY_KEY })
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: DASHBOARD_TOP_PRODUCTS_QUERY_KEY })
  })

  it('rotula códigos internos na listagem sem apresentá-los como código de barras', async () => {
    activeCatalogProducts = [{
      ...products[0],
      barcode: null,
      internalCode: 'AS0000000001',
    }]

    await render()
    await waitForText('Café especial')
    expect(container.textContent).toContain('Código interno: AS0000000001')
    expect(container.textContent).not.toContain('Código de barras: AS0000000001')
  })

  it('does not invalidate low-stock data when an edit does not change displayed fields', async () => {
    updateProductMock.mockResolvedValueOnce({ ...products[0], price: 19.25 })

    await render()
    await waitForText('Água mineral')
    const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries')
    container.querySelector<HTMLButtonElement>('button[aria-label="Editar Café especial"]')?.click()
    await waitForText('Editar produto')
    setFieldValue('[name="price"]', '19,25')

    await act(async () => {
      document.querySelector<HTMLFormElement>('#product-edit-form')?.dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true }),
      )
      await new Promise((resolve) => window.setTimeout(resolve, 0))
    })

    expect(updateProductMock).toHaveBeenCalled()
    expect(invalidateQueries).not.toHaveBeenCalledWith({ queryKey: DASHBOARD_LOW_STOCK_QUERY_KEY })
  })

  it('valida todos os campos obrigatórios antes de salvar', async () => {
    await render()
    await waitForText('Água mineral')
    container.querySelector<HTMLButtonElement>('button[aria-label="Editar Café especial"]')?.click()
    await waitForText('Editar produto')

    setFieldValue('[name="name"]', '')
    setFieldValue('[name="barcode"]', '')
    setFieldValue('#product-edit-category', '')
    setFieldValue('[name="price"]', '')

    await act(async () => {
      document.querySelector<HTMLFormElement>('#product-edit-form')?.dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true }),
      )
    })

    expect(updateProductMock).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Informe o nome do produto.')
    expect(document.body.textContent).toContain('Informe o código de barras.')
    expect(document.body.textContent).toContain('Selecione uma categoria.')
    expect(document.body.textContent).toContain('Informe o preço.')
  })

  it('mostra mensagens de erro do backend e mantém o formulário aberto', async () => {
    updateProductMock.mockRejectedValueOnce({
      isAxiosError: true,
      response: {
        data: {
          message: 'Erro de validação.',
          errors: { barcode: 'já está cadastrado' },
        },
      },
    })

    await render()
    await waitForText('Água mineral')
    const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries')
    container.querySelector<HTMLButtonElement>('button[aria-label="Editar Café especial"]')?.click()
    await waitForText('Editar produto')

    await act(async () => {
      document.querySelector<HTMLFormElement>('#product-edit-form')?.dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true }),
      )
      await new Promise((resolve) => window.setTimeout(resolve, 0))
    })

    await waitForText('já está cadastrado')
    expect(toastErrorMock).toHaveBeenCalledWith('Erro de validação. já está cadastrado')
    expect(document.body.textContent).toContain('Editar produto')
    expect(invalidateQueries).not.toHaveBeenCalledWith({ queryKey: DASHBOARD_LOW_STOCK_QUERY_KEY })
  })

  it('cancela a edição sem enviar nem alterar a listagem', async () => {
    await render()
    await waitForText('Água mineral')
    container.querySelector<HTMLButtonElement>('button[aria-label="Editar Café especial"]')?.click()
    await waitForText('Editar produto')
    setFieldValue('[name="name"]', 'Nome temporário')

    await act(async () => {
      Array.from(document.querySelectorAll('button')).find((button) => button.textContent?.includes('Cancelar'))?.click()
    })

    expect(updateProductMock).not.toHaveBeenCalled()
    expect(document.body.textContent).not.toContain('Editar produto')
    expect(container.textContent).toContain('Café especial')
    expect(container.textContent).not.toContain('Nome temporário')
  })

  it('impede envios duplicados enquanto a atualização está pendente', async () => {
    updateProductMock.mockReturnValueOnce(new Promise(() => undefined))

    await render()
    await waitForText('Água mineral')
    container.querySelector<HTMLButtonElement>('button[aria-label="Editar Café especial"]')?.click()
    await waitForText('Editar produto')
    const form = document.querySelector<HTMLFormElement>('#product-edit-form')

    await act(async () => {
      form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })

    expect(updateProductMock).toHaveBeenCalledTimes(1)
    expect(document.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true)
  })

  it('exibe o status ativo e mantém ações de produto ativo', async () => {
    await render()
    await waitForText('Água mineral')

    expect(container.querySelector('tbody tr')?.textContent).toContain('Ativo')
    expect(container.querySelector('button[aria-label="Desativar Café especial"]')).not.toBeNull()
  })

  it('lista produtos inativos separadamente com cadastro e saldo disponíveis', async () => {
    await render()
    await waitForText('Água mineral')

    await clickButton(Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Produtos inativos'),
    ) ?? null)
    await waitForText('Produto pausado')

    expect(container.textContent).toContain('7894000000004')
    expect(container.textContent).toContain('8')
    expect(container.textContent).toContain('Inativo')
    expect(container.textContent).not.toContain('Café especial')
    expect(getCatalogMock).toHaveBeenLastCalledWith({
      search: 'a',
      active: false,
      page: 0,
      size: 20,
    }, expect.any(AbortSignal))
    expect(container.querySelector('button[aria-label="Reativar Produto pausado"]')).not.toBeNull()
  })

  it('confirma reativação e atualiza as consultas de ativos e inativos após a resposta', async () => {
    const reactivatedProduct = { ...inactiveProducts[0], active: true }
    reactivateProductMock.mockImplementationOnce(async () => {
      activeCatalogProducts = [...activeCatalogProducts, reactivatedProduct]
      inactiveCatalogProducts = inactiveCatalogProducts.filter((product) => product.id !== reactivatedProduct.id)
      return reactivatedProduct
    })

    await render()
    await waitForText('Água mineral')
    await clickButton(Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Produtos inativos'),
    ) ?? null)
    await waitForText('Produto pausado')
    await clickButton(container.querySelector<HTMLButtonElement>('button[aria-label="Reativar Produto pausado"]'))
    await waitForText('Deseja reativar "Produto pausado"?')

    expect(reactivateProductMock).not.toHaveBeenCalled()

    await clickButton(Array.from(document.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Reativar produto'),
    ) ?? null)
    await waitForText('Nenhum produto encontrado.')

    expect(reactivateProductMock).toHaveBeenCalledWith(4)
    expect(getCatalogMock).toHaveBeenCalledTimes(3)
    expect(toastSuccessMock).toHaveBeenCalledWith('Produto reativado com sucesso e incluído na lista de ativos.')
    expect(document.body.textContent).not.toContain('Deseja reativar')
    expect(queryClient.getQueryData<ProductRecord[]>(['products'])).toContainEqual(reactivatedProduct)
  })

  it('impede envio duplicado enquanto reativa um produto', async () => {
    let finishReactivation: ((product: ProductRecord) => void) | undefined
    reactivateProductMock.mockReturnValueOnce(
      new Promise((resolve) => {
        finishReactivation = resolve
      }),
    )

    await render()
    await waitForText('Água mineral')
    await clickButton(Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Produtos inativos'),
    ) ?? null)
    await waitForText('Produto pausado')
    await clickButton(container.querySelector<HTMLButtonElement>('button[aria-label="Reativar Produto pausado"]'))
    await waitForText('Deseja reativar "Produto pausado"?')
    const confirmButton = Array.from(document.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Reativar produto'),
    )

    await act(async () => {
      confirmButton?.click()
      confirmButton?.click()
      await Promise.resolve()
    })

    await waitForText('Reativando...')
    expect(reactivateProductMock).toHaveBeenCalledTimes(1)
    expect(confirmButton?.disabled).toBe(true)

    await act(async () => {
      finishReactivation?.({ ...inactiveProducts[0], active: true })
      await new Promise((resolve) => window.setTimeout(resolve, 0))
    })
  })

  it('mostra conflito de reativação sem remover o produto inativo', async () => {
    reactivateProductMock.mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 409 },
    })

    await render()
    await waitForText('Água mineral')
    await clickButton(Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Produtos inativos'),
    ) ?? null)
    await waitForText('Produto pausado')
    await clickButton(container.querySelector<HTMLButtonElement>('button[aria-label="Reativar Produto pausado"]'))
    await clickButton(Array.from(document.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Reativar produto'),
    ) ?? null)

    expect(toastErrorMock).toHaveBeenCalledWith(
      'Este produto já está ativo ou há um conflito no código de barras. Atualize a lista e tente novamente.',
    )
    expect(container.textContent).toContain('Produto pausado')
    expect(queryClient.getQueryData<ProductRecord[]>(['products', 'inactive'])).toEqual(inactiveProducts)
    expect(queryClient.getQueryData<ProductRecord[]>(['products'])).toEqual(products)
  })

  it('pede confirmação antes de desativar e permite cancelar sem alterar o produto', async () => {
    await render()
    await waitForText('Água mineral')
    await clickButton(container.querySelector<HTMLButtonElement>('button[aria-label="Desativar Café especial"]'))
    await waitForText('Deseja desativar "Café especial"?')

    await act(async () => {
      Array.from(document.querySelectorAll('button')).find((button) => button.textContent?.includes('Cancelar'))?.click()
    })

    expect(deactivateProductMock).not.toHaveBeenCalled()
    expect(container.textContent).toContain('Café especial')
    expect(document.body.textContent).not.toContain('Deseja desativar')
  })

  it('desativa após confirmação e remove o produto do cache e da lista ativa', async () => {
    deactivateProductMock.mockImplementationOnce(async (productId: number) => {
      const product = activeCatalogProducts.find((item) => item.id === productId)
      activeCatalogProducts = activeCatalogProducts.filter((item) => item.id !== productId)
      if (product) {
        inactiveCatalogProducts = [...inactiveCatalogProducts, { ...product, active: false }]
      }
    })

    await render()
    await waitForText('Água mineral')
    const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries')
    await clickButton(container.querySelector<HTMLButtonElement>('button[aria-label="Desativar Café especial"]'))
    await waitForText('Deseja desativar "Café especial"?')

    await act(async () => {
      Array.from(document.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Desativar produto'),
      )?.click()
      await new Promise((resolve) => window.setTimeout(resolve, 0))
    })

    expect(deactivateProductMock).toHaveBeenCalledTimes(1)
    expect(deactivateProductMock).toHaveBeenCalledWith(1)
    expect(toastSuccessMock).toHaveBeenCalledWith(
      'Produto desativado com sucesso. Ele não aparecerá mais na lista de ativos.',
    )
    expect(container.textContent).not.toContain('Café especial')
    expect(container.textContent).toContain('Café gelado')
    expect(queryClient.getQueryData<ProductRecord[]>(['products'])).toEqual(products.slice(1))
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: PRODUCT_CATALOG_QUERY_KEY })
    expect(document.body.textContent).not.toContain('Deseja desativar')
  })

  it('não mostra sucesso nem altera a listagem quando a desativação falha', async () => {
    deactivateProductMock.mockRejectedValueOnce(new Error('network error'))

    await render()
    await waitForText('Água mineral')
    await clickButton(container.querySelector<HTMLButtonElement>('button[aria-label="Desativar Café especial"]'))
    await waitForText('Deseja desativar "Café especial"?')

    await act(async () => {
      Array.from(document.querySelectorAll('button')).find((button) =>
        button.textContent?.includes('Desativar produto'),
      )?.click()
      await new Promise((resolve) => window.setTimeout(resolve, 0))
    })

    expect(toastErrorMock).toHaveBeenCalledWith(
      'Não foi possível desativar o produto. Nenhuma alteração foi confirmada.',
    )
    expect(toastSuccessMock).not.toHaveBeenCalled()
    expect(container.textContent).toContain('Café especial')
    expect(queryClient.getQueryData<ProductRecord[]>(['products'])).toEqual(products)
    expect(document.body.textContent).toContain('Deseja desativar "Café especial"?')
  })

  it('impede solicitações duplicadas enquanto aguarda a API de desativação', async () => {
    let resolveDeactivation: (() => void) | undefined
    deactivateProductMock.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveDeactivation = resolve
      }),
    )

    await render()
    await waitForText('Água mineral')
    await clickButton(container.querySelector<HTMLButtonElement>('button[aria-label="Desativar Café especial"]'))
    await waitForText('Deseja desativar "Café especial"?')
    const confirmButton = Array.from(document.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Desativar produto'),
    )

    await act(async () => {
      confirmButton?.click()
      confirmButton?.click()
      await Promise.resolve()
    })

    await waitForText('Desativando...')
    expect(deactivateProductMock).toHaveBeenCalledTimes(1)
    expect(confirmButton?.textContent).toContain('Desativando...')
    expect(confirmButton?.disabled).toBe(true)
    expect(container.textContent).toContain('Café especial')

    await act(async () => {
      resolveDeactivation?.()
      await new Promise((resolve) => window.setTimeout(resolve, 0))
    })
  })
})
