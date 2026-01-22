export default eventHandler(async () => {
  const { kv } = await import('hub:kv')
  return (await kv.get('redirects') || {})
})
