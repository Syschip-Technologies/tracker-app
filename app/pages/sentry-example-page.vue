<script setup lang="ts">
import * as Sentry from '@sentry/nuxt'
import { onBeforeUnmount, onMounted, reactive } from 'vue'

definePageMeta({
  layout: false
})

type LogTone = 'neutral' | 'success' | 'error'

type LogEntry = {
  id: string
  message: string
  tone: LogTone
}

type SmokeState = {
  pending: boolean
  lastEventId: string
  lastMarker: string
  result: string
  logs: LogEntry[]
}

type ClientTransportDebugEntry = {
  timestamp: string
  eventId: string
  stage: 'send' | 'response' | 'error'
  message: string
  statusCode?: number
}

const sentryTunnelPath = '/api/bridge/envelope'
const backendSmokePath = '/api/dev/observability/sentry-server-test'
const maxLogs = 8

const runtimeConfig = useRuntimeConfig()
const sentryDsn = runtimeConfig.public.sentry?.dsn || ''
const sentryEnvironment = runtimeConfig.public.appEnv || 'unknown'
const transportDebugStoreKey = '__SENTRY_TRANSPORT_LOGS__'

const browserState = reactive<SmokeState>({
  pending: false,
  lastEventId: '',
  lastMarker: '',
  result: 'No browser smoke test sent yet.',
  logs: []
})

const serverState = reactive<SmokeState>({
  pending: false,
  lastEventId: '',
  lastMarker: '',
  result: 'No backend smoke test sent yet.',
  logs: []
})

const pendingBrowserConfirmations = new Map<string, (message: string) => void>()
let removeAfterSendEventListener: null | (() => void) = null
let removeTransportWindowListener: null | (() => void) = null

const pushLog = (state: SmokeState, message: string, tone: LogTone = 'neutral') => {
  state.logs = [
    {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      message: `[${new Date().toISOString()}] ${message}`,
      tone
    },
    ...state.logs
  ].slice(0, maxLogs)
}

const isSuccessStatus = (statusCode: number | string) =>
  typeof statusCode === 'number' && statusCode >= 200 && statusCode < 300

onMounted(() => {
  pushLog(
    browserState,
    `Client ready. env=${sentryEnvironment}, dsn=${sentryDsn ? 'present' : 'missing'}, tunnel=${sentryTunnelPath}`,
    sentryDsn ? 'success' : 'error'
  )
  pushLog(
    serverState,
    `Backend smoke route=${backendSmokePath}. This route is disabled automatically in production.`,
    'neutral'
  )

  const client = Sentry.getClient()
  if (!client?.on || !client.off) {
    pushLog(browserState, 'Sentry client event hooks are unavailable in this runtime. Using transport logs only.', 'neutral')
  } else {
    const afterSendListener = (
      event: { event_id?: string; tags?: Record<string, string | undefined> },
      response: { statusCode?: number }
    ) => {
      if (event.tags?.smoke_test !== 'sentry-example-page' || event.tags?.smoke_kind !== 'browser') {
        return
      }

      const eventId = event.event_id || 'unknown'
      const statusCode = response.statusCode ?? 'unknown'
      const resultMessage = `Browser transport status ${statusCode}.`
      pushLog(browserState, `afterSendEvent eventId=${eventId} status=${statusCode}`, isSuccessStatus(statusCode) ? 'success' : 'error')

      pendingBrowserConfirmations.get(eventId)?.(resultMessage)
      pendingBrowserConfirmations.delete(eventId)
    }

    client.on('afterSendEvent', afterSendListener)
    removeAfterSendEventListener = () => {
      client.off('afterSendEvent', afterSendListener)
    }
  }

  const handleTransportDebug = (rawEvent: Event) => {
    const detail = (rawEvent as CustomEvent<ClientTransportDebugEntry>).detail
    if (!detail) {
      return
    }

    if (detail.eventId === 'unknown' && detail.message.includes('itemType=client_report')) {
      return
    }

    const tone =
      detail.stage === 'error'
        ? 'error'
        : detail.stage === 'response' && isSuccessStatus(detail.statusCode ?? 'unknown')
          ? 'success'
          : 'neutral'

    pushLog(browserState, detail.message, tone)

    if (detail.stage === 'response') {
      pendingBrowserConfirmations.get(detail.eventId)?.(
        `Browser transport status ${detail.statusCode ?? 'unknown'}.`
      )
      pendingBrowserConfirmations.delete(detail.eventId)
    }

    if (detail.stage === 'error') {
      pendingBrowserConfirmations.get(detail.eventId)?.(`Browser transport failed: ${detail.message}`)
      pendingBrowserConfirmations.delete(detail.eventId)
    }
  }

  window.addEventListener('sentry-transport-debug', handleTransportDebug as EventListener)
  removeTransportWindowListener = () => {
    window.removeEventListener('sentry-transport-debug', handleTransportDebug as EventListener)
  }

  const existingTransportLogs = ((window as typeof window & { [transportDebugStoreKey]?: ClientTransportDebugEntry[] })[transportDebugStoreKey] || [])
  for (const entry of existingTransportLogs.slice().reverse()) {
    handleTransportDebug(new CustomEvent<ClientTransportDebugEntry>('sentry-transport-debug', { detail: entry }))
  }
})

onBeforeUnmount(() => {
  pendingBrowserConfirmations.clear()
  removeAfterSendEventListener?.()
  removeTransportWindowListener?.()
})

const waitForBrowserTransport = (eventId: string) =>
  new Promise<string>((resolve) => {
    pendingBrowserConfirmations.set(eventId, resolve)

    window.setTimeout(() => {
      if (!pendingBrowserConfirmations.has(eventId)) {
        return
      }

      pendingBrowserConfirmations.delete(eventId)
      resolve('No browser transport confirmation arrived within 5 seconds.')
    }, 5_000)
  })

const triggerBrowserError = async () => {
  if (browserState.pending) {
    return
  }

  browserState.pending = true
  browserState.logs = []
  browserState.lastEventId = ''
  browserState.lastMarker = ''
  browserState.result = 'Waiting for browser transport confirmation...'
  pushLog(browserState, 'browser button click acknowledged', 'neutral')

  if (!sentryDsn) {
    pushLog(browserState, 'NUXT_PUBLIC_SENTRY_DSN is missing in this environment.', 'error')
    browserState.result = 'Browser smoke test cannot run because the client DSN is missing.'
    browserState.pending = false
    return
  }

  const marker = `${new Date().toISOString()}-${crypto.randomUUID().slice(0, 8)}`
  const error = new Error(`Nuxt Browser Smoke Test ${marker}`)
  console.error(error)
  browserState.lastMarker = marker
  pushLog(browserState, `capture start marker=${marker}`, 'neutral')

  const eventId = Sentry.withScope((scope) => {
    scope.setLevel('error')
    scope.setTag('smoke_test', 'sentry-example-page')
    scope.setTag('smoke_kind', 'browser')
    scope.setTag('smoke_env', sentryEnvironment)
    scope.setTag('smoke_marker', marker)
    scope.setExtra('triggered_at', marker)
    scope.setExtra('path', window.location.pathname)
    scope.setFingerprint(['sentry-smoke-test', 'browser', marker])
    return Sentry.captureException(error)
  })

  browserState.lastEventId = eventId || ''
  pushLog(browserState, `capture complete eventId=${eventId || 'unknown'}`, eventId ? 'success' : 'error')

  const transportResult = eventId
    ? await waitForBrowserTransport(eventId)
    : 'No Sentry event ID was returned by the browser SDK.'
  const flushed = await Sentry.getClient()?.flush(2_000)

  pushLog(
    browserState,
    `client flush=${flushed ? 'transport queue drained' : 'timed out waiting for transport queue'}`,
    flushed ? 'success' : 'error'
  )
  pushLog(
    browserState,
    `transport confirmation=${transportResult}`,
    transportResult.includes('status 2') ? 'success' : 'error'
  )

  browserState.result = transportResult
  browserState.pending = false
}

const triggerBackendError = async () => {
  if (serverState.pending) {
    return
  }

  serverState.pending = true
  serverState.logs = []
  serverState.lastEventId = ''
  serverState.lastMarker = ''
  serverState.result = 'Waiting for backend response...'
  pushLog(serverState, `POST ${backendSmokePath}`, 'neutral')

  try {
    const response = await fetch(backendSmokePath, {
      method: 'POST',
      headers: {
        accept: 'application/json'
      }
    })
    const payload = await response.json().catch(() => null) as {
      eventId?: string
      marker?: string
      flushed?: boolean
      environment?: string
      statusMessage?: string
    } | null

    serverState.lastEventId = typeof payload?.eventId === 'string' ? payload.eventId : ''
    serverState.lastMarker = typeof payload?.marker === 'string' ? payload.marker : ''

    if (!response.ok) {
      const message = payload?.statusMessage || `Backend route returned ${response.status} ${response.statusText}.`
      pushLog(serverState, message, 'error')
      serverState.result = message
      serverState.pending = false
      return
    }

    pushLog(serverState, `backend capture eventId=${serverState.lastEventId || 'unknown'}`, serverState.lastEventId ? 'success' : 'error')
    pushLog(
      serverState,
      `backend flush=${payload?.flushed ? 'transport queue drained' : 'timed out waiting for transport queue'}`,
      payload?.flushed ? 'success' : 'error'
    )
    pushLog(serverState, `backend env=${payload?.environment || 'unknown'}`, 'neutral')

    serverState.result = payload?.flushed
      ? 'Backend smoke test captured and flushed successfully.'
      : 'Backend smoke test captured, but the server flush timed out.'
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    pushLog(serverState, `Backend smoke request failed: ${message}`, 'error')
    serverState.result = `Backend smoke request failed: ${message}`
  } finally {
    serverState.pending = false
  }
}
</script>

<template>
  <main class="min-h-screen bg-[var(--ui-bg)] text-[var(--ui-text)]">
    <div class="mx-auto flex min-h-screen max-w-5xl flex-col justify-center gap-6 px-6 py-16">
      <div class="space-y-3">
        <p class="text-sm font-medium uppercase tracking-[0.22em] text-[var(--ui-primary)]">
          Sentry verification
        </p>
        <h1 class="text-3xl font-semibold tracking-tight">
          Verify browser and backend delivery separately
        </h1>
        <p class="max-w-3xl text-sm leading-6 text-[var(--ui-text-muted)]">
          The browser button uses a first-party tunnel to reduce ad-blocker interference. The backend
          button triggers a server-side capture directly so you can confirm both delivery paths in
          Sentry without guessing which side failed first.
        </p>
      </div>

      <div class="grid gap-4 lg:grid-cols-2">
        <section class="rounded-3xl border border-[var(--ui-border)] bg-[var(--ui-bg-elevated)] p-6 shadow-sm">
          <div class="space-y-4">
            <div class="space-y-2">
              <p class="text-sm font-semibold uppercase tracking-[0.18em] text-[var(--ui-text-toned)]">
                Browser smoke test
              </p>
              <p class="text-sm leading-6 text-[var(--ui-text-muted)]">
                Uses the first-party tunnel route <code>{{ sentryTunnelPath }}</code>.
              </p>
            </div>

            <button
              id="browserErrorBtn"
              class="inline-flex items-center justify-center rounded-2xl bg-[var(--ui-primary)] px-5 py-3 text-sm font-semibold text-[var(--ui-bg)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
              :disabled="browserState.pending"
              @click="triggerBrowserError"
            >
              {{ browserState.pending ? 'Sending browser event…' : 'Trigger Browser Error' }}
            </button>

            <div class="space-y-2 text-sm leading-6 text-[var(--ui-text-muted)]">
              <p>{{ browserState.result }}</p>
              <p v-if="browserState.lastEventId" class="break-all">
                Search Sentry for browser event ID:
                <span class="font-mono text-[var(--ui-text)]">{{ browserState.lastEventId }}</span>
              </p>
              <p v-if="browserState.lastMarker" class="break-all">
                Marker:
                <span class="font-mono text-[var(--ui-text)]">{{ browserState.lastMarker }}</span>
              </p>
            </div>

            <ul class="space-y-2 rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-bg)] p-4 text-xs leading-5 text-[var(--ui-text-muted)]">
              <li
                v-for="entry in browserState.logs"
                :key="entry.id"
                :class="{
                  'text-[var(--ui-text)]': entry.tone === 'neutral',
                  'text-emerald-600 dark:text-emerald-400': entry.tone === 'success',
                  'text-rose-600 dark:text-rose-400': entry.tone === 'error'
                }"
              >
                {{ entry.message }}
              </li>
            </ul>
          </div>
        </section>

        <section class="rounded-3xl border border-[var(--ui-border)] bg-[var(--ui-bg-elevated)] p-6 shadow-sm">
          <div class="space-y-4">
            <div class="space-y-2">
              <p class="text-sm font-semibold uppercase tracking-[0.18em] text-[var(--ui-text-toned)]">
                Backend smoke test
              </p>
              <p class="text-sm leading-6 text-[var(--ui-text-muted)]">
                Calls <code>{{ backendSmokePath }}</code> and captures a server-side exception directly.
              </p>
            </div>

            <button
              id="backendErrorBtn"
              class="inline-flex items-center justify-center rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-bg)] px-5 py-3 text-sm font-semibold text-[var(--ui-text)] transition-colors hover:bg-[var(--ui-bg-muted)] disabled:cursor-not-allowed disabled:opacity-60"
              :disabled="serverState.pending"
              @click="triggerBackendError"
            >
              {{ serverState.pending ? 'Triggering backend event…' : 'Trigger Backend Error' }}
            </button>

            <div class="space-y-2 text-sm leading-6 text-[var(--ui-text-muted)]">
              <p>{{ serverState.result }}</p>
              <p v-if="serverState.lastEventId" class="break-all">
                Search Sentry for backend event ID:
                <span class="font-mono text-[var(--ui-text)]">{{ serverState.lastEventId }}</span>
              </p>
              <p v-if="serverState.lastMarker" class="break-all">
                Marker:
                <span class="font-mono text-[var(--ui-text)]">{{ serverState.lastMarker }}</span>
              </p>
            </div>

            <ul class="space-y-2 rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-bg)] p-4 text-xs leading-5 text-[var(--ui-text-muted)]">
              <li
                v-for="entry in serverState.logs"
                :key="entry.id"
                :class="{
                  'text-[var(--ui-text)]': entry.tone === 'neutral',
                  'text-emerald-600 dark:text-emerald-400': entry.tone === 'success',
                  'text-rose-600 dark:text-rose-400': entry.tone === 'error'
                }"
              >
                {{ entry.message }}
              </li>
            </ul>
          </div>
        </section>
      </div>
    </div>
  </main>
</template>
