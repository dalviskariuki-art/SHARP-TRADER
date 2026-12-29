# SHARP-TRADER

This repo now holds the **DKM Paper Trader** — an own-brand, clearly-labelled paper-trading
simulator. It is built as a normal React + Vite frontend backed by your own Supabase project.

> Simulation only. Virtual funds, prices generated locally in the browser, no real money,
> no real trades, no live market data, no Deriv branding or affiliation.

## What is in this repo

| Path | What it is |
| --- | --- |
| `app/` | DKM Paper Trader frontend (React 18 + Vite 5 + supabase-js). This is the deployable app. |
| `supabase/migrations/001_init.sql` | Database schema: tables, RLS policies, admin check, trade RPCs. |
| `webapk-analysis/` | Original WebAPK decompilation / raw extraction (analysis archive only — not used by the app). |
| `reconstructed/` | Research notes and extracted bundle from the old APK target site (not used by the app, not deployed). |

## The app

- Email + password sign-up / sign-in (Supabase Auth). New users start with **$10,000.00 demo USD**.
- **Device approval gate**: every browser registers a device ID as `pending`; the admin
  approves or rejects it from the admin panel before the dashboard is usable.
- Dashboard: simulated market (4 instruments, random walk generated in the browser), Rise/Fall
  paper trades for 15/30/60/120 seconds, 85% profit on a win (virtual), open trades settle
  automatically, recent history table.
- Admin panel (`#/admin`): approve / reject / revoke devices, view demo accounts, reset a demo
  balance to the starting amount.
- A permanent **SIMULATION — virtual funds only** banner on every screen.

### Admin account

The admin is the account with email **dalviskariuki@gmail.com**. The rule lives in the database
(`public.is_admin()`), not just in the UI. Sign up with that email first.

Admin controls are deliberately limited to access approval and demo-balance resets. There is no
win/loss steering and no identity/profile override.

## Setup (one time)

1. Create a project in your own Supabase account (supabase.com → New project).
2. Apply the schema. Either:
   - paste `supabase/migrations/001_init.sql` into **SQL Editor → New query → Run**, or
   - use the Supabase ↔ GitHub integration with migrations directory `supabase/migrations`.
3. In the app folder, copy `.env.example` to `.env.local` and fill in your project values
   (**Project Settings → API**):
   ```
   VITE_SUPABASE_URL=https://YOUR-REF.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-public-key
   ```
4. Run locally or build:
   ```
   cd app
   npm install
   npm run dev      # http://localhost:5173
   npm test         # unit tests (market engine)
   npm run build    # production build -> app/dist
   ```
5. Deploy: import the repo in Vercel and set **Root Directory** to `app`, then add the two
   environment variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) for Production/Preview
   and redeploy. (Or deploy the `app/dist` output.)

Any secrets that ever appeared in old chat logs or config files should be rotated — the app
needs only the two public values above; the service-role key never goes in the frontend.

## First-run workflow

1. Open the deployed URL and **Create a demo account** with `dalviskariuki@gmail.com`.
   Confirm the email if Supabase email confirmation is enabled.
2. Sign in. This browser is registered as a pending device → you will see the "Waiting for
   device approval" screen (the admin account on a new browser needs one approval too).
3. Open `#/admin` (Admin panel link appears in the header for the admin), approve this device.
4. Press **Check status** on the gate screen, or sign out/in — the dashboard opens.
5. For another user/device: they sign up, see the pending screen, then you approve their device
   from `#/admin`.

## Security model

- RLS is on for all four tables. Users can read only their own profile/account/trades and only
  their own device rows; users can insert only `pending` device rows for themselves.
- Profiles are created by an `auth.users` trigger; clients cannot write profiles at all.
- Balance changes happen only through `security definer` RPCs (`paper_trade_open`,
  `paper_trade_settle`, `admin_reset_demo_balance`); the trade RPCs also re-check that the caller's
  device is approved.
- Single admin: `public.is_admin()` checks the caller's profile email against the admin address.
