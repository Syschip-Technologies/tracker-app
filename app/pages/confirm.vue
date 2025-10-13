<script setup lang="ts">
import { z } from 'zod';

definePageMeta({
  layout: false
});

const supabase = useSupabaseClient();
const user = useSupabaseUser();
const route = useRoute();
const toast = useToast();

// Determine verification mode
const isFromSignup = computed(() => route.query.source === 'signup');
const isFromLink = computed(() => !!(route.query.token_hash || route.query.code));

// State management
const isProcessing = ref(false);
const isVerified = ref(false);
const error = ref('');
const email = ref('');
const otpCode = ref('');
const loading = ref(false);

// Rate limiting for resend
const resendCount = ref(0);
const maxResendAttempts = 5;
const resendCooldown = ref(0);
const canResend = computed(() => resendCount.value < maxResendAttempts && resendCooldown.value === 0);

// Cooldown timer
let cooldownInterval: NodeJS.Timeout | null = null;

const startCooldown = (seconds: number) => {
  resendCooldown.value = seconds;

  if (cooldownInterval) clearInterval(cooldownInterval);

  cooldownInterval = setInterval(() => {
    resendCooldown.value--;
    if (resendCooldown.value <= 0) {
      if (cooldownInterval) clearInterval(cooldownInterval);
      cooldownInterval = null;
    }
  }, 1000);
};

// OTP validation schema
const otpSchema = z.string().regex(/^\d{6}$/, 'OTP must be 6 digits');

// Verify OTP code
const verifyOtp = async () => {
  const validation = otpSchema.safeParse(otpCode.value);
  if (!validation.success) {
    error.value = validation.error.issues[0]?.message || 'Invalid OTP format';
    return;
  }

  loading.value = true;
  error.value = '';

  try {
    const { data, error: verifyError } = await supabase.auth.verifyOtp({
      email: email.value,
      token: otpCode.value,
      type: 'email'
    });

    if (verifyError) throw verifyError;

    if (data.session) {
      isVerified.value = true;

      toast.add({
        title: 'Email verified',
        description: 'Your email has been successfully verified',
        color: 'success',
        icon: 'i-lucide-check-circle',
      });

      // Redirect after short delay
      setTimeout(() => {
        navigateTo('/');
      }, 1500);
    }
  } catch (err: any) {
    error.value = err.message || 'Failed to verify OTP';
  } finally {
    loading.value = false;
  }
};

// Resend verification email
const resendVerification = async () => {
  if (!canResend.value) return;

  loading.value = true;
  error.value = '';

  try {
    const { error: resendError } = await supabase.auth.resend({
      type: 'signup',
      email: email.value,
      options: {
        emailRedirectTo: `${window.location.origin}/confirm`,
      }
    });

    if (resendError) throw resendError;

    resendCount.value++;

    // Increase cooldown with each attempt: 30s, 60s, 90s, 120s, 150s
    const cooldownSeconds = Math.min(30 * resendCount.value, 150);
    startCooldown(cooldownSeconds);

    toast.add({
      title: 'Verification email sent',
      description: 'Check your email for the verification link and code',
      color: 'success',
      icon: 'i-lucide-mail',
    });
  } catch (err: any) {
    error.value = err.message || 'Failed to resend verification email';
  } finally {
    loading.value = false;
  }
};

// Handle link-based verification
const handleLinkVerification = async () => {
  isProcessing.value = true;

  try {
    // Handle token_hash verification (email verification links)
    if (route.query.token_hash) {
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        token_hash: route.query.token_hash as string,
        type: route.query.type as any
      });

      if (verifyError) throw verifyError;

      if (data.session) {
        isVerified.value = true;
        isProcessing.value = false;

        toast.add({
          title: 'Email verified',
          description: 'Your email has been successfully verified',
          color: 'success',
          icon: 'i-lucide-check-circle',
        });

        // Wait 3 seconds then redirect
        await new Promise(resolve => setTimeout(resolve, 3000));
        navigateTo('/');
      }
    }
    // Handle PKCE code exchange
    else if (route.query.code) {
      console.log('PKCE code detected, attempting to exchange code for session...');

      // First, wait briefly for Nuxt Supabase auto-exchange
      await new Promise(resolve => setTimeout(resolve, 1000));

      // Check if we now have an active session
      let { data: { session } } = await supabase.auth.getSession();

      // If no session yet, try manual exchange as fallback
      if (!session) {
        console.log('No session from auto-exchange, trying manual exchange...');

        try {
          const { data: exchangeData, error: exchangeError } = await supabase.auth.exchangeCodeForSession(
            window.location.search
          );

          if (exchangeError) {
            console.error('Manual exchange error:', exchangeError);
          } else if (exchangeData?.session) {
            console.log('Manual PKCE exchange successful!');
            session = exchangeData.session;
          }
        } catch (exchangeErr) {
          console.error('Manual exchange exception:', exchangeErr);
        }
      } else {
        console.log('PKCE auto-exchange successful!');
      }

      // Check final session status
      if (session) {
        isVerified.value = true;
        isProcessing.value = false;

        toast.add({
          title: 'Email verified',
          description: 'Your email has been successfully verified',
          color: 'success',
          icon: 'i-lucide-check-circle',
        });

        await new Promise(resolve => setTimeout(resolve, 2000));
        navigateTo('/');
      } else {
        // PKCE exchange failed - email might be confirmed but no session
        // User should sign in manually
        console.log('PKCE exchange failed - no session created');
        throw new Error('Email verification link has been used or expired. Please sign in with your password.');
      }
    }
  } catch (err: any) {
    error.value = err.message || 'Invalid or expired verification link';
    isProcessing.value = false;
  }
};

// Handle auth state changes
watch(user, async (newUser) => {
  if (newUser && !error.value && !isFromSignup.value) {
    // User authenticated via link - redirect
    const redirectTo = (route.query.redirectTo as string) || '/';
    navigateTo(redirectTo);
  }
}, { immediate: true });

// Initialize on mount
onMounted(async () => {
  // Get email from sessionStorage (set during signup)
  const storedEmail = sessionStorage.getItem('pendingVerificationEmail');
  if (storedEmail) {
    email.value = storedEmail;
  }

  // If coming from link, handle verification
  if (isFromLink.value) {
    await handleLinkVerification();
  }

  // If no email is available and from signup, redirect back to login
  if (isFromSignup.value && !email.value) {
    toast.add({
      title: 'Session expired',
      description: 'Please sign up again',
      color: 'error',
    });
    navigateTo('/login?tab=signup');
  }
});

// Cleanup
onUnmounted(() => {
  if (cooldownInterval) {
    clearInterval(cooldownInterval);
  }
  sessionStorage.removeItem('pendingVerificationEmail');
});
</script>

<template>
  <div class="min-h-screen bg-default text-default flex items-center justify-center p-4">
    <div class="w-full max-w-4xl">
      <!-- Link verification variant (simple spinner + status) -->
      <UCard v-if="isFromLink" class="w-full max-w-sm mx-auto">
        <template #header>
          <div class="flex items-center gap-3">
            <div v-if="isProcessing" class="animate-spin h-5 w-5 border-2 border-primary border-t-transparent rounded-full" />
            <UIcon
              v-else-if="error"
              name="i-lucide-x-circle"
              class="h-5 w-5 text-error"
            />
            <UIcon
              v-else-if="isVerified"
              name="i-lucide-check-circle"
              class="h-5 w-5 text-success"
            />
            <h1 class="text-xl font-semibold">
              {{
                error ? 'Verification Failed' :
                isVerified ? 'Verified!' :
                'Verifying...'
              }}
            </h1>
          </div>
        </template>

        <UAlert
          v-if="error"
          color="error"
          variant="subtle"
          :title="error"
          class="mb-4"
        />

        <p v-if="isProcessing" class="text-sm text-muted">
          Verifying your email. Please wait...
        </p>

        <p v-if="isVerified" class="text-sm text-muted">
          Email verified successfully! Redirecting in 3 seconds...
        </p>

        <!-- Action options for errors -->
        <div v-if="error" class="mt-4 space-y-3">
          <p class="text-sm text-muted">
            {{ error.includes('expired') || error.includes('used')
              ? 'Your email is already verified. Please sign in with your password.'
              : 'Need a new verification link?' }}
          </p>

          <!-- Show sign in button if link was already used -->
          <UButton
            v-if="error.includes('expired') || error.includes('used')"
            @click="navigateTo('/login')"
            block
            color="primary"
          >
            Go to Sign In
          </UButton>

          <!-- Show resend button for other errors if email is available -->
          <UButton
            v-else-if="email"
            :loading="loading"
            :disabled="!canResend || loading"
            @click="resendVerification"
            block
          >
            {{
              resendCooldown > 0 ? `Wait ${resendCooldown}s` :
              resendCount >= maxResendAttempts ? 'Max attempts reached' :
              'Resend verification link'
            }}
          </UButton>
        </div>
      </UCard>

      <!-- Signup verification variant (dual verification: link + OTP) -->
      <UCard v-else-if="isFromSignup" class="w-full">
        <template #header>
          <div class="flex flex-col gap-2">
            <div class="flex items-center gap-3">
              <UIcon name="i-lucide-mail-check" class="h-6 w-6 text-primary" />
              <h1 class="text-2xl font-bold">Verify Your Email</h1>
            </div>
            <p class="text-sm text-muted">
              We've sent a verification email to <span class="font-medium text-default">{{ email }}</span>
            </p>
          </div>
        </template>

        <UAlert
          v-if="error"
          color="error"
          variant="subtle"
          :title="error"
          class="mb-6"
        />

        <!-- Resend button -->
        <div class="mb-6 flex items-center justify-between">
          <p class="text-sm text-muted">
            Didn't receive the email?
          </p>
          <UButton
            variant="outline"
            size="sm"
            :loading="loading"
            :disabled="!canResend || loading"
            @click="resendVerification"
          >
            {{
              resendCooldown > 0 ? `Resend (${resendCooldown}s)` :
              resendCount >= maxResendAttempts ? 'Max attempts' :
              'Resend email'
            }}
          </UButton>
        </div>

        <!-- Dual verification options -->
        <div class="grid md:grid-cols-2 gap-6 divide-y md:divide-y-0 md:divide-x divide-[var(--ui-border)]">
          <!-- Left: Click link instruction -->
          <div class="space-y-3 pb-6 md:pb-0 md:pr-6">
            <div class="flex items-center gap-2 mb-3">
              <UIcon name="i-lucide-link" class="h-5 w-5 text-primary" />
              <h3 class="font-semibold">Option 1: Click the Link</h3>
            </div>
            <p class="text-sm text-muted">
              Open your email and click the verification link to instantly verify your account.
            </p>
            <div class="p-3 bg-muted/30 rounded-lg">
              <p class="text-xs text-muted">
                💡 Tip: Check your spam folder if you don't see the email
              </p>
            </div>
          </div>

          <!-- Right: OTP entry -->
          <div class="space-y-3 pt-6 md:pt-0 md:pl-6">
            <div class="flex items-center gap-2 mb-3">
              <UIcon name="i-lucide-key-round" class="h-5 w-5 text-primary" />
              <h3 class="font-semibold">Option 2: Enter Code</h3>
            </div>
            <p class="text-sm text-muted mb-3">
              Enter the 6-digit verification code from your email:
            </p>
            <UInput
              v-model="otpCode"
              type="text"
              placeholder="000000"
              maxlength="6"
              :disabled="loading || isVerified"
              class="text-center text-2xl font-mono tracking-widest"
              @keyup.enter="verifyOtp"
            />
            <UButton
              :loading="loading"
              :disabled="otpCode.length !== 6 || loading || isVerified"
              @click="verifyOtp"
              block
            >
              Verify Code
            </UButton>
          </div>
        </div>

        <!-- Rate limit info -->
        <div v-if="resendCount > 0" class="mt-4 text-xs text-muted text-center">
          {{ resendCount }}/{{ maxResendAttempts }} resend attempts used
        </div>
      </UCard>

      <!-- Fallback for direct access without params -->
      <UCard v-else class="w-full max-w-sm mx-auto">
        <template #header>
          <h1 class="text-xl font-semibold">Email Verification</h1>
        </template>
        <p class="text-sm text-muted mb-4">
          This page is for email verification. Please sign up or check your email for a verification link.
        </p>
        <UButton @click="navigateTo('/login')" block>
          Go to Login
        </UButton>
      </UCard>
    </div>
  </div>
</template>
