import { parseURL } from 'ufo'

export default eventHandler(async (event) => {
  // Skip during prerendering
  if (import.meta.prerender) return

  const { pathname } = parseURL(event.path)
  let redirects: { [key: string]: string } | null = null
  try {
    redirects = await hubKV().get<{ [key: string]: string }>('redirects')
  } catch {
    // If hubKV is not reachable (e.g. preview network hiccup), do not fail the request.
    return
  }

  if (redirects?.[pathname]) {
    return sendRedirect(event, redirects[pathname])
  }
})
