# ThriftList Nashville

Every thrift, vintage, antique, consignment and resale shop within about an hour of downtown Nashville, on one map. Filter by kind, price, category and ratings, see what's open now, and plan a thrift crawl that opens in Google Maps.

**Stack (all free tier):** Vite + vanilla JS · MapLibre GL on OpenFreeMap tiles with a custom style · Supabase (accounts, reviews, photos, notes) · GitHub Pages.

## Run locally
```sh
npm install
cp .env.example .env   # optional: add Supabase keys to turn on accounts and reviews
npm run dev
npm test
```

## Layout
| Path | What |
|---|---|
| `public/data/stores.json` | **The store list.** Edit here to add, fix or remove shops. Keep `id` values stable: reviews point at them. |
| `src/mapStyle.js` | The custom map look. One `PALETTE` object re-themes it. |
| `src/hours.js` | Reads hours text like `Mon-Sat 9am-8pm; Sun 12-6pm` for "open now". |
| `src/crawl.js` | Crawl route ordering and Google Maps hand-off. |
| `src/supabase.js` | Reviews, photos, notes, requests. App runs without it. |
| `supabase/schema.sql` | Database tables and security rules. |
| `scripts/` | Geocoding and website checks, run weekly by GitHub Actions. |

## Set up (one time)
1. **Supabase:** create a free project, open SQL Editor, paste `supabase/schema.sql`, run. Under Authentication > URL Configuration, add your Pages URL to Redirect URLs.
2. **GitHub:** Settings > Secrets and variables > Actions > *Variables*: add `SUPABASE_URL` and `SUPABASE_ANON_KEY` (Supabase > Project Settings > API). Settings > Pages > Source: *GitHub Actions*.
3. **Google sign-in (free):** in Google Cloud Console, create a project, set up the OAuth consent screen (External), then Credentials > Create OAuth client ID > Web application. Authorized redirect URI: `https://<your-project>.supabase.co/auth/v1/callback`. Paste the client ID and secret into Supabase > Authentication > Providers > Google.
4. Sign in once on the site, then make yourself admin with the SQL at the bottom of `schema.sql`. Admins see store requests in Supabase > Table Editor > `store_requests`.

## Free tier notes
- Supabase free projects pause after a week with no traffic; opening the dashboard wakes it.
- Supabase's built-in email sends only a few sign-in emails an hour. Fine for friends; add a free SMTP (e.g. Resend) before a wider launch.
- Photos are shrunk to about 1600px JPEG in the browser before upload, so the 1 GB storage lasts.
