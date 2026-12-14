# CRM concurrency incident — 2026-12-14

## Confirmed evidence and production action

Two employee symptoms: unconfirmed saves and an indefinite cloud connection screen. Live PostgREST logs showed PGRST003/HTTP 504 pool acquisition failures. PostgreSQL logs showed repeated `CRM_CONFLICT` failures with SQLSTATE 40001, and active API sessions queued on the save function advisory lock. The API identified itself as PostgREST 14.5.

Supabase documents this exact retry-loop failure: https://supabase.com/kb/troubleshooting/high-cpu-and-infinite-transaction-retries-when-using-custom-error-codes-in-rpc-functions-77326b

Applied `20261214072452_crm_conflict_http_409.sql` to CRM only. The guarded, idempotent patch replaces the two business-conflict codes with PT409. No customer records, profiles, role grants, receipts or journals were edited. Compare-and-swap and the original authorization guards remain intact. Verified both new conflict guards, absence of the old error code, and denied anonymous execute. Previously looping API sessions disappeared; no backend termination or project restart was performed by this agent. Subsequent sampled logs contained no new 40001 loop. Health advisor returned no findings. This does not prove every employee's pending batch has saved.

## Frontend changes — published as 051beff

Show the actual save error, translate conflict and pool exhaustion messages, keep a failed queue and its durable journal, and pause background retries until explicit retry. An uncertain result retains the same operation UUID; an explicit rejection releases the failed UUID but retains pending edits. Reading the current version still downloads the draft and requires confirmation before discarding local changes. Reads/session startup have a 30-second deadline and thrown startup errors reach a retry screen. Fix the white-on-light connection/error screen backgrounds.

## Verification

- Full npm run check passed, including journal recovery, actor isolation, replay IDs, permissions and background save checks.
- Disposable PostgreSQL integration passed, including two actors editing a stale record, profile conflicts, atomic rollback of earlier rows after a late conflict, receipt replay, and migration reapplication.
- Mocked Edge browser: SDK startup throws; SDK startup never resolves; restored pending draft receives PT409. Verified readable retry screen, visible conflict reason, no repeated background save, explicit retry, journal retained, and no browser exceptions. Synthetic fixtures only; no live employee identity used.
- Database fix is live. Frontend publication was approved and completed on main as 051beff. Unified sign-in changes remain in their separate worktree and are not included.

## Employee recovery

For an existing failure, keep the page open and download edits first. Retry confirmation once. A conflict needs comparison with the server version; repeating a stale request cannot resolve it. Do not clear site storage or sign out before exporting/recovering pending edits.
