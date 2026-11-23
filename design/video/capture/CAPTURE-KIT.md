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

## A. Native test: done (4 Nov)

It showed that a year-only or season-only date ("2014 to 2018", "the fall of 2018") leaves a phase undated and
unticked, so the script below now says every month. Life Setup for the film was then captured by the agent in the
browser phone shell (owner, 4 Nov), and on 5 Nov retaken through Record with a synthetic voice reading the script:
a clean 9-item draft, nothing to fix.

## B. Capture day: today, Thursday 5 November

The 4 Nov window was missed, so the archive moved to a fresh account, **`archive-1105`**
(`rohit85.mm+demo-archive-1105@gmail.com`; password in `accounts.json` under that key). The old `archive` account
is no longer used. The app's "today" is New York time, so record everything **before 10:29 IST Fri 6 Nov**
(best: this evening IST). The agent seeds the account once you confirm its email, then checks Home shows the
**1 year ago** Florida card (5 Nov 2025) and that Sat 31 Oct is the Halloween party. Don't open the account
before the agent says it's ready, and don't split the session across 10:29 IST tomorrow.

Sign in before you start each recording. Hold every screen still for 2–3 seconds before and after each move; slow, deliberate scrolls. One recording per shot.

| # | Account | Record | Screenshots |
|---|---|---|---|
| 1 | archive-1105 | Sign in, then start recording on Home with the **1 year ago** Florida card: hold 3 s, tap the card, hold 3 s, back. | Home with the card |
| 2 | archive-1105 | **My Story**: hold 2 s at the top, scroll slowly through 4–5 cards (about 6 s), tap **Moving in together**, hold 3 s, close. | Story top; the open memory |
| 3 | archive-1105 | **Journal** › **Sat 31 Oct** (Megan's Halloween party): Summary 2 s, **Media** 3 s, **Journal** 2 s. | Each tab |
| 4 | archive-1105 | Sign out. | — |
| 5 (optional, App Store cut only) | rehearsal | Apple's preview must be a native recording. Sign in with `rohit85.mm+r@gmail.com` (password in `accounts.json` under `rehearsal`) before recording; welcome screen 2 s, **Start my story**, birth date 17 April 2000, **Record**, read the script below, stop, keep recording through the wait, scroll the review slowly, **Add**, hold 3 s on My Story. Skip it and the App Store cut drops that beat. | Review list |

Shot 5 runs once per empty Story; it has no date dependency. Use the `rehearsal` account (created 8 Nov, Pro,
Story empty, welcome re-armed after the confirmation link used it); it is new to the phone, so no reinstall is needed.
The welcome is offered once per account (opening it anywhere, even the confirmation link in a browser, uses it up), so
before any retry the agent resets the account (owner approves) and the TestFlight app is reinstalled (the phone also
remembers the answer locally). If it lands on Today or goes wrong, tell the agent rather than retrying.

After each shot, check the recording plays and is complete. Copy everything to the folder and tell the agent; it
checks each file before you put the phone down.

## Life Setup script (Clara, about 45 seconds)

Read naturally; small slips are fine. Say every month: the app leaves a year-only or season-only date blank
("2014 to 2018", "the fall of 2018"), and a phase without dates arrives unticked in the review.

> From August 2014 to May 2018 I was a cheerleader in high school, and I loved it. I started college in August 2018
> and graduated in May 2022. That February, on Valentine's Day, Joseph and I started dating, and we're still
> together. In September 2023 I was maid of honour at my best friend Megan's wedding. In June 2025 Joseph and I
> moved into our own place with our dogs, Bruno and Luna. Last November the girls and I finally took our Florida
> trip. And this September I was promoted to project lead.

Expected review (checked through the same extraction on 4 Nov): three dated phases (High school cheerleader,
College, Dating Joseph, ongoing) and four memories, all ticked, nothing to fix. If any item shows a yellow warning,
stop recording and tell the agent before tapping Add.

If speaking fails, type the same text instead (the film says "speak or type").
