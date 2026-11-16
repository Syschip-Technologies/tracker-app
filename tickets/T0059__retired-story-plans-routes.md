# Ticket T0059 — Retired Story plans routes still accept data that the export leaves out

Type: api
Created: 2026-11-14 18:40

## Status

_As of 2026-11-14._ **Not started. Found by the pre-launch review (`_ops/research/2026-11-14-prelaunch-review.md`, finding 5). Severity: low.**

Six API routes still write to the `story_plans` table. No screen uses them, and the account export does not read that table. Anything written through them is deleted with the account but never exported, which breaks the "export everything" promise for a caller who uses the API directly.

Preview holds no such rows (`SELECT count(*) FROM story_plans` returned 0 on 2026-11-14). Production has not been checked. Removing the routes stops new writes but does not export rows that already exist.

**Decisions needed (owner):** if production has rows (check after T0055 and the K2 decision), keep them out of the export, or export them? If production is replaced by a fresh database (K2), the question goes away.

## User Summary

- No effect on anyone using the app today.
- After this ticket, every table a signed-in person can write to is in the export.

## Worker Instructions

### Scope

- In: remove the six routes and the repository functions only they use.
- Out: dropping the `story_plans` table or its deletion handling. A migration is not needed.

### Owners and contracts

- Routes: `server/api/story/bucket/index.post.ts`, `server/api/story/bucket/[id]/index.put.ts`, `server/api/story/bucket/[id]/index.delete.ts`, and the same three under `server/api/story/plans/`.
- `server/db/repositories/story.ts`: `listBucketItems` (1317), `createBucketItem` (1329), `updateBucketItem` (1356), `deleteBucketItem` (1392), `listPlans`, `createPlan`, `updatePlan`, `deletePlan` (1401-1420).
- `docs/account-data-ownership.json:16`: `"story_plans": "delete-retired-legacy-export-only"`.
- `server/utils/accountDeletionJobs.ts` `ACCOUNT_DELETION_DATABASE_TABLES`: keeps `story_plans`.

### Evidence

- No client calls: `grep -rn "story/bucket\|story/plans" app` finds nothing.
- No export read: `grep -n "storyPlans\|story_plans" server/db/repositories/accountExports.ts server/utils/accountExportJobs.ts` finds nothing.
- The routes are live for any signed-in account: each calls `requireUserId` and then the repository function.

### Acceptance criteria

- [ ] A1: `POST /api/story/bucket` and `POST /api/story/plans` return 404 for a signed-in account.
- [ ] A2: `pnpm -s test:account-data` and `pnpm -s test:security-privacy` pass; the route inventory test, if it lists these routes, is updated.

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A1 | `curl` against the dev server with a session, or inspection that the six files are gone | Pending |
| A2 | The two test commands | Pending |

### Proposed fix

Delete the six route files and the eight repository functions, plus `storyPlanCreateSchema`, `storyPlanUpdateSchema` and the bucket schemas in `lib/domain/story.ts` if nothing else imports them.

**Alternative rejected:** adding `story_plans` to the export. It adds an export format version for a feature nobody can reach.

**Size:** small, about an hour. Independent of the other review tickets.
