# Google Sheet ⇄ Portal bridge (Apps Script)

Without this script the portal already **reads** the Google Sheet every minute (the sheet is shared
"anyone with the link can view"), so edits made in the sheet reach the portal automatically.

Install this script once to also **write** portal changes back to the sheet and get instant updates.

1. Open the sheet → **Extensions → Apps Script**. Delete the sample code, paste [`Code.gs`](Code.gs), save.
2. Set the two values at the top:
   - `PORTAL_URL` – your portal address, e.g. `https://stratonext-api-tracker.onrender.com`
   - `SYNC_SECRET` – copy from the portal: **Settings → Google Sheet Sync** (Admin only)
3. **Deploy → New deployment → Select type: Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Copy the Web app URL (ends in `/exec`).
4. In the portal: **Settings → Apps Script Web App URL** → paste → **Save settings** → **Sync now**.
5. Back in Apps Script, choose the function **`installTriggers`** and click **Run** (approve the permissions).
   From now on, every edit in the sheet pings the portal, which pulls within ~3 seconds.

After you change `Code.gs` later, use **Deploy → Manage deployments → Edit → New version** so the URL stays the same.

## How sync decides what wins
- The portal keeps, per API row, a copy of the values it last saw in the sheet.
- On each sync, a field that differs from that copy was **edited in the sheet** → copied into the portal (logged in the Activity Log with source *Google Sheet*).
- A field edited in the **portal** is written to the sheet.
- Different fields edited on both sides are merged. If the very same field is edited on both sides before a sync, the sheet value wins (and is logged).
- Rows are matched by `#`. A new row typed in the sheet without `#` gets the next ID written back.
- Removing a row from the sheet never deletes it from the portal; it is written back. Only an Admin delete in the portal removes a row from the sheet.
- The script keeps a read-only **MIS Report** tab in the same spreadsheet up to date.
