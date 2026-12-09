import {useEffect, useRef, useState, type ComponentType} from 'react';
import {ArrowUpRight, CalendarDays, CalendarClock, ChartNoAxesCombined, CheckCheck, ChevronDown, CircleAlert, ClipboardCheck, Database, Eraser, FileText, Filter, Layers3, Maximize2, Printer, RefreshCw, ShieldCheck, Wallet, X} from 'lucide-react';
import type {Page, User} from '@/types';
import {readableText} from '@/utils/text';
import type {ReportBriefing, ReportRow, SelectReport} from './types';
import {label, number, shortDate} from './labels';
import {calendarDay, currencyAmounts, groups} from './analysis';
import {dashboardSelection, dailySeries, departmentComparison, emptyDashboardFilters, toggleValue, type DashboardFilters} from './dashboard-model';
import {CategoryMatrix, DashboardPanel, DepartmentBars, ExposureChart, RankingChart, StatusChart, TrendChart} from './DashboardCharts';
import {ReportTable} from './ReportTable';
import {ReportLibrary} from './ReportLibrary';

type Mode = 'overview' | 'documents' | 'contracts' | 'decisions';
type Source = {title: string; rows: ReportRow[]; snapshot: ReportBriefing};
type Props = {data: ReportBriefing; pins: string[]; onPin: (id: string) => void; onSelect: SelectReport; user: User; onNavigate: (page: Page) => void; onOpen: (id: string) => void; onRefresh: () => void; refreshing: boolean; department: string; onDepartment: (value: string) => void};
const MODES: {id: Mode; name: string; icon: ComponentType<{size?: number}>}[] = [
  {id: 'overview', name: 'Rezumat', icon: ChartNoAxesCombined},
  {id: 'documents', name: 'Documente', icon: FileText},
  {id: 'contracts', name: 'Contracte', icon: Wallet},
  {id: 'decisions', name: 'Aprobări', icon: ClipboardCheck},
];

function SourceDialog({source, onClose, onOpen}: {source: Source; onClose: () => void; onOpen: (id: string) => void}) {
  const ref = useRef<HTMLDialogElement>(null), [notice, setNotice] = useState('');
  useEffect(() => {const dialog = ref.current!; dialog.showModal(); return () => dialog.close();}, []);
  return <dialog ref={ref} className="px-source-dialog" onCancel={event => {event.preventDefault(); onClose();}} onClick={event => {if (event.target === event.currentTarget) onClose();}} aria-labelledby="px-source-title">
    <div className="px-source-content">
      <header><div><span>DATE SURSĂ</span><h2 id="px-source-title">{source.title}</h2><p>{source.rows.length} înregistrări în selecția curentă</p></div><button onClick={onClose} aria-label="Închide datele sursă"><X size={21}/></button></header>
      <ReportTable key={source.title} rows={source.rows} title={source.title} reportId="dashboard-selection" onOpen={id => {onClose(); onOpen(id);}} onClear={() => {}} busy={false} notify={setNotice}/>
      {notice && <p role="status" className="px-export-notice">{notice}</p>}
    </div>
  </dialog>;
}

export function AirportDashboard({data, pins, onPin, onSelect, onNavigate, onOpen, onRefresh, refreshing, department, onDepartment}: Props) {
  const [mode, setMode] = useState<Mode>('overview');
  const [filters, setFilters] = useState<DashboardFilters>(emptyDashboardFilters);
  const [source, setSource] = useState<Source>();
  const [library, setLibrary] = useState(false), [analysisOpen, setAnalysisOpen] = useState(false);
  const [allPriorities, setAllPriorities] = useState(false), [filterOpen, setFilterOpen] = useState(false), [currency, setCurrency] = useState('RON');
  const root = useRef<HTMLDivElement>(null);
  const filterToggle = useRef<HTMLButtonElement>(null);
  const canContracts = data.catalog.items.some(report => report.id === 'contracts');
  const selection = dashboardSelection(data, filters), currentMode = mode === 'contracts' && !canContracts ? 'overview' : mode;
  const selectedRows = currentMode === 'contracts' ? selection.contracts : currentMode === 'decisions' ? selection.tasks : selection.documents;
  const months = [...new Set(data.analysis.documents.map(row => calendarDay(row.created_at)?.slice(0, 7)).filter((month): month is string => !!month))].sort().reverse();
  const departments = groups(data.analysis.documents, 'department'), categories = groups(data.analysis.documents, 'category'), statuses = groups(data.analysis.documents, 'status');
  const currencies = currencyAmounts(selection.contracts);
  const currentCurrency = currencies.find(item => item.currency === currency) || currencies[0];
  const currencyCode = currentCurrency?.currency || currency;
  const chartSeries = dailySeries(selectedRows, data.date, filters);
  const comparison = departmentComparison(selection.documents, selection.tasks);
  const show = (title: string, rows: ReportRow[]) => setSource({title, rows, snapshot: data});
  const update = (key: 'departments' | 'categories' | 'statuses' | 'months', value: string) => setFilters(previous => ({...previous, [key]: toggleValue(previous[key], value), ...(key === 'months' ? {period: 'all' as const} : {})}));
  const reset = () => {setFilters(emptyDashboardFilters); if (department) onDepartment('');};
  const pickDepartment = (name: string) => setFilters(previous => ({...previous, departments: previous.departments.length === 1 && previous.departments[0] === name ? [] : [name]}));
  const pickCell = (name: string, category: string) => setFilters(previous => ({...previous, departments: [name], categories: [category]}));
  const inspect = () => show(MODES.find(item => item.id === currentMode)!.name, selectedRows);
  const dateLabel = new Intl.DateTimeFormat('ro-RO', {day: 'numeric', month: 'long', year: 'numeric'}).format(new Date(data.date + 'T12:00:00'));
  const time = new Intl.DateTimeFormat('ro-RO', {hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Bucharest'}).format(new Date(data.generated_at));
  const percentage = (value: number, total: number) => total ? `${Math.round(value / total * 100)}%` : '—';
  const compact = (value: number) => new Intl.NumberFormat('ro-RO', {notation: 'compact', maximumFractionDigits: 2}).format(value);
  const validated = selection.documents.filter(row => row.validated), overdue = selection.pending.filter(row => row.overdue), completed = selection.tasks.filter(row => row.status === 'completed');
  const noOwner = selection.pending.filter(row => row.assignment_state === 'needs_reassignment');
  const filterCount = filters.departments.length + filters.categories.length + filters.statuses.length + filters.months.length + (filters.period !== 'all' ? 1 : 0) + (department ? 1 : 0);
  const priorities = selection.priorities.filter(item => currentMode === 'overview' || (currentMode === 'contracts' ? item.kind === 'contract' : currentMode === 'documents' ? item.kind === 'validation' : ['decision', 'assignment'].includes(item.kind)));
  const kpis = currentMode === 'contracts' ? [
    {title: 'Contracte în portofoliu', value: number(selection.contracts.length), note: 'În selecția curentă', tone: 'blue', icon: FileText, rows: selection.contracts},
    {title: `Valoare totală · ${currencyCode}`, value: currentCurrency ? compact(currentCurrency.value) : '—', note: 'Fără conversie valutară', tone: 'teal', icon: Wallet, rows: selection.contracts.filter(row => row.currency === currencyCode)},
    {title: 'Expiră în 30 de zile', value: number(selection.due.length), note: 'Contracte validate, nearhivate', tone: selection.due.length ? 'gold' : 'neutral', icon: CalendarClock, rows: selection.due},
    {title: 'Termene depășite', value: number(selection.expired.length), note: selection.expired.length ? 'Contracte de verificat' : 'Niciun termen depășit', tone: selection.expired.length ? 'red' : 'teal', icon: CircleAlert, rows: selection.expired},
  ] : currentMode === 'decisions' ? [
    {title: 'Așteaptă o decizie', value: number(selection.pending.length), note: 'Sarcini deschise', tone: selection.pending.length ? 'gold' : 'neutral', icon: ClipboardCheck, rows: selection.pending},
    {title: 'Sarcini finalizate', value: number(completed.length), note: `${percentage(completed.length, selection.tasks.length)} din sarcinile selectate`, tone: 'teal', icon: CheckCheck, rows: completed},
    {title: 'Sarcini întârziate', value: number(overdue.length), note: overdue.length ? 'Au nevoie de atenție' : 'Nicio sarcină întârziată', tone: overdue.length ? 'red' : 'teal', icon: CalendarClock, rows: overdue},
    {title: 'De reatribuit', value: number(noOwner.length), note: 'Fără responsabil eligibil', tone: noOwner.length ? 'gold' : 'neutral', icon: CircleAlert, rows: noOwner},
  ] : [
    {title: 'Total documente', value: number(selection.documents.length), note: `${selection.documents.filter(row => calendarDay(row.created_at) === data.date).length} adăugate azi`, tone: 'blue', icon: FileText, rows: selection.documents},
    {title: 'Aprobate sau semnate', value: number(selection.approved.length), note: `${percentage(selection.approved.length, selection.documents.length)} din documentele selectate`, tone: 'teal', icon: CheckCheck, rows: selection.approved},
    currentMode === 'documents'
      ? {title: 'Date validate', value: number(validated.length), note: 'Informații verificate', tone: 'teal', icon: ShieldCheck, rows: validated}
      : {title: 'Așteaptă o decizie', value: number(selection.pending.length), note: overdue.length ? `${overdue.length} sarcini întârziate` : 'Nicio sarcină întârziată', tone: selection.pending.length ? 'gold' : 'neutral', icon: ClipboardCheck, rows: selection.pending},
    currentMode === 'overview' && canContracts
      ? {title: 'Expiră în 30 de zile', value: number(selection.due.length), note: 'Contracte validate, nearhivate', tone: selection.due.length ? 'gold' : 'neutral', icon: CalendarClock, rows: selection.due}
      : {title: 'Date de validat', value: number(selection.documents.length - validated.length), note: 'Verifică documentele sursă', tone: selection.documents.length > validated.length ? 'gold' : 'neutral', icon: CircleAlert, rows: selection.documents.filter(row => !row.validated)},
  ];
  async function present() {
    try {if (document.fullscreenElement) await document.exitFullscreen(); else await root.current?.requestFullscreen();}
    catch { /* The page remains usable if the browser does not allow fullscreen. */ }
  }
  const renderChoices = (key: 'departments' | 'categories' | 'statuses', items: {name: string; value: number}[]) => items.map(item => <label key={item.name}><input type="checkbox" checked={filters[key].includes(item.name)} onChange={() => update(key, item.name)}/><span>{label(item.name)}</span><b>{item.value}</b></label>);
  const supplierValues = new Map<string, number>();
  for (const row of selection.contracts.filter(item => item.currency === currencyCode)) supplierValues.set(row.supplier || 'Nespecificat', (supplierValues.get(row.supplier || 'Nespecificat') || 0) + (row.value || 0));
  const sortedSuppliers = [...supplierValues].map(([name, value]) => ({name, value})).sort((a, b) => b.value - a.value);

  return <div className="px-dashboard" ref={root} aria-busy={refreshing}>
    <header className="px-masthead">
      <div className="px-report-title"><span className="px-brand">FlyLeaf</span><h1>Rapoarte</h1><p>{readableText(data.airport)}<span>·</span>{dateLabel}</p><p className="px-print-context">{MODES.find(item => item.id === currentMode)!.name}</p></div>
      <div className="px-dashboard-actions">
        <button className="px-source-action" onClick={inspect}><Database size={17}/>Date sursă</button>
        <button onClick={() => window.print()} title="Salvează vederea curentă ca PDF" aria-label="Exportă panoul PDF"><Printer size={18}/><span>PDF</span></button>
        <button className="px-icon-action" onClick={present} title="Ecran complet" aria-label="Prezintă panoul"><Maximize2 size={18}/></button>
        <button className="px-icon-action" disabled={refreshing} onClick={onRefresh} title="Actualizează" aria-label="Actualizează panoul"><RefreshCw size={18} className={refreshing ? 'rp-spin' : ''}/></button>
      </div>
    </header>

    <nav className="px-tabs" aria-label="Perspective analitice">
      <div>{MODES.filter(item => item.id !== 'contracts' || canContracts).map(item => <button key={item.id} aria-current={currentMode === item.id ? 'page' : undefined} onClick={() => setMode(item.id)}><item.icon size={16}/>{item.name}</button>)}</div>
      <button ref={filterToggle} className="px-filter-toggle" onClick={() => setFilterOpen(!filterOpen)} aria-expanded={filterOpen} aria-controls="dashboard-filters"><Filter size={16}/>Filtre{filterCount > 0 && <b>{filterCount}</b>}<ChevronDown size={15}/></button>
    </nav>

    {filterCount > 0 && <div className="px-selection-strip" aria-label="Filtre active">
      <span>Selecție:</span>
      {department && <button onClick={() => onDepartment('')}>Departament: {department}<X size={13}/></button>}
      {(['departments', 'categories', 'statuses', 'months'] as const).flatMap(key => filters[key].map(value => <button key={key + value} onClick={() => update(key, value)}>{key === 'months' ? new Intl.DateTimeFormat('ro-RO', {month: 'long', year: 'numeric'}).format(new Date(value + '-15T12:00:00')) : label(value)}<X size={13}/></button>))}
      {filters.period !== 'all' && <button onClick={() => setFilters(previous => ({...previous, period: 'all'}))}>Ultimele {filters.period} zile<X size={13}/></button>}
      <button className="px-reset" onClick={reset} aria-label="Resetează toate filtrele"><Eraser size={14}/>Resetează</button>
    </div>}

    <aside className="px-slicers" id="dashboard-filters" hidden={!filterOpen} aria-label="Filtrele panoului">
      <header><strong>Alege ce vrei să vezi</strong><button onClick={() => {setFilterOpen(false); filterToggle.current?.focus();}} aria-label="Închide filtrele"><X size={18}/></button></header>
      <div className="px-slicer-grid">
        <fieldset className="px-period-slicer"><legend><CalendarDays size={15}/>Documente create</legend>
          <div className="px-period-buttons">{[{id: 'all', name: 'Oricând'}, {id: '30', name: '30 zile'}, {id: '7', name: '7 zile'}].map(period => <button key={period.id} aria-pressed={filters.period === period.id && !filters.months.length} onClick={() => setFilters(previous => ({...previous, period: period.id as DashboardFilters['period'], months: []}))}>{period.name}</button>)}</div>
          <div className="px-month-options">{months.map(month => <label key={month}><input type="checkbox" checked={filters.months.includes(month)} onChange={() => update('months', month)}/><span>{new Intl.DateTimeFormat('ro-RO', {month: 'long', year: 'numeric'}).format(new Date(month + '-15T12:00:00'))}</span></label>)}</div>
        </fieldset>
        <fieldset className="px-department-slicer"><legend>Departament</legend><div className="px-checkbox-list">{renderChoices('departments', departments)}</div></fieldset>
        <fieldset className="px-status-slicer"><legend>Starea documentului</legend><div className="px-checkbox-list">{renderChoices('statuses', statuses)}</div></fieldset>
        <fieldset className="px-category-slicer"><legend>Tip de document</legend><div className="px-checkbox-list">{renderChoices('categories', categories)}</div></fieldset>
      </div>
    </aside>

    {currentMode === 'contracts' && <div className="px-currency"><label>Moneda valorilor<select value={currencyCode} onChange={event => setCurrency(event.target.value)}>{(currencies.length ? currencies : [{currency: currencyCode, value: 0}]).map(item => <option key={item.currency}>{item.currency}</option>)}</select></label></div>}
    <section className="px-kpis" aria-label="Indicatori principali">
      {kpis.map(item => <button key={item.title} className={`px-kpi px-kpi-${item.tone}`} onClick={() => show(item.title, item.rows)} aria-label={`${item.title}: ${item.value}. ${item.note}. Vezi înregistrările.`}>
        <div className="px-kpi-heading"><span>{item.title}</span><item.icon size={23}/></div>
        <strong>{item.value}</strong>
        <div className="px-kpi-bottom"><span>{item.note}</span><ArrowUpRight size={17}/></div>
      </button>)}
    </section>

    <section className="px-attention" aria-labelledby="report-priorities">
      <header><div><h2 id="report-priorities">De urmărit{priorities.length > 0 && <span>{priorities.length}</span>}</h2><p>{priorities.length ? 'Începe cu aceste înregistrări.' : 'Nicio prioritate identificată în selecția curentă.'}</p></div><ClipboardCheck size={21}/></header>
      {priorities.length > 0 ? <div className="px-priority-list">{priorities.slice(0, allPriorities ? undefined : 3).map(item => <button key={item.id} onClick={() => item.document_id && onOpen(item.document_id)}>
        <span className={`px-priority-icon ${item.severity}`}>{item.severity === 'critical' ? <CircleAlert size={19}/> : <CalendarClock size={19}/>}</span>
        <div><strong>{readableText(item.title)}</strong><span>{item.reason} · {readableText(item.owner)}</span></div>
        {item.days !== null && <span className={`px-due-label ${item.days < 0 ? 'late' : ''}`}>{item.days < 0 ? `${Math.abs(item.days)} zile întârziere` : item.days === 0 ? 'Astăzi' : `În ${item.days} zile`}</span>}
        <ArrowUpRight size={17}/>
      </button>)}</div> : <div className="px-priority-empty"><ShieldCheck size={24}/><span>{selectedRows.length ? 'Consultă datele sursă pentru toate înregistrările.' : 'Ajustează filtrele pentru a vedea înregistrări.'}</span></div>}
      {priorities.length > 3 && <button className="px-priority-more" onClick={() => setAllPriorities(!allPriorities)} aria-expanded={allPriorities}>{allPriorities ? 'Arată mai puține' : `Vezi toate cele ${priorities.length} înregistrări`}<ChevronDown size={16}/></button>}
    </section>

    <section className="px-analysis-section">
      <button className="px-disclosure" onClick={() => setAnalysisOpen(!analysisOpen)} aria-expanded={analysisOpen} aria-controls="dashboard-analysis"><ChartNoAxesCombined size={21}/><span>Analiză detaliată<small>Grafice și distribuții</small></span><ChevronDown size={18}/></button>
      <div id="dashboard-analysis" hidden={!analysisOpen}>
        <DashboardPanel title={currentMode === 'decisions' ? 'Evoluția sarcinilor' : 'Evoluția documentelor'} subtitle="După data creării · starea actuală" action={inspect} className="px-trend-panel"><TrendChart series={chartSeries} tasks={currentMode === 'decisions'}/></DashboardPanel>
        <div className="px-bottom-grid">
          {currentMode === 'documents' ? <>
            <DashboardPanel title="Documente pe departament și tip" action={inspect}><CategoryMatrix rows={selection.documents} onPick={pickCell}/></DashboardPanel>
            <DashboardPanel title="Starea documentelor" action={inspect}><StatusChart rows={selection.documents} onPick={value => setFilters(previous => ({...previous, statuses: previous.statuses.length === 1 && previous.statuses[0] === value ? [] : [value]}))}/></DashboardPanel>
          </> : currentMode === 'contracts' ? <>
            <DashboardPanel title={`Valori și scadențe · ${currencyCode}`} subtitle="Selectează un contract pentru detalii" action={inspect}><ExposureChart rows={selection.contracts} today={data.date} currency={currencyCode} onOpen={onOpen}/></DashboardPanel>
            <DashboardPanel title={`Valoare pe furnizor · ${currencyCode}`} action={inspect}><RankingChart items={sortedSuppliers} unit={currencyCode} onPick={name => show(`Contracte · ${label(name)}`, selection.contracts.filter(row => (row.supplier || 'Nespecificat') === name && row.currency === currencyCode))}/></DashboardPanel>
          </> : currentMode === 'decisions' ? <>
            <DashboardPanel title="Sarcini deschise pe responsabil" action={() => show('Sarcini deschise', selection.pending)}><RankingChart items={groups(selection.pending, 'owner')} unit="sarcini" onPick={name => show(`Sarcini · ${label(name)}`, selection.pending.filter(row => row.owner === name))}/></DashboardPanel>
            <DashboardPanel title="Documente și sarcini pe departament" action={inspect}><DepartmentBars items={comparison} selected={filters.departments} onPick={pickDepartment}/></DashboardPanel>
          </> : <>
            <DashboardPanel title="Documente și sarcini pe departament" action={inspect}><DepartmentBars items={comparison} selected={filters.departments} onPick={pickDepartment}/></DashboardPanel>
            <DashboardPanel title="Starea documentelor" action={inspect}><StatusChart rows={selection.documents} onPick={value => setFilters(previous => ({...previous, statuses: previous.statuses.length === 1 && previous.statuses[0] === value ? [] : [value]}))}/></DashboardPanel>
          </>}
        </div>
        <button className="px-full-report" onClick={() => onSelect(currentMode === 'overview' ? 'documents' : currentMode === 'decisions' ? 'approvals' : currentMode, {department: data.department})}>Deschide raportul complet<ArrowUpRight size={16}/></button>
      </div>
    </section>

    <section className="px-library-section">
      <button className="px-disclosure px-library-toggle" onClick={() => setLibrary(!library)} aria-expanded={library} aria-controls="dashboard-library"><Layers3 size={21}/><span>Toate rapoartele <b>{data.catalog.items.length}</b><small>Documente, contracte, echipă și colaborare</small></span><ChevronDown size={18}/></button>
      <div id="dashboard-library" hidden={!library}>{library && <ReportLibrary data={data} pins={pins} onPin={onPin} onSelect={onSelect} onNavigate={onNavigate}/>}</div>
    </section>
    <footer className="px-dashboard-footer"><span>FlyLeaf · Date demonstrative</span><span role="status"><i/>{refreshing ? 'Se actualizează…' : `Actualizat la ${time}`}</span></footer>
    {source?.snapshot === data && <SourceDialog source={source} onClose={() => setSource(undefined)} onOpen={onOpen}/>}
  </div>;
}
