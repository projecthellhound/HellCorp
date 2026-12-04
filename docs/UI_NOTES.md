# HellCorp web client — design notes

Design source: `Hellcorp02.html` (black/red industrial, Bebas Neue + DM Mono + Syne, noise/scanline texture, ticker).
Legibility rule: nothing under 14px, body text 17px. Verified in a real browser for every page.

## Pages (History-API URLs, all deep-linkable)

| URL | Access | Backend it talks to |
|---|---|---|
| `/` | public | `GET /products`, `GET /api/v1/announcements` |
| `/login` (tabs: sign in, register, staff SSO, forgot) | public | `POST /login`, `/register`, `/admin/ldap-login`, `/reset-password` |
| `/catalog?search=&category=&sort=&page=` | public | `GET /products` |
| `/catalog/:id` | public | `GET /api/v1/products/:id`, `/api/v1/reviews/:id`, `POST /api/v1/reviews`, `POST /contact-seller` |
| `/services` | public | links to `/graphql`, `/xml/products`, `/services/payment?wsdl`; `POST /xml/partner-login` |
| `/api-docs` | public | static reference |
| `/cart` → `/checkout?order_id=` | cart public, checkout auth | `/api/v1/cart*`, `/cart/update`, `/api/coupon/validate`, `/checkout/*`, `/payment/callback` |
| `/dashboard`, `/orders`, `/messages`, `/support`, `/profile` | auth | orders, wallet, messages, tickets, profile APIs |
| `/seller` (inventory, sales, templates, tools, notes, store) | seller/admin | `/seller/*` |
| `/admin` (users, orders, reports, announcements, pricing, settings, logs, directory) | admin | `/admin/*`, `/internal/staff` |
| `/pages?page=about.shtml`, `/reset?token=` | server-rendered | SSI / reset routes (same stylesheet) |

## Conventions
- `html\`\`` escapes every interpolation. Writing unescaped output requires an explicit `raw(...)`, so any future
  client-side bug is a deliberate, greppable decision.
- Behaviour is attached with `data-action` / `data-form`; there are no inline handlers.
- Pages are in `public/js/pages/*.js`; shared runtime in `public/js/core.js`.

## Client-side vulnerabilities from the previous frontend (archived in `legacy/frontend-v1/`)
The new client is deliberately escape-by-default. The old one carried these; re-introduce them per tier on purpose:
stored XSS in review comments and message bodies, reflected XSS in the search heading and `redirect` parameter,
DOM XSS from the URL hash, `postMessage` handler without origin check, a regex-based (bypassable) sanitizer, error
messages rendered as HTML, sort parameter reflected into script context, and a self-XSS "custom JS" profile feature.

## Request behaviour kept realistic (relevant when planning bugs)
- Add-to-cart sends `price` from the page (the natural cause of price tampering) and a free `quantity`.
- Catalog sort sends a raw column expression (`sort=price DESC`); search/category/page/limit are plain query params.
- "Pay now" posts the gateway callback from the browser (sandbox gateway), as a stand-in for a provider webhook.
- Wallet transfer is a `GET` with query parameters.

## Verification
`test/ui-server.js` runs the real app on in-memory stand-ins for the databases, loaded from `db/seed.sql`
(`node test/ui-server.js`, then browse http://localhost:3000). This proves UI wiring, not exploitation: SQL/LDAP/etc.
behaviour needs the real databases from `./lab.sh up`.
