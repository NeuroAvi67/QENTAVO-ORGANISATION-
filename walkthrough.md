# Security Summary

QENTAVO's security posture was audited across the frontend client, Supabase authentication and password management flows, database Row Level Security (RLS) policies, and Supabase Edge Functions.

- **Key Protections Verified & Applied**:
  - **Self-Service Credential Verification & Update**: Updating a member's own password now verifies the current password directly against the Supabase Auth token endpoint before invoking native `auth.updateUser({ password })`, keeping private credentials off custom application logs and eliminating reliance on a separate Edge Function for self-service updates.
  - **Database Row Level Security & Mutation Guards**: Shared organisational tables (`projects`, `tasks`, `ideas`, `daily_reports`, `activity_logs`) are readable by verified active members (`qentavo_is_active_member()`), while personal `notifications` remain isolated per recipient (`recipient_id = auth.uid()`). Database `BEFORE UPDATE/INSERT` triggers continue to enforce ownership and block privilege escalation on `profiles`, `tasks`, `projects`, `daily_reports`, and `ideas`.
  - **Strict CORS Origin Validation**: Edge Function CORS handling in `supabase/functions/_shared/cors.ts` removes the fallback wildcard origin (`*`) and explicitly validates allowed origins before attaching `Access-Control-Allow-Origin` headers across `gemini-assistant`, `qentavo-admin-ops`, and `qentavo-provision`.
  - **Gemini Server-Side Proxy & Rate Limiting**: `GEMINI_API_KEY` remains strictly inside Supabase Edge Function Secrets. Queries run through a user-scoped Supabase client so RLS prevents unauthorised data from entering model prompts, with a per-user 15-requests/hour rate limit and no internal role names or raw account credentials passed to the model.
  - **Client Session & Dependency Hygiene**: Expired access tokens trigger an automatic session refresh (`refreshSession()`) before surfacing errors, sensitive tokens are stripped from error diagnostics, and `bun audit` confirmed zero vulnerable dependencies across 256 installed packages.

## PoC Verification

Because live Supabase project secrets and database administration access are configured externally by the repository owner, verification combined automated source, configuration, and unit assertions with local browser checks:

- **CORS Allowlist & Wildcard Removal Check**: Confirmed in `supabase/functions/_shared/cors.ts` and verified by unit assertion that untrusted origins do not receive a wildcard `Access-Control-Allow-Origin: *` header and non-allowlisted browser origins receive HTTP 403 rejections in all Edge Functions (`gemini-assistant`, `qentavo-admin-ops`, `qentavo-provision`).
- **RLS Isolation & Cross-Member Read Verification**: Audited `supabase/migrations/202612220002_qentavo_rls_and_realtime.sql` and created idempotent migration `supabase/migrations/202612260004_org_wide_visibility_rls.sql`. Verified via automated SQL assertions in `tests/unit/qentavo.test.ts` that `daily_reports`, `projects`, `tasks`, `ideas`, and `activity_logs` require `qentavo_is_active_member()`, `notifications` remain scoped to `recipient_id = auth.uid()`, `activity_logs` have no `UPDATE`/`DELETE` policies, and privilege-guard triggers remain enforced.
- **Transient Network / Retry & Password Flow Verification**: Verified via automated unit tests in `tests/unit/qentavo.test.ts` that transient fetch errors retry up to 3 attempts while authentication/credential errors fail immediately on attempt 1 without blind retries, JWT expiration errors are detected accurately, and `changeOwnPassword` validates current credentials and updates via Supabase Auth directly.
- **Dependency Vulnerability Scan**: Executed `bun audit` (0 vulnerabilities across 256 packages).
