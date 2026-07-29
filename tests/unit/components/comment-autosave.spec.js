import { describe, expect, it, vi } from 'vitest'

import { createCommentAutosave } from '@/components/Reader/CommentAutosave'

const CONTEXT = Object.freeze({ ownerId: 'owner-a', documentId: 'doc-a' })

async function settle() {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

function createTimers() {
  const timers = []
  return {
    timers,
    schedule: vi.fn((callback, delay) => {
      const timer = { callback, delay }
      timers.push(timer)
      return timer
    }),
    cancel: vi.fn(),
  }
}

describe('createCommentAutosave', () => {
  it('keeps field timers independent and dispatches one complete snapshot', async () => {
    const { timers, schedule, cancel } = createTimers()
    const save = vi.fn().mockResolvedValue(true)
    const autosave = createCommentAutosave({
      context: CONTEXT,
      save,
      schedule,
      cancel,
      delay: 25,
    })

    expect(autosave.record('input-0', 'Alpha')).toBe(true)
    expect(autosave.record('input-1', 'Beta')).toBe(true)
    expect(schedule).toHaveBeenNthCalledWith(1, expect.any(Function), 25)
    expect(schedule).toHaveBeenNthCalledWith(2, expect.any(Function), 25)
    expect(cancel).not.toHaveBeenCalled()

    timers[0].callback()
    await settle()

    expect(save).toHaveBeenCalledOnce()
    expect(save).toHaveBeenCalledWith(
      { 'input-0': 'Alpha', 'input-1': 'Beta' },
      CONTEXT,
    )
    expect(cancel).toHaveBeenCalledWith(timers[1])
    expect(autosave.isDirty('input-0')).toBe(false)
    expect(await autosave.flush()).toBe(true)
  })

  it('coalesces one field and ignores a cancelled timer callback race', async () => {
    const { timers, schedule, cancel } = createTimers()
    const save = vi.fn().mockResolvedValue(true)
    const autosave = createCommentAutosave({
      context: CONTEXT,
      save,
      schedule,
      cancel,
    })

    autosave.record('input-0', 'First')
    autosave.record('input-0', 'Latest')
    expect(cancel).toHaveBeenCalledWith(timers[0])

    timers[0].callback()
    await settle()
    expect(save).not.toHaveBeenCalled()

    timers[1].callback()
    await settle()
    expect(save).toHaveBeenCalledWith({ 'input-0': 'Latest' }, CONTEXT)
  })

  it('serializes a later dirty snapshot behind the active request', async () => {
    const releases = []
    const save = vi.fn(
      () => new Promise((resolve) => releases.push(resolve)),
    )
    const autosave = createCommentAutosave({ context: CONTEXT, save, delay: 0 })

    autosave.record('input-0', 'First')
    const first = autosave.flush()
    await settle()
    expect(save).toHaveBeenCalledOnce()

    autosave.record('input-1', 'Second')
    const pending = autosave.flush()
    expect(save).toHaveBeenCalledOnce()

    releases.shift()(true)
    await settle()
    expect(save).toHaveBeenCalledTimes(2)
    expect(save.mock.calls[1][0]).toEqual({
      'input-0': 'First',
      'input-1': 'Second',
    })
    releases.shift()(true)
    await expect(first).resolves.toBe(true)
    await expect(pending).resolves.toBe(true)
  })

  it('hydrates untouched fields without scheduling and protects local edits', async () => {
    const save = vi.fn().mockResolvedValue(true)
    const autosave = createCommentAutosave({ context: CONTEXT, save })

    expect(autosave.hydrate('input-0', 'Stored')).toBe(true)
    expect(autosave.record('input-0', 'Stored')).toBe(false)
    expect(autosave.record('input-0', 'Local')).toBe(true)
    expect(autosave.hydrate('input-0', 'Late server value')).toBe(false)
    expect(autosave.isDirty('input-0')).toBe(true)

    await autosave.flush()
    expect(save).toHaveBeenCalledWith({ 'input-0': 'Local' }, CONTEXT)
  })

  it('retains dirty state and reports a resolved failure for explicit retry', async () => {
    const onStatus = vi.fn()
    const save = vi.fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true)
    const autosave = createCommentAutosave({ context: CONTEXT, save, onStatus })

    autosave.record('input-0', 'Pending')
    await expect(autosave.flush()).resolves.toBe(false)
    expect(autosave.isDirty('input-0')).toBe(true)
    expect(onStatus).toHaveBeenCalledWith('error')

    await expect(autosave.flush()).resolves.toBe(true)
    expect(save).toHaveBeenCalledTimes(2)
    expect(autosave.isDirty('input-0')).toBe(false)
  })

  it('sanitizes a thrown save failure and a throwing status listener', async () => {
    const save = vi.fn().mockRejectedValue(new Error('synthetic private failure'))
    const autosave = createCommentAutosave({
      context: CONTEXT,
      save,
      onStatus: () => {
        throw new Error('synthetic listener failure')
      },
    })

    autosave.record('__proto__', 'Synthetic answer')
    await expect(autosave.flush()).resolves.toBe(false)
    const snapshot = save.mock.calls[0][0]
    expect(Object.hasOwn(snapshot, '__proto__')).toBe(true)
    expect(snapshot.__proto__).toBe('Synthetic answer')
  })

  it('cancels pending work when the owner no longer matches', async () => {
    const statuses = []
    const save = vi.fn()
    const autosave = createCommentAutosave({
      context: CONTEXT,
      save,
      isOwnerCurrent: () => false,
      onStatus: (status) => statuses.push(status),
    })

    autosave.record('input-0', 'Old owner')
    await expect(autosave.flush()).resolves.toBe(false)
    expect(save).not.toHaveBeenCalled()
    expect(statuses).toContain('cancelled')
  })

  it('treats an owner resolver exception as a mismatch', async () => {
    const autosave = createCommentAutosave({
      context: CONTEXT,
      save: vi.fn(),
      isOwnerCurrent: () => {
        throw new Error('synthetic resolver failure')
      },
    })

    autosave.record('input-0', 'Pending')
    await expect(autosave.flush()).resolves.toBe(false)
  })

  it('supports deterministic cancel and no-flush disposal', async () => {
    const save = vi.fn()
    const first = createCommentAutosave({ context: CONTEXT, save })
    first.record('input-0', 'Cancelled')

    expect(first.cancel()).toBe(true)
    expect(first.cancel()).toBe(false)
    expect(first.record('input-0', 'Too late')).toBe(false)
    expect(first.hydrate('input-1', 'Too late')).toBe(false)
    await expect(first.flush()).resolves.toBe(false)

    const second = createCommentAutosave({ context: CONTEXT, save })
    second.record('input-0', 'Disposed')
    await expect(second.dispose({ flush: false })).resolves.toBe(true)
    await expect(second.dispose()).resolves.toBe(false)
    expect(save).not.toHaveBeenCalled()
  })

  it('flushes once during disposal and rejects later writes', async () => {
    const save = vi.fn().mockResolvedValue(true)
    const autosave = createCommentAutosave({ context: CONTEXT, save })
    autosave.record('input-0', 'Final')

    await expect(autosave.dispose()).resolves.toBe(true)
    expect(save).toHaveBeenCalledOnce()
    expect(autosave.record('input-0', 'Too late')).toBe(false)
  })

  it('validates scope, callbacks, timers, delay, and field IDs', () => {
    expect(() => createCommentAutosave()).toThrow(TypeError)
    expect(() => createCommentAutosave({ context: {} })).toThrow(TypeError)
    expect(() => createCommentAutosave({
      context: { ownerId: '', documentId: 'doc-a' },
      save: vi.fn(),
    })).toThrow(TypeError)
    expect(() => createCommentAutosave({
      context: { ownerId: 'owner-a', documentId: '' },
      save: vi.fn(),
    })).toThrow(TypeError)
    expect(() => createCommentAutosave({ context: CONTEXT })).toThrow(TypeError)
    expect(() => createCommentAutosave({
      context: CONTEXT,
      save: vi.fn(),
      isOwnerCurrent: null,
    })).toThrow(TypeError)
    expect(() => createCommentAutosave({
      context: CONTEXT,
      save: vi.fn(),
      onStatus: null,
    })).toThrow(TypeError)
    expect(() => createCommentAutosave({
      context: CONTEXT,
      save: vi.fn(),
      delay: -1,
    })).toThrow(RangeError)
    expect(() => createCommentAutosave({
      context: CONTEXT,
      save: vi.fn(),
      delay: NaN,
    })).toThrow(RangeError)
    expect(() => createCommentAutosave({
      context: CONTEXT,
      save: vi.fn(),
      schedule: null,
    })).toThrow(TypeError)
    expect(() => createCommentAutosave({
      context: CONTEXT,
      save: vi.fn(),
      cancel: null,
    })).toThrow(TypeError)

    const autosave = createCommentAutosave({ context: CONTEXT, save: vi.fn() })
    expect(() => autosave.record('', 'value')).toThrow(TypeError)
    expect(() => autosave.hydrate(null, 'value')).toThrow(TypeError)
    expect(() => autosave.isDirty(undefined)).toThrow(TypeError)
  })
})
