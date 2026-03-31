const ICON_RULES: Array<{ icon: string; keywords: string[] }> = [
  { icon: 'i-lucide-dumbbell', keywords: ['gym', 'exercise', 'workout', 'lift', 'strength', 'squat', 'bench', 'deadlift'] },
  { icon: 'i-lucide-sparkles', keywords: ['meditat', 'mindful', 'breath', 'gratitude', 'calm', 'focus'] },
  { icon: 'i-lucide-book-open', keywords: ['read', 'book', 'study', 'learn', 'course'] },
  { icon: 'i-lucide-glass-water', keywords: ['water', 'hydrate', 'hydration'] },
  { icon: 'i-lucide-smartphone', keywords: ['phone', 'screen', 'social media', 'instagram', 'youtube'] },
  { icon: 'i-lucide-moon-star', keywords: ['sleep', 'bed', 'rest', 'night'] },
  { icon: 'i-lucide-footprints', keywords: ['walk', 'walking', 'steps', 'run', 'running', 'jog', 'jogging'] },
  { icon: 'i-lucide-apple', keywords: ['food', 'meal', 'eat', 'eating', 'diet', 'junk', 'snack', 'calorie'] },
  { icon: 'i-lucide-pill', keywords: ['medicine', 'vitamin', 'supplement', 'medication', 'meds'] },
  { icon: 'i-lucide-laptop', keywords: ['deep work', 'hours worked', 'work', 'coding', 'computer', 'laptop'] },
  { icon: 'i-lucide-flame', keywords: ['fast', 'fasting'] },
  { icon: 'i-lucide-coffee', keywords: ['coffee', 'caffeine'] },
  { icon: 'i-lucide-heart-pulse', keywords: ['health', 'cardio', 'pulse', 'heart'] },
  { icon: 'i-lucide-target', keywords: ['goal', 'target', 'protocol', 'routine'] }
];

export function resolveHabitIcon(title: string, description?: string | null): string {
  const haystack = `${title} ${description || ''}`.toLowerCase();
  let best: { icon: string; score: number } | null = null;

  for (const rule of ICON_RULES) {
    const score = rule.keywords.reduce((sum, keyword) => (
      haystack.includes(keyword) ? sum + Math.max(1, keyword.length) : sum
    ), 0);

    if (!score) continue;
    if (!best || score > best.score) {
      best = { icon: rule.icon, score };
    }
  }

  return best?.icon || 'i-lucide-check-square';
}
