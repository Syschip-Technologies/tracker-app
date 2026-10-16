<script setup lang="ts">
// Use global color mode so theme toggles behave consistently
const colorMode = useColorMode()
const isDark = computed(() => colorMode.value === 'dark')
const toggleTheme = () => {
  colorMode.preference = isDark.value ? 'light' : 'dark'
}
const footerLinks = {
  product: [
    { label: 'App', to: '/app' },
    { label: 'Pricing', to: '/pricing' }
  ],
  legal: [
    { label: 'Privacy', to: '/privacy' },
    { label: 'Terms', to: '/terms' },
    { label: 'Privacy choices', to: '/privacy/choices' },
    { label: 'Service providers', to: '/subprocessors' }
  ]
}
</script>

<template>
  <div class="landing-layout min-h-screen bg-default text-default flex flex-col">
    <!-- Top Nav -->
    <header class="border-b border-default/60 bg-default/80 backdrop-blur sticky top-0 z-10">
      <UContainer class="py-3">
        <div class="grid grid-cols-3 items-center font-display w-full">
          <!-- Left: Logo -->
          <div class="flex items-center gap-2">
            <Logo class="h-7 w-7" />
            <span class="font-medium text-xl sm:text-2xl" style="font-family: var(--font-display)">Tracker</span>
          </div>
          <!-- Center: (removed App/Pricing nav) -->
          <div></div>
          <!-- Right: Auth -->
          <div class="flex items-center justify-end gap-2 text-base">
            <UButton to="/login" color="neutral" variant="ghost" size="md" class="font-display">Log in</UButton>
            <UButton to="/login?tab=signup" color="primary" size="md" class="font-display">Sign up</UButton>
            <UButton
              :aria-label="isDark ? 'Switch to light theme' : 'Switch to dark theme'"
              variant="ghost"
              color="neutral"
              size="sm"
              square
              @click="toggleTheme"
            >
              <UIcon :name="isDark ? 'i-lucide-moon' : 'i-lucide-sun'" class="h-4 w-4" />
            </UButton>
          </div>
        </div>
  </UContainer>
    </header>

    <!-- Page -->
    <main class="flex-1">
      <UContainer class="py-12 sm:py-16">
        <slot />
      </UContainer>
    </main>

    <!-- Footer -->
    <footer class="mt-8 border-t border-default/60 bg-default/60">
      <UContainer class="py-8 grid gap-6 sm:grid-cols-2">
        <div>
          <div class="flex items-center gap-2">
            <Logo class="h-5 w-5" />
            <span class="font-display font-semibold" style="font-family: var(--font-display)">Tracker</span>
          </div>
          <p class="text-sm text-muted mt-2">A fast, joyful daily tracker for moods, habits and notes.</p>
        </div>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <p class="text-xs font-semibold uppercase tracking-wide text-muted mb-2">Product</p>
            <div class="flex flex-col gap-1">
              <NuxtLink v-for="l in footerLinks.product" :key="l.to" :to="l.to" class="text-sm hover:underline">{{ l.label }}</NuxtLink>
            </div>
          </div>
          <div>
            <p class="text-xs font-semibold uppercase tracking-wide text-muted mb-2">Legal</p>
            <div class="flex flex-col gap-1">
              <NuxtLink v-for="l in footerLinks.legal" :key="l.to" :to="l.to" class="text-sm hover:underline">{{ l.label }}</NuxtLink>
            </div>
          </div>
        </div>
      </UContainer>
      <div class="text-center text-xs text-muted pb-6 px-4 space-y-1">
        <p>Questions or support: <a :href="`mailto:${LEGAL_COMPANY.email}`" class="hover:underline">{{ LEGAL_COMPANY.email }}</a></p>
        <p>© {{ new Date().getFullYear() }} All My Days · {{ LEGAL_COMPANY.name }} · CIN {{ LEGAL_COMPANY.cin }} · {{ LEGAL_COMPANY.address }} · Grievance officer: {{ LEGAL_COMPANY.grievanceOfficer }}</p>
      </div>
    </footer>
  </div>
  
</template>
