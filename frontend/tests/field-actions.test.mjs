import assert from 'node:assert/strict';
import test from 'node:test';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import {act,createElement} from 'react';

function install(window){
  for(const key of ['window','document','navigator','localStorage','HTMLElement','HTMLInputElement','HTMLTextAreaElement','Event','MouseEvent','FormData'])
    Object.defineProperty(globalThis,key,{value:key==='window'?window:window[key],configurable:true});
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
}
const initial=new JSDOM('<div/>',{url:'http://flyleaf.test',pretendToBeVisual:true});
install(initial.window);
const {createRoot}=await import('react-dom/client');
const bundled=await build({entryPoints:[fileURLToPath(new URL('../src/features/field-actions/index.tsx',import.meta.url))],
  bundle:true,write:false,platform:'node',format:'cjs',packages:'external',jsx:'automatic',loader:{'.css':'empty'}});
const module={exports:{}};
new Function('require','module','exports',bundled.outputFiles[0].text)(createRequire(import.meta.url),module,module.exports);
const {FieldActionsPage}=module.exports;
initial.window.close();

const fixture=()=>({id:'action-one',title:'Pregătește scara SP-03',instructions:'Verifică și raportează rezultatul.',department:'Tehnic',
  assigned_to:'technician',assignee:'Andrei Neagu',created_by:'technical-head',location:'Standul 2',equipment_ref:'SP-03',flight_ref:'FL101',
  priority:'urgent',status:'assigned',due_at:'2027-01-01T08:00:00Z',created_at:'2026-11-01T08:00:00Z',updated_at:'2026-11-01T08:00:00Z',
  revision:1,overdue:false,needs_reassignment:false,allowed_commands:['acknowledge'],document:{id:'doc-tech',title:'Raport mentenanță'},
  events:[{id:1,revision:1,kind:'assigned',actor:'Sorin Pavel',assignee:'Andrei Neagu',status:'assigned',note:'',created_at:'2026-11-01T08:00:00Z'}]});
async function setup(t,{manager=false,status='assigned',commands=['acknowledge'],reject=false}={}){
  const dom=new JSDOM('<div id="root"/>',{url:'http://flyleaf.test',pretendToBeVisual:true});install(dom.window);
  const item={...fixture(),status,allowed_commands:commands},calls=[],opened=[];
  globalThis.fetch=async(input,options={})=>{
    const path=String(input);
    if(options.method==='POST'){
      const body=JSON.parse(options.body);calls.push({path,body});
      if(reject)return Response.json({detail:'Acțiunea s-a schimbat. Reîncarcă înainte de a continua.'},{status:409});
      if(path.endsWith('/commands')){
        item.revision++;item.status=body.action==='complete'?'completed':'acknowledged';
        item.allowed_commands=body.action==='complete'?[]:['start','block'];
        item.events.push({id:2,revision:item.revision,kind:body.action,actor:'Andrei Neagu',created_at:'2026-11-01T08:01:00Z',note:body.note});
      }
      return Response.json(item);
    }
    if(path.endsWith('/options'))return Response.json({can_create:manager,people:[{id:'technician',name:'Andrei Neagu',department:'Tehnic'}]});
    if(path.includes('field-actions?'))return Response.json({items:[item],total:1,counts:{open:1,blocked:0,overdue:0},can_create:manager});
    return Response.json(item);
  };
  const root=createRoot(document.getElementById('root'));
  t.after(async()=>{await act(async()=>root.unmount());dom.window.close()});
  await act(async()=>root.render(createElement(FieldActionsPage,{notify:()=>{},onOpen:id=>opened.push(id)})));
  return {item,calls,opened};
}
function button(text,scope=document){const found=[...scope.querySelectorAll('button')].find(element=>element.textContent.includes(text));assert.ok(found,text);return found}
async function click(text,scope=document){await act(async()=>button(text,scope).click())}
async function input(selector,value){const element=document.querySelector(selector);assert.ok(element,selector);
  await act(async()=>{const proto=element instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:element instanceof HTMLInputElement?HTMLInputElement.prototype:window.HTMLSelectElement.prototype;
    Object.getOwnPropertyDescriptor(proto,'value').set.call(element,value);element.dispatchEvent(new Event(element.tagName==='SELECT'?'change':'input',{bubbles:true}))});
}
async function submit(){await act(async()=>document.querySelector('[role="dialog"] form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))}

test('receipt is explicit and posts the selected revision before offering start',async t=>{
  const {calls}=await setup(t);await click('Pregătește scara');
  assert.equal(calls.length,0);
  await click('Confirm primirea');
  assert.match(document.querySelector('[role="dialog"]').textContent,/Vei marca separat începerea/);
  await submit();
  assert.deepEqual(calls[0].body,{action:'acknowledge',expected_revision:1,note:''});
  assert.match(document.querySelector('.field-detail').textContent,/Încep lucrarea/);
  assert.equal(document.querySelector('[role="dialog"]'),null);
});

test('completion requires a written result and keeps the employee history',async t=>{
  const {calls}=await setup(t,{status:'in_progress',commands:['complete','block']});await click('Pregătește scara');
  assert.equal(document.querySelector('.field-commands .primary').textContent,'Finalizez lucrarea');
  await click('Finalizez lucrarea');
  const dialog=document.querySelector('[role="dialog"]');
  assert.equal(button('Finalizez lucrarea',dialog).disabled,true);
  await input('textarea','SP-03 verificată și pregătită la stand.');await submit();
  assert.equal(calls[0].body.note,'SP-03 verificată și pregătită la stand.');
  assert.match(document.querySelector('.field-history').textContent,/Lucrare finalizată/);
});

test('a conflict retains the note and never shows a successful transition',async t=>{
  const {calls}=await setup(t,{status:'in_progress',commands:['complete'],reject:true});await click('Pregătește scara');await click('Finalizez lucrarea');
  await input('textarea','Rezultat păstrat pentru verificare.');await submit();
  assert.equal(calls.length,1);
  assert.match(document.querySelector('[role="dialog"] [role="alert"]').textContent,/Acțiunea s-a schimbat/);
  assert.equal(document.querySelector('textarea').value,'Rezultat păstrat pentru verificare.');
  assert.equal(document.querySelector('.field-detail .field-status').textContent,'În lucru');
});

test('observer gets only authorized controls and can open linked document',async t=>{
  const {opened}=await setup(t,{manager:true,commands:['reassign','cancel']});await click('Pregătește scara');
  assert.doesNotMatch(document.querySelector('.field-commands').textContent,/Confirm primirea|Încep lucrarea|Finalizez/);
  await click('Raport mentenanță');assert.deepEqual(opened,['doc-tech']);
});

test('coordinator creates assigned work with a timezone and stable request id',async t=>{
  const {calls}=await setup(t,{manager:true});await click('Atribuie o acțiune');
  await input('[name="title"]','Verifică SP-03');await input('[name="instructions"]','Consemnează rezultatul verificării.');
  await input('[name="assigned_to"]','technician');await input('[name="location"]','Standul 2');
  await input('[name="due_at"]','2027-01-01T10:00');await submit();
  assert.equal(calls[0].body.assigned_to,'technician');assert.equal(calls[0].body.document_id,null);
  assert.match(calls[0].body.request_id,/^[a-f\d-]{36}$/);
  assert.match(calls[0].body.due_at,/Z$/);
  assert.equal(document.querySelector('[role="dialog"]'),null);
});
