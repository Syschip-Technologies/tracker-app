export default defineAppConfig({
  ui: {
    modal: {
      slots: {
        overlay: 'z-[70] bg-elevated/78 backdrop-blur-[2px]',
        content: 'z-[80] pointer-events-auto focus:outline-none',
        close: 'top-3 end-3'
      }
    },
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
        root: 'rounded-md border border-[color:var(--ui-card-border)] bg-[color:var(--ui-card-bg)]'
      }
    }
  }
});
