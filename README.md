# ตามหาน้อง ภูเก็ต (Tamha Nong Phuket)

**English** · [ไทย](README.th.md)

**Live site: [tamha-nong.vercel.app](https://tamha-nong.vercel.app)**

[![tests](https://github.com/wichayut-dev/tamha-nong/actions/workflows/test.yml/badge.svg)](https://github.com/wichayut-dev/tamha-nong/actions/workflows/test.yml)

A lost-and-found pet board for Phuket. Post once, instead of copy-pasting into every Facebook group. The site opens in Thai and can be switched to English, Chinese or Russian for tourists and expats.

![Home page](docs/home.jpg)

<p><img src="docs/m-home.jpg" alt="Home" width="200"> <img src="docs/m-cards.jpg" alt="Posts" width="200"> <img src="docs/m-map.jpg" alt="Map" width="200"> <img src="docs/m-poster.jpg" alt="Printable poster" width="200"></p>

| Notice cards | Dark mode |
|---|---|
| ![Notice cards](docs/cards.jpg) | ![Dark mode](docs/home-dark.jpg) |

| Map | Notice page |
|---|---|
| ![Map with pet photos as pins](docs/map.jpg) | ![Notice page](docs/post.jpg) |

<details>
<summary>Report form</summary>

![Report a pet](docs/new-post.jpg)

</details>

<sub>Screenshots are from the live site, December 2026. The posts are samples and phone numbers are masked.</sub>

## Why I built this

When a pet goes missing in Phuket, the post usually goes into a few Facebook groups and sinks within hours. It has no map pin, nobody can say "I saw it here, at this time", and the owner has to copy-paste the same text everywhere.

I wanted one place that fixes those three things: a pin on the map, a one-tap "I saw this one" report, and a printable poster with a QR code. Decisions worth explaining:

- **No accounts.** Posting should take a minute while you are worried. Each post gets a random edit token that stays in the owner's browser; only its hash is stored.
- **The browser never writes to tables directly.** Row Level Security blocks it, and every write goes through a database function with rate limits.
- **Phone alerts without a library.** Web Push encryption (RFC 8291) and VAPID signing (RFC 8292) are written with `node:crypto` and checked against the RFC test vector.
- **Fast for real users, slow for pranksters.** Before upload, TensorFlow.js runs MobileNet on 15 views of the photo and checks that the chosen species (dog or cat) is clearly in it. A new device's first two posts in 24 hours go live right away when the photo passes, but the browser's verdict can be forged, so the database adds its own layers: a third post within 24 hours from a device the admin hasn't approved yet waits for review, any text with links, gambling spam or profanity waits for review (including words split with spaces or dots), the admin gets a push for every post from a new device and has 10 minutes to hide it before area alerts go out, and two reports hide a post that no admin has approved. Sighting and place photos from new devices wait for review too.

## Features

- **Report a lost or found pet** with photos and a map pin, no account needed
- **"I saw this one"**: anyone can report where and when, and the owner's phone gets an alert
- **Area alerts** by Web Push when a pet goes missing or is found in the areas you pick
- **Map with pet photos as pins**, filtered by lost, found or back home
- **Automatic matching** of lost and found posts, re-ranked by how alike the photos look
- **Photo check in the browser** with TensorFlow.js, at no server cost
- **Printable A4 poster** with a QR code
- **4 languages** (Thai, English, 中文, Русский), dark mode, installable as a PWA
- **Admin page** for review, reports and CSV export

<details>
<summary>All features</summary>

- Report a lost or found pet with a photo of the animal and of the place (HEIC photos from iPhone are supported)
- Pin the location on a map: use your current position or paste a Google Maps link
- "I saw this one" button, so people can report where and when they spotted the pet
- Phone alerts (Web Push) for the person who posted: when someone taps "I saw this one", their phone gets a notification even if the site is closed. Encryption (RFC 8291) and VAPID signing (RFC 8292) are written with `node:crypto`, with no extra library. On iPhone the site must be added to the Home Screen first (iOS 16.4+)
- Directions to the pin through Google Maps
- Printable A4 poster with a QR code
- Owners can edit, close or delete their own post without creating an account; the reward, photo, place and time are locked after posting
- New posts appear on every device instantly; posts older than 60 days are hidden automatically
- Admin page: edit, hide, delete, review reports, export CSV
- Installable on phones as a PWA
- 4 languages: Thai, English, 中文, Русский. Text people type in their posts (pet name, description, reward) is machine-translated with the free MyMemory API and cached in the browser
- Light and dark mode, with a theme toggle that remembers your choice
- Photo check: TensorFlow.js + MobileNet in the browser flags photos that are not a dog or cat (drawings, people, objects); those posts wait for admin approval, and the admin gets a phone alert
- Area alerts: pick the areas you care about (or the whole island) and get a phone alert when a pet goes missing or is found there
- Automatic matching: each new lost or found post is compared with open posts of the opposite type (species, colour, area or distance, date), and likely matches get a phone alert. On the notice page the matches are re-ranked in the browser by how alike the two photos look (MobileNet) and by breed
- Breed picker (32 dog and cat breeds), required fields checked both in the form and in the database
- Search by name, species, breed, colour or area; filter by species, area and status; sort by distance with "Near me" (your location stays in your browser)
- Small thumbnails are generated in the browser for the home page, cutting image traffic about 15–20× for phone photos
- Save the poster as an image on phones (share sheet), where printing to PDF is not available; the layout adapts to portrait and landscape photos

</details>

## How it works

```mermaid
flowchart LR
  B["Browser (Next.js PWA)<br/>photo check: TensorFlow.js"] -->|"read: Row Level Security<br/>write: SQL functions + rate limits"| DB[("Supabase PostgreSQL")]
  B -->|"upload"| ST["Supabase Storage"]
  DB -->|"new post or sighting<br/>(pg_net + shared secret)"| API["Vercel API route<br/>encrypts the message"]
  API -->|"Web Push"| P["Google / Apple / Mozilla<br/>push service"]
  P --> U["Phone, even with the site closed"]
```

There is no separate backend server. The rules live in the database, so they still hold if someone skips the website and calls the API directly.

**Tech stack:** Next.js 15 · React 19 · Supabase (PostgreSQL, Storage, Realtime, Auth) · Leaflet + OpenStreetMap · Vercel

## Run locally

Requires Node.js 20 or newer.

1. Create a project at [supabase.com](https://supabase.com) (region: Singapore).
2. In the SQL Editor, run `supabase/schema.sql`, then `supabase/UPDATE_ALL.sql`, then files `010` to `025` in order. Put your own `PUSH_SECRET` in `010` and `011`, and your own project ref in `private.photo_ok` in `025`.
3. Copy `.env.example` to `.env.local` and fill in your Project URL and anon key.
4. Start the dev server:

```bash
npm install
npm run dev
```

Open http://localhost:3000. To try it on a phone on the same Wi-Fi, use `http://<your computer's IP>:3000`.

### Set up an admin

In Supabase, go to Authentication → Users → Add user (tick Auto Confirm), then run this in the SQL Editor:

```sql
insert into public.admins (user_id)
select id from auth.users where email = 'your-email@example.com'
on conflict do nothing;
```

Then turn off "Allow new users to sign up" in the Authentication settings.

The admin page is at `/admin`. It is not linked from the public pages.

## Deploy

Import this repo into Vercel, add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and deploy.

For phone alerts, also add `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (a P-256 key pair; the public key must match `lib/push-client.js`) and `PUSH_SECRET` (any long random string), then run `supabase/010_push.sql` with the same `PUSH_SECRET`. A daily Vercel cron calls `/api/keepalive` so the free Supabase project is not paused.
Then set your site URL in Supabase → Authentication → URL Configuration → Site URL (only needed for password-reset emails).

## Tests

```bash
npm test          # Web Push encryption against the RFC 8291 example, push host allowlist, photo similarity
npm run test:db   # needs a local Postgres 16
```

`test:db` builds a throwaway database from every SQL file, then attacks it as a visitor holding only the public key: editing other people's posts, swapping photos after approval, rotating IPv6 addresses, spam with split-up words, fake alert sign-ups and more. GitHub Actions runs both, plus a production build, on every push.

## Project structure

```
app/            pages (home, map, new post, post detail, poster, admin)
components/     UI components
lib/            area data and database helpers
supabase/       SQL for tables, permissions and upgrades
public/         icons and sample images
tests/          unit tests and database attack tests
```

## Security

- Row Level Security on every table. The browser can read, but cannot write directly; all writes go through database functions.
- Edit tokens are random 128-bit values, stored as bcrypt hashes. The real token lives only in the owner's browser.
- Rate limits per IP on posting, sightings, reports, uploads and token guessing. IPv6 addresses count per /64 network, so rotating addresses does not help.
- Only image URLs from this project's own storage are accepted, a file name already used by a post cannot be uploaded to again, and only JPG/PNG/WebP up to 5 MB.
- No third-party scripts: browser libraries are served from `public/vendor`, and the CSP allows scripts from this site only.
- Security headers (CSP, X-Frame-Options, nosniff, HSTS) and CSV-injection protection in exports.
- Never put the `service_role` key in the code or in `.env.local`.

## Roadmap

- Recover edit rights for a post from another device (secret link)
- Ask owners "found yet?" after a week and close stale posts
- Alerts through a LINE Official Account
- Photo check on the server, since the browser's result can be forged
- CAPTCHA (Cloudflare Turnstile)
