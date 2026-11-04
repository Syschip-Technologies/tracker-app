# Launch film capture kit (T0044)

Owner steps for the iPhone footage. Everything else (seeding, web captures, editing, renders) is agent work.
Passwords for every demo account are in `_ops/demo/accounts.json` on the dev machine (open it in Windows Explorer at
`\\wsl$\Ubuntu\home\myuser\projects\tracker-app\_ops\demo\accounts.json`); never paste them into chat.

## Phone setup (both sessions)

- Your current TestFlight build (any from late October on; it runs on the preview backend). Tell the agent its version
  and build number. PR #90 changed only the example cards on empty screens, which no shot shows, so no new build is needed.
- Settings: Dark mode on; Display Zoom Standard; Text Size default; Bold Text off; Language English (US is fine).
- A Focus (Do Not Disturb) on, Wi-Fi on, battery above 50 %, Low Power Mode off (it can drop the frame rate).
- Control Centre › long-press Screen Recording › Microphone **off**. Life Setup still hears you through its own microphone.
- Lock to portrait. Don't change the clock. Take screenshots with side + volume-up, separately from recordings.
- Transfer originals only: USB cable to the Windows PC, File Explorer › Apple iPhone › Internal Storage › DCIM, copy the
  files into `C:\Users\rohit\allmydays-capture\`. No WhatsApp, Telegram or email (they recompress).

## A. Native test first (about 10 minutes, account `rehearsal-empty`)

1. Start a screen recording, open the app, sign in with `rohit85.mm+demo-rehearsal-empty@gmail.com`.
2. Tap **Start my story**. Birth date **17 April 2000**.
3. Tap the microphone (allow access), read the Life Setup script below at a natural pace, stop.
4. Let it process (keep recording through the wait), scroll slowly through the review, tap **Save all**, wait 3 s on My Story.
5. Stop the recording; copy it to the folder above and tell the agent.

The agent checks the resolution and frame rate, that the app heard you while the screen was recording, and how the
draft reads (a few minutes). Start B once it says go.

## B. Capture day: today, Wednesday 4 November

The app's "today" for the demo accounts is New York time, so everything must be recorded **before 10:29 IST Thu
5 Nov** (best: this evening IST). Both accounts are already seeded for today and checked: archive Home shows the
**1 year ago** Florida card (4 Nov 2025) and Sat 31 Oct is the Halloween party. After 10:29 IST tomorrow the card
changes and the archive needs a fresh account, so don't split the session across that time. Use the demo accounts
only on the phone until the session is done.

Hold every screen still for 2–3 seconds before and after each move; slow, deliberate scrolls. One recording per shot.

| # | Account | Record | Screenshots |
|---|---|---|---|
| 1 | archive | Sign in. Home opens with the **1 year ago** Florida card: hold 3 s, tap the card, hold 3 s, back. | Home with the card |
| 2 | archive | **My Story**: hold 2 s at the top, scroll slowly through 4–5 cards (about 6 s), tap **Moving in together**, hold 3 s, close. | Story top; the open memory |
| 3 | archive | **Journal** › **Sat 31 Oct** (Megan's Halloween party): Summary 2 s, **Media** 3 s, **Journal** 2 s. | Each tab |
| 4 | archive | Sign out. | — |
| 5 | beginning | Sign in with `+demo-beginning`. Hold 2 s on the welcome screen, **Start my story**, birth date 17 April 2000, microphone, read the script, stop. Keep recording through processing. Scroll the review slowly, hold 3 s, **Save all**, hold 3 s on My Story. | Review list; resulting My Story |

Shot 5 can't be repeated on the same account (it is the first run). If it goes wrong, stop and tell the agent: it
creates a spare empty account (one confirmation click).

After each shot, check the recording plays and is complete. Copy everything to the folder and tell the agent; it
checks each file before you put the phone down.

## Life Setup script (Clara, about 60 seconds)

Read naturally; small slips are fine.

> I grew up with my little brother Ethan. In high school, from 2014 to 2018, I was a cheerleader, and I loved it.
> I started college in the fall of 2018 and graduated in May 2022. That February, on Valentine's Day, Joseph and I
> started dating. In September 2023 I was maid of honour at my best friend Megan's wedding. In June 2025 Joseph and I
> moved into our own place with our dogs, Bruno and Luna. Last November the girls and I finally took our Florida
> trip. And this September I was promoted to project lead.

If speaking fails, type the same text instead (the film says "speak or type").
