import type { Page } from '../types/index';

export type DocumentView = 'list' | 'contracts' | 'approvals' | 'renewals' | 'flow';
export function readRoute(hash: string) {
  const [path, search = ''] = hash.replace(/^#/, '').split('?');
  const [name, id] = path.split('/');
  const params = new URLSearchParams(search);
  const decode = (value = '') => { try { return decodeURIComponent(value); } catch { return ''; } };
  const aliases: Record<string, DocumentView> = { contracts: 'contracts', approvals: 'approvals' };
  const views: DocumentView[] = ['list', 'contracts', 'approvals', 'renewals', 'flow'];
  const known = ['home', 'documents', 'sharing', 'people', 'audit', 'suppliers', 'reports', 'assistant', 'equipment'];
  return {
    page: (aliases[name] || name === 'document' ? 'documents' : known.includes(name) ? name : 'home') as Page,
    doc: name === 'document' ? decode(id) : undefined,
    asset: name === 'equipment' ? decode(id) : undefined,
    view: aliases[name] || (views.includes(id as DocumentView) ? id as DocumentView : 'list'),
    filter: params.get('filter') || '', query: params.get('q') || '',
    context: name === 'assistant' ? params.get('document') || undefined : undefined,
    renewal: params.get('renewal') || undefined,
  };
}

export function pageHash(page: Page, filter = '') {
  const path = page === 'contracts' ? 'documents/contracts' : page === 'approvals' ? 'documents/approvals' : page;
  return path + (filter ? `?filter=${encodeURIComponent(filter)}` : '');
}
