import { watch } from 'vue'

const DEFAULT_LANGUAGE = 'en'
const LANGUAGE_TAG_PATTERN = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/
const RTL_LANGUAGES = new Set(['ar', 'fa', 'he'])

export const normalizeLanguageCode = (languageCode) => {
  if (typeof languageCode !== 'string') {
    return DEFAULT_LANGUAGE
  }

  const normalized = languageCode.trim().replace(/_/g, '-').toLowerCase()

  return LANGUAGE_TAG_PATTERN.test(normalized) ? normalized : DEFAULT_LANGUAGE
}

export const directionForLanguage = (languageCode) => {
  const primaryLanguage = normalizeLanguageCode(languageCode).split('-')[0]

  return RTL_LANGUAGES.has(primaryLanguage) ? 'rtl' : 'ltr'
}

const restoreAttribute = (documentElement, name, previousValue) => {
  if (previousValue === null) {
    documentElement.removeAttribute(name)
  } else {
    documentElement.setAttribute(name, previousValue)
  }
}

export const bindDocumentLocale = (
  languageStore,
  documentElement = globalThis.document?.documentElement
) => {
  if (!languageStore) {
    throw new TypeError('DocumentLocale languageStore is required')
  }

  if (!documentElement) {
    return () => {}
  }

  const previousLanguage = documentElement.getAttribute('lang')
  const previousDirection = documentElement.getAttribute('dir')
  const stopWatching = watch(
    () => languageStore.code,
    (languageCode) => {
      const normalizedLanguage = normalizeLanguageCode(languageCode)

      documentElement.setAttribute('lang', normalizedLanguage)
      documentElement.setAttribute('dir', directionForLanguage(normalizedLanguage))
    },
    { immediate: true }
  )

  return () => {
    stopWatching()
    restoreAttribute(documentElement, 'lang', previousLanguage)
    restoreAttribute(documentElement, 'dir', previousDirection)
  }
}

export default {
  install(app, { languageStore, documentElement } = {}) {
    const cleanup = bindDocumentLocale(languageStore, documentElement)
    const originalUnmount = app.unmount

    app.unmount = function (...args) {
      cleanup()
      return originalUnmount.apply(this, args)
    }
  }
}
