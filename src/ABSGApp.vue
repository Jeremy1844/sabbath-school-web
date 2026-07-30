<script setup>
import { onMounted } from 'vue'
import { RouterView } from 'vue-router'
import ABSGHeader from '@/components/ABSG/ABSGHeader.vue'
import ABSGFooter from '@/components/ABSG/ABSGFooter.vue'

onMounted(() => {
  let iconSource = '/assets/logo.png'

  let link = document.querySelector("link[rel*='icon']") || document.createElement('link')
  link.rel = 'icon'
  link.href = iconSource
  document.getElementsByTagName('head')[0].appendChild(link)
})
</script>

<template>
  <ABSGHeader :key="$route.fullPath" />
  <RouterView :key="$route.fullPath" />
  <ABSGFooter />
</template>

<style lang="scss">
* {font-family: 'manrope'}
body { @apply bg-white }
</style>
