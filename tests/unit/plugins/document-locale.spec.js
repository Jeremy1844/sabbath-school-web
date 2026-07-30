import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'

import DocumentLocale, {
  directionForLanguage,
  normalizeLanguageCode
} from '@/plugins/DocumentLocale'
import { useLanguageStore } from '@/stores/language'

const createDocumentElement = (initialAttributes = {}) => {
  const attributes = new Map(Object.entries(initialAttributes))

  return {
    getAttribute: vi.fn((name) => attributes.get(name) ?? null),
    setAttribute: vi.fn((name, value) => attributes.set(name, String(value))),
    removeAttribute: vi.fn((name) => attributes.delete(name)),
    attribute: (name) => attributes.get(name) ?? null
  }
}

const selectLanguage = async (store, code) => {
  store.locale = { ...store.locale, code }
  await nextTick()
}

describe('DocumentLocale', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it.each([
    ['en', 'ltr'],
    ['de', 'ltr'],
    ['ar', 'rtl'],
    ['ar-SA', 'rtl'],
    ['he', 'rtl'],
    ['fa', 'rtl']
  ])('maps %s to %s document direction', (language, direction) => {
    expect(directionForLanguage(language)).toBe(direction)
  })

  it('normalizes route language values and safely falls back to English', () => {
    expect(normalizeLanguageCode(' AR_sa ')).toBe('ar-sa')
    expect(normalizeLanguageCode('')).toBe('en')
    expect(normalizeLanguageCode('../ar')).toBe('en')
    expect(normalizeLanguageCode()).toBe('en')
  })

  it('updates html language and direction through RTL and LTR route transitions', async () => {
    const languageStore = useLanguageStore()
    const documentElement = createDocumentElement({ lang: 'fr' })
    const originalUnmount = vi.fn(function (reason) {
      expect(this).toBe(app)
      return reason
    })
    const app = { unmount: originalUnmount }

    DocumentLocale.install(app, { languageStore, documentElement })

    expect(documentElement.attribute('lang')).toBe('en')
    expect(documentElement.attribute('dir')).toBe('ltr')

    for (const language of ['ar', 'he', 'fa']) {
      await selectLanguage(languageStore, language)
      expect(documentElement.attribute('lang')).toBe(language)
      expect(documentElement.attribute('dir')).toBe('rtl')
    }

    await selectLanguage(languageStore, 'de')
    expect(documentElement.attribute('lang')).toBe('de')
    expect(documentElement.attribute('dir')).toBe('ltr')

    expect(app.unmount('complete')).toBe('complete')
    expect(documentElement.attribute('lang')).toBe('fr')
    expect(documentElement.attribute('dir')).toBe(null)

    await selectLanguage(languageStore, 'ar')
    expect(documentElement.attribute('lang')).toBe('fr')
    expect(documentElement.attribute('dir')).toBe(null)
  })

  it('restores attributes that existed before installation', () => {
    const documentElement = createDocumentElement({ lang: 'en-GB', dir: 'rtl' })
    const app = { unmount: vi.fn() }

    DocumentLocale.install(app, {
      languageStore: useLanguageStore(),
      documentElement
    })
    app.unmount()

    expect(documentElement.attribute('lang')).toBe('en-GB')
    expect(documentElement.attribute('dir')).toBe('rtl')
  })

  it('is a no-op when no document exists during server-side rendering', () => {
    const unmount = vi.fn()
    const app = { unmount }

    DocumentLocale.install(app, { languageStore: useLanguageStore() })
    app.unmount()

    expect(unmount).toHaveBeenCalledOnce()
  })

  it('rejects installation without a language store', () => {
    expect(() => DocumentLocale.install({ unmount: vi.fn() })).toThrow('languageStore is required')
  })
})
