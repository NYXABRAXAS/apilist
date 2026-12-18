# StratoNext API Tracking Portal – Tractor Loan

Centralized portal to track development, mobile/web integration and deployment of every StratoNext API.
The PostgreSQL database is the single source of truth; **Excel** and the **Google Sheet** stay in sync with it.

- **Frontend:** React 18 + TypeScript (Vite), Recharts
- **Backend:** Node.js + Express (REST), JWT auth, role-based access
- **Database:** PostgreSQL (schema migrations run automatically on start)
- **Excel:** ExcelJS import / export, keeping the original 20 columns

## Features
| Area | What you get |
|---|---|
| Dashboard | 12 live cards (total, completed, pending, in progress, overdue, blocked, mobile/web/deployment completed & pending); status donut, phase / category / developer progress, mobile vs web, deployment. Every card and chart drills into the filtered list. |
| API Master List | All 20 columns, search, filters (category, phase, developer, API / mobile / web / deployment status, deadline range, overdue), sorting, pagination, colour-coded statuses, export of the filtered view. |
| Edit / status update | Save & Cancel, field-level permissions per role, auto-filled completion/start dates (editable), optimistic locking so two people can’t overwrite each other, Last Updated By / At. |
| API details | All details, a visual 4-step timeline (Development → Mobile → Web → Deployment) and the complete change history. |
| Tracking pages | Phase-wise, Developer-wise (with owner workload across all streams), Integration, Deployment (incl. “ready to deploy”). |
| Import Excel | Header validation, preview (added / updated / unchanged / invalid), per-field diff, downloadable error report, confirmation, matching by `#` then API Name + Category, never deletes, never renames unless you tick the option. |
| Export Excel | All or filtered records, same 20 headers and order, real Excel dates, re-importable without loss; blank template. |
| MIS report | On-screen report (print / PDF) + multi-sheet Excel: summary KPIs, status, phase / category / developer, owner workload, integration & deployment, overdue, upcoming deadlines, blocked & remarks, ready to deploy, full detail, recent activity. Also written to an **MIS Report** tab in the Google Sheet. |
| Google Sheet sync | Sheet → portal every minute (and instantly via trigger); portal → sheet on every save/import. Field-level 3-way merge. See [google-apps-script/README.md](google-apps-script/README.md). |
| Audit | Every change (portal, Excel import, Google Sheet) with previous/new value, user, time, source, remarks. Never overwritten. Import, export and sync history. |
| Access | **Open by default — no login.** Each person enters their name once (saved in the browser) and it is recorded as *Updated By* in the audit log. Set `AUTH_REQUIRED=true` to switch on username/password login with roles: Admin, Project Manager, Developer, Viewer. |
| Ops | Daily JSON backups (last 30), downloadable full backup, health check, rate-limited login, helmet, graceful shutdown. |

### Role permissions (only when `AUTH_REQUIRED=true`)
| | Admin | Project Manager | Developer | Viewer |
|---|:-:|:-:|:-:|:-:|
| View dashboard, list, reports, filters | ✔ | ✔ | ✔ | ✔ |
| Update statuses, dates, remarks | all | all | assigned APIs | – |
| Update owners & deadlines | ✔ | ✔ | – | – |
| Edit API name / category / phase, add & delete APIs | ✔ | – | – | – |
| Import / export Excel, run Google Sheet sync | ✔ | ✔ | – | – |
| Users & settings | ✔ | – | – | – |

## Run locally
Requirements: Node 18+, PostgreSQL 13+.
```bash
createdb stratonext_api_tracker            # or: CREATE DATABASE stratonext_api_tracker;
cp .env.example server/.env                # adjust DATABASE_URL if needed
npm run install:all
npm run build                              # builds the React app into client/dist
npm start                                  # http://localhost:4000
```
First start creates the tables and imports all records from `data/StratoNext Api List.xlsx`.
The dashboard opens directly — no login. (Optionally click the top-right corner to set your name for the audit log.) (With `AUTH_REQUIRED=true` an `admin` user is used,
password from `ADMIN_PASSWORD`, default `Admin@123`, changed at first login.)

Development with hot reload: `npm run dev:server` and `npm run dev:client` (http://localhost:5173, proxies `/api`).

## Deploy (Render)
`render.yaml` is included: create a PostgreSQL database (Render or Supabase), then **New → Blueprint** with this repo,
fill `DATABASE_URL`. Use a paid (always-on) instance so the 1-minute sheet sync keeps running.
Then follow [google-apps-script/README.md](google-apps-script/README.md) to switch on portal → sheet writing.

## Tests
```bash
node server/scripts/workflow-test.js   # 36 checks: initial import (all 1,440 cells), portal update, export, edit in Excel,
                                       # import preview/confirm, no duplicates, nothing deleted, audit log, roles, MIS
node server/scripts/sync-test.js       # 12 checks: two-way Google Sheet sync against a mock of Code.gs
```
Both use throw-away databases and never touch your real data.

## Project layout
```
client/                React + TypeScript app (pages/, components/, lib/)
server/src/            Express API
  columns.js           the 20 Excel columns, date parsing, status values
  excel.js, misExcel.js  Excel import/export and MIS workbook
  importService.js     import preview + apply
  sync/googleSheet.js  Google Sheet pull / push / 3-way merge
  stats.js             dashboard + MIS calculations
  migrations/          SQL schema
server/scripts/        end-to-end tests
google-apps-script/    Code.gs bridge for the Google Sheet
data/                  StratoNext Api List.xlsx (initial import)
```
