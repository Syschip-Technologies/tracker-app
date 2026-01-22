export default eventHandler(async (event) => {
  const body = await readBody(event)

  // Used in server/routes/redirects.ts
  const { kv } = await import('hub:kv')
  await kv.set('redirects', body)

  return body
})
