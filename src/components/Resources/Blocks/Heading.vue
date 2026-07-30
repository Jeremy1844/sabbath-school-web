<template>
  <component
      :is="headingTag"
      :class="`mt-4 mb-0 select-none resource-block-heading resource-block-heading-${headingDepth}`"
      v-html="headingText">
  </component>
</template>

<script>
import { BlockStyle } from "../Style/BlockStyle"
import { headingTagForDepth, normalizeHeadingDepth } from './headingLevel'

export default {
  props: ['block', 'userInput', 'blockData', 'documentId'],
  computed: {
    headingDepth () {
      return normalizeHeadingDepth(this.block.depth)
    },

    headingTag () {
      return headingTagForDepth(this.block.depth)
    },

    headingText () {
      return BlockStyle.getRenderedHeadingText(this.block.markdown)
    }
  },
}
</script>

<style lang="scss">
.resource-block {
  &-heading {
    @apply font-bold;
    > span {
      @apply block;
    }
  }
  &-heading-1 {
    @apply text-4xl;
  }
  &-heading-2 {
    @apply text-3xl;
  }
  &-heading-3 {
    @apply text-2xl;
  }
  &-heading-4 {
    @apply text-xl;
  }
  &-heading-5 {
    @apply text-lg;
  }
  &-heading-6 {
    @apply text-base;
  }
}
</style>
