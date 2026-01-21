// Utility script meant to be pasted into a Playwright MCP `playwright_evaluate`
// call while on http://127.0.0.1:3000/*.
//
// - `save`: returns sb-* cookies for persistence
// - `restore`: sets sb-* cookies (session cookies) from a provided array

function parseCookies(cookieString) {
  return (cookieString || '')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((pair) => {
      const eq = pair.indexOf('=')
      const name = eq >= 0 ? pair.slice(0, eq) : pair
      const value = eq >= 0 ? pair.slice(eq + 1) : ''
      return { name, value }
    })
}

export function save() {
  const cookies = parseCookies(document.cookie).filter((c) => c.name.startsWith('sb-'))
  return { href: location.href, count: cookies.length, cookies }
}

export function restore(cookies) {
  for (const { name, value } of cookies || []) {
    document.cookie = `${name}=${value}; path=/`
  }
  return { href: location.href, hasSbAuth: /sb-.*-auth-token/.test(document.cookie || '') }
}

