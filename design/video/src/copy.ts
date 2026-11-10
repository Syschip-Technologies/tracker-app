// The films' on-screen words besides the voice-over captions (copy deck). The owner approves these with the animatic.
// Rules (docs/landing-strategy.md, launch-marketing.md): never imply the short Life Setup input built the mature
// archive, never claim entries join the story automatically, narrow privacy wording only.
export const copy = {
  film: {
    claraLabel: 'Clara, in Life Setup', recording: 'Recording',
    headline: ['Keep your days.', 'See your story.'],
    platforms: { lead: 'Available on', web: 'web,', ios: 'iOS', and: 'and', android: 'Android' },
    privacy: "We don't sell your data. Pinky promise."
  },
  cta: { visit: 'Visit allmydays.co' },
  // App Store preview captions (no other platforms, price or trial: App Review 2.3); `\n` is a set line break and
  // *...* the accent-coloured words.
  preview: {
    timeline: 'Your life, on\n*one private timeline.*',
    speak: 'Speak or type\n*a few memories.*',
    review: '*Review* before adding.',
    begun: 'Your first memories,\n*in place.*',
    rediscover: 'Rediscover\n*a year ago.*',
    promise: 'Keep your days.\n*See your story.*',
    // Apple: a preview must disclose a required login or a subscription model (footage or end frame).
    disclosure: { title: 'Account required', body: 'Free trial, then a subscription for full access.' }
  },
  disclosures: {
    example: 'Example account with fictional entries',
    waits: 'Waits shortened'
  }
} as const;
