# Core X Apparels — E-commerce Platform

A complete online store for **Core X Apparels**, rebuilt from scratch as a modern fashion label with a sakura theme: crimson, wine and petal pink, falling petals, tall photo-led product cards and a high-contrast display typeface. Everything a fashion brand needs to run day to day is managed from the admin panel, from the logo and colours to email, SMS, courier booking and online payments.

| Part | Technology |
|---|---|
| Backend API | ASP.NET Core 10 (C#), Entity Framework Core 10 |
| Database | Microsoft SQL Server 2022 or newer (the app targets compatibility level 160, and is tested on a real SQL Server 2022) |
| Frontend | React 19 + TypeScript, Vite 8, Tailwind CSS 4, React Router, TanStack Query |
| Email | MailKit (any SMTP provider, configured in the admin panel) |
| SMS | BulkSMSBD, Alpha SMS (sms.net.bd) or any HTTP SMS gateway |
| Courier | Steadfast and Pathao merchant APIs |
| Online payments | SSLCommerz (cards, bKash, Nagad, Rocket, banks) and bKash Tokenized Checkout |
| Images | SkiaSharp: uploads are auto-rotated, resized and converted to WebP with thumbnails |
| Tests | xUnit (`backend/CoreX.Tests`) |

---

## Features

**Storefront**
- Homepage built from sections you manage: a hero (headline beside a collage of up to three photos), trust badges, fabric close-up tiles, product rows, category tiles, promo banners (off by default), brand story, reviews, newsletter. A product appears in only one homepage row
- Falling sakura petals: three depth layers, wind gusts, petals that swirl away from the cursor; amount and placement (banner, whole homepage, every page) set in Appearance; off for "reduce motion"
- Product cards: worn photo first, detail or box shot on hover, a quick-add size bar, and available sizes at a glance
- Restrained motion: petal bursts on Add to bag and Place order, scroll-reveal sections, a gently swaying sakura branch. No moving text
- Links from the old website keep working: `/product/14` and `/category/Man/Panjabi` open the right pages
- Shop and collection pages with filters (size, colour, price, in stock, on sale), sorting, pagination and live search
- Product pages with zoom gallery, lightbox, colour-switching photos, size selection with "Only X left", size guide, reviews, related and recently viewed products, and a sticky mobile buy bar
- Cart drawer with a free-delivery progress bar, plus a single-page checkout:
  - delivery areas (Inside Dhaka / Sub Area / Outside Dhaka)
  - coupons
  - Cash on Delivery, or bKash / Nagad / Rocket **Send Money**: copyable number and amount, step-by-step guide with tap-to-dial code, optional QR, optional % charge (e.g. bKash 1.85%), duplicate-TrxID protection; customers can add or fix the TrxID later from their order page
  - **Online payment** through SSLCommerz (cards and every wallet) or the bKash payment gateway: the order is marked paid automatically, and a customer who cancels or closes the tab can pay again from their order page
  - optional **fake-order protection**: Cash on Delivery customers confirm their phone with a 4-digit SMS code (returning customers skip it)
- Order updates by **SMS** as well as email: received, confirmed, shipped with tracking number, delivered, payment received
- Order confirmation, order tracking (order number + phone), customer accounts (orders, addresses, wishlist, profile), password reset
- CMS pages (About, Shipping, Returns, Size guide, FAQ, Privacy, Terms) and a contact form
- SEO: server-rendered titles, descriptions, Open Graph and Product JSON-LD for every product, `sitemap.xml` and `robots.txt`
- Meta Pixel, GA4 and Google Tag Manager with e-commerce events; floating WhatsApp button; mobile bottom navigation

**Admin panel** (`/admin`)
- Dashboard: revenue, orders, average order value, gross profit, trend chart, to-do list, low stock, and a setup checklist that links to each unfinished step
- Everywhere: **Ctrl + K** search (orders by number/phone/TrxID, products, customers, pages), a chime + toast when a new order or wallet payment arrives, Ctrl + S to save, and a warning before leaving unsaved changes
- Payments: a verification queue for bKash/Nagad payments with one-click **Verify** or **Not received** (the reason is shown to the customer)
- Courier: **Book courier** sends an order (or many at once) to Steadfast or Pathao with the address and cash to collect, saves the tracking number and notifies the customer. Every hour booked parcels are checked: delivered ones become *Delivered* (COD marked paid), returned ones become *Returned* and go back into stock
- Orders:
  - one-click next step (Confirm → Pack → Ship → Delivered), with a courier/tracking dialog when shipping
  - bulk status changes and bulk invoice printing
  - "Copy details for courier" for Steadfast/Pathao/RedX panels
  - status workflow with automatic stock return on cancellation
  - payment verification for mobile payments
  - courier and tracking details, notes and a timeline
  - printable invoice and CSV export
  - manual orders taken by phone or Facebook
  - repeat-cancellation warning
- Products: photos, rich description, colour × size variants with stock and price overrides, cost price and margin, SEO, duplicate, bulk actions, CSV export
- Inventory with a full stock-movement history; categories (nested); colours and sizes; size charts
- Customers: registered accounts and guest buyers grouped by phone
- Marketing: coupons (percent, fixed, free delivery, limits, schedules), banners, the homepage builder, review moderation with replies
- Content: pages, header and footer menus, media library
- Inbox: contact messages, newsletter subscribers (CSV export)
- Reports: sales, profit, products, categories, payment methods and areas, with CSV export
- Settings:
  - general (logo, favicon, contact details)
  - appearance (colours, fonts, petals, announcement bar)
  - store and checkout rules, fake-order protection, payment methods (wallets and online gateways, each with test mode and a **Test connection** button)
  - courier (Steadfast, Pathao) with a connection test
  - SMTP with a test button, email templates
  - SMS provider with a test button, and SMS texts in English or Bangla with a live "how many SMS" counter
  - SEO, tracking pixels, social links
- Team accounts with roles (Admin / Manager / Staff), email log, SMS log, activity log
- API keys and passwords are encrypted in the database and never sent back to the browser

---

## Run it locally

**Requirements:** .NET 10 SDK, Node.js 20.19+ (or 22.12+), SQL Server.

1. **Database** — the connection string is in `backend/CoreX.Api/appsettings.Development.json`:
   ```
   Server=DESKTOP-TBC9DN6\TALHA;Database=CoreXDb;Integrated Security=True;Encrypt=True;TrustServerCertificate=True;…
   ```
   The `CoreXDb` database is created and migrated automatically on first start. `TrustServerCertificate=True` is needed because a local SQL Server uses a self-signed certificate.

2. **Start both apps:** run `./dev.ps1`. It opens two windows. Or start them by hand:
   ```powershell
   cd backend/CoreX.Api; dotnet run          # API  → http://localhost:5080
   cd frontend; npm install; npm run dev      # Shop → http://localhost:5173
   ```

3. **Settings and admin login:** copy `backend/CoreX.Api/appsettings.Development.example.json` to `appsettings.Development.json` (it is git-ignored, so your password stays out of the repository) and set your SQL Server in `ConnectionStrings:Default` and the admin login under `Seed`. Then open http://localhost:5173/admin. Change the password after signing in (Admin → Team).

An empty database starts with a starter catalogue so the store works straight away. This PC's `CoreXDb` already holds the real data imported from the old website (see "Data from the old website").

If another project already uses port 5080, start the API on another port and tell Vite where it is: `$env:ASPNETCORE_URLS='http://localhost:5090'` for the API, `$env:COREX_API='http://localhost:5090'` for `npm run dev`.

4. **Tests:** `dotnet test backend/CoreX.Tests -c Release` (use `-c Release` while the site is running, because the running site locks the Debug build).

---

## Build & deploy

```powershell
./publish.ps1                      # Windows / IIS (about 45 MB)
./publish.ps1 -Runtime linux-x64   # Linux server
```
The script builds the storefront, runs the tests and publishes everything into the `publish` folder: one ASP.NET Core app that serves the API, the storefront and the SEO tags. Upload that folder to your host.

**First deploy**
1. Install the *ASP.NET Core 10 Hosting Bundle* on the server, or use a host that supports .NET 10.
2. Restore the database. `deploy/CoreXDb-sql2022.bak` holds the full store with all the old website's products, orders and settings. It was made on SQL Server 2022, so it restores on your host (a backup made on this PC's SQL Server 2025 would not):
   ```sql
   RESTORE DATABASE CoreXDb FROM DISK = N'D:\path\CoreXDb-sql2022.bak'
   WITH MOVE 'CoreXDb' TO N'D:\path\CoreXDb.mdf', MOVE 'CoreXDb_log' TO N'D:\path\CoreXDb_log.ldf', RECOVERY;
   ```
   Hosting panels usually have a "Restore" button for `.bak` files. Then upload `deploy/storage/uploads` into the site's `storage/uploads` folder: it holds every photo. Keep the old website's database separate; this one doesn't touch it.
3. In the uploaded folder, rename `appsettings.Production.example.json` to `appsettings.Production.json` and fill in:
   - `ConnectionStrings:Default`: your database (or set the environment variable `ConnectionStrings__Default` in the host's panel)
   - `App:PublicUrl`: your website address
   - `Seed:AdminEmail` / `Seed:AdminPassword`: the first admin login, which can be an email or a username (change the password after signing in). A username can't use "forgot password", so another admin would have to reset it in Admin → Team. The package has no staff accounts, so this login is created on first start. If you leave them empty, a random password is printed in the log once.
4. Make sure the app pool identity can write to the `storage` folder. Uploads, encryption keys and caches live there; move it with `Storage:Root`.
5. Open `https://yourdomain/api/health`. It should show `"database": true`. You can point an uptime monitor (e.g. UptimeRobot) at this address; it returns an error code if the database is unreachable.

**Updating later:** run `./publish.ps1` again and upload the new files. Never overwrite the server's `appsettings.Production.json` or `storage` folder.

**HTTPS:** `Security:ForceHttps=true` (already set in the example file) redirects plain http to https and tells browsers to stay on https. Turn it on only once the site has a working certificate.

**Behind Cloudflare / a reverse proxy:** set `ReverseProxy:TrustForwardedHeaders=true`. Use Cloudflare SSL mode **Full**, not Flexible, or https redirects will loop.

`web.config` already allows 80 MB uploads.

**After going live** (the dashboard's setup checklist tracks these)
- Settings → General: set **Website address** (`https://bdcorex.com`), upload your logo and favicon. Online payments need the website address.
- Settings → Email (SMTP): enter your mailbox, then **Send test**. For Gmail, use an App Password.
- Settings → SMS: pick your SMS provider, paste the API key, **Send test**, then switch SMS on. Keep texts in English if you can: one Bangla letter, or the ৳ sign, cuts an SMS from 160 to 70 characters, so it costs about double. Amounts are written "Tk 1,920" for that reason.
- Settings → Courier: paste your Steadfast API key and secret (and/or Pathao details), press **Test connection**, then switch it on.
- Settings → Payments:
  - add your bKash / Nagad / Rocket numbers for Send Money. The charge % (bKash 1.85%, Nagad 1.30% by default) can be set to 0 to absorb it.
  - to take card or automatic bKash payments, add **Card & mobile banking (SSLCommerz)** or **bKash payment gateway**, paste the merchant details, press **Test connection**, and turn off **Test mode** once your live account is approved.
- Settings → Store & checkout: turn on **Confirm the phone number by SMS code** if fake Cash on Delivery orders are a problem.
- Settings → Tracking: paste your Meta Pixel ID.
- Submit `https://yourdomain/sitemap.xml` in Google Search Console.

**Back up** the SQL database **and** the `storage` folder. It holds every uploaded image plus the keys that keep customers signed in and that decrypt your saved SMTP, SMS, courier and payment passwords. Without the keys those passwords have to be entered again.

**Automatic jobs** run inside the site; nothing extra to schedule:
- every 5 minutes, online-payment orders left unpaid for longer than the time set in Store & checkout (60 minutes by default) are cancelled and their stock released. The gateway is asked first, so a payment whose confirmation got lost is recorded instead.
- every hour, parcels booked through Steadfast or Pathao are checked and the orders updated.

---

## Data from the old website

The old bdcorex.com database (backup of 6 Nov 2026) and images were imported and checked row by row. Every total, stock figure and description matched, and every image is byte-for-byte identical.

| Old data | Where it is now |
|---|---|
| 9 products, same ids, prices, cost, stock, Bangla descriptions | Products |
| 17 stock rows, plus zero-stock rows for two products that had none | Colour × size variants. Sizes the old site didn't offer stay hidden, with their stock kept |
| 51 product photos, plus every other image on the old site | Products and the media library, under `/uploads/legacy/`, never re-encoded. Worn photos come first in each gallery |
| 28 orders, 29 lines, ৳49,050 | Orders, numbered `CX-<old number>`. New orders continue from CX-1001 |
| "Postponed" orders (13) | **Cancelled**, because the new store has no postponed status and most reasons were "fake", "cancel" or "testing". The original status and reason are in each order's admin note, and an order can be reopened from Orders |
| Manual invoices (7) | Orders with source "manual" |
| Make-to-order orders and pre-order counts | Orders with a "Make to order" admin note. The old counts equal the number of these orders per variant |
| Selling past stock as make to order | **Allow pre-orders** on every product that wasn't manually stocked out, so customers can buy what they could before. Switch it off per product in Admin → Products |
| Manual stock-out switch | Same switch, so those products show Sold out |
| Logo, favicon, size chart image and its measurements | Settings → General, size charts, Size Guide page |
| bKash number, QR and logo; notification email | Settings → Payments and Email. bKash is on, as it was on the old checkout |
| Meta Pixel and Google Tag Manager ids | Settings → Tracking. They load only on a real domain, not on localhost |
| Home covers (1000×338) | The two promo banners, kept but switched off in Homepage because they look soft at this size. The hero and close-up tiles use sharp product photos |

**Nothing depends on the original backup any more.** An exact copy of all 15 old tables is kept in the `legacy` schema of the database (`legacy.Orders`, `legacy.Products`, …). The app never reads it; once you're happy, it can be dropped.

**Stock on imported orders:** cancelling a pending in-stock order puts its stock back, because the old site was holding it. Make-to-order and old postponed orders never change stock, in either direction.

**Dates:** the old database stored no time zone, so order times are shown as they were saved and may be a few hours off. The dates themselves are close enough for records.

**Before go-live:** the old site keeps taking orders until you switch over. To bring across anything newer, restore a fresh backup of the old database on the same SQL Server (any name), put the old `wwwroot` somewhere reachable, and run this. Products and stock refresh, existing orders are left alone, and new ones are added. Anything fails verification, nothing changes.
```powershell
cd backend/CoreX.Api
dotnet run -- import-legacy --source-db <restored name> --wwwroot <path to old wwwroot>
```
It also re-applies the homepage design: fonts, corners, card shape and petal amount in Appearance, the hero and close-up photos in Banners, and the section order in Homepage. Note any changes you've made there first. `dotnet run -- apply-home-design` does this step on its own.

---

## Project layout

```
backend/CoreX.Api
  Controllers/          public API (store, catalog, checkout, payment callbacks, auth, account)
  Controllers/Admin/    admin API (dashboard, products, orders, settings, SMS/courier/gateway tools, …)
  Data/                 EF Core entities, DbContext, migrations, seeder, seed artwork
  Services/             settings, catalog, pricing & orders, email, SMS, courier, payment gateways,
                        background jobs, media, SEO host, auth
  Infrastructure/       roles & policies, CSRF guard, helpers
backend/CoreX.Tests     unit tests (SMS, courier status mapping, fees, one-time codes, provider replies)
frontend/src
  pages/shop, pages/account, pages/auth   storefront
  pages/admin                             admin panel (lazy-loaded)
  components/                             UI kit, storefront pieces, admin kit, charts
  context/                                store settings, auth, cart, wishlist, toasts
```

## Security notes
- Cookie sessions are HttpOnly and SameSite. Every write request needs the `X-CoreX-Client` header (CSRF guard). Sign-in, checkout and forms are rate-limited.
- Passwords use ASP.NET Identity hashing (PBKDF2). Disabling a user or changing a password signs them out everywhere.
- Rich text is sanitized on the server; SVG uploads are cleaned and served with a strict content-security policy.
- Cost prices and exact stock levels are never sent to the storefront. The old site's public API exposed both.
- SMTP, SMS, courier and payment-gateway secrets are encrypted at rest and never returned to the browser; leaving a secret field blank keeps the saved one.
- Payment gateways are never trusted on the browser's word: every payment is confirmed with SSLCommerz or bKash server-to-server, the amount is checked, and a payment is recorded only once even if the redirect and the IPN arrive together.
- Checkout SMS codes expire after 10 minutes, allow 5 tries, and a phone can request at most 5 codes an hour.

---

## Status

**Done and tested:** storefront, admin panel, wallet Send Money, SMS, Steadfast and Pathao booking with status sync, SSLCommerz and bKash gateway payments, fake-order protection, unpaid-order release, one-command publish. The SMS, courier and gateway code was tested end to end against stand-ins that answer like the real services, plus unit tests.

**Database:** the schema, the import and the whole site (storefront, admin, placing and cancelling orders, reports) were tested on a real SQL Server 2022 (16.0.4305).

**Needs your accounts before it's live** (everything else is ready):
- an SMS provider account (BulkSMSBD, Alpha SMS or another) with balance
- Steadfast and/or Pathao merchant API access
- for online payments: an SSLCommerz store and/or a bKash payment-gateway merchant account. Try them first in test mode (sandbox); the real services haven't been called yet.
- a host with .NET 10 and SQL Server

**Your content:** your own About / Shipping / Returns / Privacy / Terms text (the current text is a sensible starting point), and higher-resolution campaign images if you want them for the promo banners.

**Possible next steps:** RedX or other couriers, a Facebook Conversions API (server-side Pixel), a Bangla storefront.
