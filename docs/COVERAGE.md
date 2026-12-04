# HellCorp — blueprint coverage (vertical slice 1)

| Family | Status | Where |
|---|---|---|
| Injection (SQLi, NoSQLi, LDAP, XPath, XML, JSON, CSV, OS cmd, CRLF, SMTP, Host header, GraphQL, eval, EL, SSTI, SSI) | Present in original zip | server/routes/* |
| Business logic: price manipulation, negative qty, coupon stacking/brute force | **Added** | server/routes/commerce.js (`/api/v1/cart/*`, `/cart/update`, `/api/coupon/validate`) |
| Business logic: workflow bypass, payment callback forgery, order-status tamper | **Added** | `/checkout/complete`, `/payment/callback`, `/api/order/status` |
| Business logic: refund abuse, wallet race, GET transfer, daily-bonus race, referral abuse | **Added** | `/orders/refund`, `/api/v1/wallet/*`, `/api/v1/bonus/daily`, `/api/v1/referral/claim` |
| Download path traversal / no payment check | **Added** | `/downloads/:file` |
| Upload/LFI, SSRF/XXE chains, deserialization, HTTP smuggling, XS-Leaks, OAuth/SAML | Not yet implemented | next slices |

Verified so far: syntax checks plus a faked-DB harness for cart/coupon logic. Full Docker stack not booted (no Docker daemon in this sandbox).
Frontend (public/js/components/cart.js) still uses the client-side cart; wiring it to `/api/v1/cart` is a follow-up.

## Batch 1 — structural fixes (this revision)

| Area | Fix |
|---|---|
| Routing | Admin, seller, messaging, support, and catalog route files were mounted with a doubled prefix (`/admin/admin/users`); the UI calls the single-prefix paths. Fixed; guarded by `tools/check-routes.js` and `test/boot.test.js`. |
| Seed data | None of the six seeded bcrypt hashes matched its documented password, so no seeded account could log in and extracted hashes were uncrackable. Regenerated and verified. |
| SMTP injection | Documented CRLF/Bcc injection did not fire on nodemailer 6.x (CR/LF is folded). Rebuilt around a `sendmail -t`-style delivery step; verified recipient, header and body injection fire. |
| Mail | Service contacted ethereal.email on the public internet. Replaced by a local mail sink (Mailpit). |
| Answer-key leakage | `// VULNERABLE` notes, a `flag{}` string, and the whole repo (bind-mounted) were reachable from the lab. Source is now baked into images and annotation-stripped. |
| Exposed `/.git` | Previous dump pointed at a non-existent commit and was git-ignored. Replaced by a real clonable repo with a removed secret in history. |
| Isolation | Databases/mocks/app were published on all interfaces, no limits, one flat network, triager reachable from the lab. See README "Isolation model"; enforced by `tools/check-lab.js`. |
| Triager | Added Host/Origin checks (DNS rebinding, cross-origin POST from lab pages). |
| UI | `fetchAPI` threw on any non-JSON response, blanking panels; now returns an error object. |
| Scripts | `npm run seed:*` pointed at a file that does not exist; removed. README referenced `init-setup.sh` and `tools/healthcheck.py`, which did not exist; replaced by `lab.sh`. |

## Batch 2 — Injection family (A), full-width redesign (this revision)

All of OWASP tree family **A. Injection Vulnerabilities (Basic tier)** is now implemented and verified end
to end against real engines (a local MariaDB, the project's own embedded mock LDAP server, and `mingo` — a
faithful MongoDB query-language implementation — standing in for a live MongoDB, which this sandbox can't
install):

| Vulnerability | Variants covered | Where |
|---|---|---|
| SQL Injection | error-based, UNION-based, boolean-blind, time-based, stacked queries, out-of-band (`INTO OUTFILE` + a shared `nginx` volume at `/dumps/`), second-order (escaped-quote smuggled through registration), inline/numeric | `/products`, `/login`, `cart_id` cookie, `User-Agent` header, `/admin/user/:id`, more |
| NoSQL Injection | `$ne`/`$gt`/`$regex` operator injection, auth bypass | `/api/v1/auth/login`, `/api/v1/reviews/:id` |
| LDAP Injection | filter injection, auth bypass, directory enumeration | `/admin/ldap-login`, `/internal/staff` |
| XPath Injection | boolean-based, auth bypass | `/xml/products`, `/xml/partner-login` |
| XML Injection | structural tag injection (new) | `POST /api/v1/price-match` — a free-text justification closes its own tag and injects a sibling `<approved>true</approved>` that is read back before the real one |
| JSON Injection | string-built JSON parsed elsewhere (new) | `PUT /api/v1/profile` builds a preferences blob by concatenation; `vipDiscount` injected there is trusted by checkout in `commerce.js` |
| CSV Injection | formula injection | `/export/*.csv` (nickname, bio, product name) |

Two real bugs were found and fixed while verifying against real engines (not hypothetical — they broke the
feature entirely, not just the injection):
- `@xmldom/xmldom` 0.9.x requires an explicit mimeType argument to `parseFromString`; every XPath/XML route
  was throwing on *any* request. Fixed in `xml-export.js` and `payment.js`.
- `ldapjs` silently drops attributes (including `userPassword`) not in a client-requested attribute list.
  Fixed by requesting `attributes: []` (the LDAP convention for "all attributes") in `ldap-auth.js`.

Also this batch: the site was rebuilt full-width (`--maxw: min(1880px, 96vw)` instead of a fixed
1320/1500px container, which left large dead gutters on wide screens), the home page's public announcement
list was removed, and the "API" top-nav link was removed (the API reference page is still reachable from
Services).
