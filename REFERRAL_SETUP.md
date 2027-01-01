# Mobile Clinic referral coupon rollout

## What is included

- One common QR URL for every shopping bag: `https://mobileclinic.argan.com.np/referral`
- Customer self-registration and unique customer IDs.
- Customers can create a digital coupon image and send it to one friend.
- Each coupon can be redeemed once only.
- Staff enters the new customer's details and the verified bill amount.
- Rewards: Rs. 50 for Rs. 500–999; Rs. 100 for Rs. 1,000–1,999; Rs. 200 for Rs. 2,000–2,999; Rs. 300 for Rs. 3,000+.
- Cash rewards are recorded as pending and staff can mark them paid.

## Required Google Apps Script deployment

The website API forwards referral actions to the existing Apps Script Web App. The new Apps Script code must be deployed before the feature can process live referrals.

1. Open the Apps Script project currently connected to the Mobile Clinic Google Sheet.
2. Replace its `Code.gs` with this repository's `google-apps-script/Code.gs`.
3. In Apps Script, open **Project Settings → Script Properties** and add:
   - Property: `MC_ADMIN_PIN`
   - Value: a private staff-only PIN (use a new PIN and do not put it in GitHub).
4. Run `doGet` with the `action=setup` parameter once, or open the existing Web App URL with `?action=setup`. This creates the referral tabs and headers without removing existing catalogue data.
5. Deploy → Manage deployments → Edit the existing Web App deployment → select **New version** → Deploy. Keep the existing access setting required by the website proxy.
6. Open `https://mobileclinic.argan.com.np/referral` and register a test customer. Create a coupon, then use the staff-only panel to redeem it with a test buyer and a bill of Rs. 500. Confirm the reward row in the Google Sheet. Use a test coupon only.

## Print the common bag QR

Generate one QR code pointing to:

`https://mobileclinic.argan.com.np/referral`

Print that same QR on every shopping bag. Do not generate a different QR for each bag.

## Important operating rules

- A coupon is created under the referrer's customer ID and is one-time use.
- A referred buyer must be a new customer phone number; self-referrals and previously registered customer numbers are rejected.
- The reward is calculated only from the staff-entered, verified purchase amount.
- Staff should verify the referrer's identity and phone number before handing over cash.
- This implementation does not send SMS OTPs. The store should verify the referrer at cash collection; do not treat phone-number entry alone as proof of identity.
- A coupon is a referral proof, not a discount or cash voucher for the referred buyer.
