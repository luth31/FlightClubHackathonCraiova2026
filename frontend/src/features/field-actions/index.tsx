import {useContext,useEffect,useState} from 'react';
import {ArrowLeft,ArrowRight,CheckCircle2,Clock3,FileText,MapPin,Plus,RefreshCw,UserRound,Wrench} from 'lucide-react';
import {api} from '@/services/api-client';
import {Empty,ErrorMessage,Loading,ViewActiveContext} from '@/components/ui';
import {ActionCommandDialog,CreateActionDialog} from './ActionDialogs';
import {commandLabels,dateTime,eventLabels,statusLabels,type ActionList,type Command,type FieldAction} from './types';
import './field-actions.css';

const commandOrder:Command[]=['acknowledge','start','resume','complete','block','reassign','cancel'];

export function FieldActionsPage({onOpen,notify}:{onOpen:(id:string)=>void;notify:(message:string)=>void}) {
  const active=useContext(ViewActiveContext);
  const [visible,setVisible]=useState(!document.hidden);
  const [data,setData]=useState<ActionList>(),[detail,setDetail]=useState<FieldAction>();
  const [selected,setSelected]=useState<string|null>(null),[scope,setScope]=useState('mine'),[status,setStatus]=useState('open');
  const [offset,setOffset]=useState(0),[revision,setRevision]=useState(0);
  const [error,setError]=useState(''),[detailError,setDetailError]=useState('');
  const [create,setCreate]=useState(false),[command,setCommand]=useState<{item:FieldAction;command:Command}>();
  useEffect(()=>{const changed=()=>setVisible(!document.hidden);document.addEventListener('visibilitychange',changed);
    return()=>document.removeEventListener('visibilitychange',changed)},[]);
  useEffect(()=>{
    if(!active||!visible)return;
    const controller=new AbortController();let timer:ReturnType<typeof setTimeout>;
    async function poll(){
      try {const value=await api<ActionList>(`/field-actions?scope=${scope}&status=${status}&offset=${offset}&limit=30`,{signal:controller.signal});
        if(!controller.signal.aborted){setData(value);setError('')}}
      catch(e){if(!controller.signal.aborted)setError((e as Error).message)}
      if(!controller.signal.aborted)timer=setTimeout(poll,5000);
    }
    void poll();return()=>{controller.abort();clearTimeout(timer)};
  },[scope,status,offset,revision,active,visible]);
  useEffect(()=>{
    if(!selected||!active||!visible)return;
    const controller=new AbortController();let timer:ReturnType<typeof setTimeout>;
    async function poll(){
      try {const value=await api<FieldAction>(`/field-actions/${selected}`,{signal:controller.signal});
        if(!controller.signal.aborted){setDetail(value);setDetailError('')}}
      catch(e){if(!controller.signal.aborted){setDetail(undefined);setDetailError((e as Error).message)}}
      if(!controller.signal.aborted)timer=setTimeout(poll,5000);
    }
    void poll();return()=>{controller.abort();clearTimeout(timer)};
  },[selected,revision,active,visible]);
  function select(item:FieldAction){setSelected(item.id);setDetail(undefined);setDetailError('')}
  function saved(item:FieldAction){setCreate(false);setCommand(undefined);setSelected(item.id);setDetail(item);setDetailError('');
    setRevision(value=>value+1);notify('Acțiunea a fost actualizată.')}
  function filter(nextScope:string,nextStatus:string){setScope(nextScope);setStatus(nextStatus);setOffset(0);setData(undefined);setSelected(null);setDetail(undefined)}
  return <section className={`field-page ${selected?'detail-open':''}`}>
    <div className="field-heading"><div><div className="eyebrow">ECHIPA, ÎN MIȘCARE</div><h1>Acțiuni în teren<span>.</span></h1>
      <p>Instrucțiuni clare. Un responsabil. Fiecare pas confirmat.</p></div>
      {data?.can_create&&<button className="button primary" onClick={()=>setCreate(true)}><Plus size={17}/>Atribuie o acțiune</button>}</div>
    {error&&<ErrorMessage message={error} retry={()=>setRevision(value=>value+1)}/>}
    {data&&<div className="field-summary" aria-label="Situația acțiunilor vizibile"><div><span>De rezolvat</span><strong>{data.counts.open}</strong></div>
      <div className={data.counts.overdue?'attention':''}><span>Termen depășit</span><strong>{data.counts.overdue}</strong></div>
      <div className={data.counts.blocked?'attention':''}><span>Blocaje raportate</span><strong>{data.counts.blocked}</strong></div>
      <p><RefreshCw size={14}/>Actualizare la 5 secunde</p></div>}
    <div className="field-toolbar"><div className="field-tabs" aria-label="Domeniul acțiunilor">
      <button aria-pressed={scope==='mine'} onClick={()=>filter('mine',status)}>Ale mele</button>
      {data?.can_create&&<button aria-pressed={scope==='team'} onClick={()=>filter('team',status)}>Echipa mea</button>}</div>
      <label>Stare<select value={status} onChange={event=>filter(scope,event.target.value)}><option value="open">Deschise</option>
        <option value="blocked">Blocate</option><option value="completed">Finalizate</option><option value="cancelled">Anulate</option><option value="all">Toate</option></select></label></div>
    <div className={`field-workspace ${selected?'has-selection':''}`}>
      <div className="field-list-panel">{!data&&!error?<Loading/>:data&&!data.items.length?<Empty title="Nicio acțiune în această listă" message={scope==='mine'?'Acțiunile care îți sunt atribuite vor apărea aici.':'Atribuie o acțiune sau schimbă filtrul de stare.'}/>:<div className="field-list">
        {data?.items.map(item=><button key={item.id} className={`field-card ${selected===item.id?'selected':''}`} onClick={()=>select(item)} aria-pressed={selected===item.id}>
          <div className="field-card-top"><span className={`field-status ${item.status}`}>{statusLabels[item.status]}</span>{item.priority==='urgent'&&<span className="field-urgent">Urgent</span>}</div>
          <h2>{item.title}</h2><p><MapPin size={14}/>{item.location}{item.equipment_ref&&` · ${item.equipment_ref}`}</p>
          <div className="field-card-bottom"><span><UserRound size={14}/>{item.assignee}</span><ArrowRight size={16}/></div>
          <small className={item.overdue?'field-overdue':''}><Clock3 size={13}/>{item.overdue?'Termen depășit · ':''}{dateTime(item.due_at)}</small>
          {item.needs_reassignment&&<small className="field-overdue">Responsabil indisponibil · necesită reatribuire</small>}
        </button>)}</div>}
        {data&&data.total>30&&<div className="field-pagination"><button className="button secondary" disabled={!offset} onClick={()=>setOffset(value=>value-30)}>Înapoi</button>
          <span>{offset+1}–{Math.min(offset+30,data.total)} din {data.total}</span><button className="button secondary" disabled={offset+30>=data.total} onClick={()=>setOffset(value=>value+30)}>Înainte</button></div>}
      </div>
      <aside className="field-detail" aria-label="Detaliile acțiunii">
        {selected?<><button className="text-button field-back" onClick={()=>setSelected(null)}><ArrowLeft size={15}/>Înapoi la listă</button>
          {detailError?<ErrorMessage message={detailError} retry={()=>setRevision(value=>value+1)}/>:!detail?<Loading/>:<>
            <span className={`field-status ${detail.status}`}>{statusLabels[detail.status]}</span><h2>{detail.title}</h2>
            <p className="field-instructions">{detail.instructions}</p>
            <dl><div><dt><UserRound size={15}/>Responsabil</dt><dd>{detail.assignee}</dd></div><div><dt><MapPin size={15}/>Locație</dt><dd>{detail.location}</dd></div>
              <div><dt><Clock3 size={15}/>Termen</dt><dd className={detail.overdue?'field-overdue':''}>{dateTime(detail.due_at)}{detail.overdue?' · depășit':''}</dd></div>
              {detail.equipment_ref&&<div><dt><Wrench size={15}/>Utilaj</dt><dd>{detail.equipment_ref}</dd></div>}
              {detail.flight_ref&&<div><dt>Zbor de referință</dt><dd>{detail.flight_ref}</dd></div>}</dl>
            {detail.document&&<button className="field-document" onClick={()=>onOpen(detail.document!.id)}><FileText size={18}/><span>{detail.document.title}</span><ArrowRight size={16}/></button>}
            {detail.needs_reassignment&&<p className="field-overdue">Responsabilul nu mai este disponibil în acest departament. Reatribuie acțiunea.</p>}
            <div className="field-commands">{[...detail.allowed_commands].sort((a,b)=>commandOrder.indexOf(a)-commandOrder.indexOf(b)).map(value=><button key={value}
              className={`button ${['acknowledge','start','resume','complete'].includes(value)?'primary':'secondary'}`}
              onClick={()=>setCommand({item:detail,command:value})}>{commandLabels[value]}</button>)}</div>
            <h3 className="field-history-heading">Istoricul acțiunii</h3><ol className="field-history">{detail.events?.map(event=><li key={event.id}>
              <span className="field-history-dot"/><div><strong>{eventLabels[event.kind]}</strong><small>{event.actor} · {dateTime(event.created_at)}</small>
                {['assigned','reassign'].includes(event.kind)&&<p>Responsabil: {event.assignee}</p>}{event.note&&<p>{event.note}</p>}</div></li>)}</ol>
          </>}</>:<div className="field-detail-empty"><CheckCircle2 size={36}/><h2>De la instrucțiune la rezultat</h2><p>Alege o acțiune pentru a vedea responsabilul, pașii confirmați și rezultatul lucrării.</p></div>}
      </aside>
    </div>
    {create&&<CreateActionDialog onClose={()=>setCreate(false)} onSaved={saved}/>}
    {command&&<ActionCommandDialog item={command.item} command={command.command} onClose={()=>setCommand(undefined)} onSaved={saved}/>}
  </section>;
}
