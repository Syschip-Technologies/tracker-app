export default eventHandler(async (event) => {
  const { pathname } = event.context.params || {}

  const { blob } = await import('hub:blob')
  await blob.del(pathname)
  return {}
})
