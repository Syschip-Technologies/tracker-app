const APP_MARK_PATH = 'M2.5 26.2V11.3C2.5 5.34 6.75.8 12 .8s9.5 4.54 9.5 10.5v14.9a1.2 1.2 0 0 1-1.2 1.2H3.7a1.2 1.2 0 0 1-1.2-1.2Z'

const canvasToBlob = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) => {
  canvas.toBlob((blob) => {
    if (blob) resolve(blob)
    else reject(new Error('Could not finish the branded card image.'))
  }, 'image/png')
})

const drawAppMark = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  height: number,
  color: string
) => {
  const scale = height / 28
  const markCanvas = document.createElement('canvas')
  markCanvas.width = Math.ceil(24 * scale)
  markCanvas.height = Math.ceil(28 * scale)
  const markContext = markCanvas.getContext('2d')
  if (!markContext) return

  markContext.scale(scale, scale)
  markContext.fillStyle = color
  markContext.fill(new Path2D(APP_MARK_PATH))
  markContext.globalCompositeOperation = 'destination-out'
  markContext.beginPath()
  markContext.arc(12, 8.15, 3, 0, Math.PI * 2)
  markContext.fill()
  markContext.lineWidth = 1.65
  markContext.lineCap = 'butt'
  markContext.lineJoin = 'round'
  markContext.beginPath()
  markContext.moveTo(21.5, 13.9)
  markContext.bezierCurveTo(17.7, 13.68, 14.35, 14.87, 12, 17.5)
  markContext.stroke()
  markContext.beginPath()
  markContext.moveTo(2.5, 13.9)
  markContext.bezierCurveTo(6.3, 13.68, 9.65, 14.87, 12, 17.5)
  markContext.bezierCurveTo(14.35, 20.13, 15.82, 23.02, 16.45, 26.9)
  markContext.stroke()

  context.drawImage(markCanvas, x, y)
}

export async function brandCardExport(blob: Blob, pixelRatio: number): Promise<Blob> {
  const bitmap = await createImageBitmap(blob)
  try {
    const scale = Math.max(1, pixelRatio)
    const overlap = Math.round(12 * scale)
    const footerHeight = Math.round(34 * scale)
    const outputHeight = bitmap.height + footerHeight - overlap
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = outputHeight
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not prepare the branded card image.')

    const cornerRadius = Math.round(14 * scale)
    context.beginPath()
    context.roundRect(0, 0, canvas.width, canvas.height, cornerRadius)
    context.clip()
    context.drawImage(bitmap, 0, 0)

    const sampleCanvas = document.createElement('canvas')
    sampleCanvas.width = 1
    sampleCanvas.height = 1
    const sampleContext = sampleCanvas.getContext('2d')
    if (!sampleContext) throw new Error('Could not sample the card surface.')
    sampleContext.drawImage(bitmap, Math.floor(bitmap.width / 2), Math.max(0, bitmap.height - overlap - 1), 1, 1, 0, 0, 1, 1)
    const [red, green, blue, alpha] = sampleContext.getImageData(0, 0, 1, 1).data
    context.fillStyle = `rgba(${red}, ${green}, ${blue}, ${alpha / 255})`
    context.fillRect(0, bitmap.height - overlap, canvas.width, footerHeight)

    const footerTop = bitmap.height - overlap
    context.strokeStyle = 'rgba(59, 130, 246, 0.2)'
    context.lineWidth = Math.max(1, scale)
    context.beginPath()
    context.moveTo(Math.round(13 * scale), footerTop + 0.5)
    context.lineTo(canvas.width - Math.round(13 * scale), footerTop + 0.5)
    context.stroke()

    const isDark = document.documentElement.classList.contains('dark')
    const brandColor = isDark ? 'rgba(226, 232, 240, 0.76)' : 'rgba(51, 65, 85, 0.72)'
    const markHeight = 15 * scale
    const textSize = 9.5 * scale
    context.font = `700 ${textSize}px Outfit, sans-serif`
    context.textBaseline = 'middle'
    const label = 'All My Days'
    const labelWidth = context.measureText(label).width
    const gap = 6 * scale
    const right = 13 * scale
    const markWidth = markHeight * (24 / 28)
    const brandWidth = markWidth + gap + labelWidth
    const brandX = canvas.width - right - brandWidth
    const centerY = footerTop + (footerHeight / 2)
    drawAppMark(context, brandX, centerY - (markHeight / 2), markHeight, '#3b82f6')
    context.fillStyle = brandColor
    context.fillText(label, brandX + markWidth + gap, centerY)

    return await canvasToBlob(canvas)
  } finally {
    bitmap.close()
  }
}
