import {useEffect,useRef,useState,type FormEvent} from 'react';
import {api} from '@/services/api-client';
import {ErrorMessage,Modal} from '@/components/ui';
import {commandLabels,type ActionOptions,type Command,type FieldAction} from './types';

type DialogProps = {onClose:()=>void;onSaved:(item:FieldAction)=>void};
export function CreateActionDialog({onClose,onSaved}:DialogProps) {
  const [options,setOptions]=useState<ActionOptions>(),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [query,setQuery]=useState(''),[documents,setDocuments]=useState<Array<{id:string;title:string}>>([]);
  const [source,setSource]=useState<{id:string;title:string}|null>(null),[searchError,setSearchError]=useState('');
  const [requestId,setRequestId]=useState(()=>crypto.randomUUID());
  const titleRef=useRef<HTMLInputElement>(null);
  useEffect(()=>{const controller=new AbortController();api<ActionOptions>('/field-actions/options',{signal:controller.signal})
    .then(setOptions).catch(e=>{if(!controller.signal.aborted)setError(e.message)});return()=>controller.abort()},[]);
  useEffect(()=>{
    if(!query.trim()){setDocuments([]);return}
    const controller=new AbortController();
    const timer=setTimeout(()=>{void api<{items:Array<{id:string;title:string}>}>(`/documents?q=${encodeURIComponent(query)}&limit=20`,{signal:controller.signal})
      .then(value=>{setDocuments(value.items);setSearchError('')}).catch(e=>{if(!controller.signal.aborted)setSearchError(e.message)})},250);
    return()=>{clearTimeout(timer);controller.abort()};
  },[query]);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(busy)return;const values=Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);setError('');
    try {onSaved(await api<FieldAction>('/field-actions',{method:'POST',body:JSON.stringify({...values,
      due_at:new Date(String(values.due_at)).toISOString(),document_id:source?.id||null,request_id:requestId})}))}
    catch(e){setError((e as Error).message)}finally{setBusy(false)}
  }
  const close=()=>{if(!busy)onClose()};
  return <Modal title="Atribuie o acțiune" subtitle="Responsabilul primește instrucțiunile în Acțiuni în teren." onClose={close} initialFocusRef={titleRef}>
    <form className="field-form" onSubmit={submit} onChange={()=>setRequestId(crypto.randomUUID())}>
      {error&&<ErrorMessage message={error}/>}
      <fieldset disabled={busy}>
        <label>Ce trebuie făcut<input ref={titleRef} name="title" required minLength={3} maxLength={160} placeholder="Verifică și pregătește scara SP-03"/></label>
        <label>Instrucțiuni<textarea name="instructions" required minLength={3} maxLength={3000} rows={3} placeholder="Descrie verificările și rezultatul așteptat."/></label>
        <label>Responsabil<select name="assigned_to" required defaultValue=""><option value="" disabled>Alege o persoană</option>
          {options?.people.map(person=><option key={person.id} value={person.id}>{person.name} · {person.department}</option>)}</select></label>
        <div className="field-form-grid"><label>Locație<input name="location" required minLength={2} maxLength={160} placeholder="Standul 2"/></label>
          <label>Termen · ora dispozitivului<input name="due_at" type="datetime-local" required/></label>
          <label>Utilaj · opțional<input name="equipment_ref" maxLength={80} placeholder="SP-03"/></label>
          <label>Zbor · opțional<input name="flight_ref" maxLength={80} placeholder="FL101"/></label></div>
        <label>Prioritate<select name="priority"><option value="normal">Normală</option><option value="urgent">Urgentă</option></select></label>
        <label>Document de referință · opțional<input value={query} onChange={event=>{setQuery(event.target.value);setSource(null)}} placeholder="Caută un document accesibil responsabilului"/></label>
        {searchError&&<ErrorMessage message={searchError}/>}
        {query.trim()&&<label>Alege documentul<select value={source?.id||''} onChange={event=>setSource(documents.find(item=>item.id===event.target.value)||null)}>
          <option value="">Fără document atașat</option>{documents.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</select></label>}
        <p className="field-help">Atribuirea păstrează drepturile existente de acces la document.</p>
      </fieldset>
      <div className="field-dialog-buttons"><button type="button" className="button secondary" disabled={busy} onClick={close}>Renunță</button>
        <button className="button primary" disabled={busy||!options?.can_create}>{busy?'Se atribuie…':'Atribuie acțiunea'}</button></div>
    </form>
  </Modal>;
}

export function ActionCommandDialog({item,command,onClose,onSaved}:{item:FieldAction;command:Command}&DialogProps) {
  const [note,setNote]=useState(''),[assignedTo,setAssignedTo]=useState('');
  const [options,setOptions]=useState<ActionOptions>(),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const needsNote=['block','resume','complete','reassign','cancel'].includes(command);
  useEffect(()=>{if(command!=='reassign')return;const controller=new AbortController();
    api<ActionOptions>('/field-actions/options',{signal:controller.signal}).then(setOptions)
      .catch(e=>{if(!controller.signal.aborted)setError(e.message)});return()=>controller.abort()},[command]);
  async function submit(event:FormEvent){
    event.preventDefault();if(busy)return;setBusy(true);setError('');
    try{onSaved(await api<FieldAction>(`/field-actions/${item.id}/commands`,{method:'POST',body:JSON.stringify({
      action:command,expected_revision:item.revision,note,...(command==='reassign'?{assigned_to:assignedTo}:{})})}))}
    catch(e){setError((e as Error).message)}finally{setBusy(false)}
  }
  const close=()=>{if(!busy)onClose()};
  return <Modal title={commandLabels[command]} subtitle={item.title} onClose={close}>
    <form className="field-form" onSubmit={submit}>{error&&<ErrorMessage message={error}/>}
      <fieldset disabled={busy}>
        {command==='reassign'&&<label>Noul responsabil<select value={assignedTo} onChange={event=>setAssignedTo(event.target.value)} required>
          <option value="">Alege o persoană</option>{options?.people.filter(person=>person.department===item.department&&person.id!==item.assigned_to)
            .map(person=><option key={person.id} value={person.id}>{person.name}</option>)}</select></label>}
        <label>{command==='complete'?'Rezultatul lucrării':needsNote?'Explicație':'Observație · opțională'}
          <textarea value={note} onChange={event=>setNote(event.target.value)} rows={4} required={needsNote} minLength={needsNote?3:undefined} maxLength={3000}/></label>
        {command==='acknowledge'&&<p className="field-help">Confirmi că ai primit instrucțiunile. Vei marca separat începerea lucrării.</p>}
        {command==='reassign'&&<p className="field-help">Noul responsabil va confirma primirea. Istoricul lucrării rămâne disponibil.</p>}
      </fieldset>
      <div className="field-dialog-buttons"><button type="button" className="button secondary" disabled={busy} onClick={close}>Înapoi</button>
        <button className="button primary" disabled={busy||(needsNote&&note.trim().length<3)||(command==='reassign'&&!assignedTo)}>
          {busy?'Se înregistrează…':commandLabels[command]}</button></div>
    </form>
  </Modal>;
}
