import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AxiosError } from 'axios'
import { useCallback, useEffect, useRef, useState } from 'react'
import { DASHBOARD_LOW_STOCK_QUERY_KEY } from '../../dashboard/hooks/useDashboardProducts'
import { toast } from '../../shared/components/Toast/toast-store'
import {
  createProduct,
  getProductByBarcode,
  type CreateProductRequest,
  type ProductRecord,
} from '../services/productApi'
import { PRODUCTS_QUERY_KEY } from './useProducts'

type AudioContextWithWebkit = typeof window & {
  webkitAudioContext?: typeof AudioContext
}

export type SmartRegistrationFeedback = 'idle' | 'found' | 'new' | 'error'

const FEEDBACK_DURATION_MS = 340
const FOUND_FREQUENCY_HZ = 880
const NEW_PRODUCT_FREQUENCY_HZ = 660
const ERROR_FREQUENCY_HZ = 220
const SHORT_BEEP_DURATION_SECONDS = 0.11
const LONG_BEEP_DURATION_SECONDS = 0.18

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) {
    return false
  }

  const tagName = target.tagName

  return tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT' || target.isContentEditable
}

async function playTone(
  audioContextRef: React.MutableRefObject<AudioContext | null>,
  frequency: number,
  duration: number,
) {
  const audioWindow = window as AudioContextWithWebkit
  const AudioContextConstructor = window.AudioContext ?? audioWindow.webkitAudioContext

  if (!AudioContextConstructor) {
    return
  }

  if (!audioContextRef.current) {
    audioContextRef.current = new AudioContextConstructor()
  }

  const audioContext = audioContextRef.current

  if (audioContext.state === 'suspended') {
    await audioContext.resume()
  }

  const oscillator = audioContext.createOscillator()
  const gainNode = audioContext.createGain()

  oscillator.type = 'triangle'
  oscillator.frequency.setValueAtTime(frequency, audioContext.currentTime)
  gainNode.gain.setValueAtTime(0.001, audioContext.currentTime)
  gainNode.gain.exponentialRampToValueAtTime(0.14, audioContext.currentTime + 0.01)
  gainNode.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + duration)

  oscillator.connect(gainNode)
  gainNode.connect(audioContext.destination)
  oscillator.start(audioContext.currentTime)
  oscillator.stop(audioContext.currentTime + duration)
}

function normalizeBarcode(value: string) {
  return value.trim()
}

export function useSmartProductRegistration(enabled = true) {
  const queryClient = useQueryClient()
  const [activeModal, setActiveModal] = useState<'none' | 'register' | 'restock'>('none')
  const [registrationBarcode, setRegistrationBarcode] = useState<string | null>(null)
  const [selectedProduct, setSelectedProduct] = useState<ProductRecord | null>(null)
  const [feedback, setFeedback] = useState<SmartRegistrationFeedback>('idle')
  const activeModalRef = useRef<'none' | 'register' | 'restock'>('none')
  const lookupPendingRef = useRef(false)
  const feedbackTimeoutRef = useRef<number | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)

  const triggerFeedback = useCallback((variant: SmartRegistrationFeedback) => {
    setFeedback(variant)

    if (feedbackTimeoutRef.current) {
      window.clearTimeout(feedbackTimeoutRef.current)
    }

    feedbackTimeoutRef.current = window.setTimeout(() => {
      setFeedback('idle')
    }, FEEDBACK_DURATION_MS)

    if (variant === 'found') {
      void playTone(audioContextRef, FOUND_FREQUENCY_HZ, SHORT_BEEP_DURATION_SECONDS)
      return
    }

    if (variant === 'new') {
      void playTone(audioContextRef, NEW_PRODUCT_FREQUENCY_HZ, SHORT_BEEP_DURATION_SECONDS)
      return
    }

    if (variant === 'error') {
      void playTone(audioContextRef, ERROR_FREQUENCY_HZ, LONG_BEEP_DURATION_SECONDS)
    }
  }, [])

  const closeAllModals = useCallback(() => {
    activeModalRef.current = 'none'
    setActiveModal('none')
    setSelectedProduct(null)
    setRegistrationBarcode(null)
  }, [])

  const lookupProductMutation = useMutation({
    mutationFn: async (barcode: string) => {
      try {
        return await getProductByBarcode(barcode)
      } catch (error) {
        if (error instanceof AxiosError && error.response?.status === 404) {
          return null
        }

        throw error
      }
    },
    onSuccess: (product, barcode) => {
      if (product) {
        if (product.active === false) {
          activeModalRef.current = 'none'
          setSelectedProduct(null)
          setRegistrationBarcode(null)
          setActiveModal('none')
          triggerFeedback('error')
          toast.error('Produto existente, mas inativo. Reative-o no catálogo antes de continuar.')
          return
        }

        activeModalRef.current = 'restock'
        setSelectedProduct(product)
        setRegistrationBarcode(null)
        setActiveModal('restock')
        triggerFeedback('found')
        toast.info('Produto encontrado. A reposição ficará disponível quando o backend oferecer essa operação.')
        return
      }

      setSelectedProduct(null)
      activeModalRef.current = 'register'
      setRegistrationBarcode(barcode)
      setActiveModal('register')
      triggerFeedback('new')
      toast.info('Produto novo detectado. Complete o cadastro.')
    },
    onError: () => {
      triggerFeedback('error')
      toast.error('Nao foi possivel consultar o produto pelo codigo de barras.')
    },
    onSettled: () => {
      lookupPendingRef.current = false
    },
  })

  const createProductMutation = useMutation({
    mutationFn: createProduct,
    onSuccess: async (createdProduct) => {
      const internalCodeMessage = createdProduct.internalCode
        ? ` Código interno: ${createdProduct.internalCode}.`
        : ''
      toast.success(`${createdProduct.name} cadastrado com sucesso.${internalCodeMessage}`)
      closeAllModals()
      triggerFeedback('found')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: PRODUCTS_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: DASHBOARD_LOW_STOCK_QUERY_KEY }),
      ])
    },
    onError: () => {
      triggerFeedback('error')
      toast.error('Nao foi possivel salvar o produto.')
    },
  })

  const processScannedBarcode = useCallback((rawBarcode: string) => {
    const barcode = normalizeBarcode(rawBarcode)

    if (!barcode) {
      return
    }

    if (
      activeModalRef.current !== 'none' ||
      lookupPendingRef.current ||
      lookupProductMutation.isPending ||
      createProductMutation.isPending
    ) {
      return
    }

    lookupPendingRef.current = true
    lookupProductMutation.mutate(barcode)
  }, [createProductMutation.isPending, lookupProductMutation])

  const submitNewProduct = useCallback((payload: CreateProductRequest) => {
    createProductMutation.mutate(payload)
  }, [createProductMutation])

  const openManualRegistration = useCallback(() => {
    if (
      activeModalRef.current !== 'none' ||
      lookupPendingRef.current ||
      lookupProductMutation.isPending ||
      createProductMutation.isPending
    ) {
      return
    }

    activeModalRef.current = 'register'
    setSelectedProduct(null)
    setRegistrationBarcode(null)
    setActiveModal('register')
  }, [createProductMutation.isPending, lookupProductMutation.isPending])

  useEffect(() => {
    if (!enabled) {
      return
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || activeModal === 'none') {
        return
      }

      if (isTypingTarget(event.target)) {
        return
      }

      event.preventDefault()
      closeAllModals()
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [activeModal, closeAllModals, enabled])

  useEffect(() => {
    const audioContext = audioContextRef.current

    return () => {
      if (feedbackTimeoutRef.current) {
        window.clearTimeout(feedbackTimeoutRef.current)
      }

      if (audioContext) {
        void audioContext.close()
      }
    }
  }, [])

  return {
    activeModal,
    registrationBarcode,
    selectedProduct,
    feedback,
    isCheckingProduct: lookupProductMutation.isPending,
    isSavingProduct: createProductMutation.isPending,
    processScannedBarcode,
    openManualRegistration,
    submitNewProduct,
    closeAllModals,
  }
}
