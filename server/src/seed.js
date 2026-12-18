import fs from 'node:fs';
import bcrypt from 'bcryptjs';
import { pool, query, withTransaction } from './db.js';
import { config } from './config.js';
import { parseWorkbook } from './excel.js';
import { insertApi, newBatchId } from './apiService.js';
import { pickFields } from './columns.js';
import { runMigrations } from './migrate.js';
import { ensureSyncSecret } from './settings.js';

/** First-run setup: admin account + initial import of "StratoNext Api List.xlsx" (only when the table is empty). */
export async function seed() {
  const { rows: u } = await query('SELECT COUNT(*)::int n FROM users');
  if (u[0].n === 0) {
    await query(
      `INSERT INTO users (username, full_name, role, password_hash, must_change_password) VALUES ($1,'Administrator','ADMIN',$2,TRUE)`,
      [config.admin.username, await bcrypt.hash(config.admin.password, 10)],
    );
    console.log(`[seed] created admin user "${config.admin.username}" (change the password after first login)`);
  }
  await ensureSyncSecret();

  const { rows: a } = await query('SELECT COUNT(*)::int n FROM apis');
  if (a[0].n > 0) return;
  if (!fs.existsSync(config.seedExcelPath)) {
    console.warn(`[seed] seed Excel not found at ${config.seedExcelPath}; starting with an empty API list`);
    return;
  }
  const parsed = await parseWorkbook(fs.readFileSync(config.seedExcelPath));
  if (parsed.headerErrors.length) throw new Error(`Seed Excel header errors: ${parsed.headerErrors.join(' ')}`);
  const batchId = newBatchId('SEED');
  const user = { id: null, full_name: 'Initial Import' };
  let added = 0;
  const problems = [];
  await withTransaction(async (client) => {
    for (const r of parsed.rows) {
      if (r.errors.length) problems.push({ row: r.rowNumber, errors: r.errors.map((e) => e.message) });
      if (!r.record.api_name) continue;
      // Initial load mirrors the original file exactly, so the Google Sheet starts "in sync".
      await insertApi(client, r.record, {
        user, source: 'EXCEL_IMPORT', batchId, remarks: 'Initial import from StratoNext Api List.xlsx',
        markSheetDirty: false, sheetSnapshot: pickFields(r.record),
      });
      added++;
    }
    await client.query(
      `INSERT INTO import_history (file_name, source, total_rows, added, errors, status, details, user_name)
       VALUES ($1,'SEED',$2,$3,$4,'COMPLETED',$5,'Initial Import')`,
      ['StratoNext Api List.xlsx', parsed.rows.length, added, problems.length, JSON.stringify({ batchId, problems })],
    );
  });
  console.log(`[seed] imported ${added} APIs from ${config.seedExcelPath}`);
}

if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  runMigrations().then(seed).then(() => pool.end()).catch((e) => { console.error(e); process.exit(1); });
}
