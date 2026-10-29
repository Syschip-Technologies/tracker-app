/**
 * Invariants:
 * Settings parity: web tabs and mobile rows share section ids, labels, icons, grouping and order; equivalent option rows keep the same relative order. Account owns identity, birth date, life span, account time zone, export/delete and sign out; My Story owns date-display time zone and presentation; Privacy owns optional analytics and the policy links (public legal pages via useLegalLink; native opens them in the system browser).
 * normalizeOptionsSectionId maps legacy ids (views:*, profile, notifications) and falls back to 'appearance'; mobile URL slugs differ from ids (account -> profile, reminders -> notifications).
 * Keep intentional platform-only controls and independent per-platform defaults/storage (journal coloring and writing size, habit grouping, Story progress). Copy is sentence case.
 */
import { appIcons } from './appIcons';

export type OptionsSectionId = 'appearance' | 'journal' | 'habits' | 'story' | 'account' | 'reminders' | 'billing' | 'privacy';

export const OPTIONS_MODAL_SIZE_CLASS = 'w-[calc(100vw-2rem)] max-w-4xl h-[78dvh] max-h-[85dvh]';

export const OPTIONS_NAV_GROUPS: Array<{
  label: string;
  items: Array<{ id: OptionsSectionId; label: string; icon: string }>;
}> = [
  {
    label: 'Customise',
    items: [
      { id: 'appearance', label: 'Appearance', icon: 'i-lucide-paintbrush-vertical' },
      { id: 'journal', label: 'Journal', icon: appIcons.journal },
      { id: 'habits', label: 'Habits', icon: appIcons.habits },
      { id: 'story', label: 'My Story', icon: appIcons.story }
    ]
  },
  {
    label: 'Account',
    items: [
      { id: 'account', label: 'Account', icon: 'i-lucide-user' },
      { id: 'reminders', label: 'Notifications', icon: 'i-lucide-bell' },
      { id: 'billing', label: 'Plan and usage', icon: 'i-lucide-credit-card' },
      { id: 'privacy', label: 'Privacy', icon: 'i-lucide-shield-check' }
    ]
  }
];

export const mobileSettingsSectionPath = (id: OptionsSectionId): string => (
  `/app/settings/${id === 'account' ? 'profile' : id === 'reminders' ? 'notifications' : id}`
);

export const settingsSectionLabel = (id: OptionsSectionId): string => (
  OPTIONS_NAV_GROUPS.flatMap(group => group.items).find(item => item.id === id)!.label
);

const OPTIONS_SECTION_IDS = new Set<OptionsSectionId>(OPTIONS_NAV_GROUPS.flatMap(group => group.items.map(item => item.id)));

export function normalizeOptionsSectionId(saved: string): OptionsSectionId {
  if (saved.startsWith('views:')) {
    const view = saved.slice('views:'.length);
    if (view === 'journal' || view === 'habits' || view === 'story') return view;
  }
  if (saved === 'profile') return 'account';
  if (saved === 'notifications') return 'reminders';
  return OPTIONS_SECTION_IDS.has(saved as OptionsSectionId) ? saved as OptionsSectionId : 'appearance';
}
