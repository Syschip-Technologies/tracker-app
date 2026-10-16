// Native OAuth returns through the allmydays://auth/callback deep link. login.vue owns the code exchange;
// native-launch.vue forwards a callback that arrives while it is showing (e.g. a cold launch from the link).
export const NATIVE_AUTH_CALLBACK_SEEN_KEY = 'tracker.auth.native.callback.seen';

export const isNativeAuthCallbackUrl = (url: string) => {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'allmydays:' && parsed.host === 'auth' && parsed.pathname.replace(/\/+$/, '') === '/callback';
  } catch {
    return false;
  }
};

export const getNativeAuthParams = (url: string) => {
  const parsed = new URL(url);
  const params = new URLSearchParams(parsed.search);
  if (parsed.hash.startsWith('#')) {
    const hashParams = new URLSearchParams(parsed.hash.slice(1));
    hashParams.forEach((value, key) => {
      if (!params.has(key)) {
        params.set(key, value);
      }
    });
  }
  return params;
};

export const getNativeCallbackKey = (url: string) => {
  const params = getNativeAuthParams(url);
  return params.get('code') || params.get('access_token') || params.get('error') || url;
};

export const wasNativeCallbackHandled = (key: string) => {
  if (!import.meta.client) {
    return false;
  }

  try {
    return sessionStorage.getItem(NATIVE_AUTH_CALLBACK_SEEN_KEY) === key;
  } catch {
    return false;
  }
};
