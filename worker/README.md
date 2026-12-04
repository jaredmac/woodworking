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
