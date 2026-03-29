import { useState, useEffect, useRef, useMemo } from 'react';
import { parseTimesheet, writeEntryToSheet, summarize } from './excel.js';
import { calculateWeeklyOT, fmt$ } from './rates.js';

const DAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const VIEWS = [
  { id: 'week',    label: 'Weekly View',  icon: '▦' },
  { id: 'dash',    label: 'Dashboard',    icon: '◎' },
  { id: 'history', label: 'History',      icon: '↻' },
  { id: 'comp',    label: 'Comp Tracker', icon: '≡' },
  { id: 'rates',   label: 'Rates',        icon: '¢' },
  { id: 'import',  label: 'Import',       icon: '⇧' },
  { id: 'settings',label: 'Settings',     icon: '⚙' },
];

const DEFAULT_PROJECTS = [{ num: 'P8784-01', name: 'JLG Jefferson City', rate: 115, code: 'M' }];
const DEFAULT_SETTINGS = { emailTo: '', emailCc: '', employeeName: 'Cameron Metzgar' };

const load = (k, fb) => { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : fb; } catch { return fb; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

export default function App() {
  const [view, setView] = useState('week');
  const [projects, setProjects] = useState(() => load('mdi_projects', DEFAULT_PROJECTS));
  const [weeks, setWeeks] = useState(() => load('mdi_weeks', {}));
  const [settings, setSettings] = useState(() => load('mdi_settings', DEFAULT_SETTINGS));
  const [currentWeekKey, setCurrentWeekKey] = useState(() => getWeekEndingKey(new Date()));
  const [timesheetBuffers, setTimesheetBuffers] = useState({});
  const [toast, setToast] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [theme, setTheme] = useState(() => load('mdi_theme', 'dark'));

  useEffect(() => save('mdi_projects', projects), [projects]);
  useEffect(() => save('mdi_weeks', weeks), [weeks]);
  useEffect(() => save('mdi_settings', settings), [settings]);
  useEffect(() => { save('mdi_theme', theme); document.documentElement.setAttribute('data-theme', theme); }, [theme]);

  const notify = (msg, type='ok') => { setToast({msg,type}); setTimeout(()=>setToast(null), 3000); };

  const currentWeek = weeks[currentWeekKey] || { entries: [], compGiven: 0, compNotes: '' };
  const ratesMap = useMemo(() => {
    const m = {}; projects.forEach(p => { m[p.num] = p.rate; }); return m;
  }, [projects]);

  function updateWeek(key, updater) {
    setWeeks(prev => {
      const existing = prev[key] || { entries: [], compGiven: 0, compNotes: '' };
      return { ...prev, [key]: { ...existing, ...updater(existing) } };
    });
  }

  function addEntry(entry) {
    updateWeek(currentWeekKey, w => ({
      entries: [...w.entries, { ...entry, id: Date.now() + Math.random() }],
    }));
    notify(`Logged ${entry.duration}h → ${entry.projectNum} on ${entry.day}`);
  }

  function removeEntry(id) {
    updateWeek(currentWeekKey, w => ({ entries: w.entries.filter(e => e.id !== id) }));
  }

  function importParsed(parsed) {
    const key = parsed.weekEnding ? parsed.weekEnding.toISOString().slice(0,10) : currentWeekKey;
    updateWeek(key, () => ({
      entries: parsed.entries.map((e, i) => ({ ...e, id: Date.now() + i })),
      weekEnding: parsed.weekEnding?.toISOString(),
      employeeName: parsed.employeeName,
    }));
    setCurrentWeekKey(key);
    notify(parsed.weekEnding ? `Imported week ending ${parsed.weekEnding.toLocaleDateString()}` : 'Imported timesheet');
  }

  // Navigate weeks
  function shiftWeek(dir) {
    const d = new Date(currentWeekKey + 'T12:00:00');
    d.setDate(d.getDate() + dir * 7);
    setCurrentWeekKey(getWeekEndingKey(d));
  }

  const viewProps = {
    projects, setProjects, weeks, currentWeek, currentWeekKey, setCurrentWeekKey,
    ratesMap, addEntry, removeEntry, updateWeek, importParsed,
    timesheetBuffers, setTimesheetBuffers, notify, settings, setSettings,
  };

  const weekLabel = new Date(currentWeekKey + 'T12:00:00').toLocaleDateString('en-US', { month:'short', day:'numeric', year:'numeric' });

  return (
    <div className={`app ${sidebarOpen ? '' : 'collapsed'}`}>
      <aside className="sidebar">
        <div className="sidebar-head">
          <div className="brand">
            <img src="/mdi-icon.png" alt="MDI" className="brand-icon" />
            <span className="brand-text">Timesheet</span>
          </div>
          <button className="sidebar-toggle" onClick={()=>setSidebarOpen(!sidebarOpen)}>
            {sidebarOpen ? '‹' : '›'}
          </button>
        </div>

        {/* Week navigator — prominent */}
        <div className="week-nav">
          <button className="wn-arrow" onClick={()=>shiftWeek(-1)}>‹</button>
          <div className="wn-center">
            <div className="wn-label">Week Ending</div>
            <div className="wn-date">{weekLabel}</div>
          </div>
          <button className="wn-arrow" onClick={()=>shiftWeek(1)}>›</button>
        </div>

        <nav className="sidebar-nav">
          {VIEWS.map(v => (
            <button key={v.id} className={`nav-item ${view===v.id ? 'active' : ''}`} onClick={()=>setView(v.id)} title={v.label}>
              <span className="nav-icon">{v.icon}</span>
              <span className="nav-label">{v.label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <button className="theme-btn" onClick={()=>setTheme(theme==='dark'?'light':'dark')}>
            {theme === 'dark' ? '☀ Light Mode' : '◑ Dark Mode'}
          </button>
        </div>
      </aside>

      <div className="main">
        {toast && <div className={`toast ${toast.type}`}>{toast.msg}</div>}
        <header className="topbar">
          <div className="topbar-left">
            <button className="mobile-menu" onClick={()=>setSidebarOpen(!sidebarOpen)}>☰</button>
            <img src="/mdi-logo.png" alt="MDI" className="topbar-logo" />
          </div>
          <h1 className="page-title">{VIEWS.find(v=>v.id===view)?.label}</h1>
        </header>
        <div className="page">
          {view === 'week' && <WeeklyView {...viewProps} />}
          {view === 'dash' && <DashboardView {...viewProps} />}
          {view === 'history' && <HistoryView {...viewProps} />}
          {view === 'comp' && <CompView {...viewProps} />}
          {view === 'rates' && <RatesView {...viewProps} />}
          {view === 'import' && <ImportView {...viewProps} />}
          {view === 'settings' && <SettingsView {...viewProps} />}
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════
   WEEKLY VIEW
   ═══════════════════════════════════════════════ */
function WeeklyView({ projects, currentWeek, currentWeekKey, addEntry, removeEntry, ratesMap, timesheetBuffers, notify, settings }) {
  const [addingDay, setAddingDay] = useState(null);
  const [newPN, setNewPN] = useState(projects[0]?.num || '');
  const [newStart, setNewStart] = useState('07:00');
  const [newHours, setNewHours] = useState('');

  const entries = currentWeek.entries || [];
  const summary = summarize(entries);
  const ot = calculateWeeklyOT(
    Object.fromEntries(Object.entries(summary.byProject).map(([k,v])=>[k, v.totalHours])), ratesMap
  );

  function handleAdd(day) {
    if (!newPN || !newHours || parseFloat(newHours) <= 0) { notify('Fill in project and hours','err'); return; }
    const proj = projects.find(p => p.num === newPN);
    addEntry({ projectNum: newPN, projectName: proj?.name || '', code: proj?.code || 'M', day, startTime: newStart, duration: parseFloat(newHours) });
    setNewHours(''); setAddingDay(null);
  }

  function handleEmail() {
    const projList = Object.entries(summary.byProject)
      .map(([pn, info]) => `  ${pn} (${info.projectName}): ${info.totalHours}h`).join('\r\n');
    const name = settings.employeeName || 'Cameron Metzgar';
    const subject = encodeURIComponent(`Timesheet - Week Ending ${currentWeekKey} - ${name}`);
    const body = encodeURIComponent(
      `Hi,\r\n\r\nPlease find my timesheet for the week ending ${currentWeekKey}.\r\n\r\n` +
      `Total Hours: ${summary.totalHours}\r\n\r\nProject Breakdown:\r\n${projList}\r\n\r\nThank you,\r\n${name}`
    );
    const to = settings.emailTo ? encodeURIComponent(settings.emailTo) : '';
    const cc = settings.emailCc ? `&cc=${encodeURIComponent(settings.emailCc)}` : '';
    window.location.href = `mailto:${to}?subject=${subject}&body=${body}${cc}`;
    notify('Opening email client...');
  }

  async function handleExport() {
    const buf = timesheetBuffers[currentWeekKey];
    if (!buf) { notify('Import a timesheet first', 'err'); return; }
    try {
      let updated = buf;
      for (const e of entries) updated = await writeEntryToSheet(updated, e);
      downloadBuf(updated, `timesheet_${currentWeekKey}.xlsx`);
      notify('Exported!');
    } catch (err) { notify('Export error: ' + err.message, 'err'); }
  }

  const byDay = {};
  DAYS.forEach(d => { byDay[d] = entries.filter(e => e.day === d); });

  return (
    <div className="weekly">
      <div className="week-status-bar">
        <div className="ws-metric"><span className="ws-num">{summary.totalHours.toFixed(1)}</span><span className="ws-lbl">hours</span></div>
        <div className="ws-divider" />
        <div className="ws-metric"><span className={`ws-num ${ot.otHours>0?'ot':''}`}>{ot.otHours.toFixed(1)}</span><span className="ws-lbl">OT hrs</span></div>
        <div className="ws-divider" />
        <div className="ws-metric"><span className="ws-num money">{fmt$(ot.totalOTPay)}</span><span className="ws-lbl">OT owed</span></div>
        <div className="ws-actions">
          <button className="btn outline" onClick={handleExport}>Export .xlsx</button>
          <button className="btn primary" onClick={handleEmail}>✉ Email Timesheet</button>
        </div>
      </div>

      <div className="cal-grid">
        {DAYS.map(day => {
          const de = byDay[day];
          const dt = de.reduce((s,e) => s+e.duration, 0);
          const isWe = day==='Sun'||day==='Sat';
          return (
            <div key={day} className={`cal-day ${isWe?'weekend':''} ${dt>0?'has-hours':''}`}>
              <div className="cal-day-head">
                <span className="cal-day-name">{day}</span>
                {dt > 0 && <span className="cal-day-total">{dt.toFixed(1)}h</span>}
              </div>
              <div className="cal-entries">
                {de.map(e => (
                  <div key={e.id} className="cal-entry">
                    <div className="cal-entry-top">
                      <span className="cal-pn">{e.projectNum}</span>
                      <button className="cal-del" onClick={()=>removeEntry(e.id)}>×</button>
                    </div>
                    <div className="cal-entry-detail">
                      {e.startTime && <span>{e.startTime}</span>}
                      <span className="cal-hrs">{e.duration}h</span>
                    </div>
                    <div className="cal-entry-name">{e.projectName}</div>
                  </div>
                ))}
              </div>
              {addingDay === day ? (
                <div className="cal-add-form">
                  <select value={newPN} onChange={e=>setNewPN(e.target.value)}>
                    {projects.map(p => <option key={p.num} value={p.num}>{p.num}</option>)}
                  </select>
                  <input type="time" value={newStart} onChange={e=>setNewStart(e.target.value)} />
                  <input type="number" step="0.25" min="0" max="24" placeholder="Hrs" value={newHours}
                    onChange={e=>setNewHours(e.target.value)} onKeyDown={e=>e.key==='Enter'&&handleAdd(day)} />
                  <div className="cal-add-btns">
                    <button className="btn xs primary" onClick={()=>handleAdd(day)}>Add</button>
                    <button className="btn xs ghost" onClick={()=>setAddingDay(null)}>Cancel</button>
                  </div>
                </div>
              ) : (
                <button className="cal-add-btn" onClick={()=>{setAddingDay(day);setNewPN(projects[0]?.num||'');}}>+ Add</button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════
   DASHBOARD
   ═══════════════════════════════════════════════ */
function DashboardView({ currentWeek, ratesMap }) {
  const entries = currentWeek.entries || [];
  const summary = summarize(entries);
  const ot = calculateWeeklyOT(
    Object.fromEntries(Object.entries(summary.byProject).map(([k,v])=>[k, v.totalHours])), ratesMap
  );
  const dayHours = {}; DAYS.forEach(d=>{dayHours[d]=0;}); entries.forEach(e=>{dayHours[e.day]+=e.duration;});
  const maxDay = Math.max(...Object.values(dayHours), 1);

  return (
    <div className="dashboard">
      <div className="metrics">
        <div className="metric-card"><div className="metric-val">{summary.totalHours.toFixed(1)}</div><div className="metric-lbl">Total Hours</div></div>
        <div className="metric-card accent"><div className="metric-val">{ot.otHours.toFixed(1)}</div><div className="metric-lbl">OT Hours</div></div>
        <div className="metric-card green"><div className="metric-val">{fmt$(ot.totalOTPay)}</div><div className="metric-lbl">OT Owed</div></div>
        <div className="metric-card"><div className="metric-val">{Object.keys(summary.byProject).length}</div><div className="metric-lbl">Projects</div></div>
      </div>
      <div className="card"><h3>Hours by Day</h3>
        <div className="bars">{DAYS.map(d=>(
          <div key={d} className="bar-col">
            <div className="bar-val">{dayHours[d]>0?dayHours[d].toFixed(1):''}</div>
            <div className="bar-track"><div className="bar-fill" style={{height:`${(dayHours[d]/maxDay)*100}%`}} /></div>
            <div className="bar-lbl">{d}</div>
          </div>
        ))}</div>
      </div>
      <div className="card"><h3>Project Breakdown</h3>
        {Object.entries(summary.byProject).sort((a,b)=>b[1].totalHours-a[1].totalHours).map(([pn,info])=>{
          const pct = summary.totalHours>0?(info.totalHours/summary.totalHours)*100:0;
          const otI = ot.projects.find(p=>p.projectNum===pn);
          return (<div key={pn} className="proj-row">
            <div className="proj-left"><span className="proj-pn">{pn}</span><span className="proj-nm">{info.projectName}</span></div>
            <div className="proj-bar-wrap"><div className="proj-bar" style={{width:`${pct}%`}} /></div>
            <div className="proj-right"><span className="proj-hrs">{info.totalHours.toFixed(1)}h</span>
              {otI?.otPay>0&&<span className="proj-ot">{fmt$(otI.otPay)} OT</span>}</div>
          </div>);
        })}
      </div>
      {ot.otHours>0&&(
        <div className="card card-ot"><h3>Overtime Detail</h3>
          <p className="muted">You worked {ot.otHours.toFixed(1)}h over 40. You're owed 50% of billable rate per OT hour.</p>
          <div className="ot-grid">
            <div className="ot-hdr"><span>Project</span><span>OT Hrs</span><span>OT Rate</span><span>OT Pay</span></div>
            {ot.projects.filter(p=>p.otHours>0).map(p=>(
              <div key={p.projectNum} className="ot-row"><span>{p.projectNum}</span><span>{p.otHours.toFixed(1)}h</span><span>{fmt$(p.otRate)}/hr</span><span className="green">{fmt$(p.otPay)}</span></div>
            ))}
            <div className="ot-total"><span>Total</span><span></span><span></span><span className="green">{fmt$(ot.totalOTPay)}</span></div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════
   HISTORY
   ═══════════════════════════════════════════════ */
function HistoryView({ weeks, ratesMap, setCurrentWeekKey }) {
  const sortedKeys = Object.keys(weeks).sort().reverse();
  if (!sortedKeys.length) return <div className="empty-state"><div className="empty-icon">↻</div><p>No week data yet. Import a timesheet or log entries.</p></div>;

  return (
    <div className="history"><div className="card"><h3>All Weeks</h3><div className="hist-list">
      {sortedKeys.map(key => {
        const w = weeks[key], entries = w.entries||[];
        const summary = summarize(entries);
        const ot = calculateWeeklyOT(Object.fromEntries(Object.entries(summary.byProject).map(([k,v])=>[k,v.totalHours])), ratesMap);
        const diff = ot.totalOTPay - (w.compGiven||0);
        return (
          <div key={key} className="hist-row" onClick={()=>setCurrentWeekKey(key)}>
            <div className="hist-date">{new Date(key+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}</div>
            <div className="hist-hours">{summary.totalHours.toFixed(1)}h</div>
            <div className="hist-ot">{ot.otHours>0?`${ot.otHours.toFixed(1)} OT`:'—'}</div>
            <div className="hist-projects">{Object.keys(summary.byProject).map(pn=><span key={pn} className="hist-pn-badge">{pn}</span>)}</div>
            <div className={`hist-comp ${diff>0?'owed':diff<0?'over':'even'}`}>
              {diff>0?`${fmt$(diff)} owed`:diff<0?`${fmt$(Math.abs(diff))} over`:'settled'}
            </div>
            <div className="hist-arrow">→</div>
          </div>
        );
      })}
    </div></div></div>
  );
}

/* ═══════════════════════════════════════════════
   COMP TRACKER
   ═══════════════════════════════════════════════ */
function CompView({ weeks, ratesMap, updateWeek }) {
  const sortedKeys = Object.keys(weeks).sort().reverse();
  let runO = 0, runG = 0;
  const rows = sortedKeys.map(key => {
    const w = weeks[key], entries = w.entries||[];
    const ot = calculateWeeklyOT(Object.fromEntries(Object.entries(summarize(entries).byProject).map(([k,v])=>[k,v.totalHours])), ratesMap);
    runO += ot.totalOTPay; runG += (w.compGiven||0);
    return { key, ot, compGiven: w.compGiven||0, compNotes: w.compNotes||'', totalHours: summarize(entries).totalHours };
  });
  const bal = runO - runG;

  return (
    <div className="comp">
      <div className="comp-summary">
        <div className="comp-sum-card"><div className="comp-sum-val">{fmt$(runO)}</div><div className="comp-sum-lbl">Total OT Owed</div></div>
        <div className="comp-sum-card given"><div className="comp-sum-val">{fmt$(runG)}</div><div className="comp-sum-lbl">Total Comp Given</div></div>
        <div className={`comp-sum-card ${bal>0?'owed':'settled'}`}><div className="comp-sum-val">{fmt$(Math.abs(bal))}</div><div className="comp-sum-lbl">{bal>0?'Outstanding':'Settled'}</div></div>
      </div>
      <div className="card"><h3>Weekly Comp Log</h3><p className="muted">Mark what comp you received each week.</p>
        <div className="comp-grid">
          <div className="comp-hdr"><span>Week</span><span>Hours</span><span>OT Owed</span><span>Comp Given</span><span>Notes</span></div>
          {rows.map(r=>(
            <div key={r.key} className="comp-row">
              <span>{new Date(r.key+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'})}</span>
              <span>{r.totalHours.toFixed(1)}h</span>
              <span>{fmt$(r.ot.totalOTPay)}</span>
              <span><div className="comp-input-wrap"><span className="comp-dollar">$</span>
                <input type="number" className="comp-input" value={r.compGiven||''} placeholder="0"
                  onChange={e=>updateWeek(r.key,()=>({compGiven:parseFloat(e.target.value)||0}))} />
              </div></span>
              <span><input className="comp-notes" placeholder="e.g. paid on check 3/28" value={r.compNotes}
                onChange={e=>updateWeek(r.key,()=>({compNotes:e.target.value}))} /></span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════
   RATES
   ═══════════════════════════════════════════════ */
function RatesView({ projects, setProjects, notify }) {
  const [nn,sNN]=useState('');const [nm,sNM]=useState('');const [nr,sNR]=useState('');const [nc,sNC]=useState('M');
  function add(){
    if(!nn||!nr){notify('Enter P# and rate','err');return;}
    if(projects.find(p=>p.num===nn.trim())){notify('Already exists','err');return;}
    setProjects(p=>[...p,{num:nn.trim(),name:nm.trim(),rate:parseFloat(nr),code:nc}]);
    sNN('');sNM('');sNR('');notify(`Added ${nn.trim()}`);
  }
  return (
    <div className="rates-page"><div className="card"><h3>Project Rates</h3><p className="muted">OT pay = 50% of billable rate per hour over 40/week.</p>
      <div className="rates-list">{projects.map(p=>(
        <div key={p.num} className="rate-row">
          <span className="rate-pn">{p.num}</span><span className="rate-name">{p.name}</span><span className="rate-code">{p.code}</span>
          <div className="rate-val">$<input type="number" value={p.rate} onChange={e=>setProjects(prev=>prev.map(x=>x.num===p.num?{...x,rate:parseFloat(e.target.value)||0}:x))} />/hr</div>
          <span className="rate-ot-label">OT: {fmt$(p.rate*0.5)}/hr</span>
          <button className="del-btn" onClick={()=>{setProjects(prev=>prev.filter(x=>x.num!==p.num));notify('Removed','info');}}>×</button>
        </div>
      ))}</div>
      <div className="rate-add"><h4>Add Project</h4><div className="rate-add-row">
        <input placeholder="P# (e.g. P1234-01)" value={nn} onChange={e=>sNN(e.target.value)} />
        <input placeholder="Client / Name" value={nm} onChange={e=>sNM(e.target.value)} />
        <select value={nc} onChange={e=>sNC(e.target.value)}>
          <option value="M">M – MDI</option><option value="C">C – Customer</option>
          <option value="TTO">TTO – Travel To</option><option value="TFROM">TFROM – Travel From</option>
          <option value="-">- – General</option>
        </select>
        <input type="number" placeholder="$/hr" value={nr} onChange={e=>sNR(e.target.value)} />
        <button className="btn primary" onClick={add}>+ Add</button>
      </div></div>
    </div></div>
  );
}

/* ═══════════════════════════════════════════════
   IMPORT
   ═══════════════════════════════════════════════ */
function ImportView({ importParsed, timesheetBuffers, setTimesheetBuffers, notify, currentWeekKey, weeks, projects }) {
  const [parsed, setParsed] = useState([]);
  const [loading, setLoading] = useState(false);
  const ref = useRef();

  async function handleFiles(fileList) {
    setLoading(true);
    const results = [];
    for (const file of fileList) {
      if (!file.name.match(/\.xlsx?$|\.xlsm$/i)) continue;
      try {
        const buf = await file.arrayBuffer();
        const data = await parseTimesheet(buf);
        results.push({ file: file.name, ...data, buffer: buf });
      } catch (err) { results.push({ file: file.name, entries: [], error: err.message }); }
    }
    setParsed(results); setLoading(false);
    notify(`Parsed ${results.length} file(s)`);
  }

  function doImport(p) {
    importParsed(p);
    const key = p.weekEnding ? p.weekEnding.toISOString().slice(0,10) : currentWeekKey;
    if (p.buffer) setTimesheetBuffers(prev => ({ ...prev, [key]: p.buffer }));
  }

  return (
    <div className="import-page">
      <div className="drop-zone" onDrop={e=>{e.preventDefault();handleFiles(e.dataTransfer.files);}} onDragOver={e=>e.preventDefault()} onClick={()=>ref.current?.click()}>
        <input ref={ref} type="file" multiple accept=".xlsx,.xlsm" hidden onChange={e=>handleFiles(e.target.files)} />
        <div className="drop-icon">⇧</div><h2>Drop Timesheets Here</h2><p>Supports .xlsx and .xlsm</p>
      </div>
      {loading && <p className="loading-text">Parsing...</p>}
      {parsed.map((p,i)=>(
        <div key={i} className="card parsed-card">
          <div className="parsed-top">
            <span className="parsed-file">{p.file}</span>
            {p.weekEnding&&<span className="parsed-date">Week of {p.weekEnding.toLocaleDateString()}</span>}
            {p.employeeName&&<span className="parsed-emp">{p.employeeName}</span>}
            {p.error&&<span className="parsed-err">⚠ {p.error}</span>}
          </div>
          {p.entries?.length>0&&(<>
            <div className="parsed-stats">{p.calculatedTotal?.toFixed(1)}h total · {Object.keys(summarize(p.entries).byProject).length} project(s)</div>
            <div className="parsed-badges">{Object.entries(summarize(p.entries).byProject).map(([pn,info])=>
              <span key={pn} className="pn-badge">{pn}: {info.totalHours.toFixed(1)}h</span>
            )}</div>
            <button className="btn primary sm" onClick={()=>doImport(p)}>Import This Week</button>
          </>)}
        </div>
      ))}
      <div className="card" style={{marginTop:'1rem'}}><h3>Data</h3><div className="data-btns">
        <button className="btn outline" onClick={()=>{downloadBlobAs(new Blob([JSON.stringify({weeks,projects},null,2)],{type:'application/json'}),'mdi_backup.json');notify('Backup saved');}}>Backup JSON</button>
        <button className="btn danger" onClick={()=>{if(confirm('Clear ALL data?')){localStorage.clear();window.location.reload();}}}>Reset Everything</button>
      </div></div>
    </div>
  );
}

/* ═══════════════════════════════════════════════
   SETTINGS — Email config, employee name
   ═══════════════════════════════════════════════ */
function SettingsView({ settings, setSettings, notify }) {
  function upd(key, val) { setSettings(prev => ({ ...prev, [key]: val })); }

  return (
    <div className="settings-page"><div className="card">
      <h3>Email Configuration</h3>
      <p className="muted">Set who receives your timesheet emails. The "Email Timesheet" button in Weekly View will use these.</p>
      <div className="settings-grid">
        <div className="field"><label>Your Name</label>
          <input value={settings.employeeName} onChange={e=>upd('employeeName', e.target.value)} placeholder="Cameron Metzgar" /></div>
        <div className="field"><label>Send To (email address)</label>
          <input type="email" value={settings.emailTo} onChange={e=>upd('emailTo', e.target.value)} placeholder="manager@company.com" /></div>
        <div className="field"><label>CC (optional)</label>
          <input type="email" value={settings.emailCc} onChange={e=>upd('emailCc', e.target.value)} placeholder="admin@company.com" /></div>
      </div>
      <button className="btn primary" style={{marginTop:'1rem'}} onClick={()=>notify('Settings saved')}>Save</button>
    </div></div>
  );
}

/* ═══════════════════════════════════════════════
   HELPERS
   ═══════════════════════════════════════════════ */
function getWeekEndingKey(date) {
  const d = new Date(date);
  const day = d.getDay();
  d.setDate(d.getDate() + ((6-day+7)%7));
  return d.toISOString().slice(0,10);
}
function downloadBuf(buffer, filename) {
  downloadBlobAs(new Blob([buffer], {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), filename);
}
function downloadBlobAs(blob, filename) {
  const u = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href=u; a.download=filename; a.click();
  URL.revokeObjectURL(u);
}
