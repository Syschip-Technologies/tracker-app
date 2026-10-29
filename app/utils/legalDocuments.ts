/** Public legal pages: one owner for their paths and labels (footer, settings). Operator identity lives in `legal.ts`.
 * Privacy choices and service providers are sections of the Privacy Policy; their old paths redirect there. */

export const LEGAL_DOCUMENTS = [
  { id: 'privacy', label: 'Privacy Policy', to: '/privacy' },
  { id: 'terms', label: 'Terms of Service', to: '/terms' }
] as const

export type LegalDocumentId = typeof LEGAL_DOCUMENTS[number]['id']
