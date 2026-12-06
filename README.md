# Hisaab — shared expenses for the Sri Lanka trip

An iPhone-first web app (PWA) you install from Safari. It splits group costs across INR / LKR / USD, tracks personal spends privately, notifies everyone on every change, and tells you the fewest payments needed to settle.

## What's in it

- **Fast add screen.** Your phone keyboard never opens for amounts. There's a built-in calculator keypad (`4800+1200`, `3×850`), category tiles, and one-tap chips for who paid, the split, cash/card, date and place.
- **Any currency.** LKR, INR, USD and EUR are quick picks; every other currency (160+) is searchable by name or code.
- **Multi-currency with locked rates.** Every expense saves the rate it was added with, so it never drifts afterwards. You can use:
  - the live mid-market rate (ExchangeRate-API, refreshed every 3 h), plus an optional markup %
  - **locked rates** you set in Settings (money-changer cash rate, forex-card rate). Cash expenses pick up the "Cash" rate and card expenses the "Card" rate automatically
  - **"Card charged me exactly ₹X"**: type the rupee amount from the bank SMS and the app works out the real rate
  - a custom rate
- **Splits:** equally, exact amounts, percentages or shares, for any subset of people. Multiple payers are supported too.
- **Personal expenses ("Just me")** aren't split. They count towards *your trip cost* but don't touch anyone's balance (everyone can see them).
- **Settle up** has two views. *Simplified* gives the fewest transfers. *Who owes whom* shows the direct pairwise debts. You can record a payment in one tap, open your UPI app with the amount filled in (once your friend saves their UPI ID), or share the summary to WhatsApp.
- **Insights:** spend by category, day by day, paid vs. used per person, cash vs. card, which currency, which place, and the biggest spends. Each one has a Group view and a My-spending view.
- **Activity feed and push notifications** for every add, edit and delete by anyone.
- **Works offline.** Expenses added without signal are saved on your phone and sync automatically later. Spotty data in the hills is expected.
- **Front seat lucky draw:** pick who's driving (a hired driver or one of you — the driver is left out of the draw) and who's in the car, then spin. Fair mode only puts the people with the fewest front seats so far into the hat. Everyone is notified, anyone who missed it sees the spin replayed, a re-spin for the same ride within 15 minutes replaces the last result, and there's a running tally. The admin can also pick directly, or reset the tally and history (kept as a backup).
- **Payback fixer:** if someone logs "paying X back" as an expense, the add screen suggests recording it as a payment; already-logged ones show up on Settle up ("looks like a payback"), and any group expense has a "This was a payment, not an expense" button that converts it (same amount, rate and date).
- CSV export, an optional per-person budget, and light/dark mode that follows your iPhone.

## Deploy (about 15 minutes)

1. **Edit `trip.config.js`.** The five of you are already in (ids: `abhishek`, `ayush`, `neelabh`, `ishan`, `sanyam`). Set the real **trip dates**, places, and starting locked rates.
2. **Push to GitHub** as a new private repo.
3. **Vercel → Add New Project →** import the repo. Use the default Next.js settings.
4. **Database:** in the Vercel project, go to **Storage → Create / Marketplace → Upstash for Redis** (free tier) and connect it to the project. It adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` automatically. The app also accepts `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` if those are the names you get.
5. **No secrets to set.** The session key and notification keys are generated automatically on first launch. The admin (Abhishek) creates his own PIN on first login, then sets everyone else's PIN in **Settings → People & PINs** and shares them. Each person can be logged in on one phone at a time; logging in on a new phone signs out the old one.
6. **Redeploy** once after connecting the database.

## Install on each iPhone

1. Open the Vercel URL in **Safari** (it has to be Safari).
2. Tap **Share → Add to Home Screen**.
3. Open it **from the home-screen icon**, tap your name and enter the PIN Abhishek gave you. You stay logged in for 90 days.
4. Tap **Turn on** in the "Get pinged" card and allow notifications. Apple only allows web-app push on iOS 16.4+, and only for apps opened from the home screen.

## Run locally

```
npm install
npm run dev        # http://localhost:3000 — log in as the admin first to create your PIN, then set the others in Settings
```

Local data goes to `.data/db.json`. On Vercel a database is required; the app tells you if one is missing.

## Notes and limits

- **Open book:** everyone sees every transaction, personal ones included, plus the full activity feed and group balances. Only the owner can edit or delete a personal expense; admin-only powers (rates, PINs, front-seat pick/reset) stay with the admin.
- **Admin:** only `admin` in `trip.config.js` (Abhishek) can change trip settings: markup, locked rates and budget. Everyone else sees them read-only but can still pick any rate on their own expense. Structural changes (people, categories, dates) are code edits plus a redeploy.
- **Security is "friends-grade".** A 4-digit PIN locks the person out for 15 minutes after 6 wrong tries. The cookie is signed and HTTP-only. It's fine for trip money; don't reuse a PIN you use for something real.
- **Anyone in the group can edit or delete any group expense,** like Splitwise. It all shows in Activity and triggers a notification, so nothing changes silently. Deletes are soft: the row is kept in the database.
- **Changing a locked rate in Settings never changes old expenses.** Edit an expense and pick a new rate if you need to fix one.
- The live rate is the mid-market rate. Banks and money changers will be worse. That gap is what the markup % and locked rates are for.
- Balances settle in INR. Members and categories live in `trip.config.js`, so changing them means a redeploy. Expenses survive redeploys.
