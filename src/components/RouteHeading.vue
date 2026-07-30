<script setup>
import { useTitle } from '@vueuse/core'

const pageTitle = useTitle(null, { observe: true })
</script>

<template>
  <h1 class="sr-only">{{ pageTitle }}</h1>
</template>
