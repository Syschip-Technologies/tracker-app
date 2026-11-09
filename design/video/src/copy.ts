// The films' on-screen words besides the voice-over captions (copy deck). The owner approves these with the animatic.
// Rules (docs/landing-strategy.md, launch-marketing.md): never imply the short Life Setup input built the mature
// archive, never claim entries join the story automatically, narrow privacy wording only.
export const copy = {
  film: {
    claraLabel: 'Clara, in Life Setup', recording: 'Recording',
    headline: ['Keep your days.', 'See your story.'],
    platforms: { lead: 'Available on', ios: 'iOS', and: 'and', android: 'Android' },
    privacy: "We don't sell your data.",
    promise: 'Pinky promise.'
  },
  cta: { visit: 'Visit allmydays.co' },
  disclosures: {
    example: 'Example account with fictional entries',
    waits: 'Waits shortened'
  }
} as const;
