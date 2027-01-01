# Mobile Clinic Referral System

## Routes
- `/` redirects to `/referral`.
- `/referral` lets customers register and create a one-time coupon image with a QR code.
- `/admin` is the staff dashboard with camera QR scanning, redemption, reward tracking and cash-paid status.

## Referral flow
1. Every shopping bag uses the same common QR, pointing to `https://mobileclinic.argan.com.np/referral`.
2. Customer A registers and receives a unique coupon QR image.
3. A sends the coupon image to one friend (B).
4. Staff scans B's coupon in Admin, confirms B's name and phone, and enters the verified bill amount.
5. The system rejects used coupons, self-referrals and existing customer phone numbers.
6. A cash reward is recorded for the referrer: Rs. 50 for Rs. 500–999; Rs. 100 for Rs. 1,000–1,999; Rs. 200 for Rs. 2,000–2,999; Rs. 300 for Rs. 3,000+.
7. Staff marks the reward Paid only after handing over cash. B can then use the common bag QR to register and refer another person.

## Turso + Vercel setup
The referral API uses Turso (libSQL). Google Sheets and Apps Script are not used by this referral system.

1. Create a Turso database in the Turso dashboard or CLI.
2. Create a database auth token for the app.
3. In Vercel → Mobile Clinic project → Settings → Environment Variables, add:
   - `TURSO_DATABASE_URL`: the database URL returned by Turso (usually starts with `libsql://`).
   - `TURSO_AUTH_TOKEN`: the database auth token.
   - `MC_ADMIN_PIN`: a private staff-only PIN. Do not put this value in GitHub or expose it to customers.
4. Add the variables to Production (and Preview if you want preview deployments to work), then redeploy.
5. The API creates the required database tables automatically on its first request.
6. Test registration, create a coupon, then use the Admin camera scanner to redeem a test coupon. Check that a duplicate redemption is rejected and mark the test reward as paid.

## Security and operating notes
- Turso credentials and staff PIN are read only by the server-side API; never add them to frontend JavaScript.
- Camera access requires HTTPS and user permission. If camera scanning is unavailable, staff can type the coupon code printed below its QR.
- The customer registration page stores only the customer ID in browser local storage to find the existing registration on that device. All actual records live in Turso.
- No SMS OTP is included. Staff should verify the referrer's identity before handing over cash.
- A coupon is referral proof, not a discount coupon for the referred buyer.


## Customer push notifications
- Customers can tap **Enable reward notifications** after registering and allow browser notifications.
- When staff successfully redeems their coupon, the referrer receives a push notification showing the verified purchase and earned cash reward.
- Add these Vercel Production environment variables: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` (for example, `mailto:hello@mobileclinic.argan.com.np`).
- Generate a VAPID key pair locally with `npx web-push generate-vapid-keys`. Keep the private key secret; never commit it to GitHub.
- Push requires HTTPS and a browser with Web Push support. On iPhone/iPad, add the site to the Home Screen and open it as a web app (iOS/iPadOS 16.4 or later) before enabling notifications.
- Referral rewards still work if a customer has not enabled notifications; only the push alert is skipped.
