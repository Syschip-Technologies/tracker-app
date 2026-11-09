// The films' on-screen words besides the voice-over captions (copy deck). The owner approves these with the animatic.
// Rules (docs/landing-strategy.md, launch-marketing.md): never imply the short Life Setup input built the mature
// archive, never claim entries join the story automatically, narrow privacy wording only.
export const copy = {
  film: {
    claraLabel: 'Clara, in Life Setup', recording: 'Recording',
    headline: ['Keep your days.', 'See your story.'],
    trial: '7 days of Pro free. No card needed.',
    privacy: "We don't sell your data."
  },
  cta: { action: 'Start your free trial', site: 'allmydays.co' },
  disclosures: {
    example: 'Example account with fictional entries',
    waits: 'Waits shortened'
  }
} as const;
