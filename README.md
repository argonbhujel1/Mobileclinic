# Mobile Clinic

Responsive phone sales, repair and accessories website for Mobile Clinic, Urlabari, Morang. Built with HTML, CSS and JavaScript, deployed on Vercel, with Google Sheets as the catalogue and enquiry store.

## Website features
- Phone catalogue with brand/model filters, live price and stock from Google Sheets.
- Product **Display** and **Know More** actions with an on-site enquiry form.
- Accessories catalogue with the same product detail and enquiry flow.
- Repair finder: brand → model → problem → solution, estimated time and indicative charge.
- Repair request form with customer name, phone, description and up to two photos.
- No WhatsApp redirect from repair, phone, accessory or general enquiry forms.
- Catalogue refreshes every 60 seconds.
- UUCC technology credit.

## Google Sheets tabs

The Apps Script creates missing tabs and adds missing headers without replacing existing data.

| Tab | Purpose |
|---|---|
| Brands | Brand directory |
| Models | Brand/model directory |
| Phones | Phone price, stock, image and specifications |
| Problems | Repair issue, solution, time and estimate |
| Accessories | Accessory price, stock, image and description |
| Repair Requests | Repair form submissions and uploaded photo links |
| Phone Enquiries | Phone product enquiries |
| Accessory Enquiries | Accessory product enquiries |
| Enquiries | General contact form |
| Team | Team profiles |

### Inventory columns

**Phones:** Phone_ID, Brand_ID, Model_ID, Title, Price_NPR, Storage, RAM, Condition, Image_URL, In_Stock, Active, Stock_Qty.

**Accessories:** Accessory_ID, Category, Product_Name, Description, Price_NPR, Stock_Qty, Image_URL, Active.

Set `Active` to `yes` to show a product. Set `Stock_Qty` to the actual quantity. Product image URLs should be public HTTPS image links. Keep catalogue content intended for public viewing only.

## Google Apps Script deployment

1. Open the Apps Script project currently connected to the spreadsheet.
2. Replace its `Code.gs` with the repository version at `google-apps-script/Code.gs`.
3. Save, then deploy a **new version** of the Web App.
4. Set **Execute as: Me** and **Who has access: Anyone**.
5. Visit the Web App URL with `?action=setup` once to create any missing tabs and headers.
6. Approve Google Sheets and Google Drive permissions when prompted. Drive access is used only to store repair photos in the `Mobile Clinic Repair Photos` folder.
7. Keep the deployed URL in `api/sheets.js` aligned with the Apps Script deployment URL.

The repair form compresses uploaded images in the browser and accepts up to two photos. Drive links are saved in the Repair Requests sheet. Because the folder's files are shared by link for technician access, only upload relevant device/problem photos and do not include unrelated personal documents.

## Deployment
- Vercel project uses `vercel.json` and the `api/sheets.js` serverless proxy.
- No new npm dependency is required.
- Push to the connected GitHub branch to trigger deployment.

## Contact
Email: Bishal2014nir@gmail.com  
Phone: +977 981-9378583  
Location: Urlabari, Morang, Nepal  
TikTok: @mobile.clinic.urlabari
