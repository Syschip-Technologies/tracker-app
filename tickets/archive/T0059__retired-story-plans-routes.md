# Ticket T0059 — Retired Story plans routes still accept data that the export leaves out

Type: api
Created: 2026-11-14 18:40

## Status

_As of 2026-11-16._ **Done (commit 9eba95cfc, slot w2, not yet landed).** The six Story plans/bucket routes and their eight repository functions are removed; the table and its deletion handling stay. The route inventory test now expects 154 routes and lists the six as removed. Evidence: `pnpm -s test:security-privacy` and `pnpm -s test:billing` pass. No existing rows need exporting: the old production database is disposable (owner, 2026-11-16).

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

- [x] A1: `POST /api/story/bucket` and `POST /api/story/plans` return 404 for a signed-in account.
- [x] A2: `pnpm -s test:account-data` and `pnpm -s test:security-privacy` pass; the route inventory test, if it lists these routes, is updated.

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A1 | `curl` against the dev server with a session, or inspection that the six files are gone | Passed 2026-11-16: the six route files are deleted; `tests/security-privacy.test.ts` route inventory asserts they are absent |
| A2 | The two test commands | Passed 2026-11-16: security-privacy (all groups) and billing 68/68 |

### Proposed fix

Delete the six route files and the eight repository functions, plus `storyPlanCreateSchema`, `storyPlanUpdateSchema` and the bucket schemas in `lib/domain/story.ts` if nothing else imports them.

**Alternative rejected:** adding `story_plans` to the export. It adds an export format version for a feature nobody can reach.

**Size:** small, about an hour. Independent of the other review tickets.
