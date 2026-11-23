<script setup lang="ts">
/* Invariants: the only UI for unsynced changes. Background sync is silent everywhere else; this
   appears only when sign-out could not sync pending changes first (useSignOut). */
const { signOut, signingOut, unsyncedConfirmOpen } = useSignOut()
</script>

<template>
  <MobileConfirmDialog
    v-model:open="unsyncedConfirmOpen"
    title="Some changes haven't synced yet"
    description="They're saved on this device and will sync after you sign in here again (a journal entry when you next open that day). Until then, your other devices won't have them."
    confirm-label="Sign out anyway"
    confirm-icon="i-lucide-log-out"
    confirm-color="error"
    :loading="signingOut"
    @confirm="signOut({ force: true })"
  />
</template>
