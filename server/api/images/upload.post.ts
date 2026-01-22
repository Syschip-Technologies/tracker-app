export default eventHandler(async (event) => {
  const { blob } = await import('hub:blob')
  return blob.handleUpload(event, {
    multiple: false,
    ensure: {
      maxSize: '8MB',
      types: ['image/png', 'image/jpeg']
    }
  })
})
