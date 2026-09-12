// One browser runtime registration, shared by all players; retry failed loads.
let loading: Promise<void> | null = null

export function loadVideoPlayerRuntime() {
  if (!loading) {
    loading = Promise.all([
      import('vidstack/player/styles/base.css'),
      import('vidstack/player/styles/plyr/theme.css'),
      import('vidstack/player'),
      import('vidstack/player/ui'),
      import('vidstack/player/layouts/plyr')
    ]).then(() => customElements.whenDefined('media-player')).then(() => undefined)
      .catch(error => {
        loading = null
        throw error
      })
  }
  return loading
}
