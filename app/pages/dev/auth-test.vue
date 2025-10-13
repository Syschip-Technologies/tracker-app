<template>
  <div class="container mx-auto max-w-4xl px-4 py-12">
    <UCard>
      <template #header>
        <div class="flex items-center justify-between">
          <h1 class="text-xl font-semibold">Authentication Test</h1>
          <UButton
            @click="refreshUserData"
            :loading="isRefreshing"
            variant="outline"
            size="sm"
            icon="i-heroicons-arrow-path"
          >
            Refresh
          </UButton>
        </div>
      </template>

      <div class="space-y-6">
        <!-- User Status -->
        <div v-if="currentUser" class="p-4 bg-blue-50 dark:bg-blue-900/20 rounded-md">
          <div class="grid grid-cols-2 gap-4 text-sm">
            <div><strong>Email:</strong> {{ currentUser.email }}</div>
            <div>
              <strong>Email Confirmed:</strong>
              <UBadge :color="emailConfirmed ? 'success' : 'warning'">
                {{ emailConfirmed ? 'Yes' : 'No' }}
              </UBadge>
            </div>
          </div>
        </div>

        <!-- Not Authenticated -->
        <div v-else class="p-4 bg-gray-50 dark:bg-gray-900/20 rounded-md">
          <p class="text-sm text-muted mb-2">
            <strong>Not authenticated.</strong> Please sign in to test authentication.
          </p>
          <UButton
            @click="$router.push('/login')"
            color="primary"
            size="sm"
          >
            Go to Login
          </UButton>
        </div>

        <!-- Debug Info -->
        <div class="mt-6 p-3 bg-yellow-50 dark:bg-yellow-900/20 rounded-md">
          <h3 class="text-sm font-semibold mb-2">User Details:</h3>
          <div class="text-xs space-y-1">
            <div><strong>Authenticated:</strong> {{ !!currentUser }}</div>
            <div v-if="currentUser"><strong>Email:</strong> {{ currentUser.email }}</div>
            <div v-if="currentUser"><strong>User ID:</strong> {{ currentUser.id }}</div>
            <div v-if="currentUser"><strong>Email confirmed at:</strong> {{ currentUser.email_confirmed_at || 'Not confirmed' }}</div>
            <div v-if="currentUser"><strong>Last sign in:</strong> {{ currentUser.last_sign_in_at }}</div>
            <div v-if="currentUser"><strong>Created at:</strong> {{ currentUser.created_at }}</div>
            <div v-if="currentUser"><strong>Provider:</strong> {{ currentUser.app_metadata?.provider || 'Unknown' }}</div>
            <div><strong>Session status:</strong> {{ sessionStatus }}</div>
            <div><strong>Last updated:</strong> {{ lastUpdated }}</div>
          </div>

          <!-- Raw Data Toggle -->
          <div v-if="currentUser" class="mt-4">
            <UButton
              @click="showRawData = !showRawData"
              size="xs"
              variant="outline"
            >
              {{ showRawData ? 'Hide' : 'Show' }} Raw User Data
            </UButton>

            <div v-if="showRawData" class="mt-2 p-2 bg-white dark:bg-gray-800 rounded border overflow-auto max-h-96">
              <pre class="text-xs">{{ JSON.stringify(currentUser, null, 2) }}</pre>
            </div>
          </div>
        </div>
      </div>
    </UCard>
  </div>
</template>

<script setup lang="ts">
const supabase = useSupabaseClient()

// Use reactive ref instead of composable to have full control
const currentUser = ref<any>(null)
const isRefreshing = ref(false)
const sessionStatus = ref('checking...')
const showRawData = ref(false)
const lastUpdated = ref<string>('')

// Update timestamp helper
const updateTimestamp = () => {
  lastUpdated.value = new Date().toLocaleTimeString()
}

// Check if email is confirmed (Supabase built-in field)
const emailConfirmed = computed(() => {
  return !!currentUser.value?.email_confirmed_at
})

// Fetch fresh user data from Supabase
const fetchUserData = async () => {
  try {
    const { data: { user }, error } = await supabase.auth.getUser()

    if (error) {
      console.error('Error fetching user:', error)
      currentUser.value = null
      sessionStatus.value = 'error'
      return
    }

    currentUser.value = user
    sessionStatus.value = user ? 'active' : 'none'
    updateTimestamp()

    console.log('User data fetched:', user?.email || 'No user')
  } catch (err) {
    console.error('Exception fetching user:', err)
    currentUser.value = null
    sessionStatus.value = 'error'
    updateTimestamp()
  }
}

// Refresh user data (for button)
const refreshUserData = async () => {
  if (isRefreshing.value) return

  isRefreshing.value = true
  sessionStatus.value = 'checking...'

  try {
    await fetchUserData()
  } catch (error) {
    console.error('Failed to refresh user data:', error)
  } finally {
    isRefreshing.value = false
  }
}

// Store auth listener subscription for cleanup
let authSubscription: any = null

// Listen to auth state changes
onMounted(() => {
  // Initial fetch
  fetchUserData()

  // Listen for auth changes
  const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
    console.log('Auth state changed:', event, session?.user?.email || 'No user')

    if (event === 'SIGNED_OUT') {
      currentUser.value = null
      sessionStatus.value = 'none'
      updateTimestamp()
    } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
      fetchUserData().catch((error) => {
        console.error('Failed to update user after auth event:', error)
      })
    } else if (event === 'INITIAL_SESSION') {
      currentUser.value = session?.user || null
      sessionStatus.value = session ? 'active' : 'none'
      updateTimestamp()
    }
  })

  // Store subscription for cleanup
  authSubscription = authListener.subscription
})

// Cleanup on unmount
onUnmounted(() => {
  if (authSubscription) {
    authSubscription.unsubscribe()
    authSubscription = null
    console.log('Auth listener unsubscribed')
  }
})
</script>
