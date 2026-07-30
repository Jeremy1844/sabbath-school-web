import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import {
  COLORS,
  NORMAL_TEXT_MINIMUM,
  contrastRatio,
} from '../../helpers/color-contrast.js'

const repositoryRoot = fileURLToPath(new URL('../../..', import.meta.url))

function source (relativePath) {
  return fs.readFileSync(path.join(repositoryRoot, relativePath), 'utf8')
}

function countMatches (contents, pattern) {
  return [...contents.matchAll(new RegExp(pattern.source, `${pattern.flags.replace('g', '')}g`))].length
}

const sourceContracts = [
  {
    name: 'ABSG section metadata survives its gray-200 hover surface',
    file: 'src/components/ABSG/ABSGSectionItem.vue',
    patterns: [
      /&-date\s*\{\s*@apply text-gray-600 text-sm;/,
      /&-subtitle\s*\{\s*@apply text-gray-600 text-sm;/,
    ],
  },
  {
    name: 'legacy audio artist survives its gray-100 hover surface',
    file: 'src/components/Audio.vue',
    patterns: [/<div class="text-sm text-gray-600">\{\{ a\.artist \}\}<\/div>/],
  },
  {
    name: 'resource audio artist survives its gray-100 hover surface',
    file: 'src/components/Resources/AudioPlaylist.vue',
    patterns: [/<div class="text-sm text-gray-600">\{\{ a\.artist \}\}<\/div>/],
  },
  {
    name: 'audio captions adapt to all reader themes',
    file: 'src/components/Resources/Blocks/Audio.vue',
    patterns: [
      /block\.caption[^>]+text-gray-500 theme-sepia:text-yellow-900 theme-dark:text-gray-300/,
      /v-html="copyright" class="text-xs text-gray-500"/,
    ],
  },
  {
    name: 'video captions adapt to all reader themes',
    file: 'src/components/Resources/Blocks/Video.vue',
    patterns: [/block\.caption[^>]+text-gray-500 theme-sepia:text-yellow-900 theme-dark:text-gray-300/],
  },
  {
    name: 'reference text survives default, hover, sepia, and dark surfaces',
    file: 'src/components/Resources/Blocks/Reference.vue',
    patterns: [
      /theme-sepia:bg-yellow-800 theme-sepia:hover:bg-yellow-700 theme-sepia:text-white/,
      /theme-sepia:text-white\s+theme-dark:text-gray-300\s+text-sm text-gray-600/,
    ],
  },
  {
    name: 'feed document subtitles meet contrast on the page surface',
    file: 'src/components/Resources/FeedDocumentItem.vue',
    patterns: [/&-subtitle\s*\{\s*@apply text-gray-500 text-sm/],
  },
  {
    name: 'feed resource subtitles meet contrast outside image banners',
    file: 'src/components/Resources/FeedResourceItem.vue',
    patterns: [/&-subtitle\s*\{\s*@apply text-gray-500 text-sm/],
  },
  {
    name: 'resource section metadata survives its gray-200 hover surface',
    file: 'src/components/Resources/SectionItem.vue',
    patterns: [
      /&-date\s*\{\s*@apply text-gray-600 text-sm/,
      /&-subtitle\s*\{\s*@apply text-gray-600 text-sm;/,
    ],
  },
  {
    name: 'ABSG document metadata uses surface-aware muted colors',
    file: 'src/views/ABSG/ABSGDocument.vue',
    patterns: [
      /resource\.subtitle[^>]+class="text-gray-500 line-clamp-4"/,
      /class="text-gray-600 text-sm" v-if="s\.date"/,
      /class="text-gray-600 text-sm" v-if="s\.subtitle"/,
    ],
  },
  {
    name: 'all ABSG home card subtitles survive the gray-100 section',
    file: 'src/views/ABSG/ABSGHome.vue',
    patterns: [/<div class="text-gray-600 text-xs">\{\{ r\.subtitle \}\}<\/div>/],
    counts: [3],
  },
  {
    name: 'ABSG study subtitles meet contrast on the page surface',
    file: 'src/views/ABSG/ABSGStudy.vue',
    patterns: [/<div class="text-gray-500 text-xs">\{\{ r\.subtitle \}\}<\/div>/],
  },
  {
    name: 'non-English ABSG study subtitles meet contrast on the page surface',
    file: 'src/views/ABSG/ABSGStudyNonEnglish.vue',
    patterns: [/<div class="text-gray-500 text-xs">\{\{ r\.subtitle \}\}<\/div>/],
  },
  {
    name: 'legacy document metadata uses surface-aware muted colors',
    file: 'src/views/Document.vue',
    patterns: [
      /resource\.subtitle[^>]+class="text-gray-500 line-clamp-4"/,
      /class="text-gray-600 text-sm" v-if="segment\.date"/,
      /class="text-gray-600 text-sm" v-if="segment\.subtitle"/,
    ],
  },
  {
    name: 'InVerse document metadata uses surface-aware muted colors',
    file: 'src/views/InVerse/InVerseDocument.vue',
    patterns: [
      /resource\.subtitle[^>]+class="text-gray-500 line-clamp-4"/,
      /class="text-gray-600 text-sm" v-if="s\.date"/,
      /class="text-gray-600 text-sm" v-if="s\.subtitle"/,
    ],
  },
  {
    name: 'lesson dates and numeric identifiers meet contrast on the page surface',
    file: 'src/views/Lessons.vue',
    patterns: [
      /quarterly\.quarterly\.human_date[^<]+<\/p>/,
      /lesson\.id\)" class="text-2xl font-bold text-gray-500/,
    ],
    requiredFragments: ['uppercase text-gray-500 text-xs'],
  },
  {
    name: 'both quarterly date variants meet contrast on the page surface',
    file: 'src/views/Quarterlies.vue',
    patterns: [/<p class="uppercase text-gray-500 text-xs">\{\{ quarterly\.human_date \}\}<\/p>/],
    counts: [2],
  },
  {
    name: 'reader day dates survive the gray-200 hover surface',
    file: 'src/views/Read.vue',
    patterns: [/<p class="text-sm text-gray-600">\{\{DayJS\(day\.date/],
  },
  {
    name: 'segment metadata switches between cover and reader-theme surfaces',
    file: 'src/views/SegmentBlocks.vue',
    patterns: [
      /:class="cover \? 'segment-muted-on-cover' : 'segment-muted'"/,
      /cover \? 'segment-muted-on-cover' : 'segment-muted'\]/,
      /class="segment-muted">\{\{ DayJS\(segment\.date/,
      /\['segment-subtitle', 'segment-muted'/,
      /\.segment-muted\s*\{\s*@apply text-gray-500 theme-sepia:text-yellow-900 theme-dark:text-gray-300;/,
      /\.segment-muted-on-cover\s*\{\s*@apply text-gray-300;/,
    ],
  },
]

const validPairs = [
  ['gray-500 page text', COLORS.gray500, COLORS.gray50],
  ['gray-500 light reader text', COLORS.gray500, COLORS.white],
  ['gray-600 text on gray-100', COLORS.gray600, COLORS.gray100],
  ['gray-600 text on gray-200 hover', COLORS.gray600, COLORS.gray200],
  ['yellow-900 text on sepia', COLORS.yellow900, COLORS.sepia],
  ['gray-300 text on dark', COLORS.gray300, COLORS.black],
  ['gray-300 text on dark hover', COLORS.gray300, COLORS.gray800],
  ['gray-300 text on a 90% black cover overlay', COLORS.gray300, COLORS.whiteUnderBlack90],
  ['white text on yellow-800', COLORS.white, COLORS.yellow800],
  ['white text on yellow-700 hover', COLORS.white, COLORS.yellow700],
]

const reportedAndRejectedPairs = [
  ['reported gray-400 on gray-50', COLORS.gray400, COLORS.gray50],
  ['PR #34 gray-500 on gray-100', COLORS.gray500, COLORS.gray100],
  ['PR #34 gray-500 on gray-200 hover', COLORS.gray500, COLORS.gray200],
  ['PR #34 gray-500 on sepia', COLORS.gray500, COLORS.sepia],
  ['PR #34 gray-500 on black', COLORS.gray500, COLORS.black],
  ['current gray-300 on yellow-700 hover', COLORS.gray300, COLORS.yellow700],
]

function vueFiles (directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const entryPath = path.join(directory, entry.name)
    if (entry.isDirectory()) return vueFiles(entryPath)
    return entry.isFile() && entry.name.endsWith('.vue') ? [entryPath] : []
  })
}

describe('WCAG text contrast calculations', () => {
  it('uses the palette from the exactly pinned Tailwind release', () => {
    const packageJson = JSON.parse(source('package.json'))

    expect(packageJson.devDependencies.tailwindcss).toBe('3.4.13')
  })

  it.each(validPairs)('%s is at least 4.5:1', (_name, foreground, background) => {
    expect(contrastRatio(foreground, background)).toBeGreaterThanOrEqual(NORMAL_TEXT_MINIMUM)
  })

  it.each(reportedAndRejectedPairs)('%s is below 4.5:1', (_name, foreground, background) => {
    expect(contrastRatio(foreground, background)).toBeLessThan(NORMAL_TEXT_MINIMUM)
  })
})

describe('muted text source contracts', () => {
  it.each(sourceContracts)('$name', contract => {
    const contents = source(contract.file)

    contract.patterns.forEach((pattern, index) => {
      const expectedCount = contract.counts?.[index] ?? 1
      expect(countMatches(contents, pattern), pattern.toString()).toBe(expectedCount)
    })

    contract.requiredFragments?.forEach(fragment => {
      expect(contents).toContain(fragment)
    })
  })

  it('leaves no unclassified gray-400 text tokens', () => {
    const explicitlyNonTextOrDarkPatterns = [
      /ArrowTopRightOnSquareIcon.*text-gray-400/,
      /<svg.*text-gray-400.*aria-hidden="true"/,
      /theme-dark:text-gray-400/,
      /text-5xl.*text-gray-400.*\{\{ 'ꞏ' \}\}/,
      /hover:text-gray-400/,
    ]
    const unclassified = []

    for (const file of vueFiles(path.join(repositoryRoot, 'src'))) {
      source(path.relative(repositoryRoot, file)).split(/\r?\n/).forEach((line, index) => {
        if (!line.includes('text-gray-400')) return
        if (explicitlyNonTextOrDarkPatterns.some(pattern => pattern.test(line))) return
        unclassified.push(`${path.relative(repositoryRoot, file)}:${index + 1}: ${line.trim()}`)
      })
    }

    expect(unclassified).toEqual([])
  })
})
