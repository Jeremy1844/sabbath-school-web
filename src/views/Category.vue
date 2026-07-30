<template>
  <Feed v-if="category && category.feed.length" :feed="category.feed"></Feed>
</template>

<script>
import { useTitle } from '@vueuse/core'
import Feed from '../components/Resources/Feed.vue'
export default {
  components: { Feed },
  data () {
    return {
      category: null,
    }
  },
  methods: {
    getCategory: async function () {
      const feed = await this.$apiResources.get(`${this.$route.params.lang}/categories/${this.$route.params.category}/index.json`)
      this.category = feed.data
    }
  },
  async mounted () {
    const title = useTitle()
    title.value = `${this.$route.params.category} - Sabbath School`

    await this.getCategory()
  },
}
</script>
