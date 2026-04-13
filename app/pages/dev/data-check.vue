<script setup lang="ts">
import type { AppData } from '~~/lib/domain/appData';

interface SchemaTableResult {
  name: string;
  exists: boolean;
  columns: string[];
  missingColumns: string[];
  extraColumns: string[];
}

interface SchemaStatus {
  hasTables: boolean;
  matches: boolean;
  tables: SchemaTableResult[];
}

const schemaStatus = ref<SchemaStatus | null>(null);
const schemaError = ref<string | null>(null);
const schemaChecking = ref(false);
const schemaResetting = ref(false);

const dataPreview = ref<AppData | null>(null);
const dataError = ref<string | null>(null);
const dataLoading = ref(false);

const savingSample = ref(false);
const saveError = ref<string | null>(null);

const samplePayload: AppData = {
  version: 1,
  habits: [
    {
      id: 'h_sample',
      title: 'Sample Habit',
      startDate: '2024-01-01',
      description: 'Imported from rocky_tracker reference',
      completedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }
  ],
  days: [
    {
      date: '2024-01-02',
      text: 'First journal entry',
      journalEntry: 'Testing the drizzle-backed autosave layer.',
      color: 'green',
      statusSelections: {},
      tagIds: [],
      completedHabits: ['h_sample'],
      mediaCount: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }
  ]
};

async function checkSchema() {
  schemaError.value = null;
  schemaChecking.value = true;
  schemaStatus.value = null;
  try {
    schemaStatus.value = await $fetch<SchemaStatus>('/api/dev/schema-status');
  }
  catch (err: any) {
    schemaError.value = err?.message ?? 'Failed to check schema';
    schemaStatus.value = null;
  }
  finally {
    schemaChecking.value = false;
  }
}

async function resetSchema() {
  if (!confirm('This will drop all tables and erase existing data. Continue?')) {
    return;
  }
  schemaError.value = null;
  schemaResetting.value = true;
  try {
    await $fetch('/api/dev/schema-reset', { method: 'POST' });
    await checkSchema();
    dataPreview.value = null;
  }
  catch (err: any) {
    schemaError.value = err?.message ?? 'Failed to reset schema';
  }
  finally {
    schemaResetting.value = false;
  }
}

async function fetchData() {
  dataError.value = null;
  dataLoading.value = true;
  try {
    dataPreview.value = await $fetch<AppData>('/api/app-data', { query: { ts: Date.now(), all: '1' } });
  }
  catch (err: any) {
    dataError.value = err?.message ?? 'Failed to fetch app data';
    dataPreview.value = null;
  }
  finally {
    dataLoading.value = false;
  }
}

async function seedSample() {
  saveError.value = null;
  savingSample.value = true;
  try {
    await $fetch('/api/app-data', {
      method: 'PUT',
      body: samplePayload
    });
    await fetchData();
  }
  catch (err: any) {
    saveError.value = err?.message ?? 'Failed to seed sample payload';
  }
  finally {
    savingSample.value = false;
  }
}
</script>

<template>
  <main class="min-h-screen bg-muted px-6 py-10 space-y-6">
    <section class="max-w-4xl mx-auto space-y-6">
      <header class="space-y-2">
        <h1 class="text-2xl font-semibold">App Data Diagnostics</h1>
        <p class="text-muted text-sm">
          Run ad-hoc checks against the Drizzle schema and seed sample content.
        </p>
      </header>

      <div class="flex flex-wrap gap-3">
        <UButton :loading="schemaChecking" color="primary" variant="soft" @click="checkSchema">
          Check schema
        </UButton>
        <UButton :loading="schemaResetting" color="error" variant="soft" @click="resetSchema">
          Reset schema (drops data)
        </UButton>
        <UButton :loading="dataLoading" color="primary" variant="soft" @click="fetchData">
          Fetch app data
        </UButton>
        <UButton :loading="savingSample" color="primary" variant="soft" @click="seedSample">
          Seed sample payload
        </UButton>
      </div>

      <div>
        <UAlert v-if="schemaError" color="error" variant="soft" class="mb-3">
          {{ schemaError }}
        </UAlert>

        <div v-if="schemaChecking" class="mb-3">
          <UAlert color="primary" variant="soft">Checking schema…</UAlert>
        </div>

        <template v-if="schemaStatus">
          <div class="space-y-4">
            <UAlert :color="schemaStatus.matches ? 'success' : 'warning'" variant="soft">
              <div class="font-medium">
                Schema {{ schemaStatus.matches ? 'matches expected definition.' : 'differs from expected definition.' }}
              </div>
              <div class="text-sm text-muted">
                {{ schemaStatus.hasTables ? 'All expected tables found.' : 'Some tables are missing.' }}
              </div>
            </UAlert>

            <UCard v-for="table in schemaStatus.tables" :key="table.name">
              <template #header>
                <div class="flex items-center justify-between">
                  <h2 class="text-lg font-semibold">{{ table.name }}</h2>
                <span class="text-sm" :class="table.exists ? 'text-green-600' : 'text-red-600'">
                    {{ table.exists ? 'exists' : 'missing' }}
                  </span>
                </div>
              </template>
              <div class="space-y-2 text-sm text-muted">
                <div>
                  <span class="font-medium text-default">Columns:</span>
                  <span> {{ table.columns.join(', ') || '—' }}</span>
                </div>
                <div v-if="table.missingColumns.length">
                <span class="text-red-600 font-medium">Missing:</span>
                  <span> {{ table.missingColumns.join(', ') }}</span>
                </div>
                <div v-if="table.extraColumns.length">
                <span class="text-amber-500 font-medium">Unexpected:</span>
                  <span> {{ table.extraColumns.join(', ') }}</span>
                </div>
                <div v-if="!table.missingColumns.length && !table.extraColumns.length" class="text-green-600">
                  Matches expected columns
                </div>
              </div>
            </UCard>
          </div>
        </template>
        <p v-else class="text-sm text-default">
          Run “Check schema” to inspect the current D1 layout.
        </p>
      </div>

      <div class="space-y-3">
        <UAlert v-if="saveError" color="error" variant="soft">{{ saveError }}</UAlert>
        <UAlert v-if="dataError" color="error" variant="soft">{{ dataError }}</UAlert>

        <UCard v-if="dataPreview">
          <template #header>
            <h2 class="text-lg font-semibold">Current App Data Snapshot</h2>
          </template>
          <div class="grid gap-4 sm:grid-cols-2 text-sm text-muted">
            <div>
              <div class="font-medium text-default">Days ({{ dataPreview.days.length }})</div>
              <pre class="mt-2 text-xs bg-elevated/50 rounded p-3 overflow-x-auto">{{ dataPreview.days.slice(0, 3) }}</pre>
            </div>
            <div>
              <div class="font-medium text-default">Habits ({{ dataPreview.habits.length }})</div>
              <pre class="mt-2 text-xs bg-elevated/50 rounded p-3 overflow-x-auto">{{ dataPreview.habits.slice(0, 3) }}</pre>
            </div>
          </div>
        </UCard>

        <p v-else class="text-sm text-default">
          Fetch data or seed the sample payload to preview stored records.
        </p>
      </div>
    </section>
  </main>
</template>
