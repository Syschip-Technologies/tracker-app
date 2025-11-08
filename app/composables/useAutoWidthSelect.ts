import { computed, onMounted, ref, unref, watch } from 'vue'

type Item = { label?: string; description?: string } | string | number | boolean

export function useAutoWidthSelect(
  items: any,
  opts: { min?: number; max?: number; padding?: number; font?: string } = {}
) {
  const {
    min = 128, // 8rem baseline
    max = 448, // 28rem cap
    padding = 56, // account for paddings + chevron + gaps
    font = '14px "Source Sans 3", system-ui, sans-serif'
  } = opts

  const minWidthPx = ref<string>(`${min}px`)

  const measure = (text: string): number => {
    if (!import.meta.client) return text.length * 8
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) return text.length * 8
    ctx.font = font
    const metrics = ctx.measureText(text)
    return Math.ceil(metrics.width)
  }

  const recompute = () => {
    const src = unref(items) as unknown
    if (src == null) {
      minWidthPx.value = `${min}px`
      return
    }

    // Normalize to a flat array of items
    let list: any[] = []
    if (Array.isArray(src)) {
      list = src as any[]
      if (list.length > 0 && Array.isArray(list[0])) {
        // One level deep grouping
        try { list = (list as any[]).flat(1) } catch { list = ([] as any[]).concat(...(list as any[])) }
      }
    } else {
      // Treat single non-array as one item
      list = [src]
    }

    let maxLine = 0
    for (const it of list) {
      if (it == null) continue
      if (typeof it === 'string' || typeof it === 'number' || typeof it === 'boolean') {
        maxLine = Math.max(maxLine, measure(String(it)))
      } else {
        const label = (it as any).label ?? ''
        const desc = ((it as any).description ?? '').toString().toLowerCase()
        maxLine = Math.max(maxLine, measure(String(label)), measure(desc))
      }
    }
    const width = Math.min(Math.max(maxLine + padding, min), max)
    minWidthPx.value = `${width}px`
  }

  if (import.meta.client) {
    onMounted(recompute)
    watch(() => unref(items), recompute, { deep: true })
  }

  const content = computed(() => ({
    align: 'start' as const,
    style: { width: 'max-content', maxWidth: 'min(90vw, 28rem)', minWidth: minWidthPx.value }
  }))

  return { minWidthPx, content }
}
