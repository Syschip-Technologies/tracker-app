<script setup lang="ts">
// Template: minimal login page using @nuxtjs/supabase + Nuxt UI
// Copy to: ./app/pages/login.vue

definePageMeta({ layout: false })
defineOptions({ name: 'AuthLoginPage' })

const supabase = useSupabaseClient()
const router = useRouter()

const mode = ref<'login' | 'signup'>('login')
const email = ref('')
const password = ref('')
const loading = ref(false)
const error = ref<string | null>(null)

const submit = async () => {
  error.value = null
  loading.value = true
  try {
    if (mode.value === 'signup') {
      const { error: signUpError } = await supabase.auth.signUp({
        email: email.value,
        password: password.value,
        options: { emailRedirectTo: `${window.location.origin}/confirm` },
      })
      if (signUpError) throw signUpError
    } else {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.value,
        password: password.value,
      })
      if (signInError) throw signInError
      await router.push('/app')
    }
  } catch (e: any) {
    error.value = e?.message || 'Auth error'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="min-h-screen flex items-center justify-center p-6 bg-default">
    <UCard class="w-full max-w-sm">
      <template #header>
        <div class="flex gap-1 p-1 rounded-lg bg-muted/30">
          <button
            class="flex-1 px-4 py-2 text-sm font-medium rounded-md"
            :class="mode === 'login' ? 'bg-primary text-inverted' : 'text-muted hover:text-default'"
            @click="mode = 'login'"
          >
            Log in
          </button>
          <button
            class="flex-1 px-4 py-2 text-sm font-medium rounded-md"
            :class="mode === 'signup' ? 'bg-primary text-inverted' : 'text-muted hover:text-default'"
            @click="mode = 'signup'"
          >
            Sign up
          </button>
        </div>
      </template>

      <UAlert v-if="error" color="error" variant="subtle" :title="error" class="mb-4" />

      <div class="space-y-3">
        <UInput v-model="email" type="email" placeholder="Email" />
        <UInput v-model="password" type="password" placeholder="Password" />
        <UButton color="primary" class="w-full justify-center" :loading="loading" @click="submit">
          {{ mode === 'signup' ? 'Create account' : 'Log in' }}
        </UButton>
      </div>
    </UCard>
  </div>
</template>
