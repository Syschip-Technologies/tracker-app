import { assertTrustedPublicMutationOrigin } from '~~/server/utils/mutationOrigin'

export default defineEventHandler((event) => {
  const pathname = getRequestURL(event).pathname
  if (pathname.startsWith('/api/auth/')) {
    assertTrustedPublicMutationOrigin(event)
  }
})
