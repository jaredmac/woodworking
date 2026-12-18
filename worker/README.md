# Studio Gemini Proxy (Cloudflare Worker)

Lets testers use your studio Gemini API key on `https://jaredmac.github.io/woodworking/` without exposing the key in the browser bundle.

## 1. Deploy the Worker (~2 minutes, free Cloudflare tier)

```powershell
cd worker
npx wrangler login
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put STUDIO_PASSCODE
npx wrangler deploy
```

Wrangler prints your Worker URL, e.g.:
`https://woodworking-gemini-proxy.<your-subdomain>.workers.dev`

## 2. Wire the Worker URL into GitHub Pages

1. In GitHub: **Settings -> Secrets and variables -> Actions -> Variables** tab -> **New repository variable**
   - Name: `VITE_STUDIO_PROXY_URL`
   - Value: `https://woodworking-gemini-proxy.<your-subdomain>.workers.dev`
2. Re-run the **Deploy to GitHub Pages** workflow.

## 3. Share with Testers

- Give testers the **Studio Passcode** to enter in the **Connect Key** modal, **or**
- Send them an auto-configured invite link:
  `https://jaredmac.github.io/woodworking/?studio=YOUR_PASSCODE`

## 4. Beta Feedback Storage & Notifications (`POST /feedback`)

The `/feedback` endpoint stores submissions in D1 (if a `DB` binding is configured) and/or sends you a notification:

- **D1 storage:** Bind your D1 database as `DB` in `wrangler.toml` (or the Cloudflare Worker Settings → Bindings). The `feedback` table is created automatically on first submission.
- **Email notifications (Resend):** Set `RESEND_API_KEY` via `npx wrangler secret put RESEND_API_KEY` (defaults to emailing `jaredmac@gmail.com`; override with `FEEDBACK_NOTIFY_EMAIL`).
- **Webhook notifications (Discord/Slack/ntfy):** Set `FEEDBACK_WEBHOOK_URL` via `npx wrangler secret put FEEDBACK_WEBHOOK_URL`.

## 5. Per-Tester Passcodes, Usage Tracking & Daily Caps

Set `STUDIO_PASSCODE` to a comma-separated list of per-tester codes (e.g. `BETA-MIKE,BETA-SARAH,BETA-ALEX`). When `DB` is bound, every `POST /generate` request is logged to the `api_usage` table with `day_utc`, `passcode`, `model`, `status`, and token counts (`prompt_tokens`, `candidates_tokens`, `total_tokens`).

- `DAILY_LIMIT_PER_PASSCODE`: default `40` `/generate` requests per UTC day per passcode (`0` = unlimited).
- `DAILY_GLOBAL_LIMIT`: default `200` `/generate` requests per UTC day across all passcodes (`0` = unlimited).

Example D1 query to check per-tester usage:

```sql
SELECT day_utc, passcode, model, COUNT(*) AS requests, SUM(total_tokens) AS tokens
FROM api_usage
GROUP BY day_utc, passcode, model
ORDER BY day_utc DESC, requests DESC;
```
