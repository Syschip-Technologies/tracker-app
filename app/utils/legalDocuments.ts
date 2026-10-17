/** Public legal pages: one owner for their paths and labels (footer, settings). Operator identity lives in `legal.ts`. */

export const LEGAL_DOCUMENTS = [
  { id: 'privacy', label: 'Privacy Policy', to: '/privacy' },
  { id: 'choices', label: 'Privacy choices', to: '/privacy/choices' },
  { id: 'providers', label: 'Service providers', to: '/subprocessors' },
  { id: 'terms', label: 'Terms of Service', to: '/terms' }
] as const

export type LegalDocumentId = typeof LEGAL_DOCUMENTS[number]['id']
