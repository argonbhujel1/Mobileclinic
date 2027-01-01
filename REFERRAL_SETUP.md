# Mobile Clinic Referral System

## Public pages
- `/` redirects to the customer referral page.
- `/referral` is the customer registration and one-time coupon page.
- `/admin` is the PIN-protected staff dashboard.

The old Phones, Repairs, About, Contact, Privacy and Accessibility public pages have been removed from the deployed site. The existing Google Sheets backend and shared assets remain.

## Referral rules
- Print the same common QR code on every shopping bag. It points to `https://mobileclinic.argan.com.np/referral`.
- Customer A registers and creates a one-time coupon image.
- A sends the coupon image to one friend (B).
- Staff verifies the coupon and B's details at the store and enters the actual purchase amount.
- A receives a cash reward: Rs. 50 for Rs. 500–999; Rs. 100 for Rs. 1,000–1,999; Rs. 200 for Rs. 2,000–2,999; Rs. 300 for Rs. 3,000+.
- A coupon can be redeemed once only. Self-referrals and previously registered customer phone numbers are rejected.
- After the purchase, B can scan the same common bag QR and refer another customer.

## Required Apps Script deployment
The website API forwards referral actions to the existing Apps Script Web App. The new Apps Script code must be deployed before the admin dashboard and referral actions can work.

1. Open the Apps Script project currently connected to the Mobile Clinic Google Sheet.
2. Replace its `Code.gs` with this repository's `google-apps-script/Code.gs`.
3. In Apps Script, open **Project Settings → Script Properties** and add:
   - Property: `MC_ADMIN_PIN`
   - Value: a private staff-only PIN. Do not put this PIN in GitHub or share it with customers.
4. Open the existing Web App URL with `?action=setup` once to create missing referral tabs and headers. This does not remove existing catalogue data.
5. Deploy → Manage deployments → Edit the existing Web App deployment → select **New version** → Deploy. Keep the existing access setting required by the website proxy.
6. Test `/referral` with test customer details and a test coupon.
7. Open `/admin`, enter the same private PIN and confirm customers, coupons and rewards appear. Redeem a test coupon and mark the resulting cash reward paid.

## Admin dashboard
- `/admin` uses the server-side `referral_admin_dashboard` action and verifies the PIN in Apps Script.
- Shows recent registered customers, coupons, pending rewards and paid rewards.
- Staff can mark a reward paid after physically handing over cash.
- Dashboard displays up to the latest 500 records per table.

## Important security and operating notes
- The staff PIN is stored in Apps Script Script Properties and is not stored in browser local storage.
- This implementation does not send SMS OTPs. Staff should verify the referrer's identity and phone number before handing over cash.
- A coupon is referral proof, not a discount or cash voucher for the referred buyer.
