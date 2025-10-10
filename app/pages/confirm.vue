<script setup lang="ts">
import { z } from 'zod';

definePageMeta({
  layout: false
});

const supabase = useSupabaseClient();
const user = useSupabaseUser();
const route = useRoute();
const toast = useToast();

const isProcessing = ref(true);
const error = ref('');
const showResendForm = ref(false);
const email = ref('');
const loading = ref(false);

// Check if we came from a legitimate auth flow
const hasAuthParams = computed(() => {
  return !!(route.query.code || route.query.access_token || route.query.refresh_token || route.query.token_hash);
});

// Extract email from URL fragments if available (common in email verification links)
const extractEmailFromUrl = () => {
  const urlParams = new URLSearchParams(window.location.hash.substring(1));
  const emailParam = urlParams.get('email') || route.query.email as string;
  if (emailParam) {
    email.value = emailParam;
  }
};

// Email validation schema
const emailSchema = z.string().email('Please enter a valid email address');

// Handle resend verification email
const handleResendEmail = async () => {
  const emailValidation = emailSchema.safeParse(email.value);
  if (!emailValidation.success) {
    error.value = emailValidation.error.issues[0]?.message || 'Please enter a valid email address';
    return;
  }

  loading.value = true;
  error.value = '';

  try {
    const { error: resendError } = await supabase.auth.resend({
      type: 'signup',
      email: email.value,
      options: {
        emailRedirectTo: `${window.location.origin}/confirm`,
      },
    });

    if (resendError) throw resendError;

    toast.add({
      title: 'Verification email sent',
      description: 'Check your email for the verification link',
      color: 'success',
      icon: 'i-lucide-check-circle',
    });

    // Redirect to home after successful resend
    setTimeout(() => {
      navigateTo('/');
    }, 2000);
  } catch (err: any) {
    error.value = err.message || 'Failed to resend verification email';
  } finally {
    loading.value = false;
  }
};

// Handle different error types and show appropriate UI
const handleAuthError = (authError: any) => {
  const errorMessage = authError?.message || 'Unknown error';
  
  // Check for common expired/invalid token errors
  if (
    errorMessage.includes('expired') ||
    errorMessage.includes('invalid') ||
    errorMessage.includes('token') ||
    errorMessage.includes('link')
  ) {
    error.value = 'This verification link has expired or is invalid.';
    showResendForm.value = true;
  } else {
    error.value = errorMessage;
    // Redirect to login after 5 seconds for other errors
    setTimeout(() => {
      navigateTo('/login');
    }, 5000);
  }
  
  isProcessing.value = false;
};

// Watch for user authentication success
watch(user, async (newUser) => {
  if (newUser && !error.value) {
    isProcessing.value = false;
    // Give a brief moment for the UI to show success
    await new Promise(resolve => setTimeout(resolve, 500));
    
    // Check for saved redirect path in query or default to home
    const redirectTo = (route.query.redirectTo as string) || '/';
    navigateTo(redirectTo);
  }
}, { immediate: true });

// Handle auth state changes and errors
onMounted(() => {
  // Extract email from URL if available
  extractEmailFromUrl();
  
  // Prevent direct URL access - redirect to login if no auth params
  if (!hasAuthParams.value) {
    navigateTo('/login');
    return;
  }

  const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_IN' && session) {
      isProcessing.value = false;
    } else if (event === 'TOKEN_REFRESHED') {
      isProcessing.value = false;
    } else if (event === 'USER_UPDATED') {
      isProcessing.value = false;
    }
  });

  // Check for immediate auth errors in the URL
  const urlParams = new URLSearchParams(window.location.hash.substring(1));
  const authError = urlParams.get('error') || urlParams.get('error_description');
  
  if (authError) {
    handleAuthError({ message: authError });
  } else {
    // Timeout after 10 seconds if no user and no error
    setTimeout(() => {
      if (!user.value && !error.value) {
        handleAuthError({ message: 'Authentication timeout. The verification link may have expired.' });
      }
    }, 10000);
  }

  // Cleanup listener on unmount
  onUnmounted(() => {
    authListener.subscription.unsubscribe();
  });
});
</script>

<template>
  <div class="min-h-screen bg-default text-default flex items-center justify-center p-4">
    <div class="w-full max-w-sm">
      <UCard class="w-full">
        <template #header>
          <div class="flex items-center gap-3">
            <div v-if="isProcessing && !error && !showResendForm" class="animate-spin h-5 w-5 border-2 border-primary border-t-transparent rounded-full" />
            <UIcon 
              v-else-if="error" 
              name="i-lucide-x-circle" 
              class="h-5 w-5 text-error" 
            />
            <UIcon 
              v-else-if="user" 
              name="i-lucide-check-circle" 
              class="h-5 w-5 text-success" 
            />
            <h1 class="text-xl font-semibold">
              {{ 
                showResendForm ? 'Resend Verification' :
                error ? 'Verification Failed' : 
                user ? 'Success!' : 
                'Confirming...' 
              }}
            </h1>
          </div>
        </template>

        <!-- Error Alert -->
        <UAlert
          v-if="error && !showResendForm"
          color="error"
          variant="subtle"
          :title="error"
          class="mb-4"
        />

        <!-- Processing State -->
        <p v-if="isProcessing && !error && !showResendForm" class="text-sm text-muted">
          Processing your email verification. Please wait...
        </p>

        <!-- Success State -->
        <p v-if="user && !error" class="text-sm text-muted">
          Email verified successfully! Redirecting...
        </p>

        <!-- Resend Form -->
        <div v-if="showResendForm" class="space-y-4">
          <UAlert
            color="warning"
            variant="subtle"
            :title="error"
            class="mb-4"
          />
          
          <p class="text-sm text-muted mb-4">
            Enter your email address to receive a new verification link:
          </p>
          
          <UInput
            v-model="email"
            type="email"
            placeholder="Enter your email"
            :disabled="loading"
            class="mb-4"
          />
          
          <div class="flex gap-2">
            <UButton
              :loading="loading"
              :disabled="!email || loading"
              @click="handleResendEmail"
              class="flex-1"
            >
              Resend verification email
            </UButton>
            
            <UButton
              variant="outline"
              :disabled="loading"
              @click="navigateTo('/')"
            >
              Skip
            </UButton>
          </div>
        </div>
      </UCard>
    </div>
  </div>
</template>
