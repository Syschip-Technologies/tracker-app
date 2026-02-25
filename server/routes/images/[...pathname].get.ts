import { blob } from 'hub:blob'
import { createError } from 'h3'

export default eventHandler(async (event) => {
  const { pathname } = event.context.params || {}

  setHeader(event, 'Content-Security-Policy', 'default-src \'none\';')
  if (!pathname) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' })
  }
  return blob.serve(event, pathname)
})
