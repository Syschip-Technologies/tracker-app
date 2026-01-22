import { useStorage } from 'nitropack/runtime'

const kv = useStorage('kv')

export default eventHandler(async () => {
  return (await kv.get('redirects') || {})
})
