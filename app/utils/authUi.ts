// rounded-(--radius-auth-control), not rounded-auth-control: tailwind-merge doesn't recognise the theme name, so
// Nuxt UI's own rounded-md would survive the merge and win.
export const authActionButtonBaseClass = 'min-h-12 rounded-(--radius-auth-control) text-sm font-bold sm:min-h-[3.125rem] sm:text-base'

// The one solid action per auth screen, like the public site's primary button.
export const authPrimaryButtonClass = `${authActionButtonBaseClass} border border-[var(--auth-action)] bg-[var(--auth-action)] text-[var(--auth-primary-text)] disabled:!bg-[var(--auth-action)] aria-disabled:!bg-[var(--auth-action)] shadow-none hover:bg-[var(--auth-action-hover)] active:bg-[var(--auth-action-hover)] focus-visible:bg-[var(--auth-action-hover)]`

// Sign in with Google or Apple: quiet neutral buttons, logo in the label colour (Apple requires it to match).
export const authProviderButtonClass = `${authActionButtonBaseClass} py-3 border border-[var(--auth-border)] bg-[var(--auth-surface-muted)] text-[var(--auth-text)] shadow-none hover:bg-[color-mix(in_srgb,var(--auth-surface-muted)_88%,white_12%)] active:bg-[color-mix(in_srgb,var(--auth-surface-muted)_88%,white_12%)] focus-visible:bg-[color-mix(in_srgb,var(--auth-surface-muted)_88%,white_12%)] disabled:!bg-[var(--auth-surface-muted)] aria-disabled:!bg-[var(--auth-surface-muted)] [&_[class*=icon]]:text-[var(--auth-text)]`

export const authLinkButtonClass = 'font-semibold text-[var(--auth-primary)] hover:text-[var(--auth-primary-hover)] focus-visible:text-[var(--auth-primary-hover)]'

export const authErrorAlertClass = '!rounded-xl !border !border-[color-mix(in_srgb,var(--auth-error)_24%,var(--auth-border))] !bg-[var(--auth-error-soft)] !text-[var(--auth-error)]'

export const authSuccessToneClass = 'bg-[var(--auth-success-soft)] text-[var(--auth-success)]'

export const authErrorToneClass = 'bg-[var(--auth-error-soft)] text-[var(--auth-error)]'
