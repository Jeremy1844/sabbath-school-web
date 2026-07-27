const TEXT_CONTENT_SERIALIZATION_TYPE = 'type:textContent'

export function serializeHighlightsForStorage (serializedHighlights, containerOffset) {
  const ranges = serializedHighlights.split('|').slice(1)

  if (!ranges.some(Boolean)) {
    return TEXT_CONTENT_SERIALIZATION_TYPE
  }

  const storedRanges = ranges.map((range) => {
    const rangeParts = range.split('$')
    rangeParts[0] = (parseInt(rangeParts[0], 10) - containerOffset).toString()
    rangeParts[1] = (parseInt(rangeParts[1], 10) - containerOffset).toString()
    return rangeParts.join('$')
  })

  return `${TEXT_CONTENT_SERIALIZATION_TYPE}|${storedRanges.join('|')}`
}
