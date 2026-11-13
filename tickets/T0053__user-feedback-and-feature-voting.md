# Ticket T0053 — User feedback and feature voting

Type: ui+api
Created: 2026-11-13 13:05

## Status

_As of 2026-11-13._ **Parked (owner): to consider later; nothing is approved to build yet.** Revisit at the K29 review, about four weeks after public release, once there are roughly 100 or more active users.

From the owner's 2026-11-13 idea of a low-friction site where people propose and vote on features, without a sign-in step, and with votes from non-users, free/trial users and paying users kept apart. My advice:

- **Support stays email** (`operator-10@example.invalid`). A forum or GitHub Issues adds little until there's volume. GitHub also needs an account, and its issues are public, so journal users may post private content.
- **Votes measure how popular a request is, not willingness to pay.** At launch volume a board is either empty or dominated by a few loud voices. Ask at decision moments first.
- **Buy a hosted board, don't build one:** Canny, Featurebase or Frill, or Fider self-hosted. Hosted tools bring search, duplicate merging, sign-in through our own app, anonymous votes and a roadmap.
- **Cookies alone can't tell paying users from visitors.** Signed-in voters are identified through their existing app session (no extra sign-in); visitors vote with an anonymous cookie, counted separately as a hint only.

**Decisions needed at revisit:** which parts to do (A–C below), the vendor and its privacy-policy entry, and whether the board is public or in-app only.

## User Summary

- Users can tell us what's missing and what nearly stopped them, at the moments that matter.
- Later, users can suggest and vote on features in a board with good search. Paying users' votes are visible separately.

## Worker Instructions

### Scope

Candidate parts. The owner picks among them at the revisit:

- **A. Decision-moment questions:** ask one in-app question, with the person's plan attached on the server, at three moments:
  - when a trial ends without a purchase ("What almost stopped you?");
  - when someone cancels;
  - after about 30 days of Pro ("What's missing?").
- **B. In-app "Contact support":** opens an email or form that automatically includes the app version, platform and plan, so support doesn't have to ask.
- **C. A hosted feature board inside the app:**
  - signed-in users are identified through their app session, with their plan (free, trial or Pro) passed from our server;
  - anonymous visitors can vote with a cookie, and their votes are counted apart;
  - a search box sits before the "new idea" form, to cut duplicates.
- **Out:**
  - a custom-built board;
  - a community forum;
  - GitHub Issues for users;
  - promising requests on a public roadmap without the owner's approval.

### Decisions and dependencies

- **Settled (owner, 2026-11-13):** parked until after launch. Support stays email until volume justifies more.
- **Open:**
  - which of A–C to do, and in what order (owner, at the K29 review);
  - which vendor, and whether the board is public or in-app only (owner);
  - who moderates it, and how often (owner).
- **Prerequisite:**
  - a hosted vendor must be added to the Privacy Policy's Service providers section before launch (`docs/legal-launch.md`, `/privacy#service-providers`);
  - any cookie used for voting must stay within our consent rules: no analytics or tracking without consent.

### Acceptance criteria

To be written when the ticket is picked up and its scope is chosen.
