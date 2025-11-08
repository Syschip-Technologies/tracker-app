export default defineAppConfig({
  ui: {
    // Defaults: triggers fit their selection, menus fit content with a viewport cap
    select: {
      slots: {
        trigger: 'w-auto min-w-0',
        // Ensure dropdown content fits items but never smaller than its trigger
        // Tailwind arbitrary value with CSS var must use var(...) syntax
        content: 'w-fit min-w-[var(--bits-select-anchor-width)] max-w-[90vw]'
      }
    },
    selectMenu: {
      slots: {
        trigger: 'w-auto min-w-0',
        content: 'w-fit min-w-[var(--bits-select-anchor-width)] max-w-[90vw]'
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
      base: 'rounded-xl border border-default/70 bg-elevated'
    }
  }
});
