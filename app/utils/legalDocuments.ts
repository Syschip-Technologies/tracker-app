/** Public legal pages: one owner for their paths, labels and the support contact (footer, signup, settings, pages). */
export const SUPPORT_EMAIL = 'operator-10@example.invalid'

export const LEGAL_DOCUMENTS = [
  { id: 'privacy', label: 'Privacy Policy', to: '/privacy' },
  { id: 'choices', label: 'Privacy choices', to: '/privacy/choices' },
  { id: 'providers', label: 'Service providers', to: '/subprocessors' },
  { id: 'terms', label: 'Terms of Service', to: '/terms' }
] as const

export type LegalDocumentId = typeof LEGAL_DOCUMENTS[number]['id']
