// One source for the operator identity and policy versions shown on the public legal pages (their Contact sections;
// T0040). The owner keeps them out of the footer and leaves out the phone number (2026-10-16, KIM K22).
// Bump a policy's effective date in the same change as a material edit; Git history keeps the older texts.
export const LEGAL_COMPANY = {
  name: 'Syschip Technologies Private Limited',
  cin: 'U26103KA2025PTC208452',
  address: '20th Cross, Kanakapura Road, 1st Stage, Narayana Nagar, Doddakallasandra, Bengaluru 560062, Karnataka, India',
  email: 'operator-10@example.invalid',
  grievanceOfficer: 'Rohit, Founder'
} as const

export const LEGAL_EFFECTIVE = {
  terms: '23 November 2026',
  privacy: '23 November 2026'
} as const
