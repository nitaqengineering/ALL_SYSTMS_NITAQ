# CRM team-load protection — 2026-12-14

## Changes and limits

- Retain the global transaction lock that protects receipts, absent-row insertion and cross-record authorization. Replace waiting for that lock with a try-lock that responds PT503 immediately when occupied. The HTTP request releases its connection; it does not wait in the API pool behind another employee. CAS conflicts still return PT409 and never overwrite a stale record.
- Retry only the explicit PT503 busy response, with the original operation UUID and immutable payload, at most three retries/four attempts. Delay before retries: 600/1200/2400 ms plus 0–599 ms jitter. Check the signed-in actor before every attempt. Network uncertainty, validation/permission errors and genuine conflicts are not automatically retried. On exhaustion retain the queue/journal and show the existing retry control.
- Repeated SIGNED_IN for an already-ready same-user session and TOKEN_REFRESHED update the session without rereading the entire CRM or retrying a refused queue. Reauthentication after sign-out retains the original-actor recovery guard.
- A queued edit now has a first-edit 600 ms save deadline. Incoming colleague updates cannot continually reset this deadline. Idle cloud renders and paused failed queues schedule no saves.

Production SQL applied to CRM only: `database/crm/20261214074431_crm_team_load_guard.sql`. Verified try-lock present, serialization retry code absent, anonymous save execution denied. No records, users, grants or pending journals were changed by the migration. Apply after `20261214072452_crm_conflict_http_409.sql`; reapplying the old 001 alone would remove these protections.

## Measured verification

Disposable local PostgreSQL, synthetic data only; **not a production capacity guarantee**:

- 20 authenticated engineer identities, API-like pool limited to 10 connections, 2,000 fixture rows.
- 200 interleaved reads and 200 edits completed; all final rows match the engineer's intended final value.
- One measured run: total 5,150 ms; save median 2 ms, p95 1,043 ms, max 4,966 ms including backoff; 32 busy retries.
- 20 actors racing for the same stale row: one save, 19 final PT409 conflicts, no overwrite of the winner.
- A held writer lock produces PT503 promptly while reads remain available. No blocked writer waiting in the pool.
- Database migration applied twice; existing CAS, receipt replay, late-conflict rollback, audit and permissions tests passed.
- VM tests: immutable replay payload, four-attempt ceiling, actor-change rejection, no retry on uncertain/definitive errors, 100 refocus events without bulk reads, 100 remote rerenders without save starvation.
- Mocked Edge browser: restored draft encounters two busy responses, saves on attempt three and clears journal only after confirmed acknowledgement. Twenty subsequent refocus events add no reads/writes. Existing error/recovery checks also pass. No live employee credentials used.

The load check runs in `npm run check:database` so CI exercises it on every change. Production bandwidth, connection count, database compute and actual batch sizes still determine the sustainable workload. No monitoring automation or paid resource upgrade was enabled.

References: [PostgreSQL advisory try-lock](https://www.postgresql.org/docs/18/functions-admin.html), [Supabase authentication events](https://supabase.com/docs/reference/javascript/auth-onauthstatechange?example=listen-to-sign-in).
