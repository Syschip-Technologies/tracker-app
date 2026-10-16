// rounded-(--radius-auth-control), not rounded-auth-control: tailwind-merge doesn't recognise the theme name, so
// Nuxt UI's own rounded-md would survive the merge and win.
export const authActionButtonBaseClass = 'min-h-[3.125rem] rounded-(--radius-auth-control) text-sm font-bold sm:text-base'

export const authPrimaryButtonClass = `${authActionButtonBaseClass} border border-[var(--auth-primary)] bg-[var(--auth-primary-soft)] text-[var(--auth-primary)] disabled:!bg-[var(--auth-primary-soft)] aria-disabled:!bg-[var(--auth-primary-soft)] shadow-none hover:bg-[color-mix(in_srgb,var(--auth-primary-soft)_76%,var(--auth-primary)_24%)] focus-visible:bg-[color-mix(in_srgb,var(--auth-primary-soft)_76%,var(--auth-primary)_24%)]`

export const authProviderPrimaryButtonClass = `${authPrimaryButtonClass} py-3 [&_[class*=icon]]:text-[var(--auth-primary)]`

export const authLinkButtonClass = 'font-semibold text-[var(--auth-primary)] hover:text-[var(--auth-primary-hover)] focus-visible:text-[var(--auth-primary-hover)]'

export const authErrorAlertClass = '!rounded-xl !border !border-[color-mix(in_srgb,var(--auth-error)_24%,var(--auth-border))] !bg-[var(--auth-error-soft)] !text-[var(--auth-error)]'

export const authSuccessToneClass = 'bg-[var(--auth-success-soft)] text-[var(--auth-success)]'

export const authErrorToneClass = 'bg-[var(--auth-error-soft)] text-[var(--auth-error)]'
