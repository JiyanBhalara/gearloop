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
| 9 | Step 4 | "go" (PayPal sandbox payment: server creates and captures the order, checkout page with the PayPal button, pickup slots from the policy hours). |
| 10 | Step 4 | "go" (after the security review: apply the fixes, commit, and write the step 4 summary). |
| 11 | Step 5 | "go" (confirmation page by private link, admin order list protected by a key, database display). |
| 12 | After step 5 | "go" with the team's policy PDF attached (README and a `policies.html` page from the team's policy text). |
| 13 | Step 6 | After a gap analysis against the capstone rubric: "I would go with your recommendations... start implementing those, and also change our policies on the website accordingly." (rent-to-own credit at checkout, QR pickup pass, $5 damage protection, policies rewritten to match.) |
| 14 | After step 6 | "Sunday returns... yes please" and "add to cart from the listing page... redirect to the product page because there are multiple options." |
| 15 | Step 7 | "log in and log out is really important... I also want to add one more option, My Orders" (customer accounts with Supabase Auth, a My orders page, policies updated). |
| 16 | Final review | "Do a final review of the codebase and I hope everything is ready and works properly." |
| 17 | Slide deck | A teammate's first draft of the capstone deck: "analyze this first and then see what we can improve and improve or update the slides accordingly, use the humanizer to write the content." (Claims checked against the site and the sources, slides rewritten in the same style, screenshots taken from the live site, speaker notes added.) |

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

### 11. Step 4: the plan named an SDK that PayPal now calls deprecated

PLAN.md said to load the PayPal SDK with `sdk/js?client-id=...&currency=USD&intent=capture` (v5). Before writing code the AI read PayPal's current docs: their v5-to-v6 page labels that script "(deprecated)" and documents v6. The AI switched to v6 (`createInstance`, a `<paypal-button>` element, a session with `onApprove`) and told me why. It also found something that would have been easy to miss from memory: v6 uses a **different script URL for the sandbox** (`www.sandbox.paypal.com/web-sdk/v6/core`), so the server tells the browser whether it is in sandbox or live mode. The server side (Orders v2 create and capture) did not change.

### 12. Step 4: mistakes in my own tests

- A hand-written DST test had a muddled assertion (it said 11:00 AM EDT should not be a slot, but it is). Caught on re-reading before running; replaced with a clear check (9:30 AM EDT is not a slot).
- The first run of all 23 unit tests passed immediately, which can mean the tests don't test anything. To check, the AI changed Saturday closing time in `pickup.js` on purpose: 2 tests failed, then it restored the file and all 23 passed again.
- A PowerShell test script crashed because `$a + @{key=...}` fails when both hashtables have the same key, and PowerShell lost the error bodies. Redone with `curl.exe` and JSON files.
- A one-line `node -e` database check broke on PowerShell quoting. Moved into a small script file instead.

### 13. Step 4: one thing still unverified

With a fake client ID, PayPal's `findEligibleMethods` says "missing clientToken or clientId auth", even though `createInstance` accepted the client ID (with none at all it asks for "either clientToken or clientId"). I can't tell if that is just PayPal rejecting a fake ID. So the code does not depend on it: if the eligibility check fails, the PayPal button is shown anyway. The real payment path (create order, approve in the popup, capture) can only be tested with a real sandbox app, which needs your client ID and secret. **Update:** with a real sandbox app the button showed and payments worked locally and on Vercel (see entry 16 for the bug that came first), so this no longer blocks anything.

### 14. Step 4: problems found by a security review of my own code

After writing step 4 I had the code reviewed for security before committing. Real findings, all fixed, with tests where it made sense (27 unit tests now pass):

- **Payment check could wrongly reject a real payment.** I only looked for `custom_id` on the capture object, but PayPal may put it on the purchase unit. Now both places are accepted, and either one that is present must match our order id. Not yet confirmed against real PayPal; if a real payment ever shows "Payment does not match this order" (409), this is the first place to look.
- **Abandoned checkouts left dead rows.** If someone opens PayPal and walks away, a `pending` order with a PayPal id stays. That one is kept on purpose (they may still approve it), but orders that never got a PayPal id are now deleted after 1 hour, on the next checkout.
- **No limit on checkout calls.** Added the rate limit described below.
- **Input too loose.** Name and email had to be strings (a JSON array used to slip through to a crash), and `optionId` must be a whole number from 1 to 2147483647 (a huge number made Postgres throw an error instead of our 400).
- **The database password could end up in a log.** A malformed `DATABASE_URL` made `new URL()` throw an error containing the whole URL. `db.js` now throws a generic message. Tested: with a fake password in a broken URL, the output did not contain it.
- **A failed ROLLBACK could hide the real error** and return a broken connection to the pool. Now the original error is kept and the connection is discarded.
- **PayPal retry safety.** The create request id now includes a random part, so a retry after an error can't be answered with an old cached response. Added unique indexes so one PayPal order or capture can belong to only one of our orders. **These are in `db/schema.sql` but not yet applied to the live Supabase database (SQL in the step 4 summary).**
- **Dropped connection after paying.** The "We couldn't confirm your payment" message now has a "Check payment again" button. The server already handles repeated captures safely.

### 15. Step 4: my test command gave "Invalid JSON" (the AI's mistake)

The step 4 summary gave a `curl.exe -d '{"name":"A",...}'` command. In Windows PowerShell 5.1 the inner double quotes are lost when the string is passed to `curl.exe`, so the server received broken JSON and correctly answered `{"error":"Invalid JSON"}` (400). The server was fine. Fix: write the JSON to a file with a here-string and send it with `--data-binary "@file"`. With that, the Sunday pickup time returned HTTP 400 `Choose an available pickup time (closed Sundays)`. Lesson: I wrote that command without running it first. Test commands given to the user should be run once before sending.

### 16. Step 4: the first real sandbox payment hit "Payment does not match this order" (the AI's bug)

Paying with the sandbox buyer account worked on PayPal's side, but our page showed the 409 "Payment does not match this order" and the order stayed `pending`. This was the check I had worried about in the review, but the cause was different from my guess:

- **Cause:** `insertPendingOrder` returns `{ id, orderNumber, totalCents }` and the route passes that to `createPaypalOrder`, which was written to read `orderId`. That was always `undefined`, so PayPal received `custom_id: "undefined"`. The verify check compared it with the real id (e.g. `1007`) and correctly refused to mark the order paid. The money check did its job: no order was marked paid by mistake.
- **How I found it:** the browser console only showed the 409. I added a server log line with the compared ids, then asked PayPal about the order with a small read-only script (`GET /v2/checkout/orders/<id>`, printing only id and amount fields, never keys). It showed `custom_id: "undefined"`.
- **Why my tests missed it:** the unit test called `createPaypalOrder({ orderId: 1005, ... })` by hand, matching the function's own wrong signature instead of the object the real route passes. Lesson: build test inputs the way the real caller does.
- **Fix:** write the failing test first (it failed with `'undefined'` instead of `'1005'`), then change the parameter to `{ id: orderId, ... }`. Added a guard that throws if the id is not an integer. All 27 tests pass.
- **Verified for real:** created a new order through the API against the sandbox; PayPal's copy had `custom_id: "1008"` and `PAYER_ACTION_REQUIRED`. That also shows PayPal accepts the `experience_context` settings.
- **Left over:** the earlier sandbox payment for GL-1007 is `COMPLETED` at PayPal but `pending` here (its `custom_id` is wrong). It is fake sandbox money; clear the test orders before the demo.
- **Process note:** I should have created one sandbox order and checked what PayPal stored before handing over the test steps.

### 17. Step 5: mistakes in my own test scripts

- A scratch script imported `J:/IT 310/...` by path and Node refused ("Only URLs with a scheme in: file, data, and node"). On Windows an absolute import needs a `file:///` URL.
- In PowerShell, `$env:ADMIN_KEY = ""` doesn't create the variable, so `Remove-Item Env:ADMIN_KEY` afterwards threw and stopped the script with a server still running. I stopped the stray server, added `-ErrorAction SilentlyContinue`, and checked (names only) that `.env` has no `ADMIN_KEY`, so the "key not set" test was valid.
- A Playwright `page.route` mock for the order API stayed active on the next page, so my "bad link" check showed the mocked order. Fixed with `page.unroute` and re-run. Lesson: remove mocks before testing the real behaviour.
- A screenshot I saved with a relative path landed in `J:\IT 310` (outside the repo). Deleted it.

### 18. Step 5: security review of my own code

The reviewer found no critical or high problems (key comparison, token lookup, SQL, XSS, caching and referrer were all checked and fine). Three low findings:

- **Placeholder key.** `.env.example` had `ADMIN_KEY=change-me-to-a-long-random-string`, which would work as a real key if copied unchanged. Fixed: the example value is empty and the server refuses any `ADMIN_KEY` shorter than 16 characters (503 with a clear message). Test written first, 32 tests pass.
- **Admin totals cover only 200 orders.** The list is limited to the newest 200, but the "Paid orders" and "Paid value" tiles read as all-time totals. Fixed with a visible note when the limit is reached.
- **Token in platform logs.** My own log redacts the token, but Vercel's request log and the browser history still contain `/api/orders/by-token/<uuid>`. That comes with a link-based confirmation page, so I accepted it for a class project. Closing it would mean sending the token in a header instead of the path.
- Also noted again: `/api/checkout/capture` returns the order token to anyone who sends a paid order's PayPal order id. That id is only known to the buyer and PayPal, and the retry button needs it, so I left it.

### 19. Step 6: a chained shell command hung

I chained a Python heredoc, a `||` fallback to `node -e`, a `cat >>` heredoc and `node --test` in one command. It hung and I had to stop it. Nothing had been written (I checked the file length and looked for duplicates). I redid the edits one at a time with the edit tool and a plain heredoc. Lesson: don't chain heredocs and fallbacks in one command.

### 20. Step 6: a wrong date in my own test

My test for the credit expiry expected `2026-12-16`, but a rental returned one day before "now" (Dec 1) plus 14 days is Dec 15. The code was right and my expected value was wrong; I fixed the test, not the code.

### 21. Step 6: security review of my own code

No critical problems (token and item id are checked together in one query, the unique index stops double use, SQL is parameterized, output is escaped). One high finding, one medium and some low ones:

- **High, fixed:** a second checkout with the same credit deletes the first, still-unpaid order. If the first buyer's payment was being captured at that moment, PayPal would take the money and our order row would be gone. Fix: the capture now runs in a transaction that locks the order row (`SELECT ... FOR UPDATE`) before calling PayPal, so the competing delete waits until the payment is recorded and then deletes nothing. Tests written first (the lookup takes a `lock` option), plus a check on the real database: the competing delete stayed blocked while the capture held the row, removed 0 rows afterwards, and the order ended `paid`. The capture also returns a clear 500 and logs the ids if the row is ever missing.
- **Low, fixed:** the QR link is built from the `Host` header. It is now checked against a hostname pattern (400 otherwise), and the SVG response sends `X-Content-Type-Options: nosniff`.
- **Medium, accepted:** the QR code contains the order's private link, so anyone who photographs the pass can open the order (and spend its credit). A separate short pickup code would fix it, but it is more than this project needs. The policies tell customers not to share the link.
- **Low, accepted:** the credit expiry isn't checked again at capture (an order made on day 13 can be paid on day 15 while its PayPal order is still open); "returned" is stored per order, not per line, and doesn't record who clicked it; the admin rate limit runs before the key check, so shared-IP users share 20 tries a minute; the cart keeps the credit token in localStorage until payment.

### 22. Step 7: mistakes in my own tests

- A browser test waited for the page "to end in /checkout.html" with a pattern, but the sign-up page's own address (`signup.html?next=/checkout.html`) matched it straight away, so the test looked at the page before sign-up had finished and reported "no session". I changed it to wait for the real path (`location.pathname`). A login left in the browser from the first attempt also redirected the second attempt, so tests now clear storage first. The code was fine.
- My unit test for "a logged-in checkout saves the user id" passed the order through `validateOrder`, which (correctly) drops any `userId` in the body, so the id never reached the insert. That was the design working, not a bug: I moved the `userId` to after validation (as the route does) and added a test that a body-supplied `userId` is ignored.

### 23. Step 7: security review of my own code

No critical or high problems (the user id comes only from the verified token, "My orders" filters on that id, redirects use an exact allowlist, output is escaped, no cookies so no CSRF). Fixed:

- **A failed token refresh could silently turn a logged-in customer into a guest** (their order would never show in My orders). Now only a refusal from Supabase (4xx) ends the login. A network or Supabase error keeps the login and shows "try again". If the login was refused at checkout, checkout stops with a clear message instead of making a guest order. The My orders page was browser-tested with mocked 500, 400 and 200 refresh answers; the checkout part is code only (I only checked that the checkout page loads with a stale login, not the payment click).
- **Garbage "Bearer" tokens each cost a Supabase call.** The server now checks the token looks like a JWT that has not expired before asking Supabase (tests first). This is only a cheap filter; Supabase still decides if it is genuine.
- **Error handling by message text** (`/log in/i`) replaced by the HTTP status on the error.
- **Email enumeration:** the sign-up form now gives one message whether or not the email already has an account. Logout now ends only this device's session (`scope=local`). Two tabs renewing at once take a browser lock.
- **Checked:** the live database has row level security on all four tables, no policies, and no views or functions in `public`, so the public anon key (now returned by `/api/config`) can't read orders through Supabase's own REST API.
- **Accepted:** no Content-Security-Policy (a strict one could break PayPal's SDK and I can't test that without a real sandbox login); the login tokens are in localStorage, so a script-injection bug elsewhere could read them (every page uses `esc()`); deleting an account at Supabase leaves the old order rows (the policy says deletion is by request, and staff handle it by hand); the `?t=` order links appear in browser history.

### 24. Step 7: a stale test mock made a real result look like a bug

My first run against the real Supabase said sign-up "needs email confirmation" (the server had answered `204` with no body). It was not Supabase: the Playwright `page.route` mocks from my earlier mocked tests were still active in the same browser and were answering `/auth/v1/signup` with `204`. Sign-up straight from Node returned `200` with a session. Same trap as entry 17; I now call `page.unrouteAll()` at the start of every browser test.

### 25. Step 7: code review of steps 6 and 7

No high problems. Fixed: a refresh that Supabase refused with something other than 400, 401 or 403 (for example 429) no longer ends the login; the database pool is 3 connections with a 10 second wait, because a payment capture holds one connection while waiting for PayPal and used to block every other request when the pool had only 1; the checkout page now warns and blocks Pay when a rental credit would make the total $0 (the server already refused it); the capture logic moved from the route into `captureAndMarkPaid` in `src/orders.js` and is tested with a fake pool (already paid, unknown order, failed verification, row missing, dead connection); the two competing redirects on My orders are now one. Left as they are: attaching a second credit to a purchase line replaces the first (one credit per line per checkout), duplicated pricing rules between the browser and `src/pricing.js` (the server decides the real amount), and `setUpPayPal` being longer than 50 lines (old code, tested by hand). Tests are now 81.

### 26. Final review (before recording)

What I ran, and what I did not:

- **Code:** 81 unit tests pass; every `.js` file passes `node --check`; no secrets in tracked files (`.env` is not tracked); no stray `console.log` (only the request log and the start-up line); no file over 800 lines.
- **Pages:** all 10 pages, 16 linked assets and every `/x.html` link built inside the scripts return 200, every script import resolves, and every element id a page's script looks up exists in that page.
- **API (local and abusive input):** 34 checks. The only "failure" was my own wrong expectation: `?activity=zzz` returns a clean 400 ("Invalid activity"), which is the intended behaviour (the page never sends it).
- **Browser:** search, filters, Add to cart, product page, cart quantity, checkout summary with damage protection, the PayPal button, policies anchors. The only console noise was PayPal's own telemetry request, a search request cancelled by the next keystroke, and the deliberate "order not found" for a bad link.
- **Live site (https://gearloop-commerce.vercel.app):** pages return 200, `/api/config` has the Supabase URL and key, real login and logout work, a logged-in `create` gave $35 + $5 protection = $40, and buying with the credit from GL-1007 gave $229 - $35 = $194.00 (a retry replaces the earlier unpaid order). The test orders made by these checks were deleted.
- **Not tested by me:** clicking "Approve" in PayPal for the credit purchase (needs the sandbox buyer login), a screen reader, and keyboard-only use. Not built, on purpose: password reset, order emails, cancel/refund buttons, a deposit, cleaning/late fee charging, sales tax.
- **Leftovers to clear before recording:** old test orders in the database (`TRUNCATE orders, order_items RESTART IDENTITY CASCADE;`) and the test users in Supabase Auth (`gearloop.test.*`, `gearloop.probe.*`).

### 27. A test that stopped passing because of the date (the AI's mistake)

While checking the "81 tests pass" claim for the slide deck, one test failed: `optionalUser: no header means guest...` got a 401 where it expected a user. The fake login token in `test/users.test.js` was built to expire an hour after a fixed date (2026-12-03 12:00 UTC), but `optionalUser` checks the real clock, so once that hour passed the token counted as expired. The app was right and the test was wrong. The test token now expires an hour after the real time, and all 81 tests pass again. Lesson: a test of code that reads the real clock should not hard-code a date. The earlier final review (#26) passed only because it ran on that same day.

## 3. Ideas / decisions

- `pg` lets `sslmode=` in the connection URL override the `ssl` option in code. `db.js` removes `sslmode` from the URL and sets SSL itself, so a pasted Supabase string works either way. I haven't yet confirmed this against the real Supabase pooler (to be tested in step 0).
- Vercel supports Node 26.x, 24.x and 22.x (checked in Vercel's docs on 2026-12-02), so `engines.node` is `26.x`, matching local Node 26.12.1.
- The search box uses `ILIKE '%term%'`, so a `%` or `_` typed by the user acts as a wildcard (e.g. `q=%` matches everything). It's harmless (SQL injection is still blocked by `$1` parameters) and came from the midterm, so I left it.
- Filters come back from the URL through `filtersFromUrl()`, which only accepts values the form could produce, so a hand-edited URL like `?activity=zzz&minPrice=abc` is ignored instead of showing a 400 error.
- Seed data has no "Fair" used items yet, so the Fair filter shows "No gear matches". The option exists because the condition policy has the grade.
- The cart never edits its array in place: every change builds a new array (`commit()` saves it and fires `cart:change`). `layout.js` imports `itemCount` from `cart.js` so the header count and the cart share one source of truth. The `storage` event makes a second open tab update too.
- Anything read back from localStorage is checked (`isValidItem`), because it can be edited in DevTools. Prices shown in the cart are re-read from the API (`syncPrices`), and the server will recompute the total at checkout in step 4, so a tampered price can never be charged.
- "Continue to checkout" links to `/checkout.html`, which doesn't exist until step 4, so it shows our JSON "Not found" for now.
- Pickup slots: every 30 minutes, Mon to Fri 10:00 to 5:30 PM and Sat 10:00 to 1:30 PM (last pickup is 30 minutes before closing), none on Sunday, up to 14 days ahead (the 14 days is my demo choice, not in the policy). The server generates the list in New York time (`src/pickup.js`) and accepts only an exact match, so a hand-edited time is rejected with a 400. Vercel runs in UTC, so all calendar math names the time zone explicitly.
- The order flow is: create a `pending` order and a PayPal order for the server-computed total, then, after approval, capture and check status `COMPLETED`, our order id in `custom_id`, and the exact USD amount before setting `paid`. The `UPDATE ... WHERE status = 'pending'` makes a double capture harmless. If PayPal refuses to create the order, the pending order is deleted again (tested: the database stays empty).
- PayPal charges item prices only, as planned. The checkout page says so. Suggested sentence for the policy doc's "Class project note": "This class project does not collect the rental deposit or the damage protection fee; only the item prices are charged, through the PayPal sandbox."
- Order numbers come from a database sequence that never gives numbers back, so test orders use up GL-1001 and up. Before the demo, clear test orders and restart the numbering (SQL in the step 4 summary).
- Rate limit on `/api/checkout/*`: 20 requests per minute per visitor (`express-rate-limit`). The counter lives in each server instance's memory, so on Vercel it is a best-effort brake, not a hard limit. Tested locally: calls 1 to 20 got through, 21 and 22 got a 429 with a JSON message, and `/api/products` and `/api/config` were not limited.
- Review items I chose not to do: `helmet`/CSP (a strict policy could block PayPal's SDK and popup, and I can't test that without a real sandbox app), and making `/checkout/capture` stop returning the order token on repeat calls (the retry button needs it).
- Notes from the review for step 5: `index.js` logs `req.originalUrl`, so a confirmation URL with the public token would end up in logs (redact it). The admin key check must fail closed (401 if `ADMIN_KEY` is unset) and use `crypto.timingSafeEqual`. Escape name and email in the admin page. The by-token endpoint returns 404 for orders that are not `paid`, and gets a rate limit too.
- Step 5, confirmation: `GET /api/orders/by-token/:token` returns an order only if the token is a valid UUID, the order is `paid`, and it matches; everything else is the same 404, so a link for an unpaid order looks like any wrong link. There is no lookup by order number (the midterm's `GET /api/orders/GL-1001` was never ported). The response is `Cache-Control: no-store`, the page has `<meta name="referrer" content="no-referrer">`, and the request log replaces any UUID with `[token]`. Checkout now sends the buyer to `/order.html?t=<token>` with `location.replace`, so Back doesn't return to an empty checkout form.
- Step 5, admin: `GET /api/admin/orders` needs the `x-admin-key` header to equal `ADMIN_KEY`. Both values are hashed with SHA-256 before `timingSafeEqual`, so lengths match and the key's length isn't leaked. No `ADMIN_KEY` on the server gives 503 (closed, and it says why); a wrong or missing key gives 401; 20 tries per minute per instance. The page keeps the key in `sessionStorage` (gone when the tab closes) and forgets it on a 401. The list includes pending orders, so a buyer who paid but never got confirmed (pending with a PayPal order id) is visible. Stats count paid orders only.
- Return-by dates are shown in campus time (order date plus the rental days). The midterm used the browser's time zone. **Open question for the team:** a 3-day rental picked up on a Thursday is due back on Sunday, and the desk is closed Sundays. I copied the midterm rule ("end of the last rental day") and didn't change the policy.
- Not tested with a real payment: the redirect from checkout to `order.html` (it only runs after PayPal's approval). The pieces on each side were tested separately: the page with a real token, and the redirect code with `node --check`.
- Policies page: `public/policies.html` is the team's PDF turned into one page (nine policies, a table of contents, the quick-reference table), linked from the footer and from the checkout fine print. I kept the team's wording and changed only: "library items" to "gear" (a leftover from another project), "accountant" to "account", "Paypal" to "PayPal", a duplicated sentence in the cart row of the privacy table, and the garbled Class project note (it now also has the sentence about the deposit and damage protection). I left out the PDF's meta parts (team list, "Policies we use" table) and the quick-reference row "Database: Supabase", which are for the team, not customers.
- **The policies describe more than the demo does.** I added an "About this demo" box at the top of the page instead of editing the team's policies. Statements in the PDF that the demo does not do: accounts, passwords and a login cookie (Terms "Your account", Privacy "Password", Cookie table "Login session"); order emails and a QR code (Terms "Orders", Pickup "Picking up", Returns); collecting a phone number; marketing emails; the $50 deposit, $5 damage protection, cleaning and late fees and sales tax at checkout; rent-to-own credit at checkout. The team should decide whether to edit the PDF, the page, or leave the demo box as the explanation.
- Checked before publishing the accessibility statement: the site has no product images (so "all product images have alt text" is true but empty), the main text and background color pairs all pass WCAG AA contrast (lowest 4.79:1), and I did not test keyboard use or a screen reader.
- The terms promise "the date it will be effective" for changes. I did not invent an effective date for the page.
- `q` in `/api/products` could be an array (`?q=a&q=b`), which crashed the midterm code with a 500. `products.js` now forces it to a string.
- Step 6, rent-to-own credit: the credit is the rental fee of one returned rental line, and it can be used to buy the same product in any buy option (new or used). It is capped at the price of the bought line and the order total must stay above $0. It lasts 14 days from `orders.returned_at`, which only staff set (admin page "Mark returned", `POST /api/admin/orders/:orderNumber/returned`). A rental line can be used once: a unique index on `order_items.credit_source_item_id`, where "used" means a paid order holds it. The browser proves ownership with the rental order's private token plus the line id; the server recomputes the amount and ignores any amount from the browser. Wrong token, unknown line and already used all give one message, so nothing is revealed about other orders. An earlier unpaid order holding the credit (for example a closed PayPal window) is deleted, but only after ownership is proven.
- Step 6, damage protection: $5 per rented unit (`DAMAGE_PROTECTION_CENTS`), saved in `orders.damage_protection_cents` and included in `total_cents`, so PayPal is asked for the full amount and the existing exact-cents check still covers it. A tick box shows only when the cart has a rental.
- Step 6, QR pickup pass: `GET /api/orders/by-token/:token/qr.svg` draws an SVG (package `qrcode-generator`) that opens the order page. No image files and no outside service. It has alt text.
- Step 6, migration: `db/migrate-step6.sql` only adds columns and one index (safe to run twice). I ran it on the live Supabase database myself, after checking it changes no existing data; `schema.sql` has the same changes for a fresh database.
- Step 6, what I did NOT build, by agreement with the user: accounts and logins, order and reminder emails, the $50 deposit, charging cleaning or late fees, sales tax, and cancel or refund buttons. The policies now say these are settled by staff at the desk or by email, or are not in the demo. The policies page was edited to match (deposit removed, account/password/login/email text removed, rent-to-own and damage protection explained as built).
- Step 6, test method: unit tests with a fake database (58 pass), plus a run of the whole rent, return, buy-with-credit, reuse and wrong-token flow against the real database inside a transaction that was rolled back (no rows were left behind). Order numbers still advance, because a rolled-back insert uses up a sequence value.
- Not tested with real money: the full sandbox flow (rent, pay, mark returned, buy with credit, pay) needs a PayPal sandbox buyer login, which I can't automate. The pages were checked in a browser with mocked API data.
- Sunday returns (the open question above, now decided by the user): a due date that lands on a Sunday moves to Monday. `public/js/due.js` (`returnDueDate`) does it with the weekday in New York time, tested first in `test/due.test.js` (Thu + 3 days gives Monday; Friday + 3 is already Monday; Saturday + 7 stays Saturday; the March clock change). The order page says "the desk is closed Sunday" next to a moved date, and the rental policy has one sentence about it. The team's deck mockup that says "Return: Sunday" no longer matches the site.
- "Add to cart" on the gear list is a link to the product page, not a button that adds directly, because each item has several options (rent 3 or 7 days, buy new or used) and the cart needs one chosen. Its screen-reader label says so ("Add X to cart: choose rent or buy on its page"). It is a link because it navigates.
- Step 7, accounts: login is Supabase Auth, called from the browser (`public/js/session.js`). The browser keeps the session in localStorage; our server never sees a password. It receives the access token in an `Authorization` header and asks Supabase `GET /auth/v1/user` who it belongs to (`src/users.js`), so a logged-out token stops working at once. No Supabase library is used; it is plain `fetch`. The two values the browser needs (project URL and anon key) are public by design and come from `/api/config`; with them unset, logins are off and guests still work.
- Step 7, orders and accounts: `orders.user_id` (a plain UUID, no foreign key to Supabase's own schema) is set only from the verified token. `GET /api/me/orders` lists only that user's PAID orders and includes each order's private token, because they are the customer's own orders and the token opens the pickup pass and the rent-to-own box. Guest checkout is unchanged. A token that is present but bad is a 401, not a guest order. Old guest orders are not linked to an account made later (a guest order has no verified owner, so matching by typed email would let anyone claim it); the policies say so.
- Step 7, real Supabase: after the user added `SUPABASE_URL` and the publishable key, I ran the real flow (no mocks): sign up (a session comes back at once because email confirmation is off), `/api/me/orders` with the real token (200, empty list), the same call with no token and with a tampered token (both 401), log out, a wrong password ("Wrong email or password."), and log in again. A logged-in `POST /api/checkout/create` saved the user id on the order, a guest one saved none, and a forged `userId` in the body was ignored (checked in the database; the pending test orders were then deleted). Not done: a full payment as a logged-in customer (needs the PayPal sandbox buyer login). The test users stay in Supabase Auth (the publishable key can't delete them); delete them in the dashboard.
- Step 7, no email confirmation: Supabase's built-in email sender allows only a few emails per hour, which would break a live demo, so the project turns "Confirm email" off. If it is left on, sign-up says "check your email". There is no password-reset page.
- Step 7, My orders and the order page share `order-view.js` (the item table), so the two always show the same details.
- Landing page stays the gear list (the rubric's "Landing Page" is the product listing, and browsing and guest checkout need no account). Accounts are promoted without a login wall: a "Have an account? Log in / Sign up" banner on the gear list for logged-out visitors (hidden when logged in, updates after a login or logout), and "Sign up" is an outlined button in the header.
