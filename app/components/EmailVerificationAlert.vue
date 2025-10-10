<script setup lang="ts">
const { resendVerificationEmail, isEmailVerificationRequired } = useEmailVerificationToast()

// State for showing/hiding the alert
const showAlert = ref(true)
const isResending = ref(false)

// Handle dismiss
const dismissAlert = () => {
  showAlert.value = false
  // Store dismissal in localStorage
  localStorage.setItem('email-verification-alert-dismissed', 'true')
}

// Check if alert was previously dismissed
onMounted(() => {
  const wasDismissed = localStorage.getItem('email-verification-alert-dismissed')
  if (wasDismissed === 'true') {
    showAlert.value = false
  }
})

// Reset alert visibility when user changes (e.g., new login)
watch(isEmailVerificationRequired, (newValue, oldValue) => {
  if (newValue && !oldValue) {
    showAlert.value = true
    localStorage.removeItem('email-verification-alert-dismissed')
  }
  
  // Hide alert when email gets verified
  if (!newValue && oldValue) {
    showAlert.value = false
    localStorage.removeItem('email-verification-alert-dismissed')
  }
})

const shouldShowAlert = computed(() => {
  return isEmailVerificationRequired.value && showAlert.value
})

const handleResendEmail = async () => {
  isResending.value = true
  try {
    await resendVerificationEmail()
  } finally {
    isResending.value = false
  }
}
</script>

<template>
  <Transition
    enter-active-class="transition-all duration-300 ease-out"
    enter-from-class="transform translate-x-full opacity-0"
    enter-to-class="transform translate-x-0 opacity-100"
    leave-active-class="transition-all duration-200 ease-in"
    leave-from-class="transform translate-x-0 opacity-100"
    leave-to-class="transform translate-x-full opacity-0"
  >
        <div
      v-if="shouldShowAlert"
      class="fixed bottom-6 right-6 z-50"
    >
      <div style="background-color: var(--ui-warning-bg); border-color: var(--ui-warning-border);" class="text-amber-900 dark:text-amber-100 border rounded-lg shadow-lg px-4 py-3 flex items-center gap-3 whitespace-nowrap max-w-fit">
        <!-- Mail Icon -->
        <Icon name="i-lucide-mail" class="h-4 w-4 flex-shrink-0" style="color: var(--ui-warning);" />
        
        <!-- Message -->
        <span class="text-sm font-medium flex-shrink-0">Please verify your email</span>
        
        <!-- Resend Button -->
        <button
          @click="handleResendEmail"
          :disabled="isResending"
          style="background-color: var(--ui-warning); border-color: var(--ui-warning-border);"
          class="text-xs px-2 py-1 hover:opacity-90 text-amber-900 rounded border rounded-lg transition-all duration-150 flex-shrink-0 disabled:opacity-50"
        >
          <span v-if="!isResending">Resend Email</span>
          <Icon v-else name="i-lucide-loader-2" class="h-3 w-3 animate-spin" />
        </button>
        
        <!-- Close Button -->
        <button
          @click="dismissAlert"
          class="text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 transition-colors duration-150 flex-shrink-0 ml-1"
        >
          <Icon name="i-heroicons-x-mark-20-solid" class="h-4 w-4" />
        </button>
      </div>
    </div>
  </Transition>
</template>