<script setup lang="ts">
definePageMeta({ layout: 'landing', ssr: true })
useSeoMeta({ title: 'Terms of Service · All My Days' })
</script>

<template>
  <section class="py-8 lg:py-12">
    <div class="mx-auto w-full max-w-screen-xl px-4 sm:px-6 lg:px-8">
      <div class="max-w-3xl">
      <h1 class="font-display text-2xl font-semibold tracking-tight mb-4">Terms of Service</h1>
      <UCard>
        <div class="space-y-4 text-sm leading-relaxed text-muted">
          <p>Effective {{ LEGAL_EFFECTIVE.terms }}. These terms are an agreement between you and {{ LEGAL_COMPANY.name }} ("we", "us"), which operates All My Days on the web, Android and iOS. By creating an account or using All My Days you agree to these terms. Our <NuxtLink to="/privacy" class="underline underline-offset-2">Privacy Policy</NuxtLink> explains how we handle your information.</p>

          <section id="eligibility" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Who can use All My Days</h2>
            <p>You must be at least 18 years old to create an account. You are responsible for keeping your sign-in details safe and for activity on your account. Tell us at {{ LEGAL_COMPANY.email }} if you think someone else has accessed it.</p>
          </section>

          <section id="your-content" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Your content</h2>
            <p>Your journal entries, habits, Story items, photos, videos and other content stay yours. You give us permission to store, process, back up and display your content only to provide, secure and operate All My Days for you, including sending it to the service providers listed on our <NuxtLink to="/subprocessors" class="underline underline-offset-2">Service providers</NuxtLink> page for those purposes. We do not sell your content, use it for advertising, or use it to train AI models.</p>
            <p>Your journal may include information about other people. Please treat it with care, and only upload content you have the right to keep.</p>
            <p>You can export your content or delete your account at any time from the app; see <NuxtLink to="/privacy/choices" class="underline underline-offset-2">Your privacy choices</NuxtLink>.</p>
          </section>

          <section id="acceptable-use" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Acceptable use</h2>
            <p>Do not use All My Days to break the law, store or share content that is illegal or infringes someone else's rights, attack or overload the service, get around plan limits or security measures, or access other people's accounts or data. We may suspend or close an account that does these things, and we will tell you why unless the law or safety prevents it.</p>
          </section>

          <section id="ai-features" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Life Setup and AI suggestions</h2>
            <p>Life Setup sends what you share to a third-party AI service only after you choose Create draft, and suggests memories and phases for you to review. Suggestions can be wrong or incomplete. Nothing is added to My Story until you select it and confirm. The <NuxtLink to="/privacy#life-setup" class="underline underline-offset-2">Privacy Policy</NuxtLink> explains what is sent and to whom.</p>
          </section>

          <section id="not-advice" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Not medical advice or a safety service</h2>
            <p>All My Days is a personal journal and habit tracker. It does not give medical, psychological or other professional advice. Reminders and notifications depend on your device, its settings and third-party delivery services, so do not rely on them for anything safety-critical, such as medication.</p>
          </section>

          <section id="plans" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Free trial and Pro</h2>
            <p>Every new account starts with a free 7-day trial of Pro, with up to 2 GB of media. You don't need to give payment details for the trial, and nothing is charged when it ends; we email you about a day before. Pro includes up to 200 active habits, 5,000 Story items and 20 GB of media.</p>
            <p>Pro is a subscription, billed monthly or yearly. The price, currency, renewal period and any tax are shown before you buy. It renews automatically at the end of each period until you cancel. You can buy Pro on the web, in the App Store or on Google Play, and you manage and cancel it where you bought it: on the web in Settings → Plan and usage, on iOS in your Apple ID subscription settings, and on Android in Google Play subscriptions. Cancelling stops the next renewal; you keep Pro until the end of the period you have paid for.</p>
            <p>Pro starts as soon as the payment is confirmed. The price shown includes taxes that apply to you, such as GST in India. Web payments are processed by Cashfree (cards and UPI); App Store and Google Play purchases are processed by Apple and Google under their terms. If you think a charge is wrong, contact us first; you can also use your bank's or the store's dispute process.</p>
            <p>If your trial ends without a purchase, or Pro ends, your content stays. You can still view, search, export and delete everything, but you cannot add or change content until you buy Pro. For a yearly web subscription we email you 15 to 45 days before each renewal. If we change Pro's price, we tell you by email in advance, as the law where you live requires; the new price applies only from your next renewal after that notice, and you can cancel before then.</p>
          </section>

          <section id="refunds" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Refunds</h2>
            <p><strong class="text-highlighted">14-day refund on your first Pro purchase.</strong> For your first Pro purchase on the web or Google Play, ask within 14 calendar days and we refund the full purchase price. This voluntary offer does not cover renewal payments, and your statutory rights are unaffected. Email {{ LEGAL_COMPANY.email }}, ideally from your account's email address; we start the refund to your original payment method within 5 business days, and when it reaches you depends on your bank.</p>
            <p>Apple handles and decides App Store refund requests. Request a refund at <a href="https://reportaproblem.apple.com" target="_blank" rel="noopener" class="underline underline-offset-2">reportaproblem.apple.com</a>; we cannot guarantee Apple's decision.</p>
            <p>Otherwise, payments for the current period are not refunded, but we always correct a duplicate or wrong charge, and you keep every remedy the law gives you if All My Days is faulty or not as described. Deleting your account ends any remaining Pro time and does not refund it automatically; write to us if you think a refund is due. Deleting your account does not cancel an App Store or Google Play subscription; cancel it in the store first.</p>
          </section>

          <section id="withdrawal" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Right of withdrawal (EU and UK consumers)</h2>
            <p>If you are a consumer in the European Union or the United Kingdom, you can withdraw from a web subscription contract within 14 calendar days after the contract is concluded, without giving a reason. Tell us by email at {{ LEGAL_COMPANY.email }} or by post to the address below, using any clear statement or the model form below; sending it before the deadline is enough. We refund all payments without undue delay and no later than 14 days after we are informed, using the original payment method unless you expressly agree otherwise, without any fee. Under our policy, having started to use Pro does not reduce this refund. Purchases through the App Store or Google Play follow Apple's and Google's withdrawal processes.</p>
            <p>Model withdrawal form: "To {{ LEGAL_COMPANY.name }}, {{ LEGAL_COMPANY.address }}, {{ LEGAL_COMPANY.email }}: I hereby give notice that I withdraw from my contract for the All My Days Pro subscription, ordered on [date], account email [email], name [name], date [date]."</p>
          </section>

          <section id="changes" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Changes to All My Days and to these terms</h2>
            <p>We keep improving All My Days. We change or remove features only for good reasons, such as security, legal requirements, provider changes or keeping the service working well. If a change materially reduces what you pay for during a paid period, we tell you in advance; you can then cancel and get a refund of the unused part of that period. If we close the service, we give you reasonable notice and time to export your content.</p>
            <p>We may update these terms for similar reasons. For a material change we tell you by email or in the app before it takes effect. If you do not agree, you can cancel Pro before the change applies and receive a refund of the unused part of your paid period, and you can keep exporting your content.</p>
          </section>

          <section id="ending" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Ending your account</h2>
            <p>You can delete your account at any time. We may suspend or close an account for a serious or repeated breach of these terms or where the law requires it. Unless that would be unlawful or unsafe, we will tell you first and give you a chance to export your content.</p>
          </section>

          <section id="liability" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Our responsibility to you</h2>
            <p>We provide All My Days with reasonable care and skill, but we cannot promise it will always be available or free of errors. Keep your own copies of anything you cannot afford to lose; the export is there for that. As far as the law allows, we are not responsible for losses we could not reasonably foresee when you started using All My Days. None of this limits responsibility that cannot be limited by law, such as for death or personal injury caused by negligence or for fraud, or your statutory rights as a consumer.</p>
          </section>

          <section id="law" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Law and disputes</h2>
            <p>These terms are governed by the laws of India, and the courts at Bengaluru, Karnataka have jurisdiction. If you are a consumer living elsewhere, you also keep the protection of the mandatory laws of your country and may bring a claim in your local courts. Please contact us first; most problems are quickest to fix that way.</p>
          </section>

          <section id="contact" class="scroll-mt-24 space-y-2">
            <h2 class="font-display text-lg font-semibold text-highlighted">Contact and complaints</h2>
            <p>Email {{ LEGAL_COMPANY.email }} for help, questions or complaints. We acknowledge complaints within 48 hours and redress them within one month of receipt.</p>
            <p class="text-xs">{{ LEGAL_COMPANY.name }}, CIN {{ LEGAL_COMPANY.cin }}, {{ LEGAL_COMPANY.address }}. Grievance officer: {{ LEGAL_COMPANY.grievanceOfficer }}, {{ LEGAL_COMPANY.email }}.</p>
          </section>
        </div>
      </UCard>
      </div>
    </div>
  </section>
</template>
