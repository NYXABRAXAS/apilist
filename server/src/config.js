import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const dbUrl = process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/stratonext_api_tracker';

export const config = {
  port: Number(process.env.PORT || 4000),
  databaseUrl: dbUrl,
  databaseSsl: process.env.DATABASE_SSL
    ? process.env.DATABASE_SSL === 'true'
    : !/localhost|127\.0\.0\.1/.test(dbUrl),
  // Open portal (no login) unless AUTH_REQUIRED=true. Everyone gets full access; the name they
  // type in the portal is recorded as "Updated By" in the audit log.
  authRequired: process.env.AUTH_REQUIRED === 'true',
  jwtSecret:process.env.JWT_SECRET || 'dev-only-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  seedExcelPath: process.env.SEED_EXCEL_PATH || path.resolve(__dirname, '../../data/StratoNext Api List.xlsx'),
  clientDist: path.resolve(__dirname, '../../client/dist'),
  backupDir: process.env.BACKUP_DIR || path.resolve(__dirname, '../../backups'),
  // Google Sheet sync (values here override what is saved in Settings)
  googleSheetId: process.env.GOOGLE_SHEET_ID || '',
  googleSheetGid: process.env.GOOGLE_SHEET_GID || '0',
  appsScriptUrl: process.env.GOOGLE_APPS_SCRIPT_URL || '',
  sheetSyncSecret: process.env.SHEET_SYNC_SECRET || '',
  admin: {
    username: process.env.ADMIN_USERNAME || 'admin',
    password: process.env.ADMIN_PASSWORD || 'Admin@123',
  },
};

if (process.env.NODE_ENV === 'production' && config.jwtSecret === 'dev-only-change-me') {
  console.warn('[config] WARNING: JWT_SECRET is not set. Set a long random JWT_SECRET in production.');
}
