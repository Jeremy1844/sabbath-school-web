export function normalizeHeadingDepth (depth) {
  const numericDepth = typeof depth === 'number'
    ? depth
    : (typeof depth === 'string' && depth.trim() ? Number(depth) : Number.NaN)

  if (!Number.isInteger(numericDepth)) return 1
  return Math.min(Math.max(numericDepth, 1), 6)
}

export function headingTagForDepth (depth) {
  return `h${Math.min(normalizeHeadingDepth(depth) + 1, 6)}`
}
