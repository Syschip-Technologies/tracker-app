const defaultRuntimeConfig = {
  hubRemoteDev: {},
  public: {
    appEnv: 'test',
    webOrigin: 'http://app.example.test',
    analytics: { enabled: false },
    posthog: {}
  }
};

let runtimeConfig: any = defaultRuntimeConfig;

export function setRuntimeConfigForTesting(value: any) {
  runtimeConfig = value ?? defaultRuntimeConfig;
}

export function useRuntimeConfig() {
  return runtimeConfig;
}
