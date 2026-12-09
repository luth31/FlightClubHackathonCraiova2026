import { useEffect, useState } from 'react';
import { Search, Plus, ArrowUpRight, FileText, X, ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { api, download } from '@/services/api-client';
import { Loading, ErrorMessage, Empty, Status } from '@/components/ui';
import { date, money } from '@/utils/format';
import { readableText } from '@/utils/text';
import { DocumentLibrary } from './DocumentLibrary';
import { ApprovalsPage } from '@/features/approvals';
import { ContractRenewals } from '@/features/contracts/ContractRenewals';
import type { DocumentView } from '@/app/navigation';
import type { DocumentRecord } from '@/types';

interface Register {
  items: Array<DocumentRecord & { validity: string }>;
  total: number; my_approvals: number; reference_date: string;
  counters: { total: number; expiring: number; expired: number; unknown: number };
  facets: { categories: string[]; departments: string[]; suppliers: string[]; owners: string[] };
}
const validityLabels: Record<string, string> = { unknown: 'De verificat / fără dată', expiring: 'Expiră în 30 zile', expired: 'Expirat', valid: 'Dată în viitor' };

export function DocumentWorkspace({ view, initialFilter, initialQuery, renewalId, onView, onOpen, onUpload, notify, revision }: {
  view: DocumentView; initialFilter: string; initialQuery: string; renewalId?: string;
  onView: (view: DocumentView) => void; onOpen: (id: string) => void; onUpload: () => void; notify: (text: string) => void; revision: number;
}) {
  const [data, setData] = useState<Register>(), [error, setError] = useState(''), [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState(() => {
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    return { q: initialQuery, status: ['draft', 'in_review', 'approved', 'signed', 'archived'].includes(initialFilter) ? initialFilter : params.get('status') || '',
      category: params.get('category') || '', department: params.get('department') || '', supplier: params.get('supplier') || '', owner: params.get('owner') || '',
      validity_filter: initialFilter === 'soon' ? 'expiring' : initialFilter === 'expired' ? 'expired' : params.get('validity_filter') || '', mine: params.get('mine') || '',
      contract_status: initialFilter === 'active' ? 'active' : params.get('contract_status') || '' };
  });
  const [offset, setOffset] = useState(0), [retry, setRetry] = useState(0);
  useEffect(() => { setFilters(f => ({ ...f, q: initialQuery })); setOffset(0); }, [initialQuery]);
  useEffect(() => { setOffset(0); }, [view]);
  useEffect(() => {
    if (!['list', 'contracts'].includes(view)) return;
    const controller = new AbortController();
    const params = new URLSearchParams(Object.entries(filters).filter(([, v]) => !!v));
    if (view === 'contracts') params.set('category', 'Contract');
    else params.delete('contract_status');
    history.replaceState(null, '', '#documents/' + view + (params.size ? '?' + params : ''));
    params.set('offset', String(offset)); params.set('limit', '30');
    setLoading(true); setError('');
    const timer = setTimeout(() => {
      api<Register>('/workspace/documents?' + params, { signal: controller.signal }).then(result => {
        if (!controller.signal.aborted) setData(result);
      }).catch(e => { if (!controller.signal.aborted) setError(e.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 160);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [filters, view, revision, offset, retry]);
  function filter(key: keyof typeof filters, value: string) { setFilters(f => ({ ...f, [key]: value })); setOffset(0); }
  async function exportRegister() {
    try {
      await download('/reports/register.csv' + (view === 'contracts' ? '?category=Contract' : ''), view === 'contracts' ? 'Registru-contracte-Flyleaf.csv' : 'Registru-documente-Flyleaf.csv');
      notify('Registrul complet accesibil a fost exportat.');
    } catch (e) { notify((e as Error).message); }
  }
  const tabs: Array<[DocumentView, string]> = [['list', 'Toate documentele'], ['contracts', 'Contracte'], ['approvals', 'De aprobat de mine'], ['renewals', 'Reînnoiri'], ['flow', 'Flux achiziții']];
  const navigation = <nav className="workspace-tabs" aria-label="Secțiuni Documente">{tabs.map(([id, label]) => <button key={id} aria-current={view === id ? 'page' : undefined} onClick={() => onView(id)}>{label}{id === 'approvals' && data && <span>{data.my_approvals}</span>}</button>)}</nav>;
  if (view === 'flow') return <>{navigation}<DocumentLibrary onOpen={onOpen} onUpload={onUpload} notify={notify} revision={revision} preferredView="flow" onViewChange={next => { if (next === 'list') onView('list'); }}/></>;
  return <div className="document-workspace">
    <div className="page-heading"><div><div className="eyebrow">EVIDENȚE, DECIZII ȘI TERMENE</div><h1>Documente</h1><p>Documentele și contractele tale, de la prima verificare la următoarea reînnoire.</p></div><div className="heading-actions">{['list', 'contracts'].includes(view) && <button className="button secondary" onClick={exportRegister}><Download size={16}/>Exportă registrul complet</button>}<button className="button primary" onClick={onUpload}><Plus size={17}/>Adaugă document</button></div></div>
    {navigation}
    {view === 'approvals' ? <ApprovalsPage embedded initialFilter="mine" onlyApprovals onOpen={onOpen} revision={revision} notify={notify}/> : view === 'renewals' ? <ContractRenewals key={renewalId || 'all'} initialId={renewalId} onOpen={onOpen} revision={revision} notify={notify}/> : <>
      <div className="workspace-kpis">{([['total', 'Documente', ''], ['expiring', 'Expiră în 30 zile', 'expiring'], ['expired', 'Expirate', 'expired'], ['unknown', 'Date de verificat', 'unknown']] as const).map(([key, label, value]) => <button key={key} aria-pressed={filters.validity_filter === value} onClick={() => filter('validity_filter', value)}><span>{label}</span><strong>{loading ? '—' : data?.counters[key] ?? '—'}</strong><small>{key === 'total' ? 'În căutarea și filtrele curente' : 'Valabilitate · fără documentele arhivate'}</small></button>)}</div>
      <div className="panel register-panel">
        <div className="workspace-filters"><label className="search-input"><Search size={17}/><input aria-label="Caută în documente" placeholder="Titlu, număr, furnizor…" maxLength={200} value={filters.q} onChange={e => filter('q', e.target.value)}/>{filters.q && <button aria-label="Șterge căutarea" onClick={() => filter('q', '')}><X size={16}/></button>}</label>
          <label>Stare<select value={filters.status} onChange={e => filter('status', e.target.value)}><option value="">Toate stările</option><option value="draft">Ciorne</option><option value="in_review">În aprobare</option><option value="approved">Aprobate / semnate</option><option value="archived">Arhivă</option></select></label>
          {view === 'contracts' && <label>Stare contract<select value={filters.contract_status} onChange={e => filter('contract_status', e.target.value)}><option value="">Toate contractele</option><option value="active">Active</option><option value="pending">În pregătire / avizare</option><option value="scheduled">Încep în viitor</option><option value="expired">Expirate</option></select></label>}
          {(['category', 'department', 'supplier', 'owner'] as const).filter(key => !(key === 'category' && view === 'contracts')).map(key => {
            const facet = ({ category: 'categories', department: 'departments', supplier: 'suppliers', owner: 'owners' } as const)[key];
            const label = { category: 'Tip document', department: 'Departament', supplier: 'Furnizor', owner: 'Responsabil' }[key];
            return <label key={key}>{label}<select value={filters[key]} onChange={e => filter(key, e.target.value)}><option value="">Toate</option>{data?.facets[facet].map(v => <option key={v} value={v}>{readableText(v)}</option>)}</select></label>;
          })}
          <label className="workspace-checkbox"><input type="checkbox" checked={!!filters.mine} onChange={e => filter('mine', e.target.checked ? 'true' : '')}/>Necesită acțiunea mea</label>
        </div>
        <div className="workspace-filter-summary"><span>{filters.validity_filter ? validityLabels[filters.validity_filter] + ' · ' : ''}Data de referință: {data ? date(data.reference_date) : '—'}</span><button className="text-button" onClick={() => { setFilters({ q: '', status: '', category: '', department: '', supplier: '', owner: '', validity_filter: '', mine: '', contract_status: '' }); setOffset(0); }}>Resetează filtrele</button></div>
        {error ? <ErrorMessage message={error} retry={() => setRetry(v => v + 1)}/> : loading ? <Loading/> : !data?.items.length ? <Empty/> : <div className="workspace-document-list">{data.items.map(d => <button key={d.id} className="workspace-document-row" onClick={() => onOpen(d.id)}><FileText size={22}/><span className="record-title"><strong>{readableText(d.title)}</strong><small>{readableText(d.number)} · {d.category} · v{d.version}</small><small>{readableText(d.supplier || d.department)}{view === 'contracts' && d.value != null ? ' · ' + money(d.value, d.currency) : ''}</small></span><span><Status value={d.status}/><small>{d.validated ? 'Metadate validate' : 'Necesită validare'}</small></span><span><strong>{d.expires_at ? date(d.expires_at) : 'Fără dată'}</strong><small>{validityLabels[d.validity]}</small></span><span className="record-owner"><small>Responsabil</small>{d.owner || 'Nedesemnat'}</span><ArrowUpRight size={16}/></button>)}</div>}
        {data && <div className="table-footer"><span>{data.total ? offset + 1 : 0}–{Math.min(offset + 30, data.total)} din {data.total}</span><div className="workspace-pagination"><button aria-label="Pagina anterioară" disabled={!offset || loading} onClick={() => setOffset(v => Math.max(0, v - 30))}><ChevronLeft size={18}/></button><button aria-label="Pagina următoare" disabled={offset + 30 >= data.total || loading} onClick={() => setOffset(v => v + 30)}><ChevronRight size={18}/></button></div></div>}
      </div>
    </>}
  </div>;
}
