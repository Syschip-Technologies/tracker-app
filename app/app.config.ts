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
        content: 'bg-[color:var(--app-modal-bg)]',
        // Close X: error color; web-close-x keeps it unfilled on web (mobile keeps its soft pill).
        close: '!text-error web-close-x'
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
    checkbox: {
      slots: {
        base: "relative rounded-full bg-default/40 transition-colors after:absolute after:-inset-2 after:content-['']",
        indicator: 'rounded-full shadow-xs',
        icon: 'size-[70%]'
      }
    },
    authForm: {
      slots: {
        form: 'gap-4 [&_label]:font-semibold [&_label]:text-[var(--auth-text)]',
        providers: '[&_button]:min-h-[3.125rem] [&_button]:rounded-auth-control [&_button]:font-semibold [&_button]:shadow-none',
        input: '[&_input[data-slot=base]]:min-h-12 [&_input[data-slot=base]]:rounded-auth-control [&_input[data-slot=base]]:bg-[var(--auth-surface)] [&_input[data-slot=base]]:text-[var(--auth-text)]',
        password: '[&_input[data-slot=base]]:min-h-12 [&_input[data-slot=base]]:rounded-auth-control [&_input[data-slot=base]]:bg-[var(--auth-surface)] [&_input[data-slot=base]]:text-[var(--auth-text)] [&_[data-slot=trailing]_button]:min-h-0 [&_[data-slot=trailing]_button]:h-8 [&_[data-slot=trailing]_button]:w-8 [&_[data-slot=trailing]_button]:justify-center'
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
