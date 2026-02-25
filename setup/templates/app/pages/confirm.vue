<script setup lang="ts">
// Template: confirm/callback page for Supabase OAuth + email links
// Copy to: ./app/pages/confirm.vue

definePageMeta({ layout: false })
defineOptions({ name: 'AuthConfirmPage' })

const user = useSupabaseUser()
const router = useRouter()

watch(
  user,
  async (u) => {
    if (u) {
      await router.replace('/app')
    }
  },
  { immediate: true }
)
</script>

<template>
  <div class="min-h-screen flex items-center justify-center p-6 bg-default">
    <UCard class="w-full max-w-sm text-center">
      <div class="py-6">
        <div class="text-sm text-muted">Signing you in…</div>
      </div>
    </UCard>
  </div>
</template>
