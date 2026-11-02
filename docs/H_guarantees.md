# H: Guarantees

Purpose: promises users rely on; keep them true. Owners: `app/pages/privacy/index.vue`, `app/pages/terms.vue`, `app/pages/pricing.vue`.

Breaking one? Change that page in the same commit and bump `LEGAL_EFFECTIVE`.

- No selling data, ads or AI training on content.
- New provider: list it in Privacy before it gets data.
- Analytics off until accepted; no content in events or error reports.
- Export and deletion always work; keep `/delete-account` (Play's URL).
- Requests answered within a month; complaints acknowledged within 48 hours.
- Pro: unlimited items, fixed 20 GB, one subscription on all devices.
- 14-day first-purchase refund, then final unless law requires.
- Struck-through prices are the real post-launch prices.
- Closing the service needs notice and time to export.
