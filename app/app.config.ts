export default defineAppConfig({
  ui: {
    // Defaults: triggers fit their selection, menus fit content with a viewport cap
    select: {
      slots: {
        // Shrink trigger to current selection
        base: 'w-fit min-w-0',
        // Menu fits content but never smaller than trigger
        content: 'w-fit min-w-[var(--reka-select-trigger-width)] max-w-[90vw] z-[100]'
      }
    },
    popover: {
      slots: {
        content: 'rounded-sm'
      }
    },
    selectMenu: {
      slots: {
        base: 'w-fit min-w-0',
        content: 'w-fit min-w-[var(--reka-select-trigger-width)] max-w-[90vw] z-[100]'
      }
    },
    dropdownMenu: {
      slots: {
        content: 'z-[95]'
      }
    },
    modal: {
      slots: {
        overlay: 'app-modal-backdrop-anchor',
        content: 'bg-[color:var(--app-modal-bg)]'
      }
    },
    icons: {
      loading: 'i-lucide-circle-dashed'
    },
    colors: {
      neutral: 'neutral',
      primary: 'blue',
      secondary: 'indigo',
    },
    button: {
      defaultVariants: {
        size: 'md',
        variant: 'soft',
        color: 'primary'
      }
    },
    switch: {
      slots: {
        base: 'data-[state=unchecked]:!bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:!bg-[var(--app-toggle-active-bg)]'
      }
    },
    authForm: {
      slots: {
        form: 'gap-4 [&_label]:font-semibold [&_label]:text-[var(--auth-text)]',
        providers: '[&_button]:min-h-[3.125rem] [&_button]:rounded-[0.875rem] [&_button]:border [&_button]:border-[var(--auth-border)] [&_button]:bg-[var(--auth-surface)] [&_button]:font-semibold [&_button]:text-[var(--auth-text)] [&_button]:shadow-none',
        input: '[&_[data-slot=base]]:min-h-12 [&_[data-slot=base]]:rounded-xl [&_[data-slot=base]]:bg-[var(--auth-surface)] [&_[data-slot=base]]:text-[var(--auth-text)]',
        password: '[&_[data-slot=base]]:min-h-12 [&_[data-slot=base]]:rounded-xl [&_[data-slot=base]]:bg-[var(--auth-surface)] [&_[data-slot=base]]:text-[var(--auth-text)]'
      }
    },
    badge: {
      defaultVariants: {
        size: 'sm',
        variant: 'soft'
      }
    },
    card: {
      slots: {
        root: 'rounded-md border border-[color:var(--ui-card-border)] bg-[color:var(--ui-card-bg)]'
      }
    },
    skeleton: {
      base: 'app-skeleton'
    }
  }
});
