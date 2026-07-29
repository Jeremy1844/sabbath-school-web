function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new TypeError(`${label} must be a non-empty string`)
  }
}

export function createCommentAutosave({
  context,
  save,
  isOwnerCurrent = () => true,
  onStatus = () => {},
  delay = 2000,
  schedule = setTimeout,
  cancel = clearTimeout,
} = {}) {
  if (!context || typeof context !== 'object') {
    throw new TypeError('Comment autosave requires a context')
  }
  requireNonEmptyString(context.ownerId, 'Comment owner ID')
  requireNonEmptyString(context.documentId, 'Comment document ID')
  if (typeof save !== 'function') {
    throw new TypeError('Comment autosave requires a save callback')
  }
  if (typeof isOwnerCurrent !== 'function' || typeof onStatus !== 'function') {
    throw new TypeError('Comment autosave requires lifecycle callbacks')
  }
  if (!Number.isFinite(delay) || delay < 0) {
    throw new RangeError('Comment autosave delay must be non-negative')
  }
  if (typeof schedule !== 'function' || typeof cancel !== 'function') {
    throw new TypeError('Comment autosave requires timer functions')
  }

  const scope = Object.freeze({
    ownerId: context.ownerId,
    documentId: context.documentId,
  })
  const values = Object.create(null)
  const fields = new Map()
  let accepting = true
  let disposed = false
  let flushRequested = false
  let drainPromise = null

  function publishStatus(state) {
    try {
      onStatus(state)
    } catch (_) {}
  }

  function currentOwnerMatches() {
    try {
      return isOwnerCurrent(scope.ownerId) === true
    } catch (_) {
      return false
    }
  }

  function getField(elementId) {
    let field = fields.get(elementId)
    if (!field) {
      field = {
        dirty: false,
        generation: 0,
        hasTimer: false,
        timer: null,
        touched: false,
      }
      fields.set(elementId, field)
    }
    return field
  }

  function cancelFieldTimer(field) {
    field.generation += 1
    if (!field.hasTimer) return

    cancel(field.timer)
    field.hasTimer = false
    field.timer = null
  }

  function cancelTimers() {
    for (const field of fields.values()) cancelFieldTimer(field)
  }

  function dirtyEntries() {
    return [...fields.entries()].filter(([, field]) => field.dirty)
  }

  function hasDirtyFields() {
    for (const field of fields.values()) {
      if (field.dirty) return true
    }
    return false
  }

  async function drain() {
    let successful = true

    while (flushRequested) {
      flushRequested = false
      const attempted = dirtyEntries()

      if (!currentOwnerMatches()) {
        cancelTimers()
        publishStatus('cancelled')
        return false
      }

      for (const [, field] of attempted) {
        cancelFieldTimer(field)
        field.dirty = false
      }

      const snapshot = { ...values }
      publishStatus('saving')

      try {
        successful = (await save(snapshot, scope)) !== false
      } catch (_) {
        successful = false
      }

      if (!successful) {
        for (const [, field] of attempted) field.dirty = true
        flushRequested = false
        publishStatus('error')
        return false
      }

      publishStatus('idle')
    }

    return successful
  }

  function startDrain() {
    if (drainPromise) return drainPromise

    drainPromise = drain().finally(() => {
      drainPromise = null
    })
    return drainPromise
  }

  function requestFlush() {
    cancelTimers()
    if (hasDirtyFields()) flushRequested = true
    if (!flushRequested) return drainPromise ?? Promise.resolve(true)
    return startDrain()
  }

  function cancelPending() {
    if (disposed) return false

    accepting = false
    disposed = true
    flushRequested = false
    cancelTimers()
    publishStatus('cancelled')
    return true
  }

  function scheduleField(elementId, field) {
    cancelFieldTimer(field)
    const generation = field.generation
    field.timer = schedule(() => {
      if (field.generation !== generation || disposed) return

      field.hasTimer = false
      field.timer = null
      flushRequested = true
      void startDrain()
    }, delay)
    field.hasTimer = true
  }

  return Object.freeze({
    record(elementId, value) {
      requireNonEmptyString(elementId, 'Comment element ID')
      if (!accepting) return false

      const field = getField(elementId)
      if (
        Object.prototype.hasOwnProperty.call(values, elementId) &&
        values[elementId] === value
      ) {
        return false
      }

      values[elementId] = value
      field.dirty = true
      field.touched = true
      scheduleField(elementId, field)
      return true
    },

    hydrate(elementId, value) {
      requireNonEmptyString(elementId, 'Comment element ID')
      if (!accepting) return false

      const field = getField(elementId)
      if (field.touched) return false

      values[elementId] = value
      return true
    },

    isDirty(elementId) {
      requireNonEmptyString(elementId, 'Comment element ID')
      return fields.get(elementId)?.dirty === true
    },

    flush() {
      if (disposed) return Promise.resolve(false)
      return requestFlush()
    },

    cancel() {
      return cancelPending()
    },

    dispose({ flush = true } = {}) {
      if (disposed) return drainPromise ?? Promise.resolve(false)

      accepting = false
      if (!flush) {
        cancelPending()
        return Promise.resolve(true)
      }

      const pending = requestFlush()
      return pending.finally(() => {
        disposed = true
        cancelTimers()
      })
    },
  })
}
