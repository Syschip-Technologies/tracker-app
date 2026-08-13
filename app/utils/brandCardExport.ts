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
