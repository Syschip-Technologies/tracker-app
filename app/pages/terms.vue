<script setup lang="ts">
definePageMeta({ layout: 'landing', ssr: true, colorMode: 'dark' })
usePublicPageSeo({
  path: '/terms',
  title: 'Terms of Service · All My Days',
  description: 'The terms for using All My Days: your content, the free trial and Pro, refunds and acceptable use.'
})

// Sections in reading order; ids are published anchors (the app links to #refunds, for example).
const s = {
  eligibility: { id: 'eligibility', title: 'Who can use All My Days' },
  yourContent: { id: 'your-content', title: 'Your content' },
  acceptableUse: { id: 'acceptable-use', title: 'Acceptable use' },
  aiFeatures: { id: 'ai-features', title: 'Life Setup and AI suggestions' },
  notAdvice: { id: 'not-advice', title: 'Not medical advice or a safety service' },
  plans: { id: 'plans', title: 'Free trial and Pro' },
  refunds: { id: 'refunds', title: 'Refunds' },
  withdrawal: { id: 'withdrawal', title: 'EU and UK consumers' },
  changes: { id: 'changes', title: 'Changes to All My Days and to these terms' },
  ending: { id: 'ending', title: 'Ending your account' },
  liability: { id: 'liability', title: 'Our responsibility to you' },
  law: { id: 'law', title: 'Law and disputes' },
  contact: { id: 'contact', title: 'Contact and complaints' }
}
const sections = Object.values(s)
</script>

<template>
  <LegalDocument title="Terms of" accent="Service." kicker="Your agreement" :sections="sections">
    <template #lede>
      The agreement for using All My Days on the web, Android and iOS.
    </template>

    <p>These terms are an agreement between you and {{ LEGAL_COMPANY.name }} ("we", "us"), which operates All My Days on the web, Android and iOS. By creating an account or using All My Days you agree to these terms. Our <NuxtLink to="/privacy">Privacy Policy</NuxtLink> explains how we handle your information.</p>
    <LegalSection v-bind="s.eligibility">
      <p>You must be at least 18 years old to create an account. You are responsible for keeping your sign-in details safe and for activity on your account. Tell us at {{ LEGAL_COMPANY.email }} if you think someone else has accessed it.</p>
    </LegalSection>

    <LegalSection v-bind="s.yourContent">
      <p>Your journal entries, habits, Story items, photos, videos and other content stay yours. You give us permission to store, process, back up and display your content only to provide, secure and operate All My Days for you, including sending it to the service providers listed on our <NuxtLink to="/privacy#service-providers">Service providers</NuxtLink> list for those purposes. We do not sell your content, use it for advertising, or use it to train AI models.</p>
      <p>Your journal may include information about other people. Please treat it with care, and only upload content you have the right to keep.</p>
      <p>You can export your content or delete your account at any time from the app; see <NuxtLink to="/privacy#your-choices">Your choices</NuxtLink>.</p>
    </LegalSection>

    <LegalSection v-bind="s.acceptableUse">
      <p>Do not use All My Days to break the law, store or share content that is illegal or infringes someone else's rights, attack or overload the service, get around plan limits or security measures, or access other people's accounts or data. We may suspend or close an account that does these things, and we will tell you why unless the law or safety prevents it.</p>
    </LegalSection>

    <LegalSection v-bind="s.aiFeatures">
      <p>Life Setup sends what you share to a third-party AI service only after you choose Create draft, and suggests memories and phases for you to review. Suggestions can be wrong or incomplete. Nothing is added to My Story until you select it and confirm. The <NuxtLink to="/privacy#life-setup">Privacy Policy</NuxtLink> explains what is sent and to whom.</p>
    </LegalSection>

    <LegalSection v-bind="s.notAdvice">
      <p>All My Days is a personal journal and habit tracker. It does not give medical, psychological or other professional advice. Reminders and notifications depend on your device, its settings and third-party delivery services, so do not rely on them for anything safety-critical, such as medication.</p>
    </LegalSection>

    <LegalSection v-bind="s.plans">
      <p>Every new account starts with a free 7-day trial of Pro, with up to 2 GB of media. You don't need to give payment details for the trial, and nothing is charged when it ends; we email you about a day before. Pro has unlimited habits, Story items and journal entries, and includes 20 GB of storage for photos and video.</p>
      <p>Pro is a subscription, billed monthly or yearly. The price, currency, renewal period and any tax are shown before you buy. It renews automatically at the end of each period until you cancel. You can buy Pro on the web, in the App Store or on Google Play, and you manage and cancel it where you bought it: on the web in Settings → Plan and usage, on iOS in your Apple ID subscription settings, and on Android in Google Play subscriptions. Cancelling stops the next renewal; you keep Pro until the end of the period you have paid for.</p>
      <p>Pro starts as soon as the payment is confirmed. The price shown includes taxes that apply to you, such as VAT in the UK and EU or GST in India. Web payments are processed by Razorpay (cards and UPI); App Store and Google Play purchases are processed by Apple and Google under their terms. If you think a charge is wrong, contact us first; you can also use your bank's or the store's dispute process.</p>
      <p>If your trial ends without a purchase, or Pro ends, your content stays. You can still view, search, export and delete everything, but you cannot add or change content until you buy Pro. For a yearly web subscription we email you 15 to 45 days before each renewal. If we change Pro's price, we tell you by email in advance, as the law where you live requires; the new price applies only from your next renewal after that notice, and you can cancel before then.</p>
    </LegalSection>

    <LegalSection v-bind="s.refunds">
      <p><strong>14-day refund on your first Pro purchase.</strong> For your first Pro purchase on the web or Google Play, ask within 14 calendar days and we refund the full purchase price. This voluntary offer does not cover renewal payments, and your statutory rights are unaffected. Email {{ LEGAL_COMPANY.email }}, ideally from your account's email address; the refund goes to your original payment method, and when it reaches you depends on your bank.</p>
      <p>Apple handles and decides App Store refund requests. Request a refund at <a href="https://reportaproblem.apple.com" target="_blank" rel="noopener">reportaproblem.apple.com</a>; we cannot guarantee Apple's decision.</p>
      <p>After that 14-day window, purchases and renewals are final and non-refundable, including for any unused part of a period, except where the law where you live requires otherwise. Deleting your account ends any remaining Pro time and does not refund it automatically; write to us if you think a refund is due. Deleting your account does not cancel an App Store or Google Play subscription; cancel it in the store first.</p>
    </LegalSection>

    <LegalSection v-bind="s.withdrawal">
      <p>If you are a consumer in the European Union or the United Kingdom, you can withdraw from a web subscription within 14 calendar days of buying it, without giving a reason, and receive a refund to your original payment method. The 14-day refund above is how we honour this; it also applies to any later new web subscription where the law requires. Tell us by email at {{ LEGAL_COMPANY.email }} or by post to the address below, in any clear statement or with this model form: "To {{ LEGAL_COMPANY.name }}, {{ LEGAL_COMPANY.address }}, {{ LEGAL_COMPANY.email }}: I withdraw from my contract for the All My Days Pro subscription, ordered on [date], account email [email], name [name], date [date]." After the 14 days, the purchase is final. Purchases through the App Store or Google Play follow Apple's and Google's processes.</p>
    </LegalSection>

    <LegalSection v-bind="s.changes">
      <p>We keep improving All My Days, and we may change, add or remove features at any time. Where a change materially affects what you pay for, we try to tell you in advance. Where the law where you live gives you more protection (for example as a consumer in the European Union or the United Kingdom), we make such changes only for a valid reason, tell you in advance, and let you end your subscription with any refund that law provides.</p>
      <p>We may also stop offering All My Days, in whole or in part, at any time, and we reserve the right to do so. If we close the service, we give you reasonable notice and time to export your content.</p>
      <p>We may update these terms. For a material change we let you know, for example by email or in the app, before it takes effect. If you do not agree, you can cancel Pro so it does not renew, and you can keep exporting your content.</p>
      <p>This version of the terms took effect on {{ LEGAL_EFFECTIVE.terms }}.</p>
    </LegalSection>

    <LegalSection v-bind="s.ending">
      <p>You can delete your account at any time. We may suspend or close an account for a serious or repeated breach of these terms or where the law requires it. Unless that would be unlawful or unsafe, we will tell you first and give you a chance to export your content.</p>
    </LegalSection>

    <LegalSection v-bind="s.liability">
      <p>All My Days is provided as it is and as available. We cannot promise it will always be available, free of errors or free of data loss. Keep your own copies of anything you cannot afford to lose; the export is there for that. As far as the law allows, we are not responsible for losses we could not reasonably foresee when you started using All My Days, and our total liability to you for all claims relating to All My Days is limited to the amount you paid us for Pro in the 12 months before the claim. None of this limits responsibility that cannot be limited by law, such as for death or personal injury caused by negligence or for fraud, or your statutory rights as a consumer.</p>
    </LegalSection>

    <LegalSection v-bind="s.law">
      <p>These terms are governed by the laws of India, and the courts at Bengaluru, Karnataka have jurisdiction. If you are a consumer living elsewhere, you also keep the protection of the mandatory laws of your country and may bring a claim in your local courts. Please contact us first; most problems are quickest to fix that way.</p>
    </LegalSection>

    <LegalSection v-bind="s.contact">
      <p>Email {{ LEGAL_COMPANY.email }} for help, questions or complaints. We acknowledge complaints within 48 hours and redress them within one month of receipt.</p>
      <p class="legal-fine">{{ LEGAL_COMPANY.name }}, CIN {{ LEGAL_COMPANY.cin }}, {{ LEGAL_COMPANY.address }}. Grievance officer: {{ LEGAL_COMPANY.grievanceOfficer }}, {{ LEGAL_COMPANY.email }}.</p>
    </LegalSection>
  </LegalDocument>
</template>
