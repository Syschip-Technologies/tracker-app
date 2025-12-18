type SelectLikeItem =
  | string
  | number
  | boolean
  | null
  | undefined
  | Record<string, any>

type MaybeRefOrGetter<T> = T | Ref<T> | ComputedRef<T> | (() => T)

type UseSelectWidestTriggerOptions = {
  placeholder?: string
  getLabel?: (item: any) => string
  getValue?: (item: any) => unknown
}

const defaultGetLabel = (item: any): string => {
  if (item == null) return ''
  if (typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean') return String(item)
  if (typeof item !== 'object') return String(item)
  return String(item.label ?? item.text ?? item.name ?? item.value ?? '')
}

const defaultGetValue = (item: any): unknown => {
  if (item == null) return item
  if (typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean') return item
  if (typeof item !== 'object') return item
  if ('value' in item) return (item as any).value
  if ('id' in item) return (item as any).id
  return defaultGetLabel(item)
}

const valuesEqual = (a: unknown, b: unknown) => {
  if (Object.is(a, b)) return true
  if (a == null || b == null) return false
  const aType = typeof a
  const bType = typeof b
  const aPrimitive = aType === 'string' || aType === 'number' || aType === 'boolean'
  const bPrimitive = bType === 'string' || bType === 'number' || bType === 'boolean'
  if (aPrimitive && bPrimitive) return String(a) === String(b)
  return false
}

const normalizeItems = (items: any[]): SelectLikeItem[] => {
  const out: SelectLikeItem[] = []
  for (const it of items || []) {
    if (it && typeof it === 'object' && Array.isArray((it as any).items)) {
      out.push(...normalizeItems((it as any).items))
      continue
    }
    out.push(it as SelectLikeItem)
  }
  return out
}

const coerceModelValue = (modelValue: unknown) => {
  if (modelValue == null) return modelValue
  if (typeof modelValue === 'object') {
    if ('value' in (modelValue as any)) return (modelValue as any).value
    if ('id' in (modelValue as any)) return (modelValue as any).id
  }
  return modelValue
}

export const useSelectWidestTrigger = (
  items: MaybeRefOrGetter<any[] | null | undefined>,
  options: UseSelectWidestTriggerOptions = {}
) => {
  const getLabel = options.getLabel ?? defaultGetLabel
  const getValue = options.getValue ?? defaultGetValue

  const resolvedItems = computed(() => {
    const v = typeof items === 'function' ? (items as any)() : unref(items as any)
    if (!Array.isArray(v)) return []
    return normalizeItems(v)
  })

  const sizerText = computed(() => {
    const labels = resolvedItems.value
      .map(getLabel)
      .map(v => (v == null ? '' : String(v)))
      .filter(Boolean)

    if (options.placeholder) labels.push(options.placeholder)
    if (labels.length === 0) return options.placeholder ?? ''

    // Newlines + `whitespace-pre` makes width == max line width (not sum).
    return Array.from(new Set(labels)).join('\n')
  })

  const labelForModelValue = (modelValue: unknown) => {
    const needle = coerceModelValue(modelValue)
    const found = resolvedItems.value.find((it) => valuesEqual(getValue(it), needle))
    return found ? getLabel(found) : ''
  }

  const labelForValue = (value: unknown) => {
    const found = resolvedItems.value.find((it) => valuesEqual(getValue(it), value))
    return found ? getLabel(found) : ''
  }

  return {
    items: resolvedItems,
    sizerText,
    labelForModelValue,
    labelForValue
  }
}

