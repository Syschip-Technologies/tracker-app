const ELLIPSIS = ' ...'

function excerptForWordCount(words: string[], count: number): string {
  if (count >= words.length) {
    return words.join(' ').replace(/\s*(?:…|\.{3})$/u, ELLIPSIS)
  }

  const excerpt = words
    .slice(0, count)
    .join(' ')
    .replace(/[.…]+$/u, '')

  return excerpt ? `${excerpt}${ELLIPSIS}` : ELLIPSIS
}

export function fitTextToLineCountAtWordBoundary(
  element: HTMLElement,
  value: string,
  lineLimit: number
): string | null {
  const source = value.replace(/\s+/g, ' ').trim()
  const words = source.split(' ').filter(Boolean)
  if (!words.length) return ''
  const elementRect = element.getBoundingClientRect()
  if (elementRect.width <= 0) return null

  const computedStyle = window.getComputedStyle(element)
  const lineHeight = Number.parseFloat(computedStyle.lineHeight)
  if (!Number.isFinite(lineHeight) || lineHeight <= 0) return null

  const container = element.parentElement
  if (!container) return null

  const restoreContainerPosition = container.style.position
  if (window.getComputedStyle(container).position === 'static') {
    container.style.position = 'relative'
  }

  const measurement = element.cloneNode(false) as HTMLElement
  measurement.removeAttribute('id')
  measurement.setAttribute('aria-hidden', 'true')
  Object.assign(measurement.style, {
    position: 'absolute',
    inset: `0 auto auto ${element.offsetLeft}px`,
    visibility: 'hidden',
    pointerEvents: 'none',
    width: `${elementRect.width}px`,
    height: 'auto',
    minHeight: '0',
    maxHeight: 'none',
    margin: '0',
    padding: '0',
    border: '0',
    display: 'block',
    overflow: 'visible',
    webkitLineClamp: 'unset',
    webkitBoxOrient: 'initial'
  })
  container.appendChild(measurement)

  try {
    const maxHeight = lineHeight * Math.max(1, Math.floor(lineLimit))
    let lowerBound = 0
    let upperBound = words.length

    while (lowerBound < upperBound) {
      const candidateCount = Math.ceil((lowerBound + upperBound) / 2)
      measurement.textContent = excerptForWordCount(words, candidateCount)

      if (
        measurement.getBoundingClientRect().height <= maxHeight + 0.75
        && measurement.scrollWidth <= measurement.clientWidth + 1
      ) {
        lowerBound = candidateCount
      } else {
        upperBound = candidateCount - 1
      }
    }

    return excerptForWordCount(words, lowerBound)
  } finally {
    measurement.remove()
    container.style.position = restoreContainerPosition
  }
}
