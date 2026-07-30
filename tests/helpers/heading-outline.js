export function validateHeadingOutline (levels) {
  const errors = []
  const h1Count = levels.filter(level => level === 1).length

  if (h1Count !== 1) {
    errors.push(`expected exactly one h1, found ${h1Count}`)
  }

  if (levels[0] !== 1) {
    errors.push('outline must start with h1')
  }

  for (let index = 1; index < levels.length; index += 1) {
    if (levels[index] - levels[index - 1] > 1) {
      errors.push(`heading level skips from h${levels[index - 1]} to h${levels[index]}`)
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  }
}
