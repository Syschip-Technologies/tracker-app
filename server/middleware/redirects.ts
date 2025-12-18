import { parseURL } from 'ufo'

export default eventHandler(async (event) => {
  // Skip during prerendering
  if (import.meta.prerender) return

  const { pathname } = parseURL(event.path)
  let redirects: { [key: string]: string } | null = null
  try {
    redirects = await hubKV().get<{ [key: string]: string }>('redirects')
  } catch {
    return
  }

  if (redirects?.[pathname]) {
    return sendRedirect(event, redirects[pathname])
  }
})
