# How to test GearLoop (for the team)

Everything below can be done in a browser on the live site: **https://gearloop-commerce.vercel.app**
No money moves: payments use the PayPal **sandbox** (fake money).

## Before you start

You need three things. Ask Jiyan for the last two.

1. A browser (Chrome is fine).
2. The **PayPal sandbox buyer login** (a fake PayPal account used only for testing).
3. The **admin key** (a password for the staff page, `/admin.html`).

Tip: use a private/incognito window for each test round, so an old login or cart doesn't confuse you.

## The quick demo path (about 5 minutes)

1. Open the site, search for "tent", add the 3-day rental to your cart.
2. Sign up, check out with "damage protection" ticked, pay with the sandbox buyer login.
3. Open the staff page, click **Mark returned** on your order.
4. Open your order, click **Buy used** under "Loved it?", pay again. The price drops by the rental fee.
5. Open **My orders**: both orders are listed.

The sections below test each feature on its own.

---

## 1. Landing page and search
1. Open the site. You should see a list of 12 gear items with prices for Rent 3 days, Rent 7 days, Buy new and Buy used.
2. Type `tent` in **Search**. After a moment only the tents stay in the list.
3. Type `zzzz`. You should see "No gear matches these filters" and a **Clear filters** button.
4. Click **Clear filters**. Try the **Camping / Hiking**, **Rent / Buy**, condition and price filters. The list changes each time, and the address bar changes too (refresh keeps your filters).

## 2. Product page and cart
1. Click **Add to cart** on any row. It opens that item's page, where you choose one option (for example Rent 3 days or Buy new).
2. Click **Add to cart** on that page. It says "Added: ..." with a **View cart** link, and the **Cart (1)** number in the top bar goes up.
3. Open **Cart**. Change the quantity (max 5). The line total and the total change. Click **Remove** to delete a line.
4. Refresh the page. The cart is still there (it is saved in your browser).

## 3. Sign up, log in, log out
1. Click **Sign up** (top right). Enter a name, an email and a password of at least 8 characters.
2. You are logged in at once: the top bar shows **My orders**, your name and **Log out**.
3. Click **Log out**. The top bar shows **Log in** and **Sign up** again.
4. Click **Log in** and type a wrong password. You should see "Wrong email or password."
5. Log in with the right password. It works.
6. While logged out, open `/my-orders.html`. You are sent to the login page.

## 4. Checkout and PayPal payment
1. Put a rental in your cart and click **Continue to checkout**.
2. If you are logged in, your name and email are already filled in.
3. Pick a **pickup time**. (There are no Sunday times: the desk is closed.)
4. Rental in the cart? A **damage protection** tick box appears ($5 per rented item). Tick it: the total goes up by $5 per rented item.
5. Click the PayPal button, log in with the **sandbox buyer** login, and pay.
6. You land on your **order page** with the order number (like GL-1001) and the total you paid.

Try also: **checkout as a guest** (not logged in). It works, but the order will not appear in My orders.

## 5. Order page and QR pickup pass
On the order page after paying:
1. You should see a **QR code** ("pickup pass"), the pickup time, the items and the total.
2. A rental shows **Return by end of day ...**. If that day would be a Sunday, it says the desk is closed and shows Monday instead.
3. Copy the page address and open it in another window: the order is still there (the link is private, so don't share it).

## 6. My orders
1. Log in and click **My orders**.
2. Every paid order of yours is listed with its items, prices, damage protection, pickup time and total. Newest first.
3. Click **Open pickup pass** to see the QR code for that order.
4. Orders made as a guest, and other people's orders, are **not** shown.

## 7. Staff (admin) page
1. Open `/admin.html` and type the admin key. Wrong key: "Wrong admin key". Right key: a table of all orders.
2. Paid orders with a rental have a **Mark returned** button. Click it: the order now says "returned" and the date.
3. You cannot mark an order returned twice, and an order with only purchases has no button.

## 8. Rent-to-own (rental fee counts toward buying)
1. Make a paid **rental** order (section 4).
2. In the admin page, click **Mark returned** on it (section 7).
3. Open the order page again. A box says **"Loved it? Your rental fee counts toward buying it."**
4. Click one of the buy buttons. The cart shows **Rental credit** and a lower total (the rental fee is taken off).
5. Check out and pay. The new order shows the credit on its line.
6. Open the first order again: the box is gone (a rental can be used once). The credit lasts 14 days.

## 9. Policies page
Click **Policies** in the footer. Check that the contents list links jump to each policy, and that the text matches what you saw (no deposit, damage protection $5 per rented item, rent-to-own rules).

## 10. Things that should be refused (safety checks)
- Wrong admin key: refused.
- `/my-orders.html` while logged out: sent to the login page.
- An order link with a changed character: "We couldn't find that order."
- Cart quantity above 5: not allowed.

## For developers

```powershell
npm install
npm test                      # 81 tests should pass
npm run dev                   # http://localhost:3000
```
Health check: `https://gearloop-commerce.vercel.app/api/health` should say `"database":"connected"`.

## Before recording the video (reset)
1. Supabase, SQL Editor: `TRUNCATE orders, order_items RESTART IDENTITY CASCADE;` (empties all test orders; numbering starts again at GL-1001).
2. Supabase, Authentication, Users: delete the test users.
3. Do one clean run of the quick demo path above.
