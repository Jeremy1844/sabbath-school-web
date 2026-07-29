import { existsSync, readFileSync } from 'node:fs'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

function createEventTarget() {
  const listeners = new Map()

  return {
    addEventListener: vi.fn((type, listener) => {
      const current = listeners.get(type) ?? new Set()
      current.add(listener)
      listeners.set(type, current)
    }),
    removeEventListener: vi.fn((type, listener) => {
      listeners.get(type)?.delete(listener)
    }),
    dispatch(type) {
      for (const listener of listeners.get(type) ?? []) {
        listener({ type })
      }
    },
  }
}

function createEmitter() {
  const listeners = new Map()

  return {
    on: vi.fn((type, listener) => {
      const current = listeners.get(type) ?? new Set()
      current.add(listener)
      listeners.set(type, current)
    }),
    off: vi.fn((type, listener) => {
      listeners.get(type)?.delete(listener)
    }),
    emit: vi.fn((type, event) => {
      for (const listener of listeners.get(type) ?? []) listener(event)
    }),
  }
}

function createJQueryHarness(codeCount = 2) {
  const ids = new Map()
  const textareas = []

  function wrap(kind, element = {}) {
    const events = new Map()
    const attributes = new Map()
    let value = ''

    const wrapper = {
      0: { scrollHeight: 32, ...element },
      length: 1,
      kind,
      attr(name, nextValue) {
        if (nextValue === undefined) return attributes.get(name)
        attributes.set(name, nextValue)
        if (name === 'id') ids.set(nextValue, wrapper)
        return wrapper
      },
      on(eventNames, listener) {
        for (const eventName of eventNames.split(/\s+/)) {
          events.set(eventName.split('.')[0], listener)
        }
        return wrapper
      },
      off() {
        events.clear()
        return wrapper
      },
      trigger(eventName, extra = []) {
        events
          .get(eventName)
          ?.call(wrapper, { type: eventName, target: wrapper[0] }, ...extra)
        return wrapper
      },
      click(listener) {
        events.set('click', listener)
        return wrapper
      },
      val(nextValue) {
        if (nextValue === undefined) return value
        value = nextValue
        wrapper[0].value = nextValue
        return wrapper
      },
      css() {
        return wrapper
      },
      height() {
        return wrapper
      },
      appendTo() {
        return wrapper
      },
      after() {
        return wrapper
      },
      parent() {
        return wrapper
      },
      find() {
        return wrapper
      },
      is() {
        return false
      },
      removeClass() {
        return wrapper
      },
      addClass() {
        return wrapper
      },
      hide() {
        return wrapper
      },
      show() {
        return wrapper
      },
    }

    return wrapper
  }

  const codeElements = Array.from({ length: codeCount }, () => wrap('code'))
  const emptyCollection = {
    length: 0,
    click() {
      return emptyCollection
    },
    each() {
      return emptyCollection
    },
    off() {
      return emptyCollection
    },
  }

  function jquery(selector) {
    if (typeof selector === 'function') return emptyCollection
    if (selector?.kind) return selector
    if (selector === 'code') {
      return {
        each(callback) {
          codeElements.forEach((element, index) =>
            callback.call(element, index),
          )
          return this
        },
      }
    }
    if (typeof selector === 'string' && selector.startsWith('<textarea')) {
      const textarea = wrap('textarea')
      textareas.push(textarea)
      return textarea
    }
    if (typeof selector === 'string' && selector.startsWith('<')) {
      return wrap('element')
    }
    if (typeof selector === 'string' && selector.startsWith('#')) {
      return ids.get(selector.slice(1)) ?? emptyCollection
    }
    if (selector === '.textarea') {
      return {
        off() {
          textareas.forEach((textarea) => textarea.off())
          return this
        },
      }
    }
    return emptyCollection
  }

  return {
    jquery,
    getTextarea(id) {
      return ids.get(id)
    },
  }
}

function loadOptionsComponent(relativePath, dependencies) {
  const source = readFileSync(
    new URL(`../../../${relativePath}`, import.meta.url),
    'utf8',
  )
  const script = source.match(/<script>\s*([\s\S]*?)<\/script>/)[1]
  const executable = script
    .replace(/^import .*$/gm, '')
    .replace('export default', 'return')

  return new Function(...Object.keys(dependencies), executable)(
    ...Object.values(dependencies),
  )
}

function loadActualCommentAutosave() {
  const url = new URL(
    '../../../src/components/Reader/CommentAutosave.js',
    import.meta.url,
  )
  if (!existsSync(url)) return undefined

  const source = readFileSync(url, 'utf8').replace(
    'export function createCommentAutosave',
    'function createCommentAutosave',
  )
  return new Function(
    `${source}\nreturn createCommentAutosave`,
  )()
}

function loadReader($, authStore) {
  return loadOptionsComponent('src/components/Reader.vue', {
    $,
    Popup: {},
    Bible: {},
    BibleVersion: {},
    READER_THEME: {},
    READER_FONT: {},
    READER_SIZE: {},
    readerOptionsStore: vi.fn(),
    XCircleIcon: {},
    authStore,
    createCommentAutosave: loadActualCommentAutosave(),
  })
}

function loadRead(authStore) {
  const DayJS = Object.assign(vi.fn(), { extend: vi.fn() })
  return loadOptionsComponent('src/views/Read.vue', {
    DayJS,
    DayJSIsBetween: {},
    DayJSCustomParseFormat: {},
    Reader: {},
    PDF: {},
    AudioIcon: {},
    VideoIcon: {},
    useTitle: vi.fn(() => ({ value: '' })),
    Popup: {},
    Audio: {},
    Video: {},
    ReaderOptions: {},
    LoadingDetail: {},
    authStore,
    DocumentTextIcon: {},
  })
}

function loadUserProfileButton(authStore) {
  return loadOptionsComponent('src/components/UserProfileButton.vue', {
    authStore,
    PowerIcon: {},
    UserIcon: {},
    Menu: {},
    MenuButton: {},
    MenuItems: {},
    MenuItem: {},
  })
}

function bindMethods(component, context) {
  for (const [name, method] of Object.entries(component.methods ?? {})) {
    context[name] = method.bind(context)
  }
}

async function settle() {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

async function mountReader({ save, owner = 'owner-a', documentId = 'doc-a' }) {
  const store = {
    uid: owner,
    displayName: 'Synthetic User',
    isLoggedIn: true,
  }
  const authStore = vi.fn(() => store)
  const jquery = createJQueryHarness()
  const Reader = loadReader(jquery.jquery, authStore)
  const emitter = createEmitter()
  const context = {
    $emit: vi.fn(),
    $refs: { readerContent: {} },
    read: { bible: [] },
    commentContext: { ownerId: owner, documentId },
    saveCommentsHandler: save,
    emitter,
    loadScript: vi
      .fn()
      .mockRejectedValue(new Error('synthetic script failure')),
    onMouseup: vi.fn(),
  }
  Object.assign(context, Reader.data.call(context))
  bindMethods(Reader, context)
  await Reader.mounted.call(context)

  return { Reader, authStore, context, emitter, jquery, store }
}

describe('Reader comment delivery through the actual components', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    globalThis.window = createEventTarget()
    globalThis.document = {
      ...createEventTarget(),
      visibilityState: 'visible',
      getElementById: vi.fn(),
    }
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    delete globalThis.window
    delete globalThis.document
  })

  it('does not let an alternating field postpone another field indefinitely', async () => {
    const save = vi.fn().mockResolvedValue(true)
    const { jquery } = await mountReader({ save })

    jquery.getTextarea('input-0').val('Alpha').trigger('input')
    vi.advanceTimersByTime(1000)
    jquery.getTextarea('input-1').val('Beta').trigger('input')
    vi.advanceTimersByTime(1000)
    await settle()

    expect(save).toHaveBeenCalledOnce()
    expect(save).toHaveBeenCalledWith(
      { 'input-0': 'Alpha', 'input-1': 'Beta' },
      { ownerId: 'owner-a', documentId: 'doc-a' },
    )
  })

  it('coalesces repeated edits to the same field', async () => {
    const save = vi.fn().mockResolvedValue(true)
    const { jquery } = await mountReader({ save })

    jquery.getTextarea('input-0').val('First').trigger('input')
    vi.advanceTimersByTime(1000)
    jquery.getTextarea('input-0').val('Latest').trigger('input')
    vi.advanceTimersByTime(1999)
    await settle()
    expect(save).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    await settle()
    expect(save).toHaveBeenCalledOnce()
    expect(save.mock.calls[0][0]).toEqual({ 'input-0': 'Latest' })
  })

  it('serializes snapshots instead of overlapping comment requests', async () => {
    const releases = []
    const save = vi.fn(
      () => new Promise((resolve) => releases.push(resolve)),
    )
    const { jquery } = await mountReader({ save })

    jquery.getTextarea('input-0').val('First field').trigger('input')
    vi.advanceTimersByTime(2000)
    await settle()
    expect(save).toHaveBeenCalledOnce()

    jquery.getTextarea('input-1').val('Second field').trigger('input')
    vi.advanceTimersByTime(2000)
    await settle()
    expect(save).toHaveBeenCalledOnce()

    releases.shift()(true)
    await settle()
    expect(save).toHaveBeenCalledTimes(2)
    expect(save.mock.calls[1][0]).toEqual({
      'input-0': 'First field',
      'input-1': 'Second field',
    })

    releases.shift()(true)
    await settle()
  })

  it('flushes the captured document on unmount even after route context changes', async () => {
    const save = vi.fn().mockResolvedValue(true)
    const { Reader, context, jquery } = await mountReader({ save })

    jquery.getTextarea('input-0').val('Old document edit').trigger('input')
    context.commentContext = {
      ownerId: 'owner-a',
      documentId: 'doc-b',
    }
    await Reader.beforeUnmount.call(context)

    expect(save).toHaveBeenCalledOnce()
    expect(save.mock.calls[0][1]).toEqual({
      ownerId: 'owner-a',
      documentId: 'doc-a',
    })
  })

  it('flushes pending work on pagehide through the captured context', async () => {
    const save = vi.fn().mockResolvedValue(true)
    const { jquery } = await mountReader({ save })

    jquery.getTextarea('input-1').val('Pagehide edit').trigger('input')
    window.dispatch('pagehide')
    await settle()

    expect(save).toHaveBeenCalledOnce()
    expect(save.mock.calls[0][1].documentId).toBe('doc-a')
  })

  it('reports a failed dispatch and retains it while the component is live', async () => {
    const save = vi.fn().mockResolvedValue(false)
    const { context, jquery } = await mountReader({ save })

    jquery.getTextarea('input-0').val('Still local').trigger('input')
    vi.advanceTimersByTime(2000)
    await settle()

    expect(context.commentSaveState).toBe('error')
    expect(context.commentSaveMessage).toMatch(/remain/i)
    expect(await context.flushPendingComments()).toBe(false)
    expect(save).toHaveBeenCalledTimes(2)
  })

  it('keeps hydration out of the dirty save path', async () => {
    const save = vi.fn().mockResolvedValue(true)
    const { Reader, context, jquery } = await mountReader({ save })

    Reader.methods.setComments.call(context, [
      { elementId: 'input-0', comment: 'Stored answer' },
    ])
    vi.advanceTimersByTime(2000)
    await settle()

    expect(jquery.getTextarea('input-0').val()).toBe('Stored answer')
    expect(save).not.toHaveBeenCalled()
    expect(context.$emit.mock.calls).toEqual([['mounted']])
  })

  it('posts the unchanged payload shape and captured read index in Read.vue', async () => {
    const store = {
      uid: 'owner-a',
      displayName: 'Synthetic User',
      isLoggedIn: true,
    }
    const Read = loadRead(() => store)
    const post = vi.fn().mockResolvedValue({ status: 200 })
    const context = {
      readIndex: 'doc-b',
      $apiAuth: { post },
    }

    const result = await Read.methods.saveComments.call(
      context,
      { 'input-1': 'Beta', 'input-0': 'Alpha' },
      { ownerId: 'owner-a', documentId: 'doc-a' },
    )

    expect(result).toBe(true)
    expect(post).toHaveBeenCalledWith('/comments', {
      readIndex: 'doc-a',
      comments: [
        { comment: 'Beta', elementId: 'input-1' },
        { comment: 'Alpha', elementId: 'input-0' },
      ],
    })
  })

  it('refuses a captured snapshot after the account owner changes', async () => {
    const store = {
      uid: 'owner-b',
      displayName: 'Second Synthetic User',
      isLoggedIn: true,
    }
    const Read = loadRead(() => store)
    const post = vi.fn()
    const result = await Read.methods.saveComments.call(
      { readIndex: 'doc-b', $apiAuth: { post } },
      { 'input-0': 'Old owner edit' },
      { ownerId: 'owner-a', documentId: 'doc-a' },
    )

    expect(result).toBe(false)
    expect(post).not.toHaveBeenCalled()
  })

  it('waits for a route flush and cancels navigation when it fails', async () => {
    const Read = loadRead(() => ({ uid: 'owner-a', isLoggedIn: true }))
    const next = vi.fn()
    const flushPendingComments = vi.fn().mockResolvedValue(false)

    expect(typeof Read.beforeRouteLeave).toBe('function')
    Read.beforeRouteLeave.call(
      { $refs: { reader: { flushPendingComments } } },
      {},
      {},
      next,
    )
    await settle()

    expect(flushPendingComments).toHaveBeenCalledOnce()
    expect(next).toHaveBeenCalledWith(false)
  })

  it('waits for pending comment delivery before clearing the logout owner', async () => {
    const order = []
    const store = {
      uid: 'owner-a',
      logOut: vi.fn(() => order.push('store-logout')),
    }
    const emitter = createEmitter()
    emitter.on('auth-before-logged-out', (event) => {
      event.waitUntil(
        Promise.resolve().then(() => {
          order.push('comment-flush')
          return true
        }),
      )
    })
    const UserProfileButton = loadUserProfileButton(() => store)
    const context = { emitter }
    Object.assign(context, UserProfileButton.data?.call(context) ?? {})
    bindMethods(UserProfileButton, context)

    const result = await context.logOut()

    expect(result).toBe(true)
    expect(order).toEqual(['comment-flush', 'store-logout'])
    expect(emitter.emit).toHaveBeenLastCalledWith('auth-logged-out')
  })

  it('connects the actual Reader flush to the actual logout handshake', async () => {
    let release
    const save = vi.fn(
      () => new Promise((resolve) => { release = resolve }),
    )
    const { emitter, jquery, store } = await mountReader({ save })
    store.logOut = vi.fn()
    const UserProfileButton = loadUserProfileButton(() => store)
    const profile = { emitter }
    Object.assign(profile, UserProfileButton.data.call(profile))
    bindMethods(UserProfileButton, profile)

    jquery.getTextarea('input-0').val('Logout edit').trigger('input')
    const pendingLogout = profile.logOut()
    await settle()

    expect(save).toHaveBeenCalledOnce()
    expect(store.logOut).not.toHaveBeenCalled()
    release(true)

    await expect(pendingLogout).resolves.toBe(true)
    expect(store.logOut).toHaveBeenCalledOnce()
    expect(save.mock.calls[0][1]).toEqual({
      ownerId: 'owner-a',
      documentId: 'doc-a',
    })
  })

  it('retains the signed-in owner when pre-logout delivery fails', async () => {
    const store = { uid: 'owner-a', logOut: vi.fn() }
    const emitter = createEmitter()
    emitter.on('auth-before-logged-out', (event) => {
      event.waitUntil(Promise.resolve(false))
    })
    const UserProfileButton = loadUserProfileButton(() => store)
    const context = { emitter }
    Object.assign(context, UserProfileButton.data?.call(context) ?? {})
    bindMethods(UserProfileButton, context)

    expect(await context.logOut()).toBe(false)
    expect(store.logOut).not.toHaveBeenCalled()
    expect(emitter.emit).not.toHaveBeenCalledWith('auth-logged-out')
  })

  it('provides a polite status region for save errors', () => {
    const source = readFileSync(
      new URL('../../../src/components/Reader.vue', import.meta.url),
      'utf8',
    )

    expect(source).toContain('role="status"')
    expect(source).toContain('aria-live="polite"')
    expect(source).toContain('commentSaveMessage')
  })
})
