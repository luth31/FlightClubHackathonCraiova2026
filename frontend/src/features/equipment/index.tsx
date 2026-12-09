import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowUpRight, Wrench, Plus, Search, RefreshCw, AlertTriangle, ClipboardCheck } from 'lucide-react';
import { api } from '@/services/api-client';
import { Loading, ErrorMessage, Empty, Modal } from '@/components/ui';
import { date, time } from '@/utils/format';
import { readableText } from '@/utils/text';
import type { DocumentRecord } from '@/types';

interface Incident { id: string; title: string; description: string; severity: string; status: string; created_at: string }
interface Job { id: string; title: string; incident_id?: string; kind: string; assigned_to: string; assignee: string; due_date: string; status: string; evidence: string; evidence_document_id?: string; revision: number; can_work: boolean; can_manage: boolean; can_verify: boolean; overdue: boolean; needs_reassignment: boolean }
interface Asset { id: string; code: string; name: string; category: string; location: string; supplier: string; status: string; document_id?: string; next_inspection?: string; revision: number; updated_at: string; open_incidents: number; open_jobs: number; can_manage: boolean; incidents?: Incident[]; jobs?: Job[]; history?: Array<{ id: number; actor: string; action: string; comment: string; created_at: string }> }
interface Catalog { items: Asset[]; technicians: Array<{ id: string; name: string }>; can_manage: boolean; reference_date: string }
const statuses: Record<string, string> = { unknown: 'De verificat', available: 'Disponibil', degraded: 'Funcționare limitată', out_of_service: 'Indisponibil', maintenance: 'În mentenanță' };
const jobStates: Record<string, string> = { assigned: 'De preluat', acknowledged: 'Preluată', in_progress: 'În lucru', blocked: 'Blocată', awaiting_verification: 'De verificat', closed: 'Verificată și închisă', cancelled: 'Anulată' };
const actions: Record<string, string> = { acknowledge: 'Confirm primirea', start: 'Încep lucrarea', block: 'Raportează blocaj', submit: 'Trimite spre verificare', verify: 'Confirmă verificarea', reject: 'Solicită refacerea', assign: 'Reatribuie', cancel: 'Anulează lucrarea', comment: 'Adaugă actualizare' };
const formTitles: Record<string, string> = { create: 'Înregistrează echipamentul', incident: 'Raportează un incident', job: 'Atribuie o lucrare', availability: 'Verifică disponibilitatea', ...actions };

export function EquipmentPage({ assetId, onOpen, notify, onChanged }: { assetId?: string; onOpen: (id: string) => void; notify: (text: string) => void; onChanged: () => void }) {
  const [catalog, setCatalog] = useState<Catalog>(), [asset, setAsset] = useState<Asset>();
  const [error, setError] = useState(''), [reload, setReload] = useState(0), [busy, setBusy] = useState(false);
  const [query, setQuery] = useState(''), [status, setStatus] = useState(''), [tab, setTab] = useState('overview');
  const [mode, setMode] = useState(''), [job, setJob] = useState<Job>(), [incidentId, setIncidentId] = useState('');
  const [formError, setFormError] = useState(''), [documents, setDocuments] = useState<DocumentRecord[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([api<Catalog>('/equipment', { signal: controller.signal }), assetId ? api<Asset>('/equipment/' + encodeURIComponent(assetId), { signal: controller.signal }) : Promise.resolve(undefined)])
      .then(([c, a]) => { if (!controller.signal.aborted) { setCatalog(c); setAsset(a); setError(''); } })
      .catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [assetId, reload]);
  useEffect(() => {
    if (!['create', 'submit'].includes(mode)) return;
    const controller = new AbortController();
    api<{ items: DocumentRecord[] }>('/documents?limit=500', { signal: controller.signal }).then(d => { if (!controller.signal.aborted) setDocuments(d.items); }).catch(e => { if (!controller.signal.aborted) setFormError(e.message); });
    return () => controller.abort();
  }, [mode]);
  function openForm(next: string, selected?: Job, incident = '') { setMode(next); setJob(selected); setIncidentId(incident); setFormError(''); }
  async function update(path: string, body: unknown) {
    setBusy(true); setFormError('');
    try {
      const result = await api<Asset>(path, { method: 'POST', body: JSON.stringify(body) });
      setMode(''); onChanged(); setReload(n => n + 1); notify('Actualizarea a fost înregistrată.');
      if (!assetId) location.hash = 'equipment/' + encodeURIComponent(result.id);
      else setAsset(result);
    } catch (e) { setFormError((e as Error).message); }
    finally { setBusy(false); }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (busy) return;
    const form = new FormData(e.currentTarget), value = (key: string) => String(form.get(key) || '');
    const base = '/equipment/' + encodeURIComponent(assetId || '');
    if (mode === 'create') void update('/equipment', { code: value('code'), name: value('name'), category: value('category'), location: value('location'), supplier: value('supplier'), document_id: value('document_id') || null, next_inspection: value('next_inspection') || null });
    else if (mode === 'incident') void update(base + '/incidents', { title: value('title'), description: value('description'), severity: value('severity') });
    else if (mode === 'job') void update(base + '/jobs', { title: value('title'), kind: value('kind'), incident_id: value('incident_id') || null, assigned_to: value('assigned_to'), due_date: value('due_date') });
    else if (mode === 'availability') void update(base + '/availability', { revision: asset!.revision, status: value('status'), comment: value('comment'), next_inspection: value('next_inspection') || null });
    else if (job) void update(base + '/jobs/' + job.id + '/actions', { action: mode, revision: job.revision, comment: value('comment'), ...(mode === 'assign' ? { assigned_to: value('assigned_to'), due_date: value('due_date') || null } : {}), ...(mode === 'submit' ? { evidence_document_id: value('document_id') || null } : {}) });
  }
  function simpleAction(action: string, selected: Job) {
    void update('/equipment/' + assetId + '/jobs/' + selected.id + '/actions', { action, revision: selected.revision });
  }
  const documentSelect = <label>Document asociat<select name="document_id" defaultValue=""><option value="">Fără document atașat</option>{documents.map(d => <option key={d.id} value={d.id}>{readableText(d.number + ' · ' + d.title)}</option>)}</select></label>;
  const assignment = <><label>Tehnician responsabil<select name="assigned_to" required defaultValue={job?.assigned_to || ''}><option value="">Alege tehnicianul</option>{catalog?.technicians.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Termen de lucru<input name="due_date" type="date" required defaultValue={job?.due_date || catalog?.reference_date}/></label></>;
  if (error) return <ErrorMessage message={error} retry={() => setReload(n => n + 1)}/>;
  if (!catalog || (assetId && !asset)) return <Loading/>;
  const filtered = catalog.items.filter(a => (!status || a.status === status) && readableText(a.code + ' ' + a.name + ' ' + a.location).toLocaleLowerCase('ro').includes(query.toLocaleLowerCase('ro')));
  return <div className="equipment-workspace">
    {asset && <button className="text-button workspace-back" onClick={() => { location.hash = 'equipment'; }}><ArrowLeft size={16}/>Toate echipamentele</button>}
    <div className="page-heading"><div><div className="eyebrow">STARE, RESPONSABIL ȘI ISTORIC</div><h1>{asset ? asset.code + ' · ' + asset.name : 'Echipamente'}</h1><p>{asset ? asset.category + ' · ' + asset.location : 'Urmărește incidentele și lucrările până la verificarea lor.'}</p></div><div className="heading-actions"><button className="button secondary" aria-label="Actualizează echipamentele" onClick={() => setReload(n => n + 1)}><RefreshCw size={16}/></button>{asset ? <button className="button primary" onClick={() => openForm('incident')}><AlertTriangle size={16}/>Raportează incident</button> : catalog.can_manage && <button className="button primary" onClick={() => openForm('create')}><Plus size={16}/>Adaugă echipament</button>}</div></div>
    {formError && !mode && <ErrorMessage message={formError} retry={() => { setFormError(''); setReload(n => n + 1); }}/>}
    {!asset ? <>
      <div className="workspace-kpis"><button onClick={() => setStatus('')} aria-pressed={!status}><span>În registru</span><strong>{catalog.items.length}</strong><small>Echipamente înregistrate</small></button><button onClick={() => setStatus('available')} aria-pressed={status === 'available'}><span>Disponibile</span><strong>{catalog.items.filter(a => a.status === 'available').length}</strong><small>Disponibilitate confirmată</small></button><button onClick={() => setStatus('out_of_service')} aria-pressed={status === 'out_of_service'}><span>Indisponibile</span><strong>{catalog.items.filter(a => a.status === 'out_of_service').length}</strong><small>Stare înregistrată</small></button><button onClick={() => setStatus('unknown')} aria-pressed={status === 'unknown'}><span>De verificat</span><strong>{catalog.items.filter(a => a.status === 'unknown').length}</strong><small>Disponibilitate neconfirmată</small></button></div>
      <div className="panel"><div className="workspace-filters"><label className="search-input"><Search size={17}/><input aria-label="Caută în echipamente" placeholder="Cod, denumire sau locație…" value={query} onChange={e => setQuery(e.target.value)}/></label><label>Disponibilitate<select value={status} onChange={e => setStatus(e.target.value)}><option value="">Toate stările</option>{Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label></div>
      {!filtered.length ? <Empty title={catalog.items.length ? 'Niciun echipament pentru aceste filtre' : 'Începe registrul de echipamente'} message={catalog.can_manage ? 'Adaugă primul echipament, documentul său și data următoarei inspecții.' : 'Coordonatorul tehnic poate înregistra echipamente. Aici vei găsi fișele și lucrările lor.'}/> : <div className="asset-grid">{filtered.map(a => <button key={a.id} className="asset-card" onClick={() => { location.hash = 'equipment/' + a.id; }}><div><Wrench size={22}/><span className={'asset-status asset-' + a.status}>{statuses[a.status]}</span></div><h2>{a.code} · {a.name}</h2><p>{a.category} · {a.location}</p><small>{a.open_incidents} incidente deschise · {a.open_jobs} lucrări active</small><small>Inspecție: {a.next_inspection ? date(a.next_inspection) : 'Neplanificată'}</small><span className="asset-open">Deschide fișa <ArrowUpRight size={16}/></span></button>)}</div>}</div>
      <p className="workspace-note">Stările sunt înregistrate de echipă. Fiecare fișă arată ultima actualizare și istoricul verificărilor.</p>
    </> : <>
      <div className="asset-summary"><span className={'asset-status asset-' + asset.status}>{statuses[asset.status]}</span><span>Ultima actualizare: {time(asset.updated_at)}</span><span>Inspecție: {asset.next_inspection ? date(asset.next_inspection) : 'Neplanificată'}</span>{asset.document_id && <button className="text-button" onClick={() => onOpen(asset.document_id!)}>Document asociat <ArrowUpRight size={15}/></button>}</div>
      {asset.can_manage && <div className="asset-tools"><button className="button secondary" onClick={() => openForm('job')}><Wrench size={16}/>Atribuie lucrare</button><button className="button secondary" onClick={() => openForm('availability')}><ClipboardCheck size={16}/>Verifică disponibilitatea</button></div>}
      <nav className="workspace-tabs" aria-label="Fișa echipamentului">{[['overview', 'Incidente și lucrări'], ['planned', 'Mentenanță planificată'], ['history', 'Istoric']].map(([key, label]) => <button key={key} aria-current={tab === key ? 'page' : undefined} onClick={() => setTab(key)}>{label}</button>)}</nav>
      {tab === 'history' ? <section className="panel equipment-history">{asset.history?.map(h => <article key={h.id}><strong>{h.action}</strong><p>{h.comment}</p><small>{h.actor} · {time(h.created_at)}</small></article>)}</section> : <>
        {tab === 'overview' && <section className="panel"><div className="workspace-section-head"><h2>Incidente</h2><span>{asset.open_incidents} deschise</span></div>{asset.incidents?.length ? <div className="incident-list">{asset.incidents.map(i => <article key={i.id}><div><strong>{i.title}</strong><small>{i.status === 'open' ? 'Deschis' : 'Rezolvat'} · Prioritate {({ low: 'scăzută', medium: 'medie', high: 'ridicată' } as Record<string, string>)[i.severity]}</small><p>{i.description}</p></div>{asset.can_manage && i.status === 'open' && <button className="button secondary" onClick={() => openForm('job', undefined, i.id)}>Atribuie lucrare</button>}</article>)}</div> : <Empty title="Niciun incident raportat" message="Raportează o problemă pentru a păstra contextul și a solicita intervenția echipei."/>}</section>}
        <section className="panel"><div className="workspace-section-head"><h2>{tab === 'planned' ? 'Lucrări preventive' : 'Lucrări și responsabilități'}</h2></div>
          {!asset.jobs?.filter(j => tab !== 'planned' || j.kind === 'preventive').length ? <Empty title="Nicio lucrare în această categorie" message="Coordonatorul poate atribui o intervenție sau planifica o lucrare preventivă."/> : <div className="equipment-jobs">{asset.jobs.filter(j => tab !== 'planned' || j.kind === 'preventive').map(j => <article key={j.id}>
            <div className="job-heading"><div><small>{j.kind === 'preventive' ? 'Mentenanță preventivă' : 'Intervenție'} · {jobStates[j.status]}</small><h3>{j.title}</h3><p>{j.assignee} · <span className={j.overdue ? 'work-overdue' : ''}>{date(j.due_date)}{j.overdue ? ' · Termen depășit' : ''}</span></p>{j.needs_reassignment && <p className="work-overdue">Responsabil indisponibil — reatribuire necesară.</p>}</div></div>
            {j.evidence && <div className="job-evidence"><strong>Dovezi / rezultat raportat</strong><p>{j.evidence}</p>{j.evidence_document_id && <button className="text-button" onClick={() => onOpen(j.evidence_document_id!)}>Deschide documentul de lucru</button>}</div>}
            {!['closed', 'cancelled'].includes(j.status) && <div className="job-actions">
              {j.can_work && j.status === 'assigned' && <button disabled={busy} className="button primary" onClick={() => simpleAction('acknowledge', j)}>Confirm primirea</button>}
              {j.can_work && ['acknowledged', 'blocked'].includes(j.status) && <button disabled={busy} className="button primary" onClick={() => simpleAction('start', j)}>Încep lucrarea</button>}
              {j.can_work && j.status === 'in_progress' && <button className="button primary" onClick={() => openForm('submit', j)}>Trimite spre verificare</button>}
              {j.can_work && ['in_progress', 'acknowledged'].includes(j.status) && <button className="button secondary" onClick={() => openForm('block', j)}>Raportează blocaj</button>}
              {j.can_verify && j.status === 'awaiting_verification' && <><button className="button primary" onClick={() => openForm('verify', j)}>Confirmă verificarea</button><button className="button secondary" onClick={() => openForm('reject', j)}>Solicită refacerea</button></>}
              {(j.can_work || j.can_manage) && <button className="text-button" onClick={() => openForm('comment', j)}>Adaugă actualizare</button>}
              {j.can_manage && <><button className="text-button" onClick={() => openForm('assign', j)}>Reatribuie</button><button className="text-button" onClick={() => openForm('cancel', j)}>Anulează lucrarea</button></>}
            </div>}
          </article>)}</div>}
        </section>
      </>}
    </>}
    {mode && <Modal title={formTitles[mode]} subtitle={job?.title || (asset ? asset.code + ' · ' + asset.name : 'Un cod unic pentru fiecare echipament.')} onClose={() => { if (!busy) setMode(''); }}><form className="workspace-form" onSubmit={submit}>
      {mode === 'create' && <><label>Cod echipament<input name="code" required maxLength={40} placeholder="B-02"/></label><label>Denumire<input name="name" required minLength={3} maxLength={160}/></label><label>Categorie<input name="category" required minLength={2} maxLength={80} placeholder="Bandă de bagaje"/></label><label>Locație<input name="location" required minLength={2} maxLength={160}/></label><label>Furnizor / serviciu<input name="supplier" maxLength={160}/></label>{documentSelect}<label>Următoarea inspecție<input name="next_inspection" type="date"/></label></>}
      {mode === 'incident' && <><label>Problema pe scurt<input name="title" minLength={3} maxLength={160} required/></label><label>Ce ai observat?<textarea name="description" required minLength={5} maxLength={3000} rows={4}/></label><label>Prioritate raportată<select name="severity" defaultValue="medium"><option value="low">Scăzută</option><option value="medium">Medie</option><option value="high">Ridicată</option></select></label><p className="workspace-note">Verifică incidentele deschise înainte de a raporta aceeași problemă. Coordonatorul stabilește intervenția și disponibilitatea.</p></>}
      {mode === 'job' && <><label>Lucrarea de efectuat<input name="title" minLength={3} maxLength={160} required/></label><label>Tip<select name="kind" defaultValue={tab === 'planned' ? 'preventive' : 'corrective'}><option value="corrective">Intervenție corectivă</option><option value="preventive">Mentenanță preventivă</option></select></label><label>Incident asociat<select name="incident_id" defaultValue={incidentId}><option value="">Fără incident asociat</option>{asset?.incidents?.filter(i => i.status === 'open').map(i => <option key={i.id} value={i.id}>{i.title}</option>)}</select></label>{assignment}</>}
      {mode === 'availability' && <><label>Stare verificată<select name="status" defaultValue={asset?.status}>{Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label><label>Următoarea inspecție<input name="next_inspection" type="date" defaultValue={asset?.next_inspection || ''}/></label><p className="workspace-note">Disponibilitatea se confirmă după rezolvarea incidentelor și verificarea lucrărilor. Închiderea unei lucrări păstrează starea echipamentului până la această decizie.</p></>}
      {mode === 'assign' && assignment}
      {mode === 'submit' && documentSelect}
      {!['create', 'incident', 'job'].includes(mode) && <label>{mode === 'submit' ? 'Lucrarea efectuată și dovezile verificabile' : mode === 'block' ? 'Motivul blocajului și următorul pas' : 'Comentariu / rezultatul verificării'}<textarea name="comment" required minLength={5} maxLength={mode === 'availability' ? 1000 : 3000} rows={4}/></label>}
      {formError && <ErrorMessage message={formError}/>}
      <div className="workspace-form-actions"><button type="button" className="button secondary" disabled={busy} onClick={() => setMode('')}>Renunță</button><button className="button primary" disabled={busy}>{busy ? 'Se salvează…' : 'Înregistrează'}</button></div>
    </form></Modal>}
  </div>;
}
