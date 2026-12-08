# Mobile Clinic

A responsive phone-store and repair-services website built with plain HTML, CSS and JavaScript for static hosting on Vercel.

## Features
- Responsive phone catalogue with search and brand filters
- Repair finder: brand → model → problem → solution, estimated time and charge
- Google Sheets as the catalogue source; no admin dashboard
- Email-based enquiries and WhatsApp contact links
- Footer technology credit to UUCC

## Google Sheets setup
1. Upload the supplied Mobile Clinic spreadsheet template to Google Drive and open it with Google Sheets.
2. Fill the Brands, Models, Phones and Problems tabs. Keep the tab names and column headers unchanged.
3. Use File → Share → Publish to web and publish the spreadsheet for public read access.
4. Copy the spreadsheet ID from its URL.
5. In app.js, replace the empty SHEET_ID value with that ID.
6. Commit and deploy. Catalogue edits are made directly in Google Sheets.

Only publish information intended for public viewing. Never put customer data or secrets in the public catalogue.

## Contact
Email: Bishal2014nir@gmail.com
Phone / WhatsApp: +977 9819378583
Location: Urlabari, Morang, Nepal
TikTok: @mobile.clinic.urlabari

The enquiry form opens the visitor's email application with a prefilled message. This static version does not store enquiries in a database.
