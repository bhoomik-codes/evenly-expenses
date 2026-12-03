# Evenly

Mobile-first free shared expense tracker. Independent of Splitwise.

- Accounts, private hosted groups, and seven-day QR and link invites.
- Equal, exact, percentage, and weighted expense splits with integer minor units.
- Live group balances and a private Activity feed for expense, repayment and membership changes.
- Multiple group currencies, category/search filters and CSV export.
- Ledger corrections, balances, suggested transfers, and manually recorded settlements.
- Mobile shortcuts for groups, activity, and adding expenses. Previously opened groups stay readable until you reload or sign out if connectivity drops. Real writes still require a connection.
- A landing-page calculator, a preloaded demo, and an on-demand product walkthrough.
- Does not send or receive money. Receipt OCR, automatic FX, scheduled recurring bills, and payment integrations are not included.

## Local
Run npm ci, then npm test and npm run dev. Without backend configuration, the sample group and landing calculator work; sign-in does not. For a live database, duplicate web/.env.example as web/.env.local and use only a Supabase publishable key. Run db/schema.sql followed by db/harden_rpc.sql and db/live_activity.sql in an empty, dedicated project, or use an equivalent tracked migration. Do not deploy with a secret/service role key.

## Render
Deploy a Static Site using npm ci && npm run build, publish dist. Set VITE_SUPABASE_URL and VITE_SUPABASE_KEY as Render build variables. render.yaml describes the same no-compute deployment. In Supabase Auth URL Configuration, set the HTTPS site as the Site URL, and allow its root for entry/invites and the password recovery callback. Keep confirmation enabled for verified email accounts. Configure an SMTP provider for public account confirmations and password resets; Supabase's built-in mailer is for organization team addresses only. Test with two independent accounts before announcing the public launch.

## Checks
npm test covers money conversion, rounding, the main split modes, settlement math, and safe CSV export. tests/browser_qa.py exercises browser workflows in demo mode. It assumes Playwright Python, Chromium (adjust the executable path to your installation), and a Vite instance at 127.0.0.1:4181. tests/live_activity.sql checks logging and access with rolled-back database fixtures. tests/live_browser_qa.py checks QR decoding, joining, two-session live updates and dropped connectivity with a simulated Supabase backend and socket. Set JSQR_PATH to the standalone jsQR script (the test also looks for node_modules/jsqr/dist/jsQR.js); use EVENLY_QA_URL to point it at a deployed frontend. The Activity feed starts when its migration is applied. tests/record_tour.py records the sample workflow with camera-free screen capture and animated callouts.
