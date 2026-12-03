# Evenly

[Live Evenly](https://evenly-expenses.onrender.com/) · [Production deployments](https://github.com/bhoomik-codes/evenly-expenses/deployments)

Mobile-first free shared expense tracker. Independent of Splitwise.

- Accounts, private hosted groups, and seven-day QR and link invites.
- Equal, exact, percentage, and weighted expense splits with integer minor units.
- Live group balances and a private Activity feed for expense, repayment and membership changes.
- Multiple group currencies, category/search filters and CSV export.
- Ledger corrections with a ten-minute expense undo, revocable invites, and duplicate-safe offline saving for new expenses in already loaded groups. Reopening the website itself still requires internet.
- Optional UPI profile QR, exact INR expense-payment QR, and recipient-confirmed repayments. The browser opens an external UPI app; Evenly does not process or bank-verify transfers.
- Full-screen private group chat with emoji, linked expenses, typing dots, unread badges, read receipts and personal or sender-only deletion. JPG, PNG, WebP, PDF, TXT and CSV attachments up to 2 MB use opt-in previews and private storage.
- Personal archiving and owner-only group deletion. Optional reusable UPI profile sharing applies only inside active groups.
- Balances, suggested transfers, manually recorded settlements, and private payment status links.
- Mobile shortcuts for groups, activity, and adding expenses. Previously opened groups stay readable until you reload or sign out if connectivity drops. Real writes still require a connection.
- A landing-page calculator, a preloaded demo, and an on-demand product walkthrough.
- Does not send or receive money. Receipt OCR, automatic FX, scheduled recurring bills, and payment integrations are not included.

## Local
Run npm ci, then npm test and npm run dev. Without backend configuration, the sample group and landing calculator work; sign-in does not. For a live database, duplicate web/.env.example as web/.env.local and use only a Supabase publishable key. Run db/schema.sql followed by db/harden_rpc.sql, db/live_activity.sql, db/trust_controls.sql, db/offline_expenses.sql, db/upi_payments.sql, db/group_chat.sql, db/group_lifecycle.sql, db/member_payment_profile.sql and db/chat_state.sql in that order in an empty, dedicated project, or use an equivalent tracked migration. Do not deploy with a secret/service role key.

## Render
Deploy a Static Site using npm ci && npm run build, publish dist. Set VITE_SUPABASE_URL and VITE_SUPABASE_KEY as Render build variables. render.yaml describes the same no-compute deployment. In Supabase Auth URL Configuration, set the HTTPS site as the Site URL, and allow its root for entry/invites and the password recovery callback. Keep confirmation enabled for verified email accounts. Configure an SMTP provider for public account confirmations and password resets; Supabase's built-in mailer is for organization team addresses only. Test with two independent accounts before announcing the public launch.

## Checks
npm test covers money conversion, rounding, the main split modes, settlement math, and safe CSV export. tests/browser_qa.py exercises browser workflows in demo mode. It assumes Playwright Python, Chromium (adjust the executable path to your installation), and a Vite instance at 127.0.0.1:4181. tests/live_activity.sql checks logging and access with rolled-back database fixtures. tests/live_browser_qa.py checks QR decoding, joining, two-session live updates and dropped connectivity with a simulated Supabase backend and socket. Set JSQR_PATH to the standalone jsQR script (the test also looks for node_modules/jsqr/dist/jsQR.js); use EVENLY_QA_URL to point it at a deployed frontend. The Activity feed starts when its migration is applied. tests/record_tour.py records the sample workflow with camera-free screen capture and animated callouts.

## Security configuration
The production build generates a Content Security Policy and no-referrer policy. Render HTTP headers for frame protection and browser permissions are listed in render.yaml; on manually provisioned services apply these in Settings → Headers. Use only the Supabase publishable key in the web build. Group chat is membership restricted and served over HTTPS, but is not end-to-end encrypted.

### Android download and invitation links

The home page links to the latest stable Android APK from GitHub Releases. Preview builds are excluded. New invite links use `/join/?join=<code>`; `/join/` serves a browser fallback using the same account and invitations. Older links at `/?join=<code>` still work in the browser. Account confirmation and recovery remain on the browser-only root.

The Android release workflow only publishes APKs with the pinned distribution key. Normal updates do not require a website change: the download follows the latest stable release, and the app link association stays pinned to that key in `web/public/.well-known/assetlinks.json`. Do not publish an unrelated release as the latest stable release of the Android repository. Never commit a keystore or authorize a fingerprint from an unrelated build.

### Deployment history

GitHub Deployments tracks the verified production revision. After a Render deploy, the workflow checks the revision served by the live site and records its production URL. If the initial check misses a slow deploy, the scheduled check or a manual run of **Track Render production** catches up.
