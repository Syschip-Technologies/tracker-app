export function useAutoImportProbe() {
  const startedAt = new Date().toISOString()
  return {
    message: 'Auto imports are working',
    startedAt
  }
}

