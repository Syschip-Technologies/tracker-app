type ToastOptions = Parameters<ReturnType<typeof useToast>['add']>[0]

/** Success confirmations are web-only (owner, 2026-11-08): in the mobile shell the changed screen, a haptic or
 * MobileDownloadConfirmation is the feedback. Errors, warnings and information with no other visible outcome still
 * use `toast.add` on every platform. */
export function useConfirmationToast() {
  const toast = useToast()
  const { useMobileShell } = useMobileShellRuntime()
  return (options: ToastOptions) => {
    if (useMobileShell.value) return
    toast.add({ color: 'success', ...options })
  }
}
