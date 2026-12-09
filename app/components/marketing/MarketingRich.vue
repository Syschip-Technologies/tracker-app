<script setup lang="ts">
// Invariants: renders the content registry's Rich text (lib/marketing/types.ts) as nodes, never as HTML. Only two
// marks exist: [label](href) and **bold**. An internal href is a site path (NuxtLink); an external one must be
// https and opens in a new tab without an opener. Anything else stays plain text.
const props = defineProps<{ text: string }>()

type Token =
  | { kind: 'text', value: string }
  | { kind: 'bold', value: string }
  | { kind: 'link', value: string, href: string, external: boolean }

const MARKS = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*/g

const tokens = computed<Token[]>(() => {
  const out: Token[] = []
  let last = 0
  for (const match of props.text.matchAll(MARKS)) {
    if (match.index > last) out.push({ kind: 'text', value: props.text.slice(last, match.index) })
    const [whole, label, href, bold] = match
    if (bold) out.push({ kind: 'bold', value: bold })
    else if (href!.startsWith('/') && !href!.startsWith('//')) out.push({ kind: 'link', value: label!, href: href!, external: false })
    else if (href!.startsWith('https://')) out.push({ kind: 'link', value: label!, href: href!, external: true })
    else out.push({ kind: 'text', value: label! })
    last = match.index + whole.length
  }
  if (last < props.text.length) out.push({ kind: 'text', value: props.text.slice(last) })
  return out
})
</script>

<template>
  <template v-for="(token, index) in tokens" :key="index">
    <strong v-if="token.kind === 'bold'">{{ token.value }}</strong>
    <NuxtLink v-else-if="token.kind === 'link' && !token.external" :to="token.href">{{ token.value }}</NuxtLink>
    <a v-else-if="token.kind === 'link'" :href="token.href" target="_blank" rel="noopener noreferrer">{{ token.value }}</a>
    <template v-else>{{ token.value }}</template>
  </template>
</template>
