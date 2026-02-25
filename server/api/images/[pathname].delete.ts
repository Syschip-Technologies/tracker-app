import { blob } from 'hub:blob'
import { createError } from 'h3'

export default eventHandler(async (event) => {
  const { pathname } = event.context.params || {}

  if (!pathname) {
    throw createError({ statusCode: 400, statusMessage: 'pathname required' })
  }

  return blob.delete(pathname)
})
