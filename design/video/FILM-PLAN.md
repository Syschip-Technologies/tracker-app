# Launch film: creative plan (T0044, draft for owner approval)

Status (2026-11-09): concept A, ~34 s master, narrator Kokoro af_heart (owner, 2026-11-09; Clara is af_bella with a
phone EQ). Built: `src/YearAgoFilm.tsx` (FilmWide, FilmTall, FilmWideStore), voice from `vo/generate.py`, scenes timed
from the voice. Hook cuts built. Music: Mixkit "Discover" (section 9); master 33.9 s. App Store preview built 2026-11-09 from the film's native edits.
Revision 2 (owner feedback and Astra, 2026-11-09), FilmWide only until the owner signs it off: no calendar date (the
viewer's "today" varies), no on-screen disclosures (owner places them elsewhere), music under the whole film, one
persistent phone, the card lifted out of the phone, and an end card that holds. Revision 3 (owner, 2026-11-09): a
calmer track, narrator slowed to 0.88 and even pauses between scenes, Life Setup shown through
"Add" and "Adding to your story..." to "Your story has begun", and time to read each journal tab. Revision 4: the owner's track
aligned to the cuts, and each product scene's final screen held longer. Revision 5: phone footage at natural speed,
no longer timed to the narrator (Life Setup shows recording, stop, processing, review, add, "Adding to your story"
and the new timeline), slower dissolves, and a staggered recede-and-rise into the end card. Revision 6: longer timeline and journal holds, the year-ago
line "And the beautiful moments of your life, are never lost.", an end card built on allmydays.co and iOS/Android
(no trial offer). Revision 7: "Visit allmydays.co", larger brand, Apple/Android glyphs, and no music join at the end
card. Revision 8 (approved by the owner for the production set): end card parts arrive one by one with the narrator,
"Available on web, iOS and Android". Production set: FilmWide (64.5 s), FilmTall, FilmWideStore, HookA-C (37.8-39.9 s)
and the landing encode, with the phone as large as each frame allows (9:16 kept some vertical padding). Life Setup
opens with the narrator's lead-in over the idle Record screen, then Clara as recording starts, a pause, and the rest
of the narration placed on the UI (owner). App Store preview (`AppStorePreview`, 886x1920, 29.5 s, H.264 30 fps,
stereo AAC 256 kbps), v2 directed with Astra after the owner rejected v1 (scenes too short, timeline without context,
weak ending): three beats with time to absorb each. The held, settled timeline then one slow scroll (6 s); Life Setup
as recording, the drafted list to review, the Add tap and "Your story has begun" (14.5 s); the Home year-ago card held
to the end (9 s). Design v4 after the owner's v3 review (the blue panel too bright, the
logo wanted above the caption, the recording beat's header cropped away): copy above the app (reading order, and clear
of the playback controls iOS lays over the lower edge) on a dark navy ground from the app's palette; a constant logo
lockup over the caption (Outfit 60 px, set line breaks, accent words in light blue); an iPhone (owner, v5 review: a generic body with metal
rim, side buttons and Dynamic Island, no maker's marks) with equal gaps to a two-line caption above and the frame edge
below, its 696x1506 screen showing the whole recording with a drawn 9:41 status bar and home indicator over the
recordings' blank system strips; the disclosure as a warm off-white card, without the logo, wider than the phone,
springing in over the app's tab bar for the last 3 s, so it reads as an overlay, not app UI.
The footage is one plate built from the
recordings by `capture/appstore-plate.sh`, holds included, so held and playing frames match. Music only, its main lift on the card. Poster frame about 1 s in. Astra also suggested
"Sequence shortened" and "Example account" labels; left out per the owner's choice for the film, for the owner to
decide. The storyboard below
predates these; the code is current.

## 1. Diagnosis of the current cut

The 30 s cut (`src/LaunchFilm.tsx`) is a competent feature tour: line, timeline, Life Setup, journal, card, privacy, CTA.
That is also its weakness.
- **No tension.** Seven beats, each saying "and it does this too". Nothing makes a stranger feel what they lose without it.
- **Borrowed hook.** "4,000 weeks in a life" is Oliver Burkeman's book title. It is abstract, it isn't ours, and it
  asks the viewer to do maths in the first second.
- **Silent.** Music with kinetic type is the default look for SaaS launch videos and doesn't stop a thumb on sound-on feeds.
- **The best proof comes last.** The 1-year card is the one moment a viewer can feel: "I wouldn't remember that." It
  sits at 19 s, after most viewers have left.

## 2. Brief

- **Audience:** people starting a new chapter (move, new job, relationship, milestone birthday), about 28–40. Thousands
  of photos, occasional notes, no coherent record.
- **Single-minded proposition:** *Your life is slipping into a camera roll. Keep the story.*
- **Reasons to believe, all shown with real captures:** a few minutes of talking becomes a draft you review (Life Setup);
  chapters and moments on one timeline (My Story); today in a line and a photo (Journal); a year-ago memory on an ordinary
  day (resurfacing).
- **Tone:** warm, unhurried, a little wry. A friend who kept the receipts, not an announcer. Never saccharine, never
  "unlock your potential".
- **Mandatories:** trial line ("7 days of Pro free. No card needed."), allmydays.co. The example-account and
  "Waits shortened" disclosures go beside the film (post text, landing caption), not in it (owner, 2026-11-09).
- **Never** (launch playbook): entries joining the timeline automatically; leading with "AI builds your timeline";
  "anonymous" AI or provider names; competitor comparisons; privacy beyond "we don't sell your data".

## 3. Concept, with recommendation

**Recommended: A, "A year ago today".** Open on a question every viewer fails: *"What were you doing a year ago today?"*
The film then shows how Clara can answer it, and closes the loop on her real 1-year card. It's participatory (the viewer
answers in their head), it leads with the product's most emotional and least copied feature, and the hook works on any
day it's posted.

Kept as social cuts, not the master:
- **B, "The ramble".** "My life story, from a five-minute ramble." It hooks hardest on curiosity, but leads with AI,
  which the playbook rules out for the master.
- **C, "The people".** "We remember the jobs. We forget the people." It is emotional and fits the people-heavy demo
  photos, but needs a strong opening frame.

## 4. Voice-over

- **Yes, with a narrator, not a fake customer.** A first-person AI voice presented as a real user reads as a
  testimonial (FTC endorsement rules), so the narrator speaks to "you". Clara is heard only *inside the product*, as
  the Life Setup input: a 2–3 s clip of her synthetic narration ("In June 2025, Joseph and I moved into our own
  place…") that the screen then turns into a draft. That is the film's magic moment, and it's audible.
- **Casting brief:** one narrator, early 30s, warm, conversational, slight smile, unhurried (about 150 words a minute),
  close-mic and intimate, no announcer lift at line ends. Audition three voices (two female, one male) on lines 1 and 3,
  and the owner picks by ear.
- **Tools (owner: free or trial credits only).** Licensed for commercial use at no cost:
  - **Google Cloud Text-to-Speech, Chirp 3 HD voices:** 1M characters free every month (the script is ~500), very
    natural; needs a Google Cloud project with billing enabled (no charge within the free tier). Gemini-TTS in the
    same service takes style prompts ("warm, unhurried, slight smile") and is covered by new-account trial credits.
  - **Kokoro-82M**, open source (Apache 2.0), runs locally, no account; good, less expressive.
  - Not usable: ElevenLabs' free plan (non-commercial and needs an "elevenlabs.io" credit); its $6 Starter month
    stays the paid fallback. Gemini's free API tier has style control, but its commercial terms for free-tier
    output are unclear, so not without reading them first. edge-tts: scratch only.
  - Captions: Chirp 3 HD has no word timings, so timings come from a forced alignment of the final audio.
- **Disclosure:** the post text says the narration and Clara's voice are AI-generated. On screen, the small example
  line becomes "Example account, fictional entries and voice".
- **Sound-off first:** most feed autoplay is muted and the landing page autoplays muted. Every line is also on screen
  (burned-in captions on social, kinetic supers on the landing cut), so the film works without sound and gets better
  with it.

## 5. Script and storyboard (master, about 34 s, 16:9 and 9:16)

| Time | Picture | Voice-over | On screen | Sound |
|---|---|---|---|---|
| 0:00–0:03 | Cold open, no fade from black: Clara's beach photo heavily blurred, a date rolls in: **5 November 2026** | "What were you doing a year ago today?" | The question, large | Room tone, one soft tick |
| 0:03–0:07 | Her real photos (licensed demo set) shuffle into an endless grid that greys and blurs as it scrolls | "Most of us can't say. The days blur together." | — | Paper flutter, low |
| 0:07–0:15 | Phone rises: Life Setup, **Record**. Clara's live voice for 2 s with a waveform drawn from that audio, then the draft fills and the review scrolls | "So start with what you remember. Say it, or type it. Review the draft, and add it to your story." | "Waits shortened" | **Clara's clip**, then music enters on "So start" |
| 0:15–0:20 | My Story scroll; the chapter strip "Joseph ❤ Clara, 4Y 8M" slides in; push in on *Moving in together* | "Your chapters and moments, on one private timeline." | — | Music lifts |
| 0:20–0:25 | Journal, Sat 31 Oct: summary, the witch photo, the entry text lifted and enlarged | "Then keep today. A line, a photo, how it felt." | — | Soft UI taps on real taps only |
| 0:25–0:30 | Home. The date rolls back a year (5 Nov 2026 → 2025) and lands on the real card: *Florida, day one: beach, fries and zero plans*, 1 year ago | "And one ordinary Thursday, last year finds you." | — | Music drops out, then swells on the card |
| 0:30–0:34 | End card: mark and wordmark, CTA | "All My Days. Keep your days. See your story." | Start your free trial · 7 days of Pro, no card needed · allmydays.co · We don't sell your data | Button, resolve |

The script is about 75 words. The bookend matters: the question at 0:00 is answered by the card at 0:28, so the film
feels finished rather than listed.

## 6. Design language

- **The timeline spine.** The vertical line and dots from My Story are the film's thread. They draw down from the hook,
  carry the transition between scenes, and end as the line under the CTA.
- **The date roller.** An odometer-style date in Outfit Bold, used twice: opening on today, and rolling back exactly
  one year for the card. It's the one memorable graphic and doubles as the thumbnail.
- **The voice waveform.** Drawn from Clara's actual audio (`@remotion/media-utils`), so the sound visibly becomes the
  draft.
- **Lifted UI.** Real captured cards enlarged beside the phone for legibility (journal text, the anniversary card).
  Never invented UI.
- **Palette and type.**
  - App dark navy ground, brand blue for action, and the Story phase colours (red, amber, teal, berry) as accents,
    since they're already the app's visual language.
  - Outfit for supers and captions (two to four words a chunk); Source Sans 3 only inside the captured UI.
- **Camera.** Slow push-ins and one whip transition at most (with `@remotion/motion-blur`), plus light film grain for
  warmth. No 3D device spins or glossy reflections.

## 7. Formats and cuts

| Deliverable | Spec | Audio |
|---|---|---|
| Master 16:9 | 1920×1080, 30 fps, about 34 s | Voice-over, music, sound effects |
| Master 9:16 | 1080×1920; captions and supers kept out of the bottom 20 % and right 15 % (feed UI) | Same |
| Landing encode | 16:9, muted autoplay with an unmute control, supers instead of captions, ≤4 MB | Voice-over available on unmute |
| 3 hook cuts, 9:16, about 21 s (`HookA`–`HookC`) | Openings (owner, 2026-11-09): A "What were you doing a year ago today?"; B "Talk for a minute. Get the first draft of your life story." over a recording waveform; C "Thousands of photos of the people you love. Almost none of the story." over the photo wall as it blurs. Shared body: Clara's input and the Life Setup draft ("Say what you remember. Review the draft, and add it to your story."), the year-ago card, the CTA | Voice-over plus captions |
| Google Play promo | The 16:9 master on YouTube (unlisted), store end card: no price, trial line or web address (Play's payments rules) | Voice-over, music |
| App Store preview | A re-edit of the master, not a new production: iPhone screen captures only (no device frame, desktop, photo grid or logo animation), 886×1920, 25–30 s, captions; no price, trial line or web address; the voice-over is optional because previews autoplay muted | Music (voice-over optional) |
| Creator kit | Clean sequences, no-voice and no-music stems, the script | — |

## 8. Engagement mechanics

- **The first frame is the thumbnail:** the question over the blurred beach photo. Motion starts at frame 0, with no
  logo intro and no fade from black.
- **A new visual every 1.5–2 s,** and the voice never more than about 1 s silent before the end card.
- **Loopable 9:16 cuts:** the last frame's date matches the first, so Reels and Shorts loops feel seamless.
- **Post text** repeats the hook as a question ("What were you doing a year ago today? 👇"), the tracked link per
  the playbook's UTM scheme, and the AI disclosure.
- **Judged per the playbook:** 3-second hold and average watch time pick the hook. Link clicks and trial starts
  (counted server-side by placement) pick the channel. Cash collected decides spend.

## 9. Sound and mix

- **Music:** the owner's pick, "Upbeat Piano" (atlasaudio; source and licence in `music.json`), after "Discover"
  (too energetic, violin-led) and "Home". It cycles C F Am G in 8-bar phrases; the film keeps that harmony intact. Its
  first lift lands on the cut into My Story and its main lift as the year-ago card lands; whole chord pairs repeat where
  the film's run-up is longer than the track's. Under the end card the take simply continues, held at its ducked level from
  the year-ago line, and fades over the last 4 s. Two earlier versions joined the track's closing bars instead; that
  dropped its bass and read as a cut however the join was made (Astra measured it). Repeat joins are short equal-power
  overlaps just ahead of the downbeat.
  Scene tails in `filmTimeline.ts` carry the alignment; re-check `music.json`'s map if a line or footage changes.
  Levels matched by measurement (body -16.5 LUFS before ducking; an opening louder than -25 LUFS is brought down).
  - Choose it *to the voice-over*: 85–100 BPM, piano, plucks or soft pulse, little melody in the voice's range, with
    a clear lift we can land at 0:15 and a drop before the card.
  - Ducked under the voice by frame-level volume curves in Remotion (deterministic, no sidechain guesswork).
- **Sound effects:** two only, synthesized by `vo/sfx.py`: a soft breath of air as the card leaves the phone and a muted
  button pop. Cut sounds were dropped (owner: the scene-change whoosh was too aggressive); the music carries the cuts.
- **Master:** ffmpeg `loudnorm` to −14 LUFS integrated, −1 dBTP for social; the landing encode the same; creator stems
  unprocessed.

## 10. Tooling

- **Have:** Remotion 4.0.537 (`@remotion/cli`, `fonts`, `media`); compositions `FilmWide`, `FilmTall`, `AppStorePreview`;
  `render.mjs` (resolves footage by role, `--final` refuses stand-ins, `--stills`); device frames; Playwright capture
  scripts; `iphone-ingest.sh`; ffmpeg; edge-tts.
- **Add, pinned to 4.0.537:**
  - `@remotion/captions` (TikTok-style word captions from the TTS timings);
  - `@remotion/transitions` (`TransitionSeries` for the spine wipes);
  - `@remotion/media-utils` (the waveform);
  - `@remotion/motion-blur` (the single whip);
  - `@remotion/layout-utils` (`fitText` so supers never overflow).
- **Voice pipeline:** `script.json` (lines and direction), then a TTS call per line saved with its timings under
  `_ops/video/vo/`. Scene lengths are computed from the voice-over, never hand-timed, so changing a word re-flows the cut.

## 11. Process and checkpoints

1. **Owner approves** this brief, concept A, and the voice-over decision (Checkpoint 1, revised).
2. **Casting:** three voices on two lines, about 15 minutes of agent time; the owner picks one.
3. **Animatic:** the full timing with the chosen voice (or a scratch voice), current footage, rough supers, temp music;
   the owner reviews at 16:9 and 9:16. Every claim is checked against the never list.
4. **Native Life Setup** footage swapped in, music picked to the animatic, then the final voice with timings.
5. **Online:** design pass, captions, sound design, mix, the three hook cuts, the landing encode, the App Store cut.
6. **QA:** sound-off watch, 1-second thumbnail test, phone-size legibility, safe zones, loudness, file sizes, a claims
   pass. Then owner sign-off (Checkpoint 3).

About 2–3 agent days after the take arrives, plus owner reviews at steps 1–3 and 6.

## 12. Owner decisions

1. Settled 2026-11-05: concept A, an AI narrator (free or trial credits), a ~34 s master.
2. Settled 2026-11-09: narrator Kokoro af_heart. App Store preview edits postponed.
3. Settled 2026-11-09: hook cut body and openings (section 7); free music with a lift and a drop.
4. Owner check by ear: "Discover" or one of the three auditions (`renders/audition/`).
