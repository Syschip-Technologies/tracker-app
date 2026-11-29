<script setup lang="ts">
import { COMPARE_MENU } from '~~/lib/marketing/nav'

// Invariants: the Compare entry of the public nav, beside Pricing (owner, 2026-11-29): a disclosure button (W3C
// disclosure navigation) over COMPARE_MENU (lib/marketing/nav.ts). The links stay in the server HTML (v-show), so
// crawlers follow them from every public page. Opens on click or tap, and on hover with a mouse; Escape, a click
// outside, focus leaving the menu and navigation close it. Hidden with the other nav links at phone widths (the
// footer keeps Compare there).
const route = useRoute()
const open = ref(false)
const root = ref<HTMLElement | null>(null)
const button = ref<HTMLButtonElement | null>(null)
const panelId = useId()
let closeTimer: ReturnType<typeof setTimeout> | undefined
// Opened (or kept open) by a click or tap: leaving with the mouse no longer closes it, and the next click does. A
// mouse click arrives after the hover has opened the menu, so the click pins it rather than toggling it shut.
let pinned = false

const active = computed(() => route.path === '/compare' || route.path.startsWith('/compare/') || route.path.startsWith('/guides/'))

function show() {
  clearTimeout(closeTimer)
  open.value = true
}

function hide() {
  clearTimeout(closeTimer)
  open.value = false
  pinned = false
}

function onClick() {
  if (open.value && pinned) return hide()
  pinned = true
  show()
}

// Choosing a link closes the menu, including the page already open (the router doesn't navigate then, so the route
// watcher never fires); focus goes back to Compare in that case.
function onItemClick(to: string) {
  hide()
  if (route.path === to) button.value?.focus()
}

function onPointerEnter(event: PointerEvent) {
  if (event.pointerType === 'mouse') show()
}

function onPointerLeave(event: PointerEvent) {
  if (event.pointerType !== 'mouse' || pinned) return
  clearTimeout(closeTimer)
  closeTimer = setTimeout(hide, 180)
}

// On the document, not the menu: Safari doesn't focus a clicked button, so focus may be elsewhere while it's open.
function onDocumentKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !open.value) return
  hide()
  button.value?.focus()
}

function onFocusOut(event: FocusEvent) {
  const next = event.relatedTarget as Node | null
  if (next && !root.value?.contains(next)) hide()
}

function onDocumentPointerDown(event: PointerEvent) {
  if (open.value && !root.value?.contains(event.target as Node)) hide()
}

watch(() => route.fullPath, hide)

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown)
  document.addEventListener('keydown', onDocumentKeydown)
})
onBeforeUnmount(() => {
  clearTimeout(closeTimer)
  document.removeEventListener('pointerdown', onDocumentPointerDown)
  document.removeEventListener('keydown', onDocumentKeydown)
})
</script>

<template>
  <div
    ref="root"
    class="compare-menu"
    @pointerenter="onPointerEnter"
    @pointerleave="onPointerLeave"
    @focusout="onFocusOut"
  >
    <button
      ref="button"
      type="button"
      class="compare-trigger"
      :class="{ active }"
      :aria-expanded="open"
      :aria-controls="panelId"
      @click="onClick"
    >
      Compare
      <svg class="compare-caret" :class="{ open }" viewBox="0 0 12 12" aria-hidden="true">
        <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>

    <div v-show="open" :id="panelId" class="compare-panel">
      <div class="compare-groups">
        <section v-for="group in COMPARE_MENU.groups" :key="group.title" class="compare-group">
          <p class="compare-group-title">{{ group.title }}</p>
          <ul>
            <li v-for="item in group.items" :key="item.to">
              <NuxtLink :to="item.to" class="compare-item" @click="onItemClick(item.to)">
                <span class="compare-item-label">{{ item.label }}</span>
                <span v-if="item.note" class="compare-item-note">{{ item.note }}</span>
              </NuxtLink>
            </li>
          </ul>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Not positioned: the panel hangs from the fixed nav, centred in the viewport, so it never runs off an edge. */
.compare-menu {
  display: flex;
}

.compare-trigger {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.compare-trigger:hover,
.compare-trigger[aria-expanded='true'],
.compare-trigger.active {
  color: var(--lp-t1);
}

/* While open, a hover bridge from the trigger down into the panel, only as wide as the trigger, so it never covers
   the other header controls. */
.compare-trigger[aria-expanded='true']::after {
  content: '';
  position: absolute;
  top: 100%;
  left: 0;
  right: 0;
  height: 28px;
}

.compare-caret {
  width: 12px;
  height: 12px;
  transition: transform 0.2s var(--lp-ease);
}

.compare-caret.open {
  transform: rotate(180deg);
}

.compare-panel {
  position: absolute;
  top: calc(100% - 6px);
  left: 50%;
  width: min(760px, calc(100vw - 2 * var(--lp-gutter)));
  padding: 22px;
  border: 1px solid var(--lp-line-2);
  border-radius: 20px;
  background: var(--lp-surface);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
  transform: translateX(-50%);
}

.compare-groups {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px 24px;
}

.compare-group ul {
  display: grid;
  gap: 2px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}

.compare-group-title {
  color: var(--lp-t3);
  font-size: 12px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.compare-item {
  display: grid;
  gap: 2px;
  margin: 0 -10px;
  padding: 8px 10px;
  border-radius: 12px;
  transition: background 0.2s;
}

.compare-item:hover,
.compare-item:focus-visible {
  background: color-mix(in srgb, var(--lp-primary) 12%, transparent);
}

.compare-item-label {
  color: var(--lp-t1);
  font-size: 15px;
  line-height: 1.35;
}

.compare-item-note {
  color: var(--lp-t2);
  font-family: var(--lp-text);
  font-size: 13px;
  line-height: 1.4;
}
</style>
