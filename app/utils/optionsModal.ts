import { appIcons } from './appIcons';

export type OptionsSectionId = 'appearance' | 'journal' | 'habits' | 'story' | 'account' | 'reminders' | 'billing';

export const OPTIONS_MODAL_SIZE_CLASS = 'w-[calc(100vw-2rem)] max-w-4xl h-[78dvh] max-h-[85dvh]';

export const OPTIONS_NAV_GROUPS: Array<{
  label: string;
  items: Array<{ id: OptionsSectionId; label: string; icon: string }>;
}> = [
  {
    label: 'Customise',
    items: [
      { id: 'appearance', label: 'Appearance', icon: 'i-lucide-palette' },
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
      { id: 'billing', label: 'Plan & Usage', icon: 'i-lucide-credit-card' }
    ]
  }
];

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
