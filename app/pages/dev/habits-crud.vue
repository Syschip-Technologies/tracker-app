<script setup lang="ts">
const supabaseUser = useSupabaseUser();
const runningStep = ref<string | null>(null);
const logs = ref<Array<{ step: string; status: 'pending' | 'ok' | 'error'; detail?: string }>>([]);
const lastPayload = ref<Record<string, unknown> | null>(null);
const createdHabitId = ref<string | null>(null);
const errorMessage = ref<string | null>(null);
const schemaStatus = ref<{ matches: boolean; tables: Array<{ name: string; missingColumns: string[]; exists: boolean }> } | null>(null);
const schemaLoading = ref(false);
const schemaResetting = ref(false);

const appendLog = (step: string, status: 'pending' | 'ok' | 'error', detail?: string) => {
  logs.value.push({ step, status, detail });
};

const clearLogs = () => {
  logs.value = [];
  lastPayload.value = null;
  errorMessage.value = null;
};

// Diagnostics page: route-typed $fetch inference over every API route exceeds
// TypeScript's depth limit (and dominated typecheck time), so calls stay untyped.
const devFetch = $fetch as unknown as (url: string, options?: Record<string, unknown>) => Promise<any>;

const todayKey = () => new Date().toISOString().slice(0, 10);

const ensureSchemaStatus = async () => {
  try {
    schemaLoading.value = true;
    schemaStatus.value = await devFetch('/api/dev/schema-status');
  } catch (error) {
    console.error('[dev habits] schema status failed', error);
    schemaStatus.value = null;
  } finally {
    schemaLoading.value = false;
  }
};

const resetSchema = async () => {
  try {
    schemaResetting.value = true;
    await devFetch('/api/dev/schema-reset', { method: 'POST' });
    await ensureSchemaStatus();
  } catch (error: any) {
    errorMessage.value = error?.data ?? error?.message ?? 'Schema reset failed';
  } finally {
    schemaResetting.value = false;
  }
};

const runStep = async <T,>(label: string, fn: () => Promise<T>) => {
  if (runningStep.value) {
    errorMessage.value = `Currently running ${runningStep.value}. Please wait.`;
    return null;
  }
  if (!supabaseUser.value) {
    errorMessage.value = 'Sign in first (Supabase session required).';
    return null;
  }
  if (schemaStatus.value && !schemaStatus.value.matches) {
    errorMessage.value = 'Schema mismatch detected. Reset schema before running tests.';
    return null;
  }
  runningStep.value = label;
  appendLog(label, 'pending');
  try {
    const result = await fn();
    appendLog(label, 'ok');
    lastPayload.value = result as Record<string, unknown>;
    return result;
  } catch (error: any) {
    const detail = error?.data ?? error?.message ?? String(error);
    appendLog(label, 'error', typeof detail === 'string' ? detail : JSON.stringify(detail));
    errorMessage.value = typeof detail === 'string' ? detail : JSON.stringify(detail, null, 2);
    console.error(`[dev habits] ${label} failed`, error);
    return null;
  } finally {
    runningStep.value = null;
  }
};

const createHabit = async () => {
  clearLogs();
  const payload = {
    title: `Dev Habit ${new Date().toLocaleTimeString()}`,
    startDate: todayKey(),
    missedEntryMode: 'neutral',
    config: {
      trackingMode: 'boolean',
      direction: 'at-least',
      boolean: { count: 1, interval: 1, unit: 'day' },
      applyScope: 'future'
    }
  } as const;
  const habit = await runStep('Create Habit', () => devFetch('/api/habits', { method: 'POST', body: payload }));
  createdHabitId.value = (habit as any)?.id ?? null;
};

const readHabit = async () => {
  clearLogs();
  await runStep('List Habits', () => devFetch('/api/habits'));
  if (createdHabitId.value) {
    await runStep('Get Habit', () => devFetch(`/api/habits/${createdHabitId.value}`));
  }
};

const updateHabit = async () => {
  if (!createdHabitId.value) {
    errorMessage.value = 'Create a habit first to run update.';
    return;
  }
  clearLogs();
  await runStep('Update Habit Title', () => devFetch(`/api/habits/${createdHabitId.value}`, {
    method: 'PUT',
    body: { title: `Updated at ${new Date().toLocaleTimeString()}` }
  }));
  await runStep('Add Config Version', () => devFetch(`/api/habits/${createdHabitId.value}/configs`, {
    method: 'POST',
    body: {
      trackingMode: 'measured',
      direction: 'at-least',
      measured: {
        category: 'time',
        unit: 'min',
        timeFormat: 'minutes',
        goalValue: 30,
        cadenceInterval: 1,
        cadenceUnit: 'day'
      },
      applyScope: 'future'
    }
  }));
};

const deleteHabit = async () => {
  if (!createdHabitId.value) {
    errorMessage.value = 'No habit id available. Create one first.';
    return;
  }
  clearLogs();
  await runStep('Delete Habit', () => devFetch(`/api/habits/${createdHabitId.value}`, { method: 'DELETE' }));
  createdHabitId.value = null;
};

onMounted(() => {
  ensureSchemaStatus();
});

const hasLogs = computed(() => logs.value.length > 0);
</script>

<template>
  <div class="p-4 space-y-4">
    <UCard>
      <template #header>
        <div class="flex items-center justify-between">
          <div>
            <p class="text-xs uppercase tracking-[0.2em] text-muted">Schema</p>
            <h2 class="text-base font-semibold">Database status</h2>
          </div>
          <div class="flex items-center gap-2">
            <UButton
              color="neutral"
              variant="ghost"
              :loading="schemaLoading"
              @click="ensureSchemaStatus"
            >Refresh</UButton>
            <UButton
              color="warning"
              variant="soft"
              :loading="schemaResetting"
              @click="resetSchema"
            >Reset schema</UButton>
          </div>
        </div>
      </template>
      <div class="space-y-2 text-sm">
        <div v-if="schemaLoading">Checking schema…</div>
        <div v-else-if="schemaStatus">
          <p :class="schemaStatus.matches ? 'text-green-600' : 'text-amber-600'">
            {{ schemaStatus.matches ? 'Schema matches expected definition.' : 'Schema mismatch detected. Reset before testing.' }}
          </p>
          <ul class="text-xs space-y-1">
            <li v-for="table in schemaStatus.tables" :key="table.name">
              <span class="font-medium">{{ table.name }}</span> —
              <span v-if="!table.exists" class="text-red-500">missing</span>
              <span v-else-if="table.missingColumns.length" class="text-amber-500">
                missing columns: {{ table.missingColumns.join(', ') }}
              </span>
              <span v-else class="text-green-600">ok</span>
            </li>
          </ul>
        </div>
        <div v-else class="text-red-500">Unable to load schema status.</div>
      </div>
    </UCard>

    <UCard>
      <template #header>
        <div class="flex items-center justify-between">
          <div>
            <p class="text-xs uppercase tracking-[0.2em] text-muted">Dev Utility</p>
            <h1 class="text-lg font-semibold">Habits CRUD Controls</h1>
          </div>
        </div>
      </template>

      <div class="space-y-3">
        <UAlert
          v-if="!supabaseUser"
          color="warning"
          variant="soft"
          title="Sign in required"
          description="Open the main app and sign in with Supabase auth before running the test."
        />
        <UAlert
          v-else
          color="primary"
          variant="soft"
          :title="`Signed in as ${supabaseUser.email ?? supabaseUser.id}`"
        />

        <UAlert
          v-if="errorMessage"
          color="error"
          variant="soft"
          :description="errorMessage"
        />

        <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <UButton
            color="primary"
            :loading="runningStep === 'Create Habit'"
            @click="createHabit"
          >Create Habit</UButton>
          <UButton
            color="neutral"
            :loading="runningStep === 'List Habits' || runningStep === 'Get Habit'"
            @click="readHabit"
          >Read Habits</UButton>
          <UButton
            color="info"
            :disabled="!createdHabitId"
            :loading="runningStep === 'Update Habit Title' || runningStep === 'Add Config Version'"
            @click="updateHabit"
          >Update Habit</UButton>
          <UButton
            color="error"
            :disabled="!createdHabitId"
            :loading="runningStep === 'Delete Habit'"
            @click="deleteHabit"
          >Delete Habit</UButton>
        </div>

        <div>
          <p class="text-sm font-medium mb-2">Step log</p>
          <ul class="space-y-1 text-sm">
            <li v-if="!hasLogs" class="text-muted">No steps run yet.</li>
            <li v-for="(log, index) in logs" :key="index" class="flex items-start gap-2">
              <span
                :class="[
                  'inline-flex h-2.5 w-2.5 rounded-full mt-1.5',
                  log.status === 'ok' ? 'bg-green-500' : log.status === 'error' ? 'bg-red-500' : 'bg-amber-400'
                ]"
              />
              <div>
                <span class="font-medium">{{ log.step }}</span>
                <span v-if="log.status === 'error' && log.detail" class="block text-xs text-red-500">{{ log.detail }}</span>
              </div>
            </li>
          </ul>
        </div>

        <div v-if="lastPayload" class="space-y-1">
          <p class="text-sm font-medium">Last response</p>
          <pre class="bg-neutral-900/80 text-green-100 text-xs rounded-md p-3 overflow-auto">
{{ JSON.stringify(lastPayload, null, 2) }}
          </pre>
        </div>
      </div>
    </UCard>
  </div>
</template>
