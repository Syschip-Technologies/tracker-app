<script setup lang="ts">
import { BRANDS } from '~~/lib/marketing/brands'
import { COMPARE_MENU } from '~~/lib/marketing/nav'

// Invariants: the Compare entry of the public nav, beside Pricing (owner, 2026-11-29): a disclosure button (W3C
// disclosure navigation) over COMPARE_MENU (lib/marketing/nav.ts). The links stay in the server HTML (v-show), so
// crawlers follow them from every public page. Opens on click or tap, and on hover with a mouse; Escape, a click
// outside, focus leaving the menu and navigation close it. At phone widths it hides with the other nav links (the
// footer keeps Compare there), except on comparison pages, whose header is the brand and this menu alone (owner,
// 2026-12-03); there its groups stack in one column.
// - Styled as the landing page (owner, 2026-12-03): a glass panel; each group titled like a landing heading (display
//   face, accented word); our three comparisons first, in a tinted column, then the other pages, each with the icons
//   of the apps it covers (MarketingAppIcon, lazy so the closed menu loads none); the guide and the hub in a strip
//   along the foot.
// `align`: 'center' hangs the panel centred under the header; 'end' (comparison pages, where Compare is the header's
// last item) lines its right edge up with the header's, under the button.
const props = withDefaults(defineProps<{ align?: 'center' | 'end' }>(), { align: 'center' })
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

    <div v-show="open" :id="panelId" class="compare-panel" :class="`align-${props.align}`">
      <div class="compare-groups">
        <section v-for="(group, index) in COMPARE_MENU.groups" :key="group.title" class="compare-group" :class="{ ours: index === 0 }">
          <p class="compare-group-title">{{ group.title }} <span class="accent">{{ group.accent }}</span></p>
          <ul>
            <li v-for="item in group.items" :key="item.to">
              <NuxtLink :to="item.to" class="compare-item" @click="onItemClick(item.to)">
                <span class="compare-item-apps" aria-hidden="true">
                  <MarketingAppIcon v-for="app in item.apps" :key="app" :brand="BRANDS[app]" lazy />
                </span>
                <span class="compare-item-text">
                  <span class="compare-item-label">{{ item.label }}</span>
                  <span v-if="item.note" class="compare-item-note">{{ item.note }}</span>
                </span>
              </NuxtLink>
            </li>
          </ul>
        </section>
      </div>
      <ul class="compare-more">
        <li v-for="item in COMPARE_MENU.more" :key="item.to">
          <NuxtLink :to="item.to" class="compare-more-link" @click="onItemClick(item.to)">
            {{ item.label }}
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" /></svg>
          </NuxtLink>
        </li>
      </ul>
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
  width: min(820px, calc(100vw - 2 * var(--lp-gutter)));
  /* Never taller than the screen below the header: the last links stay reachable by scrolling the panel. */
  max-height: calc(100dvh - 88px);
  overflow: hidden auto;
  overscroll-behavior: contain;
  border: 1px solid var(--lp-line);
  border-radius: 22px;
  background: var(--lp-bg);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
  transform: translateX(-50%);
}

/* Under a Compare button at the header's end: the panel's right edge on the header's inset. */
.compare-panel.align-end {
  right: calc(var(--lp-gutter) / 2);
  left: auto;
  transform: none;
}

.compare-groups {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
}

.compare-group {
  padding: 22px 18px 18px;
}

/* Both groups share the header's neutral ground; the divider separates their content. */
.compare-group.ours {
  border-right: 1px solid var(--lp-line);
}

.compare-group-title {
  padding-inline: 10px;
  color: var(--lp-t1);
  font-family: var(--lp-display);
  font-size: 19px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.compare-group ul {
  display: grid;
  gap: 2px;
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
}

.compare-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 9px 10px;
  border-radius: 14px;
  transition: background 0.2s;
}

.compare-item:hover,
.compare-item:focus-visible {
  background: color-mix(in srgb, var(--lp-primary) 14%, transparent);
}

/* Centre one or two icons in the same column, so both the icons and labels line up. */
.compare-item-apps {
  --icon: 28px;
  display: flex;
  justify-content: center;
  align-items: center;
  flex-shrink: 0;
  gap: 4px;
  width: 60px;
}

.ours .compare-item-apps {
  --icon: 36px;
  width: 36px;
}

.compare-item-text {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.compare-item-label {
  color: var(--lp-t1);
  font-size: 15px;
  font-weight: 500;
  line-height: 1.35;
}

.ours .compare-item-label {
  font-family: var(--lp-display);
  font-size: 16px;
  font-weight: 600;
}

.compare-item-note {
  color: var(--lp-t2);
  font-family: var(--lp-text);
  font-size: 13px;
  line-height: 1.4;
}

.compare-more {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px 24px;
  margin: 0;
  padding: 14px 28px;
  border-top: 1px solid var(--lp-line);
  list-style: none;
}

.compare-more-link {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--lp-accent-text);
  font-size: 14px;
  font-weight: 600;
}

.compare-more-link svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: transform 0.2s;
}

.compare-more-link:hover svg,
.compare-more-link:focus-visible svg {
  transform: translateX(3px);
}

/* Phones (comparison pages keep the menu in their header): one column. */
@media (max-width: 720px) {
  .compare-groups {
    grid-template-columns: minmax(0, 1fr);
  }

  .compare-group.ours {
    border-right: 0;
    border-bottom: 1px solid var(--lp-line);
  }
}

/* Phones: the header's inset doubles (layouts/landing.vue), and the panel follows it. */
@media (max-width: 520px) {
  .compare-panel.align-end {
    right: var(--lp-gutter);
  }
}
</style>
