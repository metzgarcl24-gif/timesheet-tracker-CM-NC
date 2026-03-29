import ExcelJS from 'exceljs';

const DAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

function dayColumns(i) {
  const base = 4 + i * 2;
  return [base, base + 1];
}

export async function parseTimesheet(buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  let ws = null;
  try { ws = workbook.getWorksheet('Timesheet'); } catch {}
  if (!ws) try { ws = workbook.worksheets[0]; } catch {}
  if (!ws) return { entries: [], weekEnding: null, employeeName: '', error: 'No worksheet found' };

  let employeeName = '';
  try { employeeName = safeStr(cellVal(ws.getRow(4), 14)); } catch {}

  let weekEnding = null;
  try { weekEnding = toDate(cellVal(ws.getRow(5), 14)); } catch {}

  const dayDates = [];
  for (let d = 0; d < 7; d++) {
    try { dayDates.push(toDate(cellVal(ws.getRow(8), dayColumns(d)[0]))); }
    catch { dayDates.push(null); }
  }

  const entries = [];
  const sections = [
    { start: 11, end: 28, section: 'project' },
    { start: 33, end: 37, section: 'support' },
  ];

  for (const sec of sections) {
    for (let r = sec.start; r <= sec.end; r++) {
      let row;
      try { row = ws.getRow(r); } catch { continue; }

      const projectName = safeStr(cellVal(row, 1));
      const projectNum  = safeStr(cellVal(row, 2));
      const code        = safeStr(cellVal(row, 3));

      if (projectName.includes('DO NOT DELETE')) continue;
      if (!projectNum && !projectName && !code) continue;

      for (let d = 0; d < 7; d++) {
        const [startCol, durCol] = dayColumns(d);
        const duration = safeNum(cellVal(row, durCol));
        if (duration <= 0) continue;

        entries.push({
          projectName: projectName.replace(/^\s+/, ''),
          projectNum: projectNum.trim(),
          code,
          day: DAYS[d],
          dayIndex: d,
          dayDate: dayDates[d],
          startTime: formatTime(cellVal(row, startCol)),
          duration,
          section: sec.section,
        });
      }
    }
  }

  return {
    entries,
    weekEnding,
    employeeName,
    dayDates,
    calculatedTotal: entries.reduce((s, e) => s + e.duration, 0),
  };
}

export async function writeEntryToSheet(buffer, entry) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const ws = workbook.getWorksheet('Timesheet') || workbook.worksheets[0];
  if (!ws) throw new Error('No worksheet');

  let targetRow = null;
  for (let r = 11; r <= 28; r++) {
    if (safeStr(cellVal(ws.getRow(r), 2)) === entry.projectNum) { targetRow = r; break; }
  }
  if (!targetRow) {
    for (let r = 11; r <= 28; r++) {
      if (!safeStr(cellVal(ws.getRow(r), 2)) && !safeStr(cellVal(ws.getRow(r), 1))) { targetRow = r; break; }
    }
  }
  if (!targetRow) throw new Error('No available row');

  const row = ws.getRow(targetRow);
  if (entry.projectName) row.getCell(1).value = entry.projectName;
  if (entry.projectNum) row.getCell(2).value = entry.projectNum;
  if (entry.code) row.getCell(3).value = entry.code;
  const di = DAYS.indexOf(entry.day);
  if (di === -1) throw new Error('Invalid day');
  const [sc, dc] = dayColumns(di);
  if (entry.startTime) row.getCell(sc).value = entry.startTime;
  row.getCell(dc).value = entry.duration;
  row.commit();
  return await workbook.xlsx.writeBuffer();
}

export function summarize(entries) {
  const byProject = {};
  for (const e of entries) {
    const key = e.projectNum || e.projectName || 'Unknown';
    if (!byProject[key]) byProject[key] = { projectNum: e.projectNum, projectName: e.projectName, totalHours: 0, byDay: {}, byCode: {} };
    byProject[key].totalHours += e.duration;
    byProject[key].byDay[e.day] = (byProject[key].byDay[e.day] || 0) + e.duration;
    if (e.code) byProject[key].byCode[e.code] = (byProject[key].byCode[e.code] || 0) + e.duration;
  }
  return { byProject, totalHours: entries.reduce((s, e) => s + e.duration, 0) };
}

function cellVal(row, col) {
  try { const c = row.getCell(col); return c ? c.value : null; } catch { return null; }
}

function safeStr(val) {
  if (val == null) return '';
  if (typeof val === 'object') {
    if ('result' in val) return val.result != null ? String(val.result).trim() : '';
    if ('text' in val && val.text != null) return String(val.text).trim();
    if ('richText' in val) return (val.richText || []).map(r => r?.text || '').join('').trim();
    if (val instanceof Date) {
      if (val.getFullYear() <= 1900) return `${String(val.getHours()).padStart(2,'0')}:${String(val.getMinutes()).padStart(2,'0')}`;
      return val.toLocaleDateString();
    }
  }
  return String(val).trim();
}

function safeNum(val) {
  if (val == null) return 0;
  if (typeof val === 'object' && 'result' in val) val = val.result;
  if (val == null) return 0;
  if (typeof val === 'string' && ['-','--',''].includes(val.trim())) return 0;
  const n = parseFloat(val);
  return isNaN(n) ? 0 : n;
}

function toDate(val) {
  if (!val) return null;
  if (val instanceof Date) return val;
  if (typeof val === 'object' && 'result' in val) val = val.result;
  if (!val) return null;
  if (val instanceof Date) return val;
  if (typeof val === 'number') return new Date(new Date(1899, 11, 30).getTime() + val * 86400000);
  try { const d = new Date(val); if (!isNaN(d.getTime())) return d; } catch {}
  return null;
}

function formatTime(val) {
  if (!val) return '';
  if (typeof val === 'object' && 'result' in val) val = val.result;
  if (!val) return '';
  if (val instanceof Date) return `${String(val.getHours()).padStart(2,'0')}:${String(val.getMinutes()).padStart(2,'0')}`;
  if (typeof val === 'number' && val > 0 && val < 1) {
    const m = Math.round(val * 1440);
    return `${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;
  }
  return typeof val === 'string' ? val : '';
}
