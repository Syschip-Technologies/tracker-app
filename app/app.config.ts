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
        content: 'rounded-xl'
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
        content: 'rounded-2xl bg-[color:var(--app-modal-bg)]'
      }
    },
    icons: {
      loading: 'i-lucide-circle-dashed'
    },
    colors: {
      neutral: 'neutral',
      primary: 'violet',
      secondary: 'indigo',
    },
    button: {
      defaultVariants: {
        size: 'md',
        variant: 'soft',
        color: 'primary'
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
        root: 'rounded-2xl border border-[color:var(--ui-card-border)] bg-[color:var(--ui-card-bg)]'
      }
    }
  }
});
