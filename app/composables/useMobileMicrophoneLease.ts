import { createMicrophoneLease, type MicrophoneLease } from '~/utils/mobileMicrophoneLease'

// Kept on the client Nuxt application, outside SSR payload and persistent state.
export function useMobileMicrophoneLease(): MicrophoneLease {
  const app = useNuxtApp() as ReturnType<typeof useNuxtApp> & { _mobileMicrophoneLease?: MicrophoneLease }
  return app._mobileMicrophoneLease ??= createMicrophoneLease()
}
