# Isanpur Mandir Tri-Dashabdi Mahotsav — Study Circle Registration & QR Check-in

Public registration with a QR entry pass, gate scanning by volunteers, and an admin portal with live analytics.
Built to run entirely on **free tiers**: Vercel Hobby (hosting + API) and Neon Postgres (database).

## How it is built

| Part | What | Why |
|---|---|---|
| `public/` | Static site (HTML/CSS/vanilla JS, no build step) | Served from Vercel's CDN — 1000 people opening it at once costs nothing |
| `api/index.js` | **One** serverless function handling every `/api/*` route | Hobby plan allows a limited number of functions; one keeps it simple |
| `lib/` | Routes, DB access, auth, schema | Shared by Vercel and the local dev server |
| Neon Postgres | 6 small tables, auto-created on first request | HTTP driver = no connection-pool limits under load |

Only one runtime dependency (`@neondatabase/serverless`). QR codes are generated in the browser, so nothing is stored but text rows — 1000 registrations ≈ under 1 MB (Neon free tier gives 0.5 GB).

**Built for load:** the public session list is cached at Vercel's edge for 15 s; registration is 2 DB round-trips; a check-in is 2 round-trips and is safe against two volunteers scanning the same pass at the same moment (exactly one gets "Checked in", the other "Already checked in"). The scanner library is loaded only on the scanner page so the public pages stay light on mobile data.

## Pages

- `/#/` home · `/#/register` · `/#/find` (get QR again by mobile) · `/#/pass/<id>` (download / share)
- `/#/login` staff login → `/#/scan` (camera, scan-from-image, manual search by mobile/name/pass ID)
- `/#/admin` dashboard · registrations (search, CSV, undo check-in) · sessions (date/time/venue, open/close registration) · scanner activity · users · time log

Roles: **QR Scanner** (scan only) and **Admin** (everything).

## Run locally

```bash
npm install
npm run dev          # http://localhost:5190
```

Without `DATABASE_URL` it uses PGlite (Postgres in WASM) stored in `.data/`, with demo logins
`admin / admin123` and `scanner1 / scan123`. Delete `.data/` to start fresh.
To test against your Neon database instead: set `DATABASE_URL` before `npm run dev`.

## Deploy to Vercel (free)

1. **Push to GitHub** — create an empty repo and push this folder (`.gitignore` already excludes `node_modules`, `.data`, `.env`).
2. **Import in Vercel** — vercel.com → Add New → Project → pick the repo. Framework preset: **Other**. Leave build settings empty (no build step). Don't deploy yet if it asks; or let the first deploy fail — that's fine.
3. **Add the database** — Project → **Storage** → Create Database → **Neon** (free) → region **Singapore (ap-southeast-1)** → connect to the project. This adds `DATABASE_URL` automatically.
4. **Add environment variables** — Project → Settings → Environment Variables:
   - `AUTH_SECRET` — a long random string. Generate: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
   - `ADMIN_PASSWORD` — the first admin's password (username is `admin`, or set `ADMIN_USERNAME`)
5. **Deploy** (Deployments → Redeploy). Open the site, log in at `/#/login` as admin, then:
   - Sessions → edit the auto-created "Study Circle" session (date, time, venue, notes)
   - Users → create one **QR Scanner** account per gate volunteer
   - Check setup anytime at `https://<your-site>/api/health` — every item should be `true` / `ready`.
   - Forgot the admin password? Set a new `ADMIN_PASSWORD` in Vercel and redeploy — while it is set, the admin account always uses it (resetting the admin from Users → Reset password only lasts until the next cold start, so change the env var instead).

`vercel.json` pins the function to **Singapore (`sin1`)** to sit next to the Neon database — the nearest pair for users in India. If you pick a different Neon region, change `regions` to match.

## Before the event

- Camera scanning needs HTTPS — Vercel gives you that automatically. Volunteers should open the site on their phone once and allow camera access.
- The free Neon database sleeps after ~5 minutes idle; the first request after that takes ~1 s. Open the admin dashboard a few minutes before gates open to wake it.
- Export registrations to CSV from the admin portal as a backup.

## Free-tier limits (comfortable for this event)

- Vercel Hobby: 1M function calls / month, non-commercial use.
- Neon free: 0.5 GB storage, ~190 compute hours / month.
- 1000 registrations + 1000 check-ins ≈ 5,000 API calls in total.

## Notes

- Anyone with a registered mobile number can view that person's pass (name, area, session) — that is how "fetch my QR by mobile" works. Date of birth and email are never shown publicly.
- There is no rate limiting on public endpoints. For a closed community event that is fine; if the link is posted widely and abused, add Vercel's firewall rules (free tier includes basic rate limiting).
- `prototype/` holds the earlier single-file demo and the original logo; it is not deployed.
