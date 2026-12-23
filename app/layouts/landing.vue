<script setup lang="ts">
import { LANDING_MEDIA_AVAILABLE } from '~~/lib/marketing/site'
import { LEGAL_COMPANY } from '~/utils/legal'
import { LEGAL_DOCUMENTS } from '~/utils/legalDocuments'

// Public site shell (landing, pricing, legal): shared nav and compact footer. Pages set colorMode 'dark'.
const isNativeRuntime = computed(() => isCapacitorNativeRuntime())
const currentYear = useState<number>('landing.current-year', () => new Date().getFullYear())
const isScrolled = ref(false)
// The footer continues the page's alternating section grounds: a page whose last section is tone-b sets
// definePageMeta({ footerTone: 'a' }).
const route = useRoute()
const { signupLink } = usePublicFunnel()
const footerTone = computed(() => route.meta.footerTone === 'a' ? 'tone-a' : 'tone-b')
// Comparison and guide pages set definePageMeta({ nav: 'compare' }): the header keeps only the brand and the Compare
// menu, with no home-page links, sign-in or trial button (owner, 2026-12-03); their own pages carry the trial.
const compareNav = computed(() => route.meta.nav === 'compare')

// In page order, named for what each section shows (owner, 2026-11-11), then Compare beside Pricing (owner,
// 2026-11-29; LandingCompareMenu).
const navLinks = [
  ...(LANDING_MEDIA_AVAILABLE ? [{ label: 'Intro', to: '/#intro' }] : []),
  { label: 'One home', to: '/#home' },
  { label: 'How it works', to: '/#start' },
  { label: 'Privacy', to: '/#privacy' },
  { label: 'Pricing', to: '/pricing' }
]

const handleScroll = () => {
  isScrolled.value = window.scrollY > 12
}

onMounted(() => {
  handleScroll()
  window.addEventListener('scroll', handleScroll, { passive: true })
})

onBeforeUnmount(() => window.removeEventListener('scroll', handleScroll))
</script>

<template>
  <div class="marketing">
    <nav v-if="!isNativeRuntime" class="nav" :class="{ scrolled: isScrolled }" aria-label="Primary">
      <NuxtLink to="/" class="brand" aria-label="All My Days home">
        <Logo class="brand-mark" />
        <BrandWordmark class="brand-word" />
      </NuxtLink>
      <div class="nav-links" :class="{ 'compare-only': compareNav }">
        <template v-if="!compareNav">
          <NuxtLink v-for="link in navLinks" :key="link.to" :to="link.to" :class="{ 'nav-section': link.to.startsWith('/#') }">{{ link.label }}</NuxtLink>
        </template>
        <LandingCompareMenu :align="compareNav ? 'end' : 'center'" />
      </div>
      <div v-if="!compareNav" class="nav-actions">
        <NuxtLink to="/login" class="nav-signin">Sign in</NuxtLink>
        <NuxtLink :to="signupLink(publicPageForPath(route.path), 'nav')" class="btn-solid btn-small">Start free trial</NuxtLink>
      </div>
    </nav>

    <slot />

    <footer v-if="!isNativeRuntime" class="footer" :class="footerTone">
      <div class="wrap footer-inner">
        <NuxtLink to="/" class="brand" aria-label="All My Days home">
          <Logo class="brand-mark" />
          <BrandWordmark class="brand-word" />
        </NuxtLink>
        <nav class="footer-nav" aria-label="Footer">
          <NuxtLink to="/pricing">Pricing</NuxtLink>
          <NuxtLink to="/compare">Compare</NuxtLink>
          <NuxtLink v-for="doc in LEGAL_DOCUMENTS" :key="doc.id" :to="doc.to">{{ doc.label }}</NuxtLink>
          <SourceCodeLink />
          <SoftwareLicenses>
            <button type="button">Software licenses</button>
          </SoftwareLicenses>
          <a :href="`mailto:${LEGAL_COMPANY.email}`">Contact</a>
        </nav>
        <p class="footer-copy">© {{ currentYear }} All My Days · Private by default.</p>
      </div>
    </footer>
  </div>
</template>

<style scoped>
/* Invariants: the nav and footer of every public page; tokens and shared primitives live in main.css (.marketing). */
/* Brand */
.brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  color: var(--lp-t1);
}

.brand-mark {
  height: 30px;
}

.brand-word {
  height: 18px;
}

/* Navigation */
.nav {
  position: fixed;
  inset: 0 0 auto;
  z-index: 400;
  display: flex;
  height: 74px;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 0 calc(var(--lp-gutter) / 2);
  border-bottom: 1px solid transparent;
  transition: background 0.3s, border-color 0.3s;
}

.nav.scrolled {
  border-bottom-color: var(--lp-line);
  background: rgba(10, 10, 12, 0.78);
  /* Standard property only: the build adds -webkit-, and a hand-written pair loses the standard half when minified. */
  backdrop-filter: blur(18px) saturate(1.4);
}

.nav-links {
  display: flex;
  gap: 30px;
  font-family: var(--lp-display);
  font-size: 14px;
  color: var(--lp-t2);
}

.nav-links a:hover,
.nav-signin:hover,
.footer-nav a:hover,
.footer-nav button:hover {
  color: var(--lp-t1);
}

.nav-actions {
  display: flex;
  align-items: center;
  gap: 18px;
}

.nav-signin {
  color: var(--lp-t2);
  font-family: var(--lp-display);
  font-size: 14px;
}

/* Footer: one compact line, two when narrow. */
.footer {
  padding: 26px var(--lp-gutter);
  border-top: 1px solid var(--lp-line);
}

.footer-inner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 28px;
}

.footer .brand-mark {
  height: 22px;
}

.footer .brand-word {
  height: 13px;
}

.footer-nav {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 22px;
  margin-left: auto;
  color: var(--lp-t2);
  font-size: 14px;
}

.footer-copy {
  color: var(--lp-t3);
  font-size: 13px;
}

/* Tablets: the home page's section links give way so Pricing and Compare fit beside the brand and both actions
   (the full set needs about 900px). */
@media (max-width: 960px) {
  .nav-section {
    display: none;
  }
}

@media (max-width: 720px) {
  .nav-links:not(.compare-only) {
    display: none;
  }

  .footer-nav {
    margin-left: 0;
  }

  .footer-copy {
    width: 100%;
  }
}

/* Phones (owner, 2026-11-11): the full brand, one action (the trial; sign-in stays one tap away on its page), and
   twice the desktop's edge inset. */
@media (max-width: 520px) {
  .nav {
    height: 67px;
    padding: 0 var(--lp-gutter);
  }

  .nav-signin {
    display: none;
  }

  .nav .brand {
    gap: 8px;
  }

  .nav .brand-mark {
    height: 26px;
  }

  .nav .brand-word {
    height: 15px;
  }
}
</style>
