# AI notes: GearLoop final project

Built with Claude Code in VS Code on Windows. Three sections: prompts I used, mistakes and failed commands (and how we fixed them), and ideas for later.

## 1. Prompts used

| # | Step | What I asked |
|---|------|--------------|
| 1 | Setup | Pasted the project brief: GearLoop final project, fixed stack (plain HTML/CSS/JS, Node + Express, Supabase, PayPal JS SDK sandbox, Vercel), graded on landing page, search, cart, PayPal payment and database. Asked to read PLAN.md, the docs and the midterm code first, work one step at a time, give test commands and a 3-5 sentence explanation after each step, keep this file updated, and only summarize PLAN.md and list the accounts for step 0. |
| 2 | Step 0 prep | "IT WILL BE MY ACCOUNT. FOR SUPABASE YOU RECOMMEND" (who owns the accounts, and which Supabase region). Then: "ONLY I'M DOING THE PROJECT SO DON'T WORRY ABOUT COLLABORATOR". |
| 3 | Step 0 prep | "okay so what i have to do before you start?" |
| 4 | Step 0 | "go" (start step 0: repo, Express, Supabase schema, Vercel deploy). |

## 2. Mistakes and failed commands

### 1. The plan referred to a `docs/` folder that doesn't exist

The brief and PLAN.md say to read `docs/` (presence map, tech stack, policies). PLAN.md itself says those were pasted into chat and never saved, and the folder isn't there. The AI said so up front instead of guessing the policy text. It uses only what PLAN.md quotes (hours, wording, condition grades) and asks before using anything else.

### 2. Static files returned 404 (the AI's bug)

In `src/index.js` the AI registered `express.static('public')` after the catch-all 404 handler, so `/` returned `{"error":"Not found"}` locally. The first smoke test caught it. Fix: serve `public/` before the 404 handler, and only when not on Vercel (Vercel ignores `express.static()` and serves `public/` from its CDN).

### 3. A leftover server gave a false result

The smoke-test script stopped the wrong process ID, so the first test server kept running on port 3055. The second test started a new server that couldn't bind the port and exited, while the old server (old code) kept answering. The test looked like the fix had failed. `Get-NetTCPConnection -LocalPort 3055` showed the real owner, and the AI killed it by port and re-ran the test. Lesson: when a fix "doesn't work", check what is actually listening on the port first.

### 4. The first `git commit` command failed (PowerShell here-string)

The AI tried `git commit -F - @'...'@` in Windows PowerShell 5.1. PowerShell passed the message as an argument instead of piping it, so git saw the text as file names and errored ("pathspec ... did not match"). Nothing was committed and no harm was done. Fix: write the message to a file in the scratchpad folder and run `git commit -F <that file>`.

## 3. Ideas / decisions

- `pg` lets `sslmode=` in the connection URL override the `ssl` option in code. `db.js` removes `sslmode` from the URL and sets SSL itself, so a pasted Supabase string works either way. I haven't yet confirmed this against the real Supabase pooler (to be tested in step 0).
- Vercel supports Node 26.x, 24.x and 22.x (checked in Vercel's docs on 2026-12-02), so `engines.node` is `26.x`, matching local Node 26.12.1.
- `q` in `/api/products` could be an array (`?q=a&q=b`), which crashed the midterm code with a 500. `products.js` now forces it to a string.
