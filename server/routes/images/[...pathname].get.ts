export default eventHandler(async (event) => {
  const { pathname } = event.context.params || {}

  setHeader(event, 'Content-Security-Policy', 'default-src \'none\';')
  const { blob } = await import('hub:blob')
  return blob.serve(event, pathname)
})
