# All My Days payments decision — full evaluation and rationale

The payment decision went through two distinct stages. First, we evaluated whether All My Days should use a **Merchant of Record (MoR)** such as Paddle/FastSpring/PayPro Global, where the provider handles payments, subscription billing and much of the global tax burden. We then moved toward an **Indian direct payment gateway**, because AMD is a relatively low-priced consumer subscription product and the economics of MoRs become expensive, especially on the monthly plan.

Within the Indian-gateway group, the decision initially converged on PayGlocal. That changed only after we obtained actual merchant-specific commercial terms from PayGlocal and Cashfree. PayGlocal's direct quote introduced a 2.75% FX settlement markup and a 0.3% fraud-screening fee; Cashfree confirmed no extra mandate/presentation fee for international subscriptions and a 2.99% Visa/Mastercard MDR. Cashfree therefore became the final choice, subject to using a **fixed-USD recurring-card flow rather than INR-anchored Pay Native/DCC**.

The final architecture is consequently:

**Web subscriptions → Cashfree → AMD backend bridge → RevenueCat External Purchases API**

while:

**iOS → App Store → RevenueCat**  
**Android → Google Play → RevenueCat**

RevenueCat is the unified entitlement layer. Cashfree is the web billing/payment engine. AMD owns a thin provider-neutral billing layer so Cashfree can eventually be replaced without rewriting the product.

---

## 1. What we were actually optimizing for

The mistake would have been to choose on MDR alone. The important criteria evolved into the following.

| Criterion | Why it matters to AMD |
|---|---|
| International recurring cards | Non-negotiable. AMD is a consumer SaaS aimed substantially outside India. |
| Fixed customer-facing USD pricing | `$5/month` should remain `$5/month`, not vary with INR/USD every renewal. |
| Total realized cost | MDR alone is misleading. We considered MDR, subscription surcharges, GST, FX spread, fixed transaction fees, payout/settlement costs and fraud fees. |
| Initial checkout conversion | Low-ticket consumer SaaS is sensitive to friction. Apple Pay matters; saved checkout can matter. |
| Renewal success | For SaaS, renewal authorization, card tokenization, card updater behaviour, retries and dunning can matter more than 20–50 bps of MDR. |
| International authorization quality | Indian-issued acquiring stacks can perform differently on US/EU cards. PayGlocal's specialization was a real consideration. |
| RevenueCat integration | We want one entitlement across web/iOS/Android without maintaining three independent access systems. |
| Operational simplicity | This is a founder-run product. Payments should not become an ongoing operations project. |
| Indian settlement/compliance | INR settlement, FIRA/eFIRS, export documentation and normal Indian-business onboarding matter. |
| Payment-provider portability | We do not want the whole product architecture welded to one gateway. |
| Domestic India flexibility | UPI AutoPay and domestic cards become useful if AMD develops a meaningful Indian paid user base. |
| Institutional reliability | Docs, support, scale, regulatory standing and operational track record matter. |
| Global tax burden | Direct gateways leave AMD as seller/merchant responsible for tax compliance; MoRs take much of that burden away. |
| Low-ticket economics | A `$0.50` fixed fee is trivial on $100 and very material on a $5 monthly subscription. |

This led to a useful hierarchy: **successful revenue and retention first, customer experience second, true all-in payment cost third, and raw headline MDR much lower down the list.**

---

# 2. The first strategic fork: Merchant of Record vs direct gateway

This was more important than any individual provider comparison.

A Merchant of Record becomes the legal seller to the customer. In return for a relatively high fee, it typically handles payment processing, tax calculation/remittance, invoicing, subscription administration, fraud and disputes. Paddle, for example, currently charges 5% + $0.50 under its standard pay-as-you-go pricing and acts as the MoR. [Paddle](https://www.paddle.com/pricing?utm_source=chatgpt.com)

A direct gateway such as Cashfree or PayGlocal is fundamentally different. AMD remains responsible for its own commercial/tax obligations while the processor handles payment acceptance and settlement.

The MoR model initially had a powerful advantage: **simplicity**. AMD could avoid much of the international VAT/sales-tax problem and spend little founder time on payments.

But AMD has unusually low pricing. At `$5/month`, Paddle's `$0.50` fixed component alone is **10% of revenue before the 5% percentage fee**. That is simply the wrong shape of pricing for a low-ticket monthly consumer subscription.

The eventual conclusion was therefore to accept some additional tax/accounting responsibility in exchange for substantially better payment economics and control.

That decision can be revisited when AMD is larger. At launch/early scale, direct processing wins.

---

# 3. Paddle

Paddle was initially one of the strongest options and arguably the cleanest operational solution.

Its strongest advantage was not merely being a MoR. It now has a **first-class RevenueCat integration**. RevenueCat can use Paddle as its web billing engine; products can be imported, purchases synchronized automatically, Paddle remains the subscription engine/MoR, and the same RevenueCat entitlements can unlock the mobile apps. [RevenueCat](https://www.revenuecat.com/docs/web/integrations/paddle?utm_source=chatgpt.com)

That is almost exactly the integration architecture we wanted without writing our own bridge.

Paddle also handles taxation, receipts, subscription management, fraud and chargebacks. From a founder-convenience perspective, this was excellent.

The problem was economics. Standard pricing is presently **5% + $0.50 per checkout transaction**. [Paddle](https://www.paddle.com/pricing?utm_source=chatgpt.com)

For a `$5` monthly subscription, that fixed fee is disproportionately painful. Even before considering the tax-inclusive/base-price mechanics, the transaction fee structure is far more expensive than a 2.99% Indian gateway.

So Paddle lost primarily because AMD is **too low-ticket** for its standard MoR economics.

Verdict: **Best integration/convenience option; rejected because the MoR premium is too expensive for AMD's pricing.**

---

# 4. FastSpring

FastSpring was another serious MoR candidate.

Its strengths were similar: mature global digital-commerce infrastructure, subscriptions, international tax handling, local payment support and relatively little compliance work for AMD.

The weakness was commercial transparency. FastSpring does not publish a simple universal percentage; it quotes merchants individually based on business characteristics and volume. [FastSpring](https://fastspring.com/pricing/?utm_source=chatgpt.com)

During our earlier evaluation, FX was particularly important. We identified FastSpring documentation/quote considerations around currency conversion and payout-currency mismatch that needed clarification. The theoretical MoR convenience could be undermined by several percentage points of effective FX cost depending on transaction and payout configuration.

It also did not give us Paddle's native RevenueCat integration. That means we would pay the MoR premium while still doing custom entitlement synchronization.

Verdict: **Potentially good if aggressively quoted, but insufficient economic/integration advantage over Paddle and later direct Indian gateways.**

---

# 5. PayPro Global

PayPro Global remained a respectable MoR alternative.

It has broad international-payment coverage, subscription management, card updating, retries/dunning, fraud protection, local payment methods and a customer portal. [PayPro Global](https://payproglobal.com/pricing/?utm_source=chatgpt.com)

Its pricing, however, is quote-based rather than transparently published.

It therefore had the same strategic problem as FastSpring: we would accept a MoR-level commercial margin while still requiring a custom RevenueCat synchronization layer.

There was no compelling evidence that it would produce enough extra conversion or operational benefit to justify that over a much cheaper Indian processor.

Verdict: **Capable, but no decisive AMD-specific advantage.**

---

# 6. Freemius

Freemius became more interesting because it explicitly targets software/SaaS and handles global tax as the MoR.

Its current pricing starts at **3.8% + $0.50 plus separate payment-gateway fees**. It includes subscriptions, VAT/sales-tax handling, fraud, disputes, failed-payment recovery and customer subscription management. [Freemius](https://freemius.com/pricing/?utm_source=chatgpt.com)

The crucial phrase is **plus gateway fees**.

The headline 3.8% is not the entire payment cost. And the `$0.50` component is again problematic for a `$5` monthly subscription.

Freemius also introduces its own subscription/entitlement ecosystem rather than naturally fitting our RevenueCat-centric mobile architecture.

It was therefore attractive as a software-focused MoR but not as the optimal AMD billing foundation.

Verdict: **Good SaaS MoR; low-ticket fixed fee + additional gateway fee + non-native RevenueCat architecture made it weaker.**

---

# 7. Polar

Polar was considered as a newer MoR option.

Its current Starter pricing is **5% + $0.50**; lower percentage rates require monthly plans. It can also impose a 1.5% international-card surcharge. [Polar](https://polar.sh/resources/pricing?utm_source=chatgpt.com)

That produces essentially the same low-ticket problem as Paddle, while Polar has less history and no corresponding RevenueCat-native advantage.

Verdict: **Interesting product, wrong economics/maturity combination for AMD.**

---

# 8. Kelviq

Kelviq emerged as another newer SaaS-focused MoR.

Its headline pricing currently starts around **3.5% + $0.40**, but the pricing page separately identifies **+1.5% for international cards and +0.7% for recurring subscriptions**. [Kelviq](https://www.kelviq.com/pricing/?utm_source=chatgpt.com)

For an international recurring AMD customer, the headline therefore understates the relevant effective rate.

Kelviq has some appealing characteristics—subscription billing, MoR tax handling, customer portal, usage billing and even migration support—but it remains a much newer platform. [Kelviq](https://www.kelviq.com/?utm_source=chatgpt.com)

Once international/recurring supplements and the fixed `$0.40` component are included, it did not offer a compelling enough advantage over Cashfree.

Verdict: **Technically interesting but comparatively young and not actually cheap for international recurring payments.**

---

# 9. Stripe / RevenueCat Billing

Stripe deserves separate treatment because RevenueCat itself can now run web billing using Stripe.

RevenueCat currently supports three normal web billing engines: **RevenueCat Billing, Stripe Billing and Paddle Billing**. RevenueCat Billing itself uses Stripe as the payment processor. [RevenueCat](https://www.revenuecat.com/docs/web/payment-integrations?utm_source=chatgpt.com)

For a US/European company, this could have been the obvious answer.

For an Indian founder/business, Stripe availability and cross-border commercial terms have historically been substantially less straightforward. We did not want AMD's launch billing architecture to depend on access that was less predictable than mainstream Indian acquiring.

Even if usable, ordinary Stripe/RevenueCat Billing would not automatically remove AMD's global tax obligations unless a separate MoR arrangement applied.

Verdict: **Excellent technology stack, but the Indian-business fit/access/compliance economics were inferior to Cashfree for our case.**

---

# 10. PayPal

PayPal was never a serious final candidate.

Its strengths are universal customer familiarity and global reach. Its disadvantages for an Indian SaaS were high effective international cost, weak FX economics relative to specialist providers, less attractive subscription/developer infrastructure and limited Indian domestic-payment integration.

Once we had competent Indian gateways supporting foreign cards, there was no business case for building AMD around PayPal.

Verdict: **Useful optional method someday, not the primary subscription processor.**

---

# 11. Playto

Playto initially looked unusually attractive.

We encountered claims around 2.5% cards, zero FX markup, direct INR settlement, automatic FIRA, native subscriptions, Apple Pay/Google Pay and Indian payment methods.

That warranted serious attention.

The problem was that its marketing/pricing information turned out to be inconsistent. Its current FAQ and pricing surface clarify that the **2.5% is a checkout platform base rate**, while standard cards add **1.5% + $0.50**, producing **4% + $0.50 before other applicable adjustments**. [Playto](https://playto.so/faq?utm_source=chatgpt.com)

For `$5/month`, the fixed `$0.50` again hurts badly.

It also has a smaller payments/developer ecosystem and no RevenueCat native integration.

So a provider that initially looked cheaper than Cashfree turned out not to be cheaper for the transaction type AMD actually needs.

Verdict: **Rejected after examining real card pricing rather than headline marketing.**

---

# 12. Paytm

Paytm had an attractive international-payment headline rate around the time of our comparison.

But its subscription product was oriented toward enterprise use, and we could not establish a clean, startup-accessible combination of **international recurring cards + predictable USD pricing + normal onboarding**.

That uncertainty alone was enough to eliminate it. Payment infrastructure is not somewhere we wanted to build on an undocumented assumption.

Our earlier final Indian-gateway comparison therefore kept Paytm outside the serious shortlist. 2026-10-04_19-03-43_ChatGPT_Wha…

Verdict: **Headline pricing interesting; product eligibility/international recurring support insufficiently clear.**

---

# 13. PayU

PayU was much more credible.

It publicly prices international transactions at **3% + GST**, giving a headline cash fee around **3.54%** before any FX impact. [PayU](https://payu.in/pricing/?utm_source=chatgpt.com)

It also supports international recurring cards.

The problems were currency mechanics and opacity.

During our investigation, PayU's international Standing Instruction documentation suggested flows in which the foreign card could be charged against an INR-denominated transaction. That may produce a cheap merchant-side rate, but then the foreign customer's card issuer performs the conversion.

That violates an important AMD requirement:

> `$5/month` should mean the customer is charged `$5/month`.

Our modelling therefore treated PayU as potentially around 5.5% once a reasonable FX allowance was included, though that was an estimate rather than a quoted merchant tariff. More importantly, we never found a clean enough fixed-USD recurring proposition to justify preferring it. 2026-10-04_19-03-43_ChatGPT_Wha…

Verdict: **Competitive MDR, but insufficiently clean USD/FX mechanics for a global consumer SaaS.**

---

# 14. CCAvenue

CCAvenue was viable and highly established.

Its advantage was breadth and longevity. It supports recurring billing and multi-currency processing.

But the fee structure was cumbersome. In our evaluation, multi-currency processing was around 3.5%, then the recurring stack added separate mandate, validation, notification and tokenization charges. Current pricing still explicitly identifies items such as ₹15 mandate creation/modification, ₹1 validation and token-related charges. [CCAvenue Helpdesk](https://helpdesk.ccavenue.com/web/genregistration.do?command=navigateSchemeForm\&utm_source=chatgpt.com)

Our model put it around **4.55% before any unclear FX-rate effect** under the then-assumed subscriber mix. 2026-10-04_19-03-43_ChatGPT_Wha…

It therefore offered neither the cheapest economics nor the best developer/checkout experience nor the best cross-border specialization.

Verdict: **Battle-tested, but no dimension on which it clearly beat Cashfree/PayGlocal.**

---

# 15. Razorpay

Razorpay was a much harder elimination because it had arguably the best checkout feature story.

Its strongest differentiator was **Apple Pay-assisted subscription signup**. Razorpay documented a flow in which the initial Apple Pay payment can lead to tokenization of the underlying card for later renewals. At the time, this was better documented than competing Indian gateways. 2026-10-04_19-03-43_ChatGPT_Wha…

Razorpay also has mature subscriptions, broad brand recognition and a very large checkout footprint.

But the economics were materially worse.

Your Razorpay account/screens showed:

**3% international card + 0.9% subscription surcharge = 3.9%**

With 18% GST:

**4.602% before FX.**

Razorpay also warned about additional FX charges, and optional chargeback protection was another +1%. 2026-10-04_19-03-43_ChatGPT_Wha…

Under our central FX assumption, the estimated cost was around 6.1%, with an honest range depending on actual conversion cost. The economics required Razorpay to produce roughly **3% more successful revenue** than the then-leading PayGlocal setup to compensate for its fee premium. 2026-10-04_19-03-43_ChatGPT_Wha…

Apple Pay can improve conversion. But we had no AMD-specific evidence that it would deliver enough uplift to offset the permanent fee difference.

Razorpay also had slower international settlement in our comparison.

Verdict: **Excellent checkout and Apple Pay story, but too expensive unless it could demonstrably produce materially higher conversion.**

---

# 16. PayGlocal — why it was originally the winner

PayGlocal deserves more explanation because we initially reached the opposite conclusion from the one we ultimately reached.

The early evidence looked almost ideal for AMD.

The published/commercial understanding at that stage was:

**2.75% international card MDR**  
**no recurring surcharge**  
**18% GST on processing fee**  
**zero FX markup / real-time FX**

That implied a total merchant cash cost around:

**2.75% × 1.18 = 3.245%**

or approximately **₹96,755 received per ₹1 lakh of gross USD sales**.

That made PayGlocal much cheaper than Razorpay and, under our initial interpretation, cheaper than Cashfree. 2026-10-04_19-03-43_ChatGPT_Wha…

The product fit was also excellent.

PayGlocal is unusually focused on cross-border Indian merchants. Its material explicitly supports Standing Instructions for international cards, automated subscriptions, flexible payment frequencies and management of subsequent transactions. PayGlocal Deck (1) (1)

It also had FIRA/export-documentation capabilities, relatively quick settlement, smart retries and strong cross-border routing claims. Its supplied merchant material included PolicyBazaar praising international-card Standing Instructions and Codeyoung/The Loom reporting payment-success improvements. PayGlocal MCA-PG (1) 1 PayGlocal MCA-PG (1) 1

Independent merchant research generally suggested that its actual international-card acceptance was credible, although support quality—particularly outside business hours—looked thinner than larger processors.

There was therefore a coherent thesis:

> PayGlocal specializes in exactly the difficult thing AMD needs: accepting foreign cards reliably into an Indian business.

Its weaknesses were tolerable at the time: younger company, smaller developer ecosystem, no native RevenueCat connector, and recurring payments were principally cards rather than wallets.

Our earlier ranking consequently put **PayGlocal #1, Cashfree #2, Razorpay #3**. 2026-10-04_19-03-43_ChatGPT_Wha…

---

# 17. The information that killed the PayGlocal thesis

The actual merchant quote changed everything.

PayGlocal told us:

**International-card MDR: 2.75%**  
**Fraud Screening Service: +0.3%**  
**Forex settlement markup: +2.75%, currently applicable and variable**

That meant our key assumption—effectively zero FX markup—was wrong for the merchant arrangement being offered to AMD.

The approximate economics therefore became:

**2.75% MDR + 0.30% fraud + GST on those charges + 2.75% FX ≈ 6.35%**

depending on exactly how GST and FX were invoiced.

Even if the fraud charge did not apply to recurring SI transactions, we were still around **6%**.

That removed PayGlocal's largest advantage.

It also exposed a puzzling gap between PayGlocal's public positioning, which continues to advertise real-time/no-markup FX on some products, and the merchant-specific commercial offer. [PayGlocal](https://payglocal.in/?utm_source=chatgpt.com)

The right decision was to trust the contract/merchant quote that would actually apply to AMD, not the marketing page.

PayGlocal remained potentially better at cross-border authorization. But at a roughly 2.5–3 percentage-point cost disadvantage, it would need to produce correspondingly more successful revenue to justify itself.

We had no evidence strong enough to make that assumption.

Verdict: **Excellent specialist processor and still a credible backup, but the actual commercial offer destroyed its expected cost advantage.**

---

# 18. Cashfree — initial concerns

Cashfree was not the obvious winner at first.

We initially believed its international card subscriptions might involve:

**2.99% MDR + ₹7.50 mandate creation + ₹7.50 per presentation**

which made the effective cost meaningfully worse on AMD's low-ticket subscriptions.

We also had uncertainty over Apple Pay recurring support and over FX treatment.

At that stage, the calculation put Cashfree around 4.43% under our assumed transaction mix, versus PayGlocal's then-assumed 3.245%. 2026-10-04_19-03-43_ChatGPT_Wha…

Cashfree was attractive mainly because it was larger, more mature and had a broader payments platform.

Then the direct merchant response resolved the important ambiguity:

**The ₹7.50 mandate/presentation charges do not apply to international-card subscriptions.**

International recurring Visa/Mastercard is simply charged at the standard **2.99% + GST**, and Amex at 2.95% + GST.

That changed the calculation dramatically.

Visa/Mastercard merchant processing cost before FX becomes:

**2.99% × 1.18 = 3.5282%.**

Cashfree also confirmed no additional recurring-payment or settlement fee on international card subscriptions.

That put Cashfree ahead of PayGlocal before even considering other advantages.

---

# 19. Cashfree's Pay Native/DCC model — why we did not choose it

Cashfree initially proposed Pay Native.

The merchant sets an INR amount. Cashfree/banking partners show a foreign-currency equivalent to the customer, including the conversion markup. The merchant therefore knows exactly how many INR they will receive.

This is economically attractive because **the customer bears the FX conversion cost rather than AMD**.

But it is wrong for AMD's subscription UX.

If AMD advertises:

**$5/month**

the user should ideally see and authorize:

**$5 → $5 → $5 → $5**

not an INR-denominated mandate whose USD equivalent changes as INR/USD moves.

Even small variation creates avoidable problems: pricing-page mismatch, confusing renewal receipts, support tickets, perceived price changes and potentially higher chargeback risk.

We therefore explicitly rejected **fluctuating customer-facing subscription pricing** even though it pushes FX cost onto the customer.

This was an important decision: customer trust and clean subscription pricing are worth some incremental FX cost.

---

# 20. Fixed-USD Cashfree model

You then asked Cashfree whether AMD could charge a fixed amount in USD instead.

Cashfree replied that a fixed-currency model was possible through what support called **Global Collections**, with customers paying directly in USD and Cashfree's AD-1 partner converting the proceeds to INR.

Cashfree quoted:

**Visa/Mastercard: 2.99% + GST**  
**Amex: 2.95% + GST**  
**plus standard FX conversion for non-INR settlement**

The important unresolved variable is therefore Cashfree's actual USD→INR spread.

We derived a useful decision threshold.

Cashfree begins around **3.53% before FX**.

PayGlocal is roughly **6.0–6.35%** under its quote.

So Cashfree has approximately **2.5 percentage points of FX headroom** before it even reaches PayGlocal territory.

That produced our final decision rule:

Cashfree FX ≤ ~1.5% → strongly prefer Cashfree.  
Around 1.5–2.0% → still prefer Cashfree.  
Around 2.0–2.5% → probably still Cashfree because of the non-price advantages.  
Above ~2.5% → reopen the PayGlocal comparison.

The support terminology needs care. Cashfree's public product documentation usually distinguishes its international card gateway from Global Collections/local bank-transfer products. Its current international gateway explicitly supports international cards, recurring payments and 140+ currencies. [Cashfree](https://www.cashfree.com/international-payment-gateway/?utm_source=chatgpt.com)

Therefore the implementation requirement is not “use a feature called Global Collections.” It is:

> **Cashfree must give AMD a fixed-USD recurring-card flow where a `$5` mandate remains `$5`, while settlement occurs in INR.**

That is the business invariant.

---

# 21. Why Cashfree ultimately wins even beyond cost

The conclusion is not “Cashfree because 2.99% is lower.”

Cashfree is the strongest combined choice.

It explicitly supports international recurring Visa/Mastercard subscriptions, and its current subscription offering also advertises **Apple Pay subscriptions using tokenized credentials**. [Cashfree](https://www.cashfree.com/recurring-payment/?utm_source=chatgpt.com)

It has a broader recurring-payment stack for India, including UPI AutoPay and domestic recurring options. That means one processor can eventually cover substantially more of AMD's global + Indian billing needs.

It is larger and institutionally more mature than PayGlocal, with more extensive developer infrastructure and documentation.

T+2 settlement is acceptable.

There is no international mandate/presentation surcharge in the commercial terms AMD obtained.

The base merchant cost is ~3.53% before FX, leaving substantial headroom before PayGlocal's quoted economics.

And unlike Razorpay, Cashfree does not charge the combination of a higher international MDR plus a separate 0.9% subscription layer.

Most importantly, **there is no longer a compelling dimension on which PayGlocal's known advantage outweighs Cashfree's combination of cost, maturity and functionality**.

---

# 22. Apple Pay and Google Pay — how we finally valued them

We initially gave wallets a fair amount of weight.

That was refined.

For a subscription, wallet support matters primarily on **initial signup**. Once the underlying card mandate/token exists, the renewal happens automatically. The customer is not clicking Apple Pay every month.

That means Apple Pay can improve initial conversion, but it is not equivalent to increasing renewal success across every billing cycle.

PayGlocal supports wallets for various international checkout scenarios but did not establish Apple Pay as the recurring subscription rail we needed.

Razorpay had the clearest early Apple Pay→subscription story.

Cashfree subsequently explicitly advertised subscriptions on Apple Pay. [Cashfree](https://www.cashfree.com/recurring-payment/?utm_source=chatgpt.com)

This became another Cashfree advantage.

Google Pay recurring remained insufficiently important/verified to drive the decision.

The final weighting became:

**Recurring foreign card support = mandatory.**  
**Apple Pay subscription signup = useful bonus.**  
**Google Pay subscription = bonus, not a selection criterion.**

---

# 23. Bank transfers / multicurrency accounts

We also considered global bank-to-bank collection.

PayGlocal quoted:

`$10` below $2,000, `$18` for $2,000–$7,500, and 0.25% above $7,500.

PayGlocal's own multicurrency material describes local/global accounts, foreign-currency collection and INR settlement. PayGlocal_B2B (1) (1)

These are excellent for large B2B invoices.

They are completely wrong for a `$5/month` or `$50/year` self-service consumer app.

No customer should initiate a bank transfer every month to renew a journaling subscription.

So bank transfers remain useful only if AMD later adds enterprise/team/B2B plans.

---

# 24. Domestic UPI and UPI AutoPay

Indian payment methods were never the primary determinant because AMD's commercial thesis is international.

But we still valued them.

PayGlocal offered attractive domestic pricing, including a 1.25% fee conditional on at least 50% UPI share, reverting to 1.75% otherwise.

Cashfree has a more mature recurring domestic stack and UPI AutoPay capability.

For AMD, **UPI AutoPay is much more strategically valuable than saving half a percentage point on a one-time domestic card payment**, because the product is subscription-based.

That further favored Cashfree as a unified future payments provider.

---

# 25. RevenueCat changed how we evaluate the processor

RevenueCat is central because AMD exists across web, Android and iOS.

None of Cashfree, PayGlocal, Razorpay, PayU or CCAvenue is a normal native RevenueCat web billing provider.

RevenueCat's current standard web billing engines are RevenueCat Billing, Stripe Billing and Paddle Billing. [RevenueCat](https://www.revenuecat.com/docs/web/payment-integrations?utm_source=chatgpt.com)

That initially gave Paddle an architectural advantage.

The important discovery was RevenueCat's **External Purchases API private beta**, specifically intended to accept subscriptions/payments from unsupported external processors.

The reference we are designing around is:

[RevenueCat External Purchases API (Beta)](https://www.revenuecat.com/docs/external-purchases-api-beta?utm_source=chatgpt.com)

That allows AMD's backend to validate Cashfree events and send external subscription/payment state into RevenueCat.

So our final logical model is:

```text
Apple App Store ──────────────┐
                              │
Google Play ──────────────────┼── RevenueCat ── premium entitlement
                              │
Cashfree ─ AMD backend bridge ┘
```

RevenueCat answers:

**“Does this user have premium?”**

Cashfree answers:

**“What is happening with this web subscription/payment?”**

This preserves one entitlement model across platforms without requiring a native Cashfree RevenueCat connector.

The earlier comparison had already identified that direct Indian gateways all imposed roughly the same custom-bridge burden, whereas Paddle was structurally different because of its RevenueCat integration. 2026-10-04_19-03-43_ChatGPT_Wha…

---

# 26. Portability became a selection and architecture criterion

This is a point that became more important as the research progressed.

Cashfree told us it supports importing some Indian mandate types such as eNACH/UPI AutoPay from another provider but has **no documented process for exporting active mandates to another gateway**.

We found no comfortable portable-token guarantee from PayGlocal either.

So processor lock-in exists at the **credential/mandate level**.

We cannot solve that in code.

What we can solve is **application lock-in**.

AMD therefore should not have Cashfree IDs and assumptions spread through its business logic.

The backend keeps a normalized internal subscription/payment model with something conceptually like:

```text
AMD subscription ID
AMD user ID
logical plan
provider = cashfree
provider subscription/mandate ID
provider transaction IDs
currency
amount
current period
renewal state
RevenueCat sync state
```

Cashfree lives behind a narrow billing-provider adapter.

If Cashfree becomes undesirable later:

```text
New subscriptions → New Provider

Existing Cashfree subscriptions
        ↓
continue renewing temporarily
        ↓
gradually migrate / ask users to re-authorize
```

Cashfree and Provider B can coexist during the transition.

This is important precisely because **we know Cashfree may not help us move existing card mandates away**.

---

# 27. Merchant-of-record responsibility remains the biggest cost of the Cashfree decision

Cashfree is not Paddle.

It does not become AMD's Merchant of Record.

RevenueCat External Purchases also does not become the MoR.

Therefore AMD remains responsible for the appropriate VAT/GST/sales-tax/consumer-law obligations for direct web sales.

That is the biggest non-payment disadvantage of our final approach.

We consciously accepted it because the MoR alternatives were materially more expensive for AMD's ticket size.

The architecture should therefore keep tax/invoicing concerns separate enough that AMD can later add a specialist tax provider or even move to an MoR if compliance complexity eventually justifies the cost.

---

# 28. Final ranking

The conclusion after all of the information we obtained is approximately:

| Provider | Final position | Why |
|---|---|---|
| **Cashfree** | **Chosen** | Best total combination of cost, international subscriptions, fixed-USD possibility, Apple Pay subscriptions, domestic recurring rails, maturity, docs and settlement. |
| **PayGlocal** | Strong fallback | Excellent cross-border specialization and recurring international cards, but quoted 2.75% FX + 0.3% fraud destroys its original economic advantage. |
| **Razorpay** | Third among Indian PGs | Excellent checkout/Apple Pay and maturity, but 3% + 0.9% subscription + possible FX is too expensive. |
| **PayU** | Not selected | Competitive headline MDR but weaker/opaque fixed-USD/FX recurring proposition. |
| **CCAvenue** | Not selected | Capable but cumbersome fee structure and no meaningful advantage. |
| **Paytm** | Not selected | International recurring/startup applicability insufficiently clear. |
| **Playto** | Not selected | Actual card economics much worse than the 2.5% headline once card fee + fixed charge are included. |
| **Paddle** | Best MoR alternative | Superb RevenueCat/MoR simplicity; 5% + $0.50 too expensive for `$5/month`. |
| **FastSpring** | MoR backup | Mature, but quote/FX uncertainty and no native RC advantage. |
| **PayPro Global** | MoR backup | Rich SaaS capabilities but quote-only economics and custom RC integration. |
| **Freemius** | Not selected | MoR benefits, but 3.8% + $0.50 + gateway fees is expensive for low-ticket AMD. |
| **Polar** | Not selected | MoR convenience, but similar fixed-fee/international-card economics. |
| **Kelviq** | Not selected | Interesting modern MoR, but international + recurring extras and relative youth weaken fit. |
| **Stripe/RC Billing** | Not selected | Excellent integration/developer UX, less attractive/predictable Indian-business path. |
| **PayPal** | Not selected | Too expensive and strategically weaker as primary subscription infrastructure. |

---

# Final decision

We are choosing **Cashfree**, but with a specific version of the Cashfree model.

Not:

> fixed INR → converted amount shown to foreign customer each renewal.

Instead:

> **fixed USD recurring subscription → Cashfree processes card → USD amount remains predictable → Cashfree/AD-1 converts proceeds → INR settlement to AMD.**

The exact Cashfree FX spread remains the final commercial number to verify, but it would need to become surprisingly large—roughly in the 2.5% range—before PayGlocal's quoted economics become competitive again.

The business architecture is deliberately designed so that this does **not** become an irreversible bet on Cashfree.

Cashfree handles web billing. RevenueCat owns the cross-platform entitlement. AMD maintains a thin provider-neutral billing ledger/adapter and reconciles Cashfree into RevenueCat through the External Purchases API. Apple and Google purchases continue through their stores and RevenueCat.

That is the important conclusion of the whole process: **Cashfree is not being chosen because it has the lowest headline fee. It is being chosen because, after obtaining actual commercial terms, it offers the best expected net revenue and operational fit without giving up the subscription features AMD needs—and we are structuring the backend so we retain the option to leave.**

## Addendum — Merchant of Record economics and why we moved away from Paddle

The earlier payment-provider evaluation should distinguish between a provider’s advertised transaction rate and the **effective percentage of AMD subscription revenue lost end-to-end**.

This mattered particularly for Paddle because its standard pricing is:

**5% + $0.50 per transaction.**

The `$0.50` component makes the effective rate highly dependent on AMD's subscription price.

At the earlier `$7.99/month / $49.99/year` pricing we analysed:

| AMD plan | Paddle fee | Effective Paddle fee |
|---|---:|---:|
| $7.99 monthly | $0.8995 | **11.26%** |
| $49.99 annual | $2.9995 | **6.00%** |

Using the roughly **45% monthly / 55% annual subscriber mix** we were modelling at the time, and correctly weighting by annual revenue rather than simply averaging 11.3% and 6%, Paddle landed at approximately **9.2% of web subscription revenue**.

That is where our earlier shorthand of **“roughly 8–10%”** came from.

And that was not a worst-case calculation. It was roughly the ordinary processor/MoR fee under that subscription mix.

### AMD's newer $5 / $50 pricing makes this more important

At the later pricing we converged toward:

**$5/month**  
**$50/year**

Paddle's base economics become:

**$5 monthly:**  
5% = $0.25  
fixed fee = $0.50  
total = $0.75  
effective cost = **15%**

**$50 annual:**  
5% = $2.50  
fixed fee = $0.50  
total = $3.00  
effective cost = **6%**

The monthly plan is therefore the real problem.

If we retained approximately the earlier 45/55 subscriber split, annualized economics would be roughly:

```text
45 monthly subscribers:
45 × $5 × 12 = $2,700 revenue
45 × $0.75 × 12 = $405 Paddle fees

55 annual subscribers:
55 × $50 = $2,750 revenue
55 × $3 = $165 Paddle fees

Total revenue = $5,450
Paddle fees = $570
Effective rate ≈ 10.46%
```

So with AMD's current lower monthly price, the appropriate planning number is closer to **~10–11% base effective Paddle cost**, depending on subscriber mix.

A more annual-heavy mix can push that toward 8–9%. A more monthly-heavy mix pushes it comfortably above 10%.

That should have been stated explicitly in the previous report.

## And Paddle could cost more than that

Our earlier discussion identified several additional considerations beyond the headline 5% + $0.50.

Paddle can involve **currency/payout conversion costs of up to roughly 1.5% in certain currency-conversion circumstances**. There can also be SWIFT/intermediary banking costs depending on payout setup, and chargebacks carry their own fixed fee.

Therefore, in a configuration where payout/FX conversion applies, AMD could realistically experience something more like:

**~10.5% base blended Paddle fee  
+ potentially ~1–1.5% currency/payout friction**

which gets you into approximately **11–12% territory** for some web revenue.

This is not to say every Paddle transaction would cost 11–12%. It depends on billing currency, payout currency and subscriber mix. The important correction is that **5% + $0.50 materially understates the percentage cost AMD would experience as a low-ticket SaaS.**

### Taxes should not be counted incorrectly

There is an important nuance from the earlier discussion.

VAT/sales tax should **not simply be added to Paddle's fee and called a payment cost**. A direct merchant like AMD may owe those taxes anyway.

Paddle's advantage is that, as Merchant of Record, it calculates, collects and remits applicable indirect taxes and takes responsibility for much of that compliance burden.

There is nevertheless an economic interaction because Paddle's fee can be assessed against the checkout amount under its pricing mechanics, and the MoR model changes how tax-inclusive pricing works.

So the right comparison was never:

> Paddle 10% + VAT versus Cashfree 3.5% without VAT.

That would be misleading.

It was:

> **Paddle ~8–11%+ effective payment/MoR cost, while taking away a large global-tax/compliance workload**

versus

> **Cashfree roughly 3.5% + FX, while AMD remains merchant/seller and retains the tax/compliance burden.**

That is the genuine tradeoff.

## Why Paddle nevertheless remained attractive for quite a long time

Paddle was not dismissed simply because it was expensive.

It solved three hard problems simultaneously:

**Merchant of Record.** Paddle assumes much of the global VAT/sales-tax collection, remittance, invoicing and payment-compliance burden.

**Subscriptions/payment operations.** It handles renewals, payment recovery, disputes and subscription infrastructure.

**RevenueCat.** This was particularly important. Paddle has a proper RevenueCat integration, making:

```text
Web → Paddle
iOS → Apple
Android → Google

        ↓

    RevenueCat

        ↓

AMD premium entitlement
```

much cleaner than an unsupported Indian PSP.

That native RevenueCat relationship was a major reason Paddle initially survived the comparison despite much higher fees.

The Indian gateways require AMD to maintain the relatively small:

```text
Gateway
   ↓
AMD backend adapter
   ↓
RevenueCat External Purchases API
```

bridge that we ultimately accepted.

So Paddle's higher fee was effectively buying **outsourcing and architectural simplicity**, not merely card processing.

## Why we eventually decided that premium was too large

At perhaps `$50–$100+` average transaction values, a `$0.50` fixed fee becomes relatively unimportant.

At **$5/month**, it dominates.

The gap between something around:

**Cashfree: 3.53% + actual FX**

and:

**Paddle: around 10%+ blended for AMD's likely plan mix**

can be six or more percentage points of web revenue.

At $100,000 of web subscription revenue, the difference can easily become several thousand dollars.

And unlike a small difference in gateway MDR, this is structural: every monthly renewal keeps paying the fixed `$0.50`.

We therefore concluded that AMD should **internalize a modest amount of payments/tax architecture rather than surrender ~8–11%+ of revenue indefinitely**.

That is a stronger explanation than simply saying “Paddle was expensive.”

---

# FastSpring also deserves a correction

The previous report made FastSpring sound mostly like a generic quote-based Paddle alternative. Our earlier analysis was more specific.

FastSpring historically had pricing structures such as approximately:

**8.9% flat**, or  
**5.9% + $0.95**

depending on commercial arrangement/product generation.

The fixed-fee model was particularly unsuitable for AMD.

On a `$5` transaction:

```text
5.9% of $5 = $0.295
+ $0.95
= $1.245
```

That is **24.9% of a $5 monthly payment**.

Even an 8.9%-only structure could therefore be substantially preferable for AMD to a seemingly lower percentage plus large fixed fee.

Our advice at the time was consequently to negotiate for **percentage-only or greatly reduced fixed-fee pricing**.

We also identified another potentially material issue: where store/billing currency and payout currency differ, FastSpring documentation/commercial structures could introduce roughly **2.5% currency-conversion cost** in some configurations.

So FastSpring could potentially beat Paddle if it offered AMD something like a genuine **≤6–6.5% all-in commercial arrangement**, but without such a quote it was not safe to assume it was cheaper.

That was why we pursued a quote rather than rejecting FastSpring outright.

---

# PayPro Global's role

PayPro Global was another serious MoR alternative because it offered much of what we wanted:

global tax handling, subscriptions, fraud management, dunning/recovery and localized checkout.

The difficulty was similar to FastSpring: **quote-based economics plus no native RevenueCat advantage comparable to Paddle**.

So the relevant comparison became:

> If another MoR is materially cheaper than Paddle, does the saving compensate for building and maintaining the custom RevenueCat entitlement bridge anyway?

Once we accepted that we could build that bridge, the logical next question became:

> Why pay MoR-level fees at all if a direct Indian PSP costs dramatically less?

That reasoning helped move us toward PayGlocal/Cashfree rather than merely from Paddle to another MoR.

---

# The more accurate chronology

The previous report compressed this evolution too much.

Our thinking actually went roughly:

**Stage 1:** Paddle looked highly attractive because it solved payments + MoR tax compliance + RevenueCat integration in one package.

**Stage 2:** We calculated the *effective* cost at AMD's low prices and realized the `$0.50` component makes Paddle approximately **8–10% of revenue under the earlier pricing/mix**, rather than “roughly 5%.”

**Stage 3:** With AMD eventually moving closer to `$5/month / $50/year`, monthly Paddle economics worsened to **15% per monthly transaction**, and a plausible blended model is around **10%+**.

**Stage 4:** We investigated FastSpring, PayPro Global, Freemius and newer MoRs to see whether we could retain the MoR benefit for materially lower cost. None presented a sufficiently compelling combination of price, maturity and RevenueCat integration.

**Stage 5:** We accepted that AMD could carry the tax/compliance burden and use a direct Indian gateway if the savings were large enough.

**Stage 6:** PayGlocal initially won because we believed its economics were ~3.245% including GST with essentially zero FX markup.

**Stage 7:** Its actual quote disclosed +2.75% FX and +0.3% fraud screening, moving expected cost to around **6–6.35%** and destroying the original thesis.

**Stage 8:** Cashfree confirmed that international card subscriptions do **not** have the ₹7.50 mandate/presentation fees we had initially assumed. Its baseline became **2.99% + GST = 3.5282% before FX**.

**Stage 9:** We rejected Cashfree's Pay Native/DCC approach for AMD because it makes the customer's USD subscription amount fluctuate.

**Stage 10:** Cashfree confirmed a fixed-foreign-currency approach with INR settlement, leaving only the actual FX spread to establish. Cashfree retained enough economic headroom that it remained the preferred provider unless FX proves unexpectedly high.

**Stage 11:** RevenueCat's External Purchases API private beta gave us a workable way to regain most of the entitlement convenience we were losing by rejecting Paddle.

That is the actual decision path.

## Corrected characterization for the original report

I would replace the Paddle conclusion with this:

> **Paddle — strongest convenience/MoR architecture, rejected primarily on unit economics.** Its headline 5% + $0.50 translates into roughly 11.3% on AMD's earlier $7.99 monthly plan and 15% on the eventual $5 monthly plan, while the annual plan is ~6%. Under plausible monthly/annual mixes we previously modelled Paddle at roughly 8–10% of web revenue, and with the newer $5/$50 pricing a ~9–11% blended base cost is more realistic, before any applicable payout/FX conversion friction. In exchange Paddle provides genuine value: Merchant-of-Record tax/compliance outsourcing and first-class RevenueCat integration. We ultimately judged that recurring ~8–11%+ economics were too expensive for a low-ticket consumer SaaS once a manageable Cashfree→AMD→RevenueCat bridge became feasible.

That is materially more accurate than the shortened Paddle section in the previous report.