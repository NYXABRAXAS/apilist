import ExcelJS from 'exceljs';
import { addApiSheet, styleHeader, STATUS_COLORS, toExcelDate } from './excel.js';

const NAVY = 'FF0F1E3D';
const thin = { style: 'thin', color: { argb: 'FFD1D5DB' } };
const box = { top: thin, left: thin, bottom: thin, right: thin };

function title(ws, text, sub, span = 8) {
  ws.mergeCells(1, 1, 1, span);
  ws.getCell(1, 1).value = text;
  ws.getCell(1, 1).font = { bold: true, size: 15, color: { argb: NAVY } };
  ws.mergeCells(2, 1, 2, span);
  ws.getCell(2, 1).value = sub;
  ws.getCell(2, 1).font = { italic: true, size: 9, color: { argb: 'FF6B7280' } };
  ws.getRow(1).height = 24;
}

function table(ws, startRow, headers, rows, { widths, pctCol, dateCols = [], statusCols = [] } = {}) {
  const hr = ws.getRow(startRow);
  hr.values = headers;
  styleHeader(hr);
  rows.forEach((vals, i) => {
    const row = ws.getRow(startRow + 1 + i);
    row.values = vals.map((v, ci) => (dateCols.includes(ci) ? toExcelDate(v) : v));
    row.eachCell({ includeEmpty: true }, (c, ci) => {
      if (ci > headers.length) return;
      c.border = box;
      if (dateCols.includes(ci - 1)) c.numFmt = 'dd-mmm-yyyy';
      if (statusCols.includes(ci - 1) && c.value) c.font = { bold: true, color: { argb: STATUS_COLORS[c.value] || 'FF111827' } };
      if (i % 2 === 1) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
    });
  });
  if (widths) widths.forEach((w, i) => { if (w) ws.getColumn(i + 1).width = Math.max(ws.getColumn(i + 1).width || 0, w); });
  if (pctCol !== undefined && rows.length) {
    const col = String.fromCharCode(65 + pctCol);
    ws.addConditionalFormatting({
      ref: `${col}${startRow + 1}:${col}${startRow + rows.length}`,
      rules: [{ type: 'dataBar', minLength: 0, maxLength: 100, cfvo: [{ type: 'num', value: 0 }, { type: 'num', value: 100 }], color: { argb: 'FF22C55E' } }],
    });
  }
  return startRow + rows.length + 2;
}

const progHeaders = (first) => [first, 'Total', 'Completed', 'In Progress', 'Pending', 'Blocked', 'Other', 'Overdue', 'Completion %', 'Mobile Done', 'Mobile Open', 'Web Done', 'Web Open', 'Deploy Done', 'Deploy Open'];
const progRow = (p) => [p.name, p.total, p.completed, p.inProgress, p.pending, p.blocked, p.other, p.overdue, p.completionPct, p.mobileCompleted, p.mobilePending, p.webCompleted, p.webPending, p.deployCompleted, p.deployPending];
const progWidths = [34, 8, 11, 11, 9, 9, 8, 9, 14, 12, 12, 10, 10, 12, 12];

export async function buildMisWorkbook(mis, apis, meta = {}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'StratoNext API Tracking Portal';
  const generated = `Generated ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} by ${meta.user || 'portal'} · as of ${mis.today}`;

  // 1. Summary
  const s = wb.addWorksheet('MIS Summary', { views: [{ showGridLines: false }] });
  title(s, 'StratoNext – Tractor Loan · API Tracking MIS Report', generated, 6);
  s.getColumn(1).width = 34; s.getColumn(2).width = 14; s.getColumn(3).width = 4; s.getColumn(4).width = 34; s.getColumn(5).width = 14;
  const c = mis.cards;
  const left = [
    ['Total APIs', c.totalApis], ['Completed APIs', c.completedApis], ['APIs In Progress', c.inProgressApis],
    ['Pending APIs', c.pendingApis], ['Blocked APIs', c.blockedApis], ['Overdue APIs', c.overdueApis],
    ['Overall API Completion %', `${mis.kpis.overallCompletionPct}%`], ['Applicable APIs (excl. Not Required / Already Exist / N.A.)', mis.kpis.applicableApis],
  ];
  const right = [
    ['Mobile Integration Completed', c.mobileCompleted], ['Mobile Integration Pending', c.mobilePending], ['Mobile Completion %', `${mis.kpis.mobileCompletionPct}%`],
    ['Web Integration Completed', c.webCompleted], ['Web Integration Pending', c.webPending], ['Web Completion %', `${mis.kpis.webCompletionPct}%`],
    ['Deployment Completed', c.deploymentCompleted], ['Deployment Pending', c.deploymentPending],
  ];
  const kpiStart = 4;
  s.getCell(kpiStart, 1).value = 'API Development'; s.getCell(kpiStart, 4).value = 'Integration & Deployment';
  [s.getCell(kpiStart, 1), s.getCell(kpiStart, 4)].forEach((x) => { x.font = { bold: true, color: { argb: 'FFFFFFFF' } }; x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } }; });
  [s.getCell(kpiStart, 2), s.getCell(kpiStart, 5)].forEach((x) => { x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } }; });
  for (let i = 0; i < 8; i++) {
    const rr = kpiStart + 1 + i;
    [[left[i], 1], [right[i], 4]].forEach(([pair, col]) => {
      if (!pair) return;
      const a = s.getCell(rr, col); const b = s.getCell(rr, col + 1);
      a.value = pair[0]; b.value = pair[1];
      a.border = box; b.border = box; b.font = { bold: true, size: 12 }; b.alignment = { horizontal: 'center' };
      if (/Overdue|Blocked/.test(pair[0]) && pair[1]) b.font = { bold: true, size: 12, color: { argb: 'FFDC2626' } };
      if (/Completed|%/.test(pair[0])) b.font = { bold: true, size: 12, color: { argb: 'FF16A34A' } };
    });
  }
  let row = kpiStart + 11;
  s.getCell(row - 1, 1).value = 'API Status Overview'; s.getCell(row - 1, 1).font = { bold: true, size: 12, color: { argb: NAVY } };
  row = table(s, row, ['Status', 'Count', '', 'Share %'], mis.statusOverview.map((x) => [x.status, x.count, '', c.totalApis ? Math.round((x.count / c.totalApis) * 1000) / 10 : 0]), { pctCol: 3, statusCols: [0] });
  s.getCell(row - 1, 1).value = 'Deployment Status Overview'; s.getCell(row - 1, 1).font = { bold: true, size: 12, color: { argb: NAVY } };
  table(s, row, ['Deployment Status', 'Count', '', 'Share %'], mis.deploymentBreakdown.map((x) => [x.status, x.count, '', c.totalApis ? Math.round((x.count / c.totalApis) * 1000) / 10 : 0]), { pctCol: 3, statusCols: [0] });

  // 2-4. Phase / Category / Developer
  for (const [name, list, first] of [['Phase-wise', mis.phaseProgress, 'Phase'], ['Category-wise', mis.categoryProgress, 'Category'], ['Developer-wise', mis.developerProgress, "API Developer (Api's)"]]) {
    const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 3 }] });
    title(ws, `${name} API Progress`, generated, 9);
    const end = table(ws, 3, progHeaders(first), list.map(progRow), { widths: progWidths, pctCol: 8 });
    const tot = list.reduce((a, p) => progRow(p).map((v, i) => (i === 0 ? 'TOTAL' : i === 8 ? '' : (a[i] || 0) + v)), []);
    const tr = ws.getRow(end - 1);
    tr.values = tot; tr.font = { bold: true }; tr.eachCell((x) => { x.border = box; x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0E7FF' } }; });
  }

  // 5. Owner workload across streams
  const ow = wb.addWorksheet('Owner Workload', { views: [{ state: 'frozen', ySplit: 3 }] });
  title(ow, 'Owner Workload – API, Mobile, Web, Deployment', generated, 10);
  table(ow, 3, ['Owner', 'API Total', 'API Done', 'API Open', 'Mobile Total', 'Mobile Done', 'Mobile Open', 'Web Total', 'Web Done', 'Web Open', 'Deploy Total', 'Deploy Done', 'Deploy Open', 'API Overdue'],
    mis.ownerWorkload.map((o) => [o.name, o.api.total, o.api.completed, o.api.open, o.mobile.total, o.mobile.completed, o.mobile.open, o.web.total, o.web.completed, o.web.open, o.deployment.total, o.deployment.completed, o.deployment.open, o.overdue]),
    { widths: [22, 10, 10, 10, 12, 12, 12, 10, 10, 10, 12, 12, 12, 12] });

  // 6. Integration & deployment
  const ig = wb.addWorksheet('Integration & Deployment');
  title(ig, 'Mobile vs Web Integration and Deployment', generated, 7);
  const st = (o) => [o.completed, o.inProgress, o.pending, o.blocked, o.notRequired, o.other];
  table(ig, 3, ['Stream', 'Completed', 'In Progress', 'Pending', 'Blocked', 'Not Required', 'Other'],
    [['Mobile Integration', ...st(mis.integration.mobile)], ['Web Integration', ...st(mis.integration.web)], ['Deployment', ...st(mis.deployment)]],
    { widths: [24, 12, 12, 10, 10, 14, 10] });
  ig.getCell(9, 1).value = 'Ready for Deployment (API + integrations done, deployment not completed)';
  ig.getCell(9, 1).font = { bold: true, color: { argb: NAVY } };
  table(ig, 10, ['#', 'API Name', 'Category', 'Deployment Owner', 'Deployment Status'],
    mis.readyToDeploy.map((x) => [x.api_no, x.api_name, x.category, x.deployment_owner, x.deployment_status]), { widths: [6, 40, 14, 18, 18], statusCols: [4] });

  // 7. Overdue / upcoming / blocked / remarks
  const od = wb.addWorksheet('Overdue & Deadlines');
  title(od, 'Overdue APIs and Upcoming Deadlines', generated, 6);
  od.getCell(3, 1).value = `Overdue APIs (${mis.overdueList.length})`; od.getCell(3, 1).font = { bold: true, color: { argb: 'FFDC2626' } };
  let r2 = table(od, 4, ['#', 'API Name', 'Developer', 'Deadline Date', 'Status', 'Days Overdue'],
    mis.overdueList.map((x) => [x.api_no, x.api_name, x.developer, x.deadline_date, x.status, Math.round((new Date(mis.today) - new Date(x.deadline_date)) / 86400000)]),
    { widths: [6, 40, 16, 14, 16, 14], dateCols: [3], statusCols: [4] });
  od.getCell(r2, 1).value = 'Upcoming Deadlines'; od.getCell(r2, 1).font = { bold: true, color: { argb: NAVY } };
  r2 = table(od, r2 + 1, ['#', 'API Name', 'Developer', 'Deadline Date', 'Status'],
    mis.upcomingDeadlines.map((x) => [x.api_no, x.api_name, x.developer, x.deadline_date, x.status]), { dateCols: [3], statusCols: [4] });
  od.getCell(r2, 1).value = 'Blocked Items'; od.getCell(r2, 1).font = { bold: true, color: { argb: 'FFDC2626' } };
  table(od, r2 + 1, ['#', 'API Name', 'Developer', 'API Status', 'Mobile', 'Web', 'Deployment', 'Remarks'],
    mis.blockedItems.map((x) => [x.api_no, x.api_name, x.developer, x.status, x.mobile_status, x.web_status, x.deployment_status, x.remarks]), { statusCols: [3, 4, 5, 6] });

  const rm = wb.addWorksheet('Remarks & Issues');
  title(rm, 'APIs with Remarks / Open Points', generated, 5);
  table(rm, 3, ['#', 'API Name', 'Category', 'Status', 'Remarks'], mis.remarksItems.map((x) => [x.api_no, x.api_name, x.category, x.status, x.remarks]), { widths: [6, 38, 14, 16, 100], statusCols: [3] });

  // 8. Full detail (20 columns) + recent activity
  addApiSheet(wb, apis, 'API Detail (20 cols)');
  if (mis.recentActivity?.length) {
    const ra = wb.addWorksheet('Recent Activity');
    title(ra, 'Recent Activity (latest 300 changes)', generated, 8);
    table(ra, 3, ['Date & Time', 'API #', 'API Name', 'Field', 'Previous', 'Updated', 'Updated By', 'Source', 'Remarks'],
      mis.recentActivity.map((a) => [new Date(a.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }), a.api_no, a.api_name, a.field_label || a.action, a.old_value, a.new_value, a.user_name, a.source, a.remarks]),
      { widths: [22, 7, 36, 28, 18, 18, 18, 14, 40] });
  }
  return wb.xlsx.writeBuffer();
}
