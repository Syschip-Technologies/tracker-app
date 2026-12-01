<script setup lang="ts">
/** Invariants: T0053 payment gateway test page (lib/domain/gatewayTest.ts). Login-free and unlisted
 * (noindex). One shared link serves every tester: it works only with the signed link token in the URL
 * fragment (#<token>), which is read once, removed from the address bar (kept in this tab's sessionStorage
 * so a refresh works) and sent only in POST bodies, so it never reaches request logs. Each tester
 * gives their name, email and number, picks a currency and whether to stay for one renewal, and pays a token monthly subscription through the same Razorpay
 * Checkout the app uses; the page states the most Razorpay can ever charge before Pay. One payment
 * per email. Every payment is refunded and every subscription cancelled afterwards. It grants nothing in the app. */
import type { GatewayTestConfirmed, GatewayTestOffer, GatewayTestStarted } from '~~/lib/domain/gatewayTest';
import { formatWebMoney, razorpayContact, WEB_CURRENCY_LABELS, type WebCurrencyCode } from '~~/lib/domain/webBilling';
import { loadPhoneTools, type PhoneTools } from '~/utils/phoneInput';
import PhoneNumberField from '~/components/billing/PhoneNumberField.vue';

definePageMeta({ layout: false });
useSeoMeta({
  title: 'Payment test · All My Days', robots: 'noindex, nofollow',
  // The card chat apps show for the shared link (og:url without the token; WhatsApp requires it).
  ogTitle: 'Help All My Days test payments', ogDescription: 'A small test payment, refunded in full.',
  ogUrl: `${useRequestURL().origin}/pay-test`
});

const legalLink = useLegalLink();
const token = ref('');
const offer = ref<GatewayTestOffer | null>(null);
const offerState = ref<'loading' | 'ready' | 'full' | 'inactive' | 'expired' | 'error'>('loading');
async function loadOffer() {
  offerState.value = 'loading';
  if (!token.value) { offerState.value = 'inactive'; return; }
  try {
    offer.value = await $fetch<GatewayTestOffer>('/api/gateway-test/offer', { method: 'POST', body: { token: token.value } });
    offerState.value = offer.value.full ? 'full' : 'ready';
  } catch (cause) {
    const status = (cause as { statusCode?: number })?.statusCode;
    offerState.value = status === 404 ? 'inactive' : status === 410 ? 'expired' : 'error';
  }
}
/** This tab's copy of the link token, so a refresh still works after the fragment is removed. */
const TOKEN_KEY = 'amd-pay-test-link';
onMounted(() => {
  const fromLink = window.location.hash.slice(1);
  let saved = false;
  try {
    if (fromLink) { sessionStorage.setItem(TOKEN_KEY, fromLink); saved = true; }
    token.value = fromLink || sessionStorage.getItem(TOKEN_KEY) || '';
  } catch { token.value = fromLink; }
  // Keep the invitation out of the address bar, history and anything copied from it, unless the tab
  // could not keep a copy: then the fragment is what lets a refresh work.
  if (saved) history.replaceState(history.state, '', window.location.pathname);
  void loadOffer();
});

const currency = ref<WebCurrencyCode | null>(null);
watch(offer, (value) => { if (value && !currency.value) currency.value = value.currencies[0] ?? null; });
const currencyItems = computed(() => (offer.value?.currencies ?? []).map(value => ({ label: WEB_CURRENCY_LABELS[value], value })));
const amount = computed(() => currency.value && offer.value?.prices[currency.value] !== undefined
  ? formatWebMoney(offer.value.prices[currency.value]!, currency.value) : '');

const name = ref('');
const email = ref('');
const phone = ref('');
const chosenCountry = ref<string | null>(null);
const renewal = ref(false);
const invite = ref(false);
const tools = shallowRef<PhoneTools | null>(null);
onMounted(() => { loadPhoneTools().then((loaded) => { tools.value = loaded; }).catch(() => undefined); });
/** With no detected country (local development, unknown IPs), the chosen currency's home country. */
const CURRENCY_COUNTRY: Partial<Record<WebCurrencyCode, string>> = { USD: 'US', GBP: 'GB', CAD: 'CA', AUD: 'AU' };
const phoneCountry = computed({
  get: () => currency.value === 'INR' ? 'IN'
    : chosenCountry.value ?? offer.value?.suggestedCountry ?? (currency.value && CURRENCY_COUNTRY[currency.value]) ?? 'US',
  set: (value: string) => {
    chosenCountry.value = value;
    // INR needs an Indian mobile, so a foreign number moves the price to that country's currency, or USD.
    if (currency.value !== 'INR' || value === 'IN') return;
    const offered = offer.value?.currencies ?? [];
    const home = (Object.keys(CURRENCY_COUNTRY) as WebCurrencyCode[]).find(code => CURRENCY_COUNTRY[code] === value);
    const next = home && offered.includes(home) ? home : offered.includes('USD') ? 'USD' : null;
    if (next) currency.value = next;
  }
});
/** Fixed to India only when INR is the sole currency on offer. */
const countryLocked = computed(() => currency.value === 'INR' && !(offer.value?.currencies ?? []).some(code => code !== 'INR'));
const contact = computed(() => {
  const parsed = tools.value?.parse(phone.value, phoneCountry.value);
  return parsed && currency.value ? razorpayContact(currency.value, parsed.e164) : null;
});
const nameValid = computed(() => name.value.trim().length > 0 && name.value.trim().length <= 40 && !/[<>]/.test(name.value));
const emailValid = computed(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim()));
const phoneError = computed(() => phone.value.trim() && tools.value && !contact.value
  ? currency.value === 'INR' ? 'Enter an Indian mobile number.' : 'Enter a valid mobile number.' : undefined);
const phoneField = useTemplateRef<{ settle: () => void }>('phoneField');
const inputUi = { base: 'text-base sm:text-sm' };
const fieldUi = { help: 'text-right text-dimmed', error: 'text-right' };
/** A field's error (message and red outline) shows once the tester has left it, never while they are typing in it. */
const editing = ref<string | null>(null);
const left = reactive(new Set<string>());
const shown = (field: string, error: string | undefined) => editing.value !== field && left.has(field) ? error : undefined;
const track = (field: string) => ({
  onFocusin: () => { editing.value = field; },
  onFocusout: () => { if (editing.value === field) editing.value = null; left.add(field); }
});

/** This browser's id for the test (gatewayTest.ts): only it can resume or replace the checkout it opened. */
function browserSession() {
  const fresh = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
  try {
    const stored = localStorage.getItem('amd-pay-test-session');
    if (stored && /^[a-f0-9]{32}$/.test(stored)) return stored;
    const created = fresh();
    localStorage.setItem('amd-pay-test-session', created);
    return created;
  } catch { return fresh(); }
}
let session = '';

const stage = ref<'form' | 'paying' | 'done'>('form');
/** After checkout: captured, still confirming at the bank, or our check could not confirm it. */
const result = ref<'paid' | 'pending' | 'unconfirmed'>('paid');
const renewalOffered = computed(() => Boolean(currency.value && offer.value?.renewalCurrencies.includes(currency.value)));
watch(renewalOffered, (offered) => { if (!offered) renewal.value = false; });
const message = ref<string | null>(null);
const busy = computed(() => stage.value === 'paying');

async function pay() {
  phoneField.value?.settle();
  if (!currency.value || !contact.value || !emailValid.value || !nameValid.value || busy.value) return;
  stage.value = 'paying';
  message.value = null;
  session ||= browserSession();
  try {
    const started = await $fetch<GatewayTestStarted>('/api/gateway-test/start', {
      method: 'POST',
      body: {
        token: token.value, session, currency: currency.value, name: name.value.trim(), email: email.value.trim(), phone: contact.value,
        renewal: renewal.value, invite: invite.value
      }
    });
    const { openRazorpaySubscriptionCheckout } = await import('~/utils/razorpayCheckout');
    const outcome = await openRazorpaySubscriptionCheckout({
      keyId: started.keyId, providerSubscriptionId: started.subscriptionId, prefill: started.prefill,
      description: 'Payment test (refunded)'
    });
    if (outcome.status !== 'paid') {
      stage.value = 'form';
      // After a failed UPI attempt, the UPI network briefly refuses a new mandate ("UPI mandate already
      // created") until the pending request lapses; retries on the same subscription succeed minutes later.
      message.value = 'Payment not completed. You can try again. If UPI says a mandate already exists, wait a few minutes or pay by card.';
      return;
    }
    const confirmed = await $fetch<GatewayTestConfirmed>('/api/gateway-test/confirm', {
      method: 'POST',
      body: { token: token.value, subscriptionId: started.subscriptionId, paymentId: outcome.paymentId, signature: outcome.signature }
    }).catch(() => null);
    if (confirmed?.status === 'failed') {
      stage.value = 'form';
      message.value = "The payment didn't go through. You can try again.";
      return;
    }
    result.value = confirmed ? confirmed.status : 'unconfirmed';
    stage.value = 'done';
  } catch (cause) {
    stage.value = 'form';
    message.value = (cause as { data?: { statusMessage?: string } })?.data?.statusMessage
      ?? (cause instanceof Error ? cause.message : 'The payment could not start. Try again.');
  }
}
</script>

<template>
  <main class="pay-test min-h-dvh bg-default px-4 py-10 text-default">
    <div class="mx-auto w-full max-w-md space-y-5">
      <div class="flex items-center justify-center gap-2">
        <img src="/icon-512.png" alt="" class="size-8 rounded-lg">
        <span class="font-display text-base font-semibold text-highlighted">All My Days</span>
      </div>

      <div v-if="offerState === 'loading'" class="space-y-3" role="status" aria-label="Loading">
        <USkeleton class="app-skeleton app-skeleton-card h-40 w-full rounded-card" />
      </div>

      <div v-else-if="offerState === 'full'" class="rounded-card border border-default/60 bg-elevated/70 p-5 text-center">
        <h1 class="font-display text-lg font-semibold text-highlighted">This test is full</h1>
        <p class="mt-1 text-sm text-muted">Enough people have already paid. Thank you for helping!</p>
      </div>

      <div v-else-if="offerState === 'inactive' || offerState === 'expired'" class="rounded-card border border-default/60 bg-elevated/70 p-5 text-center">
        <h1 class="font-display text-lg font-semibold text-highlighted">{{ offerState === 'expired' ? 'This link has expired' : "This link isn't active" }}</h1>
        <p class="mt-1 text-sm text-muted">{{ offerState === 'expired' ? 'Ask the person who sent it for a new one.' : 'Check that you opened the full link you were sent.' }}</p>
      </div>

      <div v-else-if="offerState === 'error'" class="space-y-3 rounded-card border border-default/60 bg-elevated/70 p-5 text-center">
        <p class="text-sm text-muted">The test could not load. Check your connection and try again.</p>
        <UButton variant="outline" @click="loadOffer">Try again</UButton>
      </div>

      <div v-else-if="stage === 'done'" class="space-y-4 rounded-card border border-default/60 bg-elevated/70 p-5 text-center">
        <div class="space-y-2">
          <UIcon name="i-lucide-check-circle-2" class="size-8 text-primary" aria-hidden="true" />
          <h1 class="font-display text-lg font-semibold text-highlighted">
            {{ result === 'paid' ? 'Payment received. Thank you!' : result === 'pending' ? 'Thank you! Your bank is confirming the payment.' : "We couldn't confirm this payment yet" }}
          </h1>
        </div>
        <p v-if="result === 'unconfirmed'" class="text-sm text-muted">
          Please don't pay again. Tell whoever sent you the link; they can check it.
        </p>
        <div class="space-y-1 text-sm text-muted">
          <p>We'll refund every charge and cancel the subscription after the test.</p>
          <p>Card refunds take 5–7 working days; UPI is faster.</p>
        </div>
        <p v-if="invite" class="text-sm text-muted">Your invite will arrive by email at launch.</p>
      </div>

      <form v-else class="space-y-4 rounded-card border border-default/60 bg-elevated/70 p-5" @submit.prevent="pay">
        <h1 class="text-center font-display text-2xl font-bold leading-tight text-highlighted">Help us test payments</h1>
        <p class="text-sm text-muted">
          Test a subscription payment with your card or UPI. We'll refund every payment and cancel the subscription when the test ends.
        </p>

        <UFormField v-if="currencyItems.length > 1" label="Pay in">
          <USelect :model-value="currency ?? undefined" :items="currencyItems" value-key="value" label-key="label" class="w-full" :ui="inputUi" :disabled="busy" @update:model-value="(value: unknown) => { if (offer?.currencies.includes(value as WebCurrencyCode)) currency = value as WebCurrencyCode; }" />
        </UFormField>
        <UFormField label="Your name" :ui="fieldUi" :error="shown('name', name.trim() && !nameValid ? 'Up to 40 characters.' : undefined)" v-bind="track('name')">
          <UInput v-model="name" autocomplete="name" maxlength="40" class="w-full" :ui="inputUi" :disabled="busy" />
        </UFormField>
        <UFormField label="Email" :ui="fieldUi" :error="shown('email', email.trim() && !emailValid ? 'Enter a valid email.' : undefined)" v-bind="track('email')">
          <UInput v-model="email" type="email" autocomplete="email" class="w-full" :ui="inputUi" :disabled="busy" />
        </UFormField>
        <UFormField
          label="Mobile number" :error="shown('phone', phoneError)" :ui="fieldUi"
          :help="shown('phone', phoneError) ? undefined : 'Your bank may send a code here.'" v-bind="track('phone')">
          <PhoneNumberField
            ref="phoneField"
            v-model="phone"
            v-model:country="phoneCountry"
            :tools="tools"
            :country-locked="countryLocked"
            :placeholder="tools?.example(phoneCountry) ?? ''"
            :input-ui="inputUi"
            :disabled="busy"
          />
        </UFormField>
        <hr class="border-t border-accented">
        <UCheckbox
          v-if="renewalOffered" v-model="renewal" :disabled="busy"
          label="I'll also test a renewal" :description="`This helps the developer test renewals. Razorpay charges ${amount} again in a week, refunded too.`" />
        <UCheckbox v-model="invite" :disabled="busy" label="Email me an invite to try All My Days, with 3 months of Pro free, when it launches.">
          <template #label>
            Email me an invite to try <NuxtLink to="https://preview.allmydays.co/" target="_blank" rel="noopener noreferrer" class="underline underline-offset-2 hover:text-highlighted" @click.stop>All My Days</NuxtLink>, with 3 months of Pro free, when it launches.
          </template>
        </UCheckbox>

        <p v-if="message" role="status" class="text-xs text-error">{{ message }}</p>
        <UButton type="submit" block size="lg" :loading="busy" :disabled="!contact || !emailValid || !nameValid || !currency">
          {{ renewal ? `Pay ${amount} today + ${amount} in a week` : `Pay ${amount} once` }}
        </UButton>
        <details class="text-sm text-muted">
          <summary class="cursor-pointer text-dimmed">How we use your information</summary>
          <p class="mt-2 text-xs">
            We share your name, email and phone number with Razorpay, our payment provider, to run the test and process your refund.
            If you choose to receive an invite, we'll also use your email to contact you when All My Days launches.
            <NuxtLink v-bind="legalLink('/privacy', { newTab: true })" class="underline underline-offset-2 hover:text-default">Privacy Policy</NuxtLink>
          </p>
        </details>
      </form>
    </div>
  </main>
</template>

<style scoped>
.pay-test {
  --font-sans: var(--font-sans-default);
  --font-display: var(--font-sans-default);
  font-family: var(--font-sans);
}
</style>
