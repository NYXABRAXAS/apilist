import { COL_BY_KEY, DATA_KEYS, sameValue, pickFields } from './columns.js';
import { buildMatcher, insertApi, updateApi, newBatchId, nameKey } from './apiService.js';

/**
 * Compare parsed import rows with the database and decide, per row: ADD / UPDATE / UNCHANGED / SKIP / ERROR.
 * Name and Category of existing records are never changed unless allowRename is true.
 */
export function buildPreview(parsed, existing, { allowRename = false } = {}) {
  const match = buildMatcher(existing);
  const byKey = new Map(existing.map((r) => [nameKey(r), r]));
  const seenNos = new Map();
  const seenKeys = new Map();
  const rows = [];
  const counts = { total: 0, add: 0, update: 0, unchanged: 0, skip: 0, error: 0 };

  for (const p of parsed.rows) {
    counts.total++;
    const rec = p.record;
    const errors = p.errors.map((e) => e.message);
    const warnings = [];
    let action;
    let target = null;
    let changes = [];

    // duplicates inside the file itself
    const k = nameKey(rec);
    if (rec.api_no && seenNos.has(rec.api_no)) errors.push(`Duplicate API ID # ${rec.api_no} in this file (also on row ${seenNos.get(rec.api_no)}).`);
    if (rec.api_name && seenKeys.has(k)) errors.push(`Duplicate API Name + Category in this file (also on row ${seenKeys.get(k)}).`);
    if (rec.api_no) seenNos.set(rec.api_no, p.rowNumber);
    if (rec.api_name) seenKeys.set(k, p.rowNumber);

    if (!errors.length) {
      let m = match(rec);
      // # matches a record but the name+category belong to a different record -> trust name+category
      if (m && m.by === 'API ID' && nameKey(m.row) !== k && byKey.has(k)) {
        warnings.push(`API ID # ${rec.api_no} belongs to "${m.row.api_name}"; matched by API Name + Category to # ${byKey.get(k).api_no} instead.`);
        m = { row: byKey.get(k), by: 'API Name + Category' };
      }
      if (m && m.by === 'API ID') {
        const nameDiff = !sameValue((rec.api_name || '').trim(), (m.row.api_name || '').trim());
        const catDiff = !sameValue((rec.category || '').trim(), (m.row.category || '').trim());
        if (nameDiff && catDiff) {
          errors.push(`API ID # ${rec.api_no} already belongs to "${m.row.api_name}" (${m.row.category}). Both name and category differ — row skipped to avoid overwriting a different API. Clear the # to add it as a new API.`);
        } else if ((nameDiff || catDiff) && !allowRename) {
          warnings.push(`${nameDiff ? `API Name "${m.row.api_name}" → "${rec.api_name}"` : `Category "${m.row.category}" → "${rec.category}"`} not applied (existing names/categories are protected).`);
        }
      }
      if (!errors.length) {
        if (m) {
          target = m.row;
          for (const key of DATA_KEYS) {
            if ((key === 'api_name' || key === 'category') && !allowRename) continue;
            if (!sameValue(rec[key], m.row[key])) {
              changes.push({ field: key, label: COL_BY_KEY[key].label, from: m.row[key], to: rec[key] });
            }
          }
          action = changes.length ? 'UPDATE' : 'UNCHANGED';
        } else {
          if (rec.api_no && existing.some((r) => r.api_no === rec.api_no)) {
            errors.push(`API ID # ${rec.api_no} is already used.`);
          } else action = 'ADD';
        }
      }
    }
    if (errors.length) action = 'ERROR';
    counts[action === 'ERROR' ? 'error' : action.toLowerCase()]++;
    rows.push({
      rowNumber: p.rowNumber, action, matchedId: target?.id ?? null, matchedApiNo: target?.api_no ?? null,
      record: rec, changes, errors, warnings,
    });
  }
  counts.skip = counts.unchanged + counts.error;
  return { sheetName: parsed.sheetName, headerErrors: parsed.headerErrors, headerWarnings: parsed.headerWarnings, counts, rows, allowRename };
}

/** Apply a confirmed preview inside one transaction. */
export async function applyImport(client, preview, { user, fileName }) {
  const batchId = newBatchId('IMP');
  let added = 0, updated = 0;
  for (const r of preview.rows) {
    if (r.action === 'ADD') {
      await insertApi(client, r.record, { user, source: 'EXCEL_IMPORT', batchId, remarks: `Imported from ${fileName}` });
      added++;
    } else if (r.action === 'UPDATE') {
      const { rows } = await client.query('SELECT * FROM apis WHERE id=$1 FOR UPDATE', [r.matchedId]);
      if (!rows[0]) continue;
      const changes = {};
      for (const c of r.changes) changes[c.field] = c.to;
      const res = await updateApi(client, rows[0], changes, { user, source: 'EXCEL_IMPORT', batchId, remarks: `Imported from ${fileName}` });
      if (res.updated) updated++;
    }
  }
  const unchanged = preview.counts.unchanged;
  const errors = preview.counts.error;
  await client.query(
    `INSERT INTO import_history (file_name, source, total_rows, added, updated, unchanged, skipped, errors, status, details, user_id, user_name)
     VALUES ($1,'EXCEL',$2,$3,$4,$5,$6,$7,'COMPLETED',$8,$9,$10)`,
    [fileName, preview.counts.total, added, updated, unchanged, unchanged + errors, errors,
      JSON.stringify({ batchId, errorRows: preview.rows.filter((x) => x.errors.length).map((x) => ({ row: x.rowNumber, errors: x.errors })) }),
      user?.id ?? null, user?.full_name ?? null],
  );
  return { batchId, added, updated, unchanged, errors };
}

export { pickFields };
