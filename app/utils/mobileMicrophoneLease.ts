export type MicrophoneLease = {
  acquire: (owner: 'dictation' | 'life_setup') => number | null
  release: (token: number) => void
  block: (token: number) => void
  unblock: (token: number) => void
  current: () => { owner: 'dictation' | 'life_setup'; blocked: boolean } | null
}

export function createMicrophoneLease(): MicrophoneLease {
  let generation = 0
  let holder: { token: number; owner: 'dictation' | 'life_setup'; blocked: boolean } | null = null
  return {
    acquire(owner) {
      if (holder) return null
      holder = { token: ++generation, owner, blocked: false }
      return holder.token
    },
    release(token) { if (holder?.token === token && !holder.blocked) holder = null },
    block(token) { if (holder?.token === token) holder.blocked = true },
    unblock(token) { if (holder?.token === token) holder.blocked = false },
    current: () => holder && { owner: holder.owner, blocked: holder.blocked }
  }
}
