<script setup lang="ts">
// Test page to verify Supabase module initialization
const supabase = useSupabaseClient();
const user = useSupabaseUser();

const moduleStatus = ref<'initializing' | 'ready' | 'error'>('initializing');
const errorMessage = ref<string>('');

onMounted(() => {
  try {
    // Check if client is available
    if (supabase) {
      moduleStatus.value = 'ready';
    } else {
      moduleStatus.value = 'error';
      errorMessage.value = 'Supabase client not available';
    }
  } catch (err) {
    moduleStatus.value = 'error';
    errorMessage.value = err instanceof Error ? err.message : 'Unknown error';
  }
});
</script>

<template>
  <div class="container mx-auto max-w-2xl px-4 py-12">
    <UCard>
      <template #header>
        <h1 class="text-xl font-semibold">Supabase Auth Test</h1>
      </template>

      <div class="space-y-4">
        <!-- Module Status -->
        <div>
          <h2 class="text-sm font-semibold text-muted mb-2">Module Status</h2>
          <UBadge
            v-if="moduleStatus === 'ready'"
            color="green"
            variant="subtle"
          >
            Ready
          </UBadge>
          <UBadge
            v-else-if="moduleStatus === 'error'"
            color="red"
            variant="subtle"
          >
            Error
          </UBadge>
          <UBadge
            v-else
            color="gray"
            variant="subtle"
          >
            Initializing
          </UBadge>
        </div>

        <!-- Error Message -->
        <div v-if="errorMessage" class="p-3 bg-red-50 dark:bg-red-900/20 rounded-md">
          <p class="text-sm text-red-800 dark:text-red-200">{{ errorMessage }}</p>
        </div>

        <!-- User Status -->
        <div>
          <h2 class="text-sm font-semibold text-muted mb-2">User Status</h2>
          <UBadge
            v-if="user"
            color="blue"
            variant="subtle"
          >
            Authenticated
          </UBadge>
          <UBadge
            v-else
            color="gray"
            variant="subtle"
          >
            Not Authenticated
          </UBadge>
        </div>

        <!-- User Info -->
        <div v-if="user" class="p-3 bg-blue-50 dark:bg-blue-900/20 rounded-md">
          <p class="text-sm text-blue-800 dark:text-blue-200">
            Email: {{ user.email }}
          </p>
        </div>

        <!-- Composables Available -->
        <div>
          <h2 class="text-sm font-semibold text-muted mb-2">Available Composables</h2>
          <ul class="text-sm space-y-1">
            <li>✓ useSupabaseClient()</li>
            <li>✓ useSupabaseUser()</li>
          </ul>
        </div>
      </div>
    </UCard>
  </div>
</template>
