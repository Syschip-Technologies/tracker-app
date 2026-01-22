export default eventHandler(async () => {
  const { blob } = await import('hub:blob')
  const { blobs } = await blob.list()

  return blobs
})
