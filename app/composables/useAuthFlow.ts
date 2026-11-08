/**
 * Unified composable for authentication flow management
 * Handles URL error parsing, link state, toasts, and navigation
 */

import { useToast } from '@nuxt/ui/composables/useToast';
import { useRoute } from '#imports';

export type LinkState = 'valid' | 'expired' | 'processing' | 'error' | 'unknown';

export interface AuthFlowError {
  message: string;
  type: 'link' | 'form' | 'general';
}

export function useAuthFlow() {
  const route = useRoute();
  const toast = useToast();
  const { serviceUnavailable } = useAuthBootstrap();

  // State management
  const linkState = ref<LinkState>('unknown');
  const authError = ref<AuthFlowError | null>(null);

  /**
   * Parse URL hash parameters
   * Handles format: #error=access_denied&error_code=otp_expired&error_description=...
   */
  const parseHashParams = (hash: string): URLSearchParams => {
    if (!hash) return new URLSearchParams();
    return new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  };

  /**
   * Parse errors from URL (both hash and query params)
   * Returns error message if found, null otherwise
   */
  const parseUrlError = (context: 'login' | 'verification' | 'password-reset' = 'login'): string | null => {
    let errorMessage: string | null = null;

    // Check hash params first
    if (route.hash) {
      const hashParams = parseHashParams(route.hash);
      const errorParam = hashParams.get('error');
      const errorCode = hashParams.get('error_code');
      const errorDescription = hashParams.get('error_description');

      if (errorParam || errorDescription) {
        if (errorDescription) {
          errorMessage = decodeURIComponent(errorDescription.replace(/\+/g, ' '));
        } else if (errorParam === 'access_denied' && errorCode === 'otp_expired') {
          // Context-specific error messages
          switch (context) {
            case 'verification':
              errorMessage = 'Email link is invalid or has expired';
              break;
            case 'password-reset':
              errorMessage = 'Password reset link is invalid or has expired';
              break;
            default:
              errorMessage = 'Link is invalid or has expired';
          }
        } else {
          errorMessage = context === 'password-reset'
            ? 'Password reset failed'
            : context === 'verification'
              ? 'Verification failed'
              : 'Authentication failed';
        }
      }
    }

    // Check query params as fallback
    if (!errorMessage && (route.query.error || route.query.error_description)) {
      if (route.query.error_description) {
        errorMessage = decodeURIComponent(route.query.error_description as string);
      } else if (route.query.error === 'access_denied') {
        errorMessage = 'Access denied';
      } else {
        errorMessage = context === 'password-reset'
          ? 'Password reset failed'
          : context === 'verification'
            ? 'Verification failed'
            : 'Authentication failed';
      }
    }

    return errorMessage;
  };

  /**
   * Check URL for auth errors and set state accordingly
   */
  const checkUrlErrors = (context: 'login' | 'verification' | 'password-reset' = 'login') => {
    const errorMessage = parseUrlError(context);

    if (errorMessage) {
      setError(errorMessage, 'link');
      linkState.value = 'expired';
    }
  };

  const authServiceUnavailableMessage = 'Authentication service is temporarily unreachable. Check your connection or VPN and try again.';

  const isAbortAuthError = (error: unknown) => {
    const message = String((error as any)?.message || error || '');
    const name = String((error as any)?.name || '');
    return /abort|AbortError/i.test(name) || /signal.*aborted|aborted/i.test(message);
  };

  const isNetworkAuthError = (error: unknown) => {
    const message = String((error as any)?.message || error || '');
    return /fetch failed|network|timed out|etimedout|econn|failed to fetch/i.test(message);
  };

  const normalizeAuthError = (error: unknown, fallback: string) => {
    if (isAbortAuthError(error)) {
      return fallback;
    }

    if (isNetworkAuthError(error)) {
      serviceUnavailable.value = true;
      return authServiceUnavailableMessage;
    }

    const message = error instanceof Error ? error.message : String(error || '');
    return message || fallback;
  };

  /**
   * Check if we have a valid recovery token in URL
   */
  const hasRecoveryToken = computed(() => {
    if (!import.meta.client) return false;

    const hashParams = parseHashParams(route.hash);
    return route.query.type === 'recovery' || hashParams.get('type') === 'recovery';
  });

  /**
   * Check if form can be submitted (for password reset flow)
   */
  const canSubmit = computed(() => {
    return hasRecoveryToken.value || linkState.value === 'valid';
  });

  /**
   * Set error state
   */
  const setError = (message: string, type: AuthFlowError['type'] = 'general') => {
    authError.value = { message, type };

    if (type === 'link') {
      linkState.value = 'expired';
    } else {
      linkState.value = 'error';
    }
  };

  /**
   * Clear error state
   */
  const clearError = () => {
    authError.value = null;
    if (linkState.value === 'error' || linkState.value === 'expired') {
      linkState.value = 'unknown';
    }
  };

  /** Success toast, web only (useConfirmationToast). */
  const confirmToast = useConfirmationToast();
  const toastSuccess = (title: string, description?: string) => {
    confirmToast({ title, description, icon: 'i-lucide-check-circle' });
  };

  /**
   * Show error toast
   */
  const toastError = (title: string, description?: string) => {
    toast.add({
      title,
      description,
      color: 'error',
      icon: 'i-lucide-x-circle',
    });
  };

  /**
   * Show info toast
   */
  const toastInfo = (title: string, description?: string) => {
    toast.add({
      title,
      description,
      color: 'info',
      icon: 'i-lucide-info',
    });
  };

  /**
   * Navigate to login page
   */
  const redirectToLogin = (options?: { tab?: 'signin' | 'signup'; replace?: boolean }) => {
    const query = options?.tab === 'signup' ? { tab: 'signup' } : {};
    navigateTo({ path: '/login', query }, { replace: options?.replace ?? false });
  };

  /**
   * Navigate to home page
   */
  const redirectToHome = (delay: number = 0) => {
    if (delay > 0) {
      setTimeout(() => navigateTo('/'), delay);
    } else {
      navigateTo('/');
    }
  };

  /**
   * Clean URL by removing error parameters
   */
  const cleanUrl = (path: string = route.path) => {
    navigateTo(path, { replace: true });
  };

  return {
    // State
    linkState,
    authError,
    canSubmit,
    hasRecoveryToken,

    // Methods
    parseHashParams,
    parseUrlError,
    checkUrlErrors,
    normalizeAuthError,
    isNetworkAuthError,
    authServiceUnavailableMessage,
    setError,
    clearError,

    // Toast helpers
    toastSuccess,
    toastError,
    toastInfo,

    // Navigation
    redirectToLogin,
    redirectToHome,
    cleanUrl,
  };
}
