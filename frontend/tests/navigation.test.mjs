import assert from 'node:assert/strict';
import test from 'node:test';
import { readRoute, pageHash } from '../src/app/navigation.ts';

test('legacy contract and approval links enter the unified workspace', () => {
  assert.equal(readRoute('#contracts?filter=expired').page, 'documents');
  assert.equal(readRoute('#contracts?filter=expired').view, 'contracts');
  assert.equal(readRoute('#contracts?filter=expired').filter, 'expired');
  assert.equal(readRoute('#approvals').view, 'approvals');
  assert.equal(pageHash('contracts', 'soon'), 'documents/contracts?filter=soon');
});

test('report deep links and document identifiers survive the new routing', () => {
  assert.equal(readRoute('#reports/contracts?department=Tehnic').page, 'reports');
  assert.equal(readRoute('#document/ref%2F2026').doc, 'ref/2026');
  assert.equal(readRoute('#documents/flow').view, 'flow');
  assert.equal(readRoute('#sharing').page, 'sharing');
  assert.equal(readRoute('#assistant?document=case%2F1').context, 'case/1');
  assert.equal(readRoute('#documents/renewals?renewal=ren-1').renewal, 'ren-1');
  assert.equal(readRoute('#document/%broken').doc, '');
});
