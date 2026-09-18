export const authActionButtonBaseClass = 'min-h-[3.125rem] rounded-[0.875rem] text-sm font-bold sm:text-base'

export const authPrimaryButtonClass = `${authActionButtonBaseClass} bg-[var(--auth-primary)] text-[var(--auth-primary-text)] shadow-[0_10px_20px_-14px_color-mix(in_srgb,var(--auth-primary)_70%,transparent)] hover:bg-[var(--auth-primary-hover)] focus-visible:bg-[var(--auth-primary-hover)]`

export const authProviderPrimaryButtonClass = `${authPrimaryButtonClass} border-[var(--auth-primary)] py-3 [&_[class*=icon]]:brightness-0 [&_[class*=icon]]:invert`

export const authLinkButtonClass = 'font-semibold text-[var(--auth-primary)] hover:text-[var(--auth-primary-hover)] focus-visible:text-[var(--auth-primary-hover)]'

export const authErrorAlertClass = '!rounded-xl !border !border-[color-mix(in_srgb,var(--auth-error)_24%,var(--auth-border))] !bg-[var(--auth-error-soft)] !text-[var(--auth-error)]'

export const authSuccessToneClass = 'bg-[var(--auth-success-soft)] text-[var(--auth-success)]'

export const authErrorToneClass = 'bg-[var(--auth-error-soft)] text-[var(--auth-error)]'
