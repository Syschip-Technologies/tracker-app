<script setup lang="ts">
import * as Sentry from '@sentry/nuxt'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

definePageMeta({
  layout: false
})

type TransportLog = {
  id: string
  message: string
  tone: 'neutral' | 'success' | 'error'
}

type ClientTransportDebugEntry = {
  timestamp: string
  eventId: string
  stage: 'send' | 'response' | 'error'
  message: string
  statusCode?: number
}

const isSubmitting = ref(false)
const lastEventId = ref('')
const lastFlushResult = ref<null | boolean>(null)
const lastTriggeredAt = ref('')
const lastTransportResult = ref<string>('No transport confirmation yet.')
const transportLogs = ref<TransportLog[]>([])

const runtimeConfig = useRuntimeConfig()
const sentryDsn = runtimeConfig.public.sentry?.dsn || ''
const sentryEnvironment = runtimeConfig.public.appEnv || 'unknown'

const parsedDsn = (() => {
  if (!sentryDsn) {
    return { host: 'not configured', projectId: 'not configured', publicKey: 'not configured' }
  }

  try {
    const url = new URL(sentryDsn)
    return {
      host: url.host,
      projectId: url.pathname.replace(/^\//, '') || 'unknown',
      publicKey: url.username || 'unknown'
    }
  } catch {
    return { host: 'invalid dsn', projectId: 'invalid dsn', publicKey: 'invalid dsn' }
  }
})()

let removeAfterSendListener: null | (() => void) = null
let removeTransportWindowListener: null | (() => void) = null
const pendingTransportConfirmations = new Map<string, (result: string) => void>()
const transportDebugStoreKey = '__SENTRY_TRANSPORT_LOGS__'

const pushTransportLog = (message: string, tone: TransportLog['tone'] = 'neutral') => {
  transportLogs.value = [
    {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      message: `[${new Date().toISOString()}] ${message}`,
      tone
    },
    ...transportLogs.value
  ].slice(0, 12)
}

const lastStatus = computed(() => {
  if (!lastTriggeredAt.value) {
    return 'No test event submitted yet.'
  }

  const flushText = lastFlushResult.value === true
    ? 'client queue flushed'
    : lastFlushResult.value === false
      ? 'client queue did not flush in time'
      : 'flush status unavailable'

  return `Last event ${lastEventId.value || 'unknown'} at ${lastTriggeredAt.value} (${flushText}).`
})

onMounted(() => {
  pushTransportLog(
    `Client ready. env=${sentryEnvironment}, project=${parsedDsn.projectId}, host=${parsedDsn.host}, dsn=${sentryDsn ? 'present' : 'missing'}`,
    sentryDsn ? 'success' : 'error'
  )

  const client = Sentry.getClient()
  if (!client) {
    pushTransportLog('Sentry client is not initialized on this page', 'error')
    return
  }

  pushTransportLog('afterSendEvent listener attached', 'success')
  removeAfterSendListener = client.on('afterSendEvent', (event, sendResponse) => {
    if (event.tags?.smoke_test !== 'sentry-example-page') {
      return
    }

    const statusCode = sendResponse.statusCode ?? 'unknown'
    const responseTone = typeof statusCode === 'number' && statusCode >= 200 && statusCode < 300
      ? 'success'
      : 'error'

    pushTransportLog(
      `afterSendEvent eventId=${event.event_id || 'unknown'} status=${statusCode}`,
      responseTone
    )

    if (event.event_id) {
      pendingTransportConfirmations.get(event.event_id)?.(`Sentry transport responded with status ${statusCode}.`)
      pendingTransportConfirmations.delete(event.event_id)
    }
  })

  const handleTransportDebug = (rawEvent: Event) => {
    const detail = (rawEvent as CustomEvent<ClientTransportDebugEntry>).detail
    if (!detail) {
      return
    }

    const tone = detail.stage === 'error'
      ? 'error'
      : detail.stage === 'response' && typeof detail.statusCode === 'number' && detail.statusCode >= 200 && detail.statusCode < 300
        ? 'success'
        : 'neutral'

    pushTransportLog(detail.message, tone)

    if (detail.stage === 'response') {
      pendingTransportConfirmations.get(detail.eventId)?.(
        `Sentry transport responded with status ${detail.statusCode ?? 'unknown'}.`
      )
      pendingTransportConfirmations.delete(detail.eventId)
    }

    if (detail.stage === 'error') {
      pendingTransportConfirmations.get(detail.eventId)?.(`Sentry transport failed: ${detail.message}`)
      pendingTransportConfirmations.delete(detail.eventId)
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
  pendingTransportConfirmations.clear()
  removeAfterSendListener?.()
  removeTransportWindowListener?.()
})

const triggerError = async () => {
  isSubmitting.value = true
  transportLogs.value = []

  const triggeredAt = new Date()
  const marker = `${triggeredAt.toISOString()}-${crypto.randomUUID().slice(0, 8)}`
  const error = new Error(`Nuxt Button Error ${marker}`)
  console.error(error)
  pushTransportLog(`capture start marker=${marker}`, 'neutral')

  if (!sentryDsn) {
    lastEventId.value = ''
    lastFlushResult.value = false
    lastTriggeredAt.value = marker
    pushTransportLog('capture aborted because NUXT_PUBLIC_SENTRY_DSN is missing', 'error')
    isSubmitting.value = false
    return
  }

  const eventId = Sentry.withScope((scope) => {
    scope.setLevel('error')
    scope.setTag('smoke_test', 'sentry-example-page')
    scope.setTag('smoke_env', sentryEnvironment)
    scope.setTag('smoke_marker', marker)
    scope.setExtra('triggered_at', marker)
    scope.setExtra('path', window.location.pathname)
    scope.setFingerprint(['sentry-smoke-test', marker])
    return Sentry.captureException(error)
  })

  const transportConfirmationPromise = eventId
    ? new Promise<string>((resolve) => {
        pendingTransportConfirmations.set(eventId, resolve)
        window.setTimeout(() => {
          if (!pendingTransportConfirmations.has(eventId)) {
            return
          }

          pendingTransportConfirmations.delete(eventId)
          resolve('No Sentry transport confirmation arrived within 5 seconds.')
        }, 5000)
      })
    : Promise.resolve('No Sentry event ID was returned by the SDK.')

  const flushed = await Sentry.flush(2000)
  const transportResult = await transportConfirmationPromise

  lastEventId.value = eventId
  lastFlushResult.value = flushed
  lastTriggeredAt.value = marker
  lastTransportResult.value = transportResult
  pushTransportLog(`capture complete eventId=${eventId || 'unknown'}`, eventId ? 'success' : 'error')
  pushTransportLog(
    `flush result=${flushed ? 'delivered to transport queue' : 'timed out waiting for transport queue'} `,
    flushed ? 'success' : 'error'
  )
  pushTransportLog(
    `transport confirmation=${transportResult}`,
    transportResult.includes('status 2') ? 'success' : 'error'
  )
  isSubmitting.value = false
}
</script>

<template>
  <main class="min-h-screen bg-[var(--ui-bg)] text-[var(--ui-text)]">
    <div class="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-6 px-6 py-16">
      <div class="space-y-3">
        <p class="text-sm font-medium uppercase tracking-[0.22em] text-[var(--ui-primary)]">
          Sentry verification
        </p>
        <h1 class="text-3xl font-semibold tracking-tight">
          Trigger a test client error
        </h1>
        <p class="text-sm leading-6 text-[var(--ui-text-muted)]">
          Use this page to confirm the Nuxt Sentry integration is active. Clicking the button throws
          a client-side error that should appear in Sentry when a DSN is configured for the current
          environment.
        </p>
      </div>

      <div class="rounded-3xl border border-[var(--ui-border)] bg-[var(--ui-bg-elevated)] p-6 shadow-sm">
        <button
          id="errorBtn"
          class="inline-flex items-center justify-center rounded-2xl bg-[var(--ui-primary)] px-5 py-3 text-sm font-semibold text-[var(--ui-bg)] transition-opacity hover:opacity-90"
          :disabled="isSubmitting"
          @click="triggerError"
        >
          {{ isSubmitting ? 'Sending…' : 'Trigger Error' }}
        </button>

        <p
          id="lastEventStatus"
          class="mt-4 text-sm leading-6 text-[var(--ui-text-muted)]"
        >
          {{ lastStatus }}
        </p>

        <p
          v-if="lastEventId"
          id="lastEventId"
          class="mt-2 break-all font-mono text-xs text-[var(--ui-text-toned)]"
        >
          Search in Sentry for event ID: {{ lastEventId }}
        </p>

        <p
          id="lastTransportResult"
          class="mt-2 text-sm leading-6 text-[var(--ui-text-muted)]"
        >
          {{ lastTransportResult }}
        </p>

        <div class="mt-5 rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-bg)]/70 p-4">
          <p class="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ui-text-dimmed)]">
            Client transport diagnostics
          </p>
          <p class="mt-2 text-sm text-[var(--ui-text-muted)]">
            Local env uses <span class="font-mono">NUXT_PUBLIC_SENTRY_DSN</span>. Each click emits a unique
            error marker and logs the exact browser transport activity for Sentry.
          </p>
          <ul
            id="transportLogs"
            class="mt-4 space-y-2 font-mono text-xs leading-5 text-[var(--ui-text-toned)]"
          >
            <li
              v-for="log in transportLogs"
              :key="log.id"
              :class="{
                'text-[var(--ui-text-toned)]': log.tone === 'neutral',
                'text-emerald-700 dark:text-emerald-300': log.tone === 'success',
                'text-rose-700 dark:text-rose-300': log.tone === 'error'
              }"
            >
              {{ log.message }}
            </li>
          </ul>
        </div>
      </div>
    </div>
  </main>
</template>
