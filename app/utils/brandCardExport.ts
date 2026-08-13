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

export type CardExportBrand = {
  pixelRatio: number
  x: number
  centerY: number
  iconColor: string
  textColor: string
}

export async function brandCardExport(blob: Blob, brand: CardExportBrand): Promise<Blob> {
  const bitmap = await createImageBitmap(blob)
  try {
    const scale = Math.max(1, brand.pixelRatio)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not prepare the branded card image.')

    context.drawImage(bitmap, 0, 0)

    const markHeight = 18 * scale
    const textSize = 11.5 * scale
    context.font = `700 ${textSize}px Outfit, sans-serif`
    context.textBaseline = 'middle'
    const label = 'All My Days'
    const gap = 7 * scale
    const markWidth = markHeight * (24 / 28)
    const brandX = brand.x * scale
    const centerY = brand.centerY * scale
    drawAppMark(context, brandX, centerY - (markHeight / 2), markHeight, brand.iconColor)
    context.fillStyle = brand.textColor
    context.fillText(label, brandX + markWidth + gap, centerY)

    return await canvasToBlob(canvas)
  } finally {
    bitmap.close()
  }
}
