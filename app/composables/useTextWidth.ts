import { ref, watch, onMounted, nextTick } from 'vue';

/**
 * Composable to measure text width for dynamic card sizing with smart wrapping
 */
export function useTextWidth(options: {
  text: Ref<string>;
  fontSize?: string;
  fontFamily?: string;
  lineHeight?: number;
  padding?: number;
  emptyWidth?: number;
  baseWidth?: number;
  maxLines?: number;
  maxWidth?: number;
}) {
  const {
    text,
    fontSize = '14px',
    fontFamily = 'Outfit, sans-serif',
    lineHeight = 1.5,
    padding = 32,
    emptyWidth = 80,
    baseWidth = 160,
    maxLines = 3,
    maxWidth = 600
  } = options;

  let canvas: HTMLCanvasElement | null = null;
  let context: CanvasRenderingContext2D | null = null;

  // Initialize canvas immediately on client
  if (import.meta.client) {
    canvas = document.createElement('canvas');
    context = canvas.getContext('2d');
    if (context) {
      context.font = `${fontSize} ${fontFamily}`;
    }
  }

  /**
   * Calculate how many lines text needs at a given width
   */
  const calculateLines = (str: string, containerWidth: number): number => {
    if (!context) return 1;

    const words = str.split(/\s+/);
    let lines = 1;
    let currentLine = '';

    for (const word of words) {
      const testLine = currentLine ? `${currentLine} ${word}` : word;
      const metrics = context.measureText(testLine);
      
      if (metrics.width > containerWidth) {
        lines++;
        currentLine = word;
      } else {
        currentLine = testLine;
      }
    }

    return lines;
  };

  /**
   * Find optimal width where text fits in exactly maxLines
   */
  const findOptimalWidth = (str: string): number => {
    if (!context) return baseWidth;

    // Binary search for optimal width
    let left = baseWidth;
    let right = maxWidth;
    let optimalWidth = baseWidth;

    while (left <= right) {
      const mid = Math.floor((left + right) / 2);
      const availableWidth = mid - padding;
      const lines = calculateLines(str, availableWidth);

      if (lines <= maxLines) {
        // Text fits, try narrower
        optimalWidth = mid;
        right = mid - 1;
      } else {
        // Text doesn't fit, need wider
        left = mid + 1;
      }
    }

    return optimalWidth;
  };

  const measureText = (str: string): number => {
    // Return base width if context unavailable
    if (!context) return str.trim() ? baseWidth : emptyWidth;

    // Set font to match card styling
    context.font = `${fontSize} ${fontFamily}`;
    
    // Calculate available width at base width
    const availableWidth = baseWidth - padding;
    
    // Check how many lines we need at base width
    const linesNeeded = calculateLines(str, availableWidth);

    if (linesNeeded <= maxLines) {
      // Text fits in base width
      return baseWidth;
    } else {
      // Text overflows, find optimal width
      return findOptimalWidth(str);
    }
  };

  // Calculate initial width
  const initialText = text.value;
  const initialWidth = !initialText || initialText.trim() === ''
    ? emptyWidth
    : measureText(initialText);

  const width = ref(initialWidth);

  // Recalculate once target font is loaded to avoid wrong initial width
  if (import.meta.client && typeof document !== 'undefined' && (document as any).fonts) {
    const fonts: FontFaceSet = (document as any).fonts;
    const fontSpec = `${fontSize} ${fontFamily}`;
    const recalc = () => {
      const t = text.value;
      width.value = !t || t.trim() === '' ? emptyWidth : measureText(t);
    };

    // If the intended font isn't ready yet, re-measure when it is
    try {
      if (!fonts.check(fontSpec)) {
        // Recalc when all pending fonts are ready
        fonts.ready.then(() => recalc());
        // Additionally listen to loadingdone for robustness
        (fonts as any).addEventListener?.('loadingdone', recalc, { once: true });
      }
    } catch {
      // Some browsers may throw on fonts.check with custom stacks; ignore and fall back
      fonts.ready?.then(() => recalc());
    }
  }

  // Watch for text changes and update width
  watch(text, (newText) => {
    if (!newText || newText.trim() === '') {
      width.value = emptyWidth;
    } else {
      width.value = measureText(newText);
    }
  });

  return {
    width
  };
}