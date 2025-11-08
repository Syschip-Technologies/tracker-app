export default defineAppConfig({
  ui: {
    select: {
      slots: {
        content: 'min-w-fit max-w-[90vw]'
      }
    },
    selectMenu: {
      slots: {
        content: 'min-w-fit max-w-[90vw]'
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
