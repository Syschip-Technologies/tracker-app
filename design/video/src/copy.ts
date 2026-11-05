// The film's on-screen words (copy deck). The owner approves these with the animatic (T0044 Checkpoint 1).
// Rules (docs/landing-strategy.md, launch-marketing.md): never imply the short Life Setup input built the mature
// archive, never claim entries join the story automatically, narrow privacy wording only.
export const copy = {
  hook: { lead: '4,000 weeks in a life.', accent: 'Keep your best moments.' },
  begin: { lead: 'Start with', accent: 'a few memories.', sub: 'Speak or type them. Review, then add them to your story.' },
  today: { lead: 'Keep', accent: 'today.', sub: 'A line, a photo, how the day felt.' },
  rediscover: { lead: 'Rediscover', accent: 'what mattered.', sub: 'Memories return on ordinary days.' },
  privacy: { lead: 'Private, and yours.', accent: "We don't sell your data." },
  cta: { action: 'Start your free trial', note: '7 days of Pro. No card needed.', site: 'allmydays.co' },
  disclosures: {
    example: 'Example account with fictional entries',
    waits: 'Waits shortened'
  }
} as const;
