# AI notes: GearLoop final project

Built with Claude Code in VS Code on Windows. Three sections: prompts I used, mistakes and failed commands (and how we fixed them), and ideas for later.

## 1. Prompts used

| # | Step | What I asked |
|---|------|--------------|
| 1 | Setup | Pasted the project brief: GearLoop final project, fixed stack (plain HTML/CSS/JS, Node + Express, Supabase, PayPal JS SDK sandbox, Vercel), graded on landing page, search, cart, PayPal payment and database. Asked to read PLAN.md, the docs and the midterm code first, work one step at a time, give test commands and a 3-5 sentence explanation after each step, keep this file updated, and only summarize PLAN.md and list the accounts for step 0. |
| 2 | Step 0 prep | "IT WILL BE MY ACCOUNT. FOR SUPABASE YOU RECOMMEND" (who owns the accounts, and which Supabase region). Then: "ONLY I'M DOING THE PROJECT SO DON'T WORRY ABOUT COLLABORATOR". |
| 3 | Step 0 prep | "okay so what i have to do before you start?" |
| 4 | Step 0 | "go" (start step 0: repo, Express, Supabase schema, Vercel deploy). |
| 5 | Step 0 | Sent a screenshot of Supabase's "Connect" dialog, then the GitHub repo URL: "commit the code but i will push it myself". Later a screenshot of the live placeholder page, and Vercel's Framework Settings plus the `{"error":"Not found"}` page. |
| 6 | Step 1 | "okay it works next" (landing page listing products, plus the product page). |
| 7 | Step 2 | "go" (search: filter sidebar with text search, activity, rent/buy, condition and price range). |
| 8 | Step 3 | "go" (cart: plain-JS `cart.js` with the same localStorage key, cart page, and "Add to cart" on the product page). |

## 2. Mistakes and failed commands

### 1. The plan referred to a `docs/` folder that doesn't exist

The brief and PLAN.md say to read `docs/` (presence map, tech stack, policies). PLAN.md itself says those were pasted into chat and never saved, and the folder isn't there. The AI said so up front instead of guessing the policy text. It uses only what PLAN.md quotes (hours, wording, condition grades) and asks before using anything else.

### 2. Static files returned 404 (the AI's bug)

In `src/index.js` the AI registered `express.static('public')` after the catch-all 404 handler, so `/` returned `{"error":"Not found"}` locally. The first smoke test caught it. Fix: serve `public/` before the 404 handler, and only when not on Vercel (Vercel ignores `express.static()` and serves `public/` from its CDN).

### 3. A leftover server gave a false result

The smoke-test script stopped the wrong process ID, so the first test server kept running on port 3055. The second test started a new server that couldn't bind the port and exited, while the old server (old code) kept answering. The test looked like the fix had failed. `Get-NetTCPConnection -LocalPort 3055` showed the real owner, and the AI killed it by port and re-ran the test. Lesson: when a fix "doesn't work", check what is actually listening on the port first.

### 4. The first `git commit` command failed (PowerShell here-string)

The AI tried `git commit -F - @'...'@` in Windows PowerShell 5.1. PowerShell passed the message as an argument instead of piping it, so git saw the text as file names and errored ("pathspec ... did not match"). Nothing was committed and no harm was done. Fix: write the message to a file in the scratchpad folder and run `git commit -F <that file>`.

### 5. First Vercel deploy: static files worked, `/api/health` gave Vercel's own 404

`/` showed the placeholder page, but `/api/health` returned Vercel's `NOT_FOUND` page, not our JSON. Vercel had deployed `public/` as a static site and never built the Express function. The cause was the Framework Preset (it needed to be **Express**, not "Other"). After setting it to Express and redeploying, `/api/health` returned `{"status":"ok","database":"connected"}` and `/api/products?q=tent` returned 2 products, so the Supabase pooler, SSL setup and row-level security all work.

### 6. After that, `/` returned our JSON 404 instead of the page

With the Express preset, `/` is handled by the Express function, while `/index.html` is still served by the CDN. Fix: a `GET /` route in `src/index.js` that redirects to `/index.html`. It only runs on Vercel, because locally `express.static` answers `/` first. I haven't tried a `vercel.json` rewrite instead, which might keep the URL as `/`.

### 7. A small failed command in my live test

My PowerShell test called `.Substring()` on an empty response and threw an error. It was a bug in the test script, not in the site. I added a length check before trimming output.

### 8. Step 1: `hidden` ignored, and a favicon 404

- Vue's `v-if`/`v-show` are gone in plain JS, so the pages use the `hidden` attribute. The AI noticed before testing that the midterm CSS rule `.product { display: grid }` would override `hidden` (author CSS beats the browser default), so the product box would show while loading. Fix: `[hidden] { display: none !important; }` in `style.css`.
- The first browser check showed a console error: `/favicon.ico` returned 404. Fix: `public/favicon.svg`, linked from `layout.js` so every page gets it.
- Vue escaped text automatically. In plain JS the AI added an `esc()` helper in `format.js` for everything put into `innerHTML`, so a product name like `<b>` can't inject markup.

### 9. Step 2: a failed check that was only a slow start

My first check of the test server (`Invoke-RestMethod` on port 3100) failed with "Unable to connect" because the server needed more than the 2-second sleep to start. The browser connected a moment later, and the server log confirmed it was fine. Not a code bug; I confirmed with `Get-NetTCPConnection` and the log before trusting any test result.

### 10. Step 3: two wrong test results that were bugs in my test script

- "Remove all" seemed to leave 2 items in the cart. The test had collected all Remove buttons first, but the page redraws after each click, so the other buttons were already detached and clicking them did nothing. Re-testing by always clicking the first current button showed the cart empties correctly ("Your cart is empty").
- The "other tab" check looked wrong at first (header 4, 3 rows), but those numbers were right once I counted the items. Lesson: work out the expected numbers before reading the result.

## 3. Ideas / decisions

- `pg` lets `sslmode=` in the connection URL override the `ssl` option in code. `db.js` removes `sslmode` from the URL and sets SSL itself, so a pasted Supabase string works either way. I haven't yet confirmed this against the real Supabase pooler (to be tested in step 0).
- Vercel supports Node 26.x, 24.x and 22.x (checked in Vercel's docs on 2026-12-02), so `engines.node` is `26.x`, matching local Node 26.12.1.
- The search box uses `ILIKE '%term%'`, so a `%` or `_` typed by the user acts as a wildcard (e.g. `q=%` matches everything). It's harmless (SQL injection is still blocked by `$1` parameters) and came from the midterm, so I left it.
- Filters come back from the URL through `filtersFromUrl()`, which only accepts values the form could produce, so a hand-edited URL like `?activity=zzz&minPrice=abc` is ignored instead of showing a 400 error.
- Seed data has no "Fair" used items yet, so the Fair filter shows "No gear matches". The option exists because the condition policy has the grade.
- The cart never edits its array in place: every change builds a new array (`commit()` saves it and fires `cart:change`). `layout.js` imports `itemCount` from `cart.js` so the header count and the cart share one source of truth. The `storage` event makes a second open tab update too.
- Anything read back from localStorage is checked (`isValidItem`), because it can be edited in DevTools. Prices shown in the cart are re-read from the API (`syncPrices`), and the server will recompute the total at checkout in step 4, so a tampered price can never be charged.
- "Continue to checkout" links to `/checkout.html`, which doesn't exist until step 4, so it shows our JSON "Not found" for now.
- `q` in `/api/products` could be an array (`?q=a&q=b`), which crashed the midterm code with a 500. `products.js` now forces it to a string.
