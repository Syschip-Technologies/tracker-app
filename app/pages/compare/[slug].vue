<script setup lang="ts">
import { contentPageAt } from '~~/lib/marketing/pages'

// Comparison pages, from the registry (lib/marketing/pages.ts); an unknown slug is a 404. Keyed by path so moving
// between comparisons remounts the page with its own head and structured data.
definePageMeta({ layout: 'landing', ssr: true, colorMode: 'dark', footerTone: 'a', nav: 'compare', key: route => route.path })
const route = useRoute()
const page = contentPageAt('compare', route.params.slug)
if (!page) throw createError({ statusCode: 404, statusMessage: 'Page not found', fatal: true })
</script>

<template>
  <MarketingArticle v-if="page" :page="page" />
</template>
