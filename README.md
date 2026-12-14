# Amortization Schedule Calculator

Static Cloudflare Pages app. Free, printable, Excel/CSV/PDF export.
Deployed to **Account #2** (`eddyshaar@gmail.com`, account ID `802bc7bcc08691a9c620397cf3241d69`).

## Files
- `index.html` — markup
- `assets/css/style.css` — design system + responsive + print view
- `assets/js/app.js` — math, rendering, exports
- `wrangler.toml` — Pages project config
- `_headers` — edge cache rules

## Deploy
```bash
cd ~/projects/amortization-schedule
npx wrangler login                                   # pick eddyshaar@gmail.com
npx wrangler whoami                                  # confirm
npx wrangler pages project create amortization-schedule --production-branch main
CLOUDFLARE_ACCOUNT_ID='802bc7bcc08691a9c620397cf3241d69' \
  npx wrangler pages deploy . --project-name amortization-schedule --branch main
```

## Math
Fixed-rate amortization formula:
```
M = P · [ r(1+r)^n ] / [ (1+r)^n − 1 ]
```
- `P` = principal
- `r` = monthly interest rate (annual ÷ 12 ÷ 100)
- `n` = number of monthly payments

Zero-interest special case: `M = P / n`.

Final payment snapped to land balance at exactly $0.00.