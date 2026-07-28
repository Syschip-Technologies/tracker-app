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
  if (element.clientWidth <= 0) return null

  const computedStyle = window.getComputedStyle(element)
  const lineHeight = Number.parseFloat(computedStyle.lineHeight)
  if (!Number.isFinite(lineHeight) || lineHeight <= 0) return null

  const measurement = document.createElement('div')
  Object.assign(measurement.style, {
    position: 'fixed',
    inset: '0 auto auto -10000px',
    visibility: 'hidden',
    pointerEvents: 'none',
    width: `${element.clientWidth}px`,
    margin: '0',
    padding: '0',
    border: '0',
    fontFamily: computedStyle.fontFamily,
    fontSize: computedStyle.fontSize,
    fontStyle: computedStyle.fontStyle,
    fontWeight: computedStyle.fontWeight,
    letterSpacing: computedStyle.letterSpacing,
    lineHeight: computedStyle.lineHeight,
    whiteSpace: 'normal',
    hyphens: 'none',
    overflowWrap: 'normal',
    textAlign: computedStyle.textAlign,
    textAlignLast: computedStyle.textAlignLast,
    textJustify: computedStyle.textJustify,
    wordBreak: 'normal'
  })
  document.body.appendChild(measurement)

  try {
    const maxHeight = (lineHeight * Math.max(1, Math.floor(lineLimit))) + 0.5
    let lowerBound = 0
    let upperBound = words.length

    while (lowerBound < upperBound) {
      const candidateCount = Math.ceil((lowerBound + upperBound) / 2)
      measurement.textContent = excerptForWordCount(words, candidateCount)

      if (
        measurement.scrollHeight <= maxHeight
        && measurement.scrollWidth <= element.clientWidth + 0.5
      ) {
        lowerBound = candidateCount
      } else {
        upperBound = candidateCount - 1
      }
    }

    return excerptForWordCount(words, lowerBound)
  } finally {
    measurement.remove()
  }
}
