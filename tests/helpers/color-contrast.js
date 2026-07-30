export const NORMAL_TEXT_MINIMUM = 4.5

export const COLORS = Object.freeze({
  black: '#000000',
  white: '#ffffff',
  gray50: '#f9fafb',
  gray100: '#f3f4f6',
  gray200: '#e5e7eb',
  gray300: '#d1d5db',
  gray400: '#9ca3af',
  gray500: '#6b7280',
  gray600: '#4b5563',
  gray800: '#1f2937',
  gray900: '#111827',
  yellow700: '#a16207',
  yellow800: '#854d0e',
  yellow900: '#713f12',
  sepia: '#fbf0d9',
  whiteUnderBlack90: '#1a1a1a',
})

function channels (hex) {
  const normalized = hex.replace('#', '')

  if (!/^[\da-f]{6}$/i.test(normalized)) {
    throw new TypeError(`Expected a six-digit hex color, received: ${hex}`)
  }

  return normalized.match(/[\da-f]{2}/gi).map(channel => parseInt(channel, 16) / 255)
}

export function relativeLuminance (hex) {
  const [red, green, blue] = channels(hex).map(channel => (
    channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4
  ))

  return (0.2126 * red) + (0.7152 * green) + (0.0722 * blue)
}

export function contrastRatio (foreground, background) {
  const luminances = [relativeLuminance(foreground), relativeLuminance(background)]
    .sort((left, right) => right - left)

  return (luminances[0] + 0.05) / (luminances[1] + 0.05)
}
