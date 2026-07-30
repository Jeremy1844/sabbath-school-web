<script setup>
import { onMounted } from 'vue'
import { RouterView } from 'vue-router'
import InVerseHeader from '@/components/InVerse/InVerseHeader.vue'
import InVerseFooter from '@/components/InVerse/InVerseFooter.vue'

onMounted(() => {
  let iconSource = '/assets/inverse-favicon.png'

  let link = document.querySelector("link[rel*='icon']") || document.createElement('link')
  link.rel = 'icon'
  link.href = iconSource
  document.getElementsByTagName('head')[0].appendChild(link)
})
</script>

<template>
  <InVerseHeader :key="$route.fullPath" />
  <RouterView :key="$route.fullPath" />
  <InVerseFooter />
</template>

<style lang="scss">
* {font-family: 'manrope'}
body { @apply bg-white }
</style>
