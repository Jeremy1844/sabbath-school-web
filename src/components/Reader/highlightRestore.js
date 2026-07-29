const TEXT_CONTENT_SERIALIZATION_TYPE = 'type:textContent'
const INTEGER_PATTERN = /^-?\d+$/

function parseSafeInteger (value) {
  if (!INTEGER_PATTERN.test(value)) {
    throw new Error('Serialized highlight integer is invalid')
  }

  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed)) {
    throw new Error('Serialized highlight integer is outside the safe range')
  }

  return parsed
}

function getRangeContainer (validationHighlighter, containerElementId) {
  const validationDocument = validationHighlighter && validationHighlighter.doc
  if (!validationDocument || !validationDocument.body) {
    throw new Error('Highlight validation document is unavailable')
  }

  const container = containerElementId
    ? validationDocument.getElementById(containerElementId)
    : validationDocument.body

  if (!container || typeof container.textContent !== 'string') {
    throw new Error('Serialized highlight container is unavailable')
  }

  return container
}

export function prepareHighlightRestore (
  serializedHighlights,
  containerOffset,
  validationHighlighter
) {
  if (typeof serializedHighlights !== 'string' || !serializedHighlights.length) {
    throw new Error('Serialized highlights are unavailable')
  }
  if (!Number.isSafeInteger(containerOffset)) {
    throw new Error('Highlight container offset is invalid')
  }

  const serializedParts = serializedHighlights.split('|')
  if (serializedParts.shift() !== TEXT_CONTENT_SERIALIZATION_TYPE) {
    throw new Error('Serialized highlight type is unsupported')
  }

  const seenHighlightIds = new Set()
  const runtimeRanges = serializedParts.map((serializedRange) => {
    const rangeParts = serializedRange.split('$')
    if (rangeParts.length < 5) {
      throw new Error('Serialized highlight range is truncated')
    }

    const storedStart = parseSafeInteger(rangeParts[0])
    const storedEnd = parseSafeInteger(rangeParts[1])
    const highlightId = parseSafeInteger(rangeParts[2])
    const runtimeStart = storedStart + containerOffset
    const runtimeEnd = storedEnd + containerOffset
    const container = getRangeContainer(validationHighlighter, rangeParts[4])

    if (highlightId <= 0 || seenHighlightIds.has(highlightId)) {
      throw new Error('Serialized highlight identifier is invalid')
    }
    seenHighlightIds.add(highlightId)

    if (
      !Number.isSafeInteger(runtimeStart) ||
      !Number.isSafeInteger(runtimeEnd) ||
      runtimeStart < 0 ||
      runtimeEnd <= runtimeStart ||
      runtimeEnd > container.textContent.length
    ) {
      throw new Error('Serialized highlight range is outside its container')
    }
    if (
      !validationHighlighter.classAppliers ||
      !Object.prototype.hasOwnProperty.call(validationHighlighter.classAppliers, rangeParts[3])
    ) {
      throw new Error('Serialized highlight class is unavailable')
    }

    rangeParts[0] = runtimeStart.toString()
    rangeParts[1] = runtimeEnd.toString()
    return rangeParts.join('$')
  })

  const runtimeHighlights = runtimeRanges.length
    ? `${TEXT_CONTENT_SERIALIZATION_TYPE}|${runtimeRanges.join('|')}`
    : TEXT_CONTENT_SERIALIZATION_TYPE

  validationHighlighter.deserialize(runtimeHighlights)
  return runtimeHighlights
}

export function restoreHighlightsSafely ({
  serializedHighlights,
  containerOffset,
  liveHighlighter,
  createValidationHighlighter,
  restoreLastKnownGood,
  onFailure = () => {}
}) {
  let runtimeHighlights
  try {
    const validationHighlighter = createValidationHighlighter()
    runtimeHighlights = prepareHighlightRestore(
      serializedHighlights,
      containerOffset,
      validationHighlighter
    )
  } catch (error) {
    onFailure('validation')
    return false
  }

  let lastKnownGood
  try {
    lastKnownGood = liveHighlighter.serialize()
  } catch (error) {
    onFailure('snapshot')
    return false
  }

  try {
    liveHighlighter.removeAllHighlights()
    liveHighlighter.deserialize(runtimeHighlights)
    return true
  } catch (error) {
    try {
      if (typeof restoreLastKnownGood !== 'function') {
        throw new Error('Highlight recovery is unavailable')
      }
      restoreLastKnownGood(lastKnownGood)
    } catch (rollbackError) {
      onFailure('rollback')
      return false
    }

    onFailure('apply')
    return false
  }
}
