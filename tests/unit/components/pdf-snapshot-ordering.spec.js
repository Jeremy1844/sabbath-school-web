import { readFileSync } from 'node:fs'

import { afterEach, describe, expect, it, vi } from 'vitest'

function deferred () {
  let resolve
  let reject
  const promise = new Promise((promiseResolve, promiseReject) => {
    resolve = promiseResolve
    reject = promiseReject
  })
  return { promise, resolve, reject }
}

function createPspdfkitHarness (exports) {
  const listeners = new Map()
  const instance = {
    addEventListener: vi.fn((eventName, listener) => {
      listeners.set(eventName, listener)
    }),
    exportInstantJSON: vi.fn()
      .mockImplementationOnce(() => exports[0].promise)
      .mockImplementationOnce(() => exports[1].promise),
    setToolbarItems: vi.fn()
  }
  class ViewState {
    constructor (values) {
      Object.assign(this, values)
    }
  }
  const PSPDFKit = {
    ZoomMode: { FIT_TO_WIDTH: 'fit-to-width' },
    ViewState,
    defaultToolbarItems: [{ type: 'spacer' }],
    load: vi.fn().mockResolvedValue(instance),
    unload: vi.fn()
  }
  return { PSPDFKit, instance, listeners }
}

function loadOptionsComponent (relativePath, PSPDFKit) {
  const source = readFileSync(new URL(relativePath, import.meta.url), 'utf8')
  const script = source.match(/<script>\s*([\s\S]*?)<\/script>/)[1]
  const executable = script
    .replace(/^import .*$/gm, '')
    .replace(/import\.meta\.env/g, 'importMetaEnv')
    .replace('export default', 'return')

  return {
    source,
    component: new Function(
      'PSPDFKit',
      'TabGroup',
      'TabList',
      'Tab',
      'TabPanels',
      'TabPanel',
      'authStore',
      'UserInputSaveStatus',
      'importMetaEnv',
      executable
    )(
      PSPDFKit,
      {},
      {},
      {},
      {},
      {},
      () => ({ isLoggedIn: true }),
      {},
      {}
    )
  }
}

function createContext ({ component, kind, pdf, api, outbox }) {
  const context = {
    ...component.data(),
    ...component.methods,
    $apiAuth: api,
    $apiAuthResources: api,
    $userInputOutbox: outbox,
    PSPSDFLicenseKey: '',
    annotations: { [pdf.id]: [] },
    document: { id: 'resource-document' },
    documentUserInput: [],
    lessonIndex: 'en-2026-03',
    showDownload: false
  }
  if (kind === 'resources') context.annotations = {}
  return context
}

function expectedSave ({ kind, pdf, annotation }) {
  const body = {
    data: [{
      annotations: [JSON.stringify(annotation)],
      pageIndex: 0
    }]
  }
  if (kind === 'resources') {
    return {
      body,
      logicalKey: `resources:pdf:resource-document:${pdf.id}`,
      transport: 'resources',
      url: `/resources/user/input/annotations/resource-document/${pdf.id}`
    }
  }
  return {
    body,
    logicalKey: `lesson:pdf:en-2026-03:${pdf.id}`,
    transport: 'api',
    url: `/annotations/en-2026-03/${pdf.id}`
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe.each([
  {
    kind: 'lesson',
    path: '../../../src/components/PDF.vue'
  },
  {
    kind: 'resources',
    path: '../../../src/components/Resources/PDFViewer.vue'
  }
])('$kind PDF snapshot ordering', ({ kind, path }) => {
  it('does not save an older event that finishes exporting after a newer event', async () => {
    vi.stubGlobal('window', {
      location: {
        host: 'app.example.test',
        hostname: 'app.example.test',
        protocol: 'https:'
      }
    })
    const exports = [deferred(), deferred()]
    const { PSPDFKit, instance, listeners } = createPspdfkitHarness(exports)
    const { component, source } = loadOptionsComponent(path, PSPDFKit)
    const api = { post: vi.fn().mockResolvedValue({ status: 200 }) }
    const outbox = {
      enqueueAndFlush: vi.fn().mockResolvedValue({ phase: 'synced', pending: 0 })
    }
    const pdf = { id: `${kind}-pdf`, src: '/synthetic.pdf' }
    const context = createContext({ component, kind, pdf, api, outbox })

    await component.methods.loadPSPDFKit.call(context, '.pdf-container', pdf)
    const onWillSave = listeners.get('annotations.willSave')
    expect(onWillSave).toEqual(expect.any(Function))

    expect(onWillSave()).toBeUndefined()
    expect(onWillSave()).toBeUndefined()
    expect(instance.exportInstantJSON).toHaveBeenCalledTimes(2)

    const newer = { id: 'newer-annotation', pageIndex: 1 }
    exports[1].resolve({ annotations: [newer] })

    const usesOutbox = source.includes('$userInputOutbox.enqueueAndFlush')
    const saveCount = () => api.post.mock.calls.length + outbox.enqueueAndFlush.mock.calls.length
    await vi.waitFor(() => expect(saveCount()).toBe(1))

    const older = { id: 'older-annotation', pageIndex: 0 }
    exports[0].resolve({ annotations: [older] })
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(saveCount()).toBe(1)
    const expected = expectedSave({ kind, pdf, annotation: newer })
    if (usesOutbox) {
      expect(outbox.enqueueAndFlush).toHaveBeenCalledWith(expected)
      expect(api.post).not.toHaveBeenCalled()
    } else {
      expect(api.post).toHaveBeenCalledWith(expected.url, expected.body)
      expect(outbox.enqueueAndFlush).not.toHaveBeenCalled()
    }
  })
})
