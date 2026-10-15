<!--
  Internal drafting notes (T0040, not shown to visitors). Pending counsel review before production:
  - Registered company name spelling and CIN; website identity/address disclosure obligations (owner: no postal address published).
  - Terms-only 18+ eligibility (no age gate) versus audience and Gemini restrictions.
  - Refund terms below are the owner-delegated decision of 2026-10-15; confirm consumer-law withdrawal rules for international digital services and the five-business-day refund target before publishing it.
  - Liability cap wording, indemnity scope, governing law/forum enforceability against consumers outside India.
  Anchors #subscriptions, #refunds and #cancellation are link targets; keep them.
-->
<script setup lang="ts">
import { WEB_PRICES } from '~~/lib/domain/webBilling'
import { SUPPORT_EMAIL } from '~/utils/legalDocuments'

definePageMeta({ layout: 'landing', ssr: true })
useSeoMeta({ title: 'Terms of Service · All My Days', description: 'The agreement for using All My Days, including subscriptions, refunds and your content.' })
const mailto = `mailto:${SUPPORT_EMAIL}`
const usd = (minor: number) => `US$${(minor / 100).toFixed(2)}`
// Locale-free grouping keeps SSR and hydration identical (list prices are under ₹1 lakh).
const inr = (minor: number) => `₹${String(Math.round(minor / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`
const prices = {
  usdMonthly: usd(WEB_PRICES.USD.monthly),
  usdAnnual: usd(WEB_PRICES.USD.annual),
  inrMonthly: inr(WEB_PRICES.INR.monthly),
  inrAnnual: inr(WEB_PRICES.INR.annual)
}
</script>

<template>
  <LegalDocument current="terms" title="Terms of Service" effective="15 October 2026" version="1.0">
    <section id="agreement">
      <h2>About these terms</h2>
      <p>These terms are an agreement between you and Syschip Technologie Private Limited, Karnataka, India ("we", "us"), which operates All My Days on the web, Android and iOS. By creating an account or using All My Days, you agree to these terms. Our <NuxtLink to="/privacy">Privacy Policy</NuxtLink> explains how we handle your information.</p>
      <p>Nothing in these terms limits rights you have under consumer or other laws that cannot be excluded by contract. Where a clause would do so, it applies only to the extent applicable law allows.</p>
    </section>

    <section id="eligibility">
      <h2>Who can use All My Days</h2>
      <p>You must be at least 18 years old to use All My Days. You are responsible for keeping your sign-in details secure and for activity in your account. Tell us promptly at <a :href="mailto">{{ SUPPORT_EMAIL }}</a> if you suspect unauthorised use.</p>
    </section>

    <section id="service">
      <h2>The service</h2>
      <p>All My Days lets you keep a journal, track habits, build a timeline of your life (My Story), add photos and videos, receive reminders and, if you choose, use Life Setup to create suggested memories with AI. A free plan is available; Pro adds higher limits. Current features and limits are shown on the <NuxtLink to="/pricing">pricing page</NuxtLink> and in the app.</p>
      <p>All My Days is a personal archive. It is not medical, mental-health, legal or financial advice. Reminders may be delayed or missed because of device, network or provider issues, so do not rely on them for anything safety-critical. AI suggestions can be inaccurate; review them before you save them.</p>
    </section>

    <section id="content">
      <h2>Your content</h2>
      <p>You own what you add to All My Days, including journal entries, habits, memories and media. You give us a limited, worldwide, non-exclusive licence to host, store, copy, process, transmit and display your content only as needed to provide, secure, back up and operate the service for you, including sending it to the providers that help us run it as described in the Privacy Policy. This licence ends when your content is deleted, except for copies we must keep briefly in backups or by law. We do not use your content for advertising, sell it, or use it to train AI models.</p>
      <p>You are responsible for your content and for having the right to upload it. Your archive may mention other people; please respect their privacy if you choose to share or export it.</p>
    </section>

    <section id="acceptable-use">
      <h2>Acceptable use</h2>
      <p>Do not use All My Days to:</p>
      <ul>
        <li>break the law or infringe anyone's rights, including by storing content you have no right to store;</li>
        <li>upload malware, or probe, overload, disrupt or bypass the security or limits of the service;</li>
        <li>access another person's account or data without permission;</li>
        <li>scrape, resell or reverse engineer the service, except where the law allows; or</li>
        <li>misuse AI features, such as trying to make them produce unlawful or harmful content.</li>
      </ul>
    </section>

    <section id="subscriptions">
      <h2>Subscriptions and payment</h2>
      <p>Pro is a subscription that renews automatically until you cancel. On the web, Pro costs {{ prices.usdMonthly }} per month or {{ prices.usdAnnual }} per year, or in India {{ prices.inrMonthly }} per month or {{ prices.inrAnnual }} per year including GST, charged through our payment provider. In the iOS and Android apps, subscriptions are sold by the App Store or Google Play at the price they show, under their terms. The price, billing period and renewal date are shown before you pay.</p>
      <p>Your payment method is charged at the start of each billing period. If a renewal payment fails, Pro may end once any grace period offered by the payment provider runs out. If we change prices, we will give you notice before the new price applies to your next renewal, and you can cancel before then.</p>
    </section>

    <section id="cancellation">
      <h2>Cancellation</h2>
      <p>You can cancel at any time. Cancel a web subscription in Settings → Plan and usage; cancel an App Store or Google Play subscription in your store account settings. Cancelling stops future renewals, and Pro stays active until the end of the period you have already paid for. Your saved content stays yours on the free plan; free limits apply only to adding more.</p>
    </section>

    <section id="refunds">
      <h2>Refunds</h2>
      <ul>
        <li><strong>First web purchase:</strong> if you are not happy with your first Pro purchase on the web, monthly or annual, ask us within 14 days of the charge for a full refund.</li>
        <li><strong>Annual web renewals:</strong> if an annual renewal on the web was not wanted, ask within 7 days of the renewal charge for a full refund.</li>
        <li><strong>Other web charges:</strong> we do not offer voluntary refunds for monthly renewals or for partly used billing periods.</li>
        <li><strong>Account deletion:</strong> deleting your account ends Pro and does not trigger an automatic refund. If you are within a refund window above, ask before or when you delete.</li>
        <li><strong>App Store and Google Play:</strong> purchases made through Apple or Google are refunded and cancelled through that store under its policies; we cannot issue those refunds ourselves.</li>
      </ul>
      <p>To request a web refund, email <a :href="mailto">{{ SUPPORT_EMAIL }}</a> from your account email address. Approved refunds go back to the original payment method and end the Pro access they paid for; timing depends on your bank or card provider. We will also correct duplicate or incorrect charges. These commitments are in addition to any rights you have under applicable law, which are not affected.</p>
    </section>

    <section id="termination">
      <h2>Suspension and termination</h2>
      <p>You can stop using All My Days and delete your account at any time from Settings or <NuxtLink to="/privacy/choices">Privacy choices</NuxtLink>.</p>
      <p>We may suspend or close an account, or remove content, if it seriously or repeatedly breaks these terms, creates legal risk, or threatens the security of the service or other people. Where reasonable and lawful, we will tell you why and give you a chance to respond and to export your data first.</p>
    </section>

    <section id="changes-to-service">
      <h2>Changes to the service</h2>
      <p>We regularly improve All My Days, and we may change, add or remove features. We may also discontinue the service. Where practical, we will give you reasonable notice of a material change or discontinuation and an opportunity to export your data. If we discontinue a paid service before the end of a period you have paid for, we will refund the unused part of that period where applicable law requires it.</p>
    </section>

    <section id="disclaimer">
      <h2>No warranties</h2>
      <p>Except where applicable law does not allow it, All My Days is provided "as is" and "as available", without warranties of any kind, express or implied, including fitness for a particular purpose and uninterrupted or error-free operation. We work to keep your data safe and backed up, but you should keep your own exports of anything you cannot afford to lose.</p>
    </section>

    <section id="liability">
      <h2>Limitation of liability</h2>
      <p>Except where applicable law does not allow it, we are not liable for indirect, incidental, special or consequential losses, or for loss of profits, revenue or goodwill. Our total liability for all claims relating to All My Days is limited to the greater of the amount you paid us for the service in the 12 months before the claim arose and US$50 (or the equivalent in your currency). Nothing in these terms limits liability for death or personal injury caused by negligence, fraud, or any other liability that cannot be limited by law.</p>
    </section>

    <section id="indemnity">
      <h2>Responsibility for misuse</h2>
      <p>Except where applicable law does not allow it, you agree to cover reasonable losses and costs we incur from claims by others arising from your breach of these terms or unlawful use of the service. This does not apply to the extent a loss is caused by us.</p>
    </section>

    <section id="changes">
      <h2>Changes to these terms</h2>
      <p>We may update these terms. We will show the new effective date above and, for material changes, tell you in the app or by email before they take effect. If you do not agree, you can stop using All My Days and delete your account; continuing to use it after the effective date means you accept the updated terms.</p>
    </section>

    <section id="law">
      <h2>Governing law and disputes</h2>
      <p>These terms are governed by the laws of India. Courts in Bengaluru, Karnataka, have jurisdiction over disputes about them, except where applicable law gives you the right to bring a claim in, or have the law of, the place where you live. Please contact us first so we can try to resolve any problem informally.</p>
    </section>

    <section id="general">
      <h2>General</h2>
      <p>If any part of these terms is found unenforceable, the rest stays in effect. These terms, together with the Privacy Policy and any terms shown at purchase, are the entire agreement between you and us about All My Days. If we do not enforce a term straight away, we can still enforce it later. You may not transfer these terms without our consent; we may transfer them as part of a reorganisation or sale of the service, without reducing your rights.</p>
    </section>

    <section id="contact">
      <h2>Contact</h2>
      <p>Questions about these terms, refunds or your account: <a :href="mailto">{{ SUPPORT_EMAIL }}</a>.</p>
    </section>
  </LegalDocument>
</template>
