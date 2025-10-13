export default defineAppConfig({
  ui: {
    primary: 'tracker',
    gray: 'slate',
    icons: {
      loading: 'i-lucide-circle-dashed'
    },
    colors: {
      tracker: {
        50: '#f5f4ff',
        100: '#e8e6ff',
        200: '#4f4d5fff',
        300: '#5b5676ff',
        400: '#9780ff',
        500: '#7a5aff',
        600: '#6748f2',
        700: '#5437d1',
        800: '#4029a3',
        900: '#2d1c78',
        950: '#1e1351'
      }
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
      base: 'rounded-xl border border-default/60 bg-default/80 backdrop-blur'
    }
  }
});
