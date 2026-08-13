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
  context.save()
  context.translate(x, y)
  context.scale(scale, scale)
  context.fillStyle = color
  context.fillRect(3, 6, 18, 3)
  context.fillRect(3, 12, 18, 3)
  context.fillRect(3, 18, 12, 3)
  context.restore()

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
