# QENTAVO — Organisation Command Centre

A private, five-account digital command centre for **QENTAVO** running on **Supabase Free Plan**, **GitHub Pages**, and **Gemini AI** (via Supabase Edge Functions).

---

## Architecture Overview

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS v4, Recharts, React Router | Static responsive SPA hosted on GitHub Pages (`₹0`) |
| **Authentication** | Supabase Auth (`signInWithPassword`) | Username/password login mapped internally to `<username>@qentavo.invalid` |
| **Database & RBAC** | Supabase PostgreSQL + Row Level Security (RLS) | Multi-table workspace persistence, privilege-escalation triggers, recipient isolation |
| **Real-Time Sync** | Supabase Realtime (`postgres_changes`) | Live multi-device synchronization across tasks, projects, reports, ideas, announcements, and notifications |
| **Serverless Logic** | Supabase Edge Functions (`qentavo-provision`, `qentavo-admin-ops`, `gemini-assistant`) | One-time provisioning, admin password resets, account deactivation/ban, verified backups, and Gemini proxy |

---

## Predefined Five-Account Roster

| Account ID | Username |
| :--- | :--- |
| `QNT-001` | `Atharv` |
| `QNT-002` | `Salom` |
| `QNT-003` | `Pihu` |
| `QNT-004` | `Ayaz` |
| `QNT-005` | `Chitrarth` |

Public signups are disabled (`disable_signup`). Passwords require a minimum of 12 characters and are never stored or embedded in frontend code.

---

## 1. Supabase Free Plan Backend Setup

1. Create or open your Supabase project (e.g. `tizdwunijyagnfkydisz`).
2. In **Authentication → Providers → Email**, keep Email provider enabled and **disable "Allow new users to sign up"** in **Authentication → Settings** so public registration is closed.
3. Open **Supabase SQL Editor** and execute the migrations in order:
   - `supabase/migrations/202612220001_qentavo_schema.sql`
   - `supabase/migrations/202612220002_qentavo_rls_and_realtime.sql`
4. Set Edge Function secrets (never committed to Git or Vite env vars):
   ```bash
   supabase secrets set \
     QENTAVO_PROVISIONING_SECRET="<strong-random-provisioning-secret>" \
     GEMINI_API_KEY="<your-gemini-free-tier-api-key>"
   ```
   (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically by Supabase Edge Runtime.)
5. Deploy the three Edge Functions:
   ```bash
   supabase functions deploy qentavo-provision --no-verify-jwt
   supabase functions deploy qentavo-admin-ops --no-verify-jwt
   supabase functions deploy gemini-assistant --no-verify-jwt
   ```
6. Open the QENTAVO login page once and complete the **Initial Account Provisioning** form using `QENTAVO_PROVISIONING_SECRET`. Once provisioned, the setup locks permanently.

---

## 2. Local Development & Testing

```bash
npm install
cp .env.example .env
# Populate VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env
npm run dev
```

Verify TypeScript types, unit tests, and the GitHub Pages build bundle:
```bash
npm run lint
npm test
VITE_BASE_PATH=/qentavo-dashboard/ npm run build
```

---

## 3. GitHub Pages Deployment (`₹0` Hosting)

1. Push this repository to GitHub (`main` or `production`).
2. In **Repository Settings → Pages**, set **Source** to **GitHub Actions**.
3. In **Repository Settings → Secrets and variables → Actions → Variables**, add ONLY public client values:
   - `VITE_SUPABASE_URL`: `https://<project-ref>.supabase.co`
   - `VITE_SUPABASE_ANON_KEY`: your Supabase publishable/anon key
4. `.github/workflows/deploy.yml` runs `npm run lint`, `npm test`, builds `./dist` with `VITE_BASE_PATH=/<repo-name>/`, and deploys to GitHub Pages.
5. In **Supabase → Authentication → URL Configuration**, add your GitHub Pages URL (`https://<username>.github.io/<repo-name>/`) to **Redirect URLs** and **Site URL**.

---

## 4. Backup & Restoration (Free Plan Strategy)

- Because automated daily backups are a paid Supabase tier feature, navigate to **Settings → Data Export & Backup** or **Control Centre → Export Verified Backup** to download verified JSON snapshots alongside Task CSV, Contribution CSV, and Weekly PDF exports.
- Database schemas and RLS rules remain reproducible in `supabase/migrations/`.
