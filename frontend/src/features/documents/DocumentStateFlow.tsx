import {t,useLanguage} from '@/i18n';
import {useState} from 'react';
import {StateGraph} from '@/components/StateGraph';

export interface DocumentLifecycle {
  current:string;states:Array<{id:string;label:string}>;
  transitions:Array<{source:string;target:string;label:string;action:string;condition:string}>;
  metadata_validated:boolean;version_signed:boolean;version_note:string;
}

export function DocumentStateFlow({diagram}:{diagram:DocumentLifecycle}) {
  useLanguage();
  const [selection,setSelection]=useState('');
  const selected=diagram.states.find(s=>s.id===selection)||diagram.states.find(s=>s.id===diagram.current);
  return <div className="document-state-flow">
    <div className="state-flow-legend"><span><i className="info"/>{t("Starea versiunii curente")}</span><span>{t("Metadate:")}{diagram.metadata_validated?t("validate"):t("de validat")}</span><span>{t("Semnătură:")}{diagram.version_signed?t("păstrată pe această versiune"):t("neaplicată")}</span></div>
    <StateGraph label={t("Stările documentului")} nodes={diagram.states.map((state,column)=>({id:state.id,label:state.label,column,row:0,tone:state.id===diagram.current?'info':'neutral',current:state.id===diagram.current,status:state.id===diagram.current?'Starea curentă':'Stare posibilă'}))} edges={diagram.transitions.map(t=>({...t,kind:t.action==='reject'?'correction':'transition'}))} selected={selected?.id} onSelect={setSelection}/>
    <div className="state-flow-summary"><h3>{selected?.label} {t("· tranziții și condiții")}</h3>{diagram.transitions.filter(t=>t.source===selected?.id).map(t=><p key={t.action+t.source}><strong>{t.label}</strong> → {diagram.states.find(s=>s.id===t.target)?.label}. {t.condition}</p>)}{selected?.id==='archived'&&<p>{t("Documentul și semnătura existentă rămân în istoric. Sarcinile versiunii arhivate sunt închise.")}</p>}<p>{diagram.version_note}</p></div>
  </div>;
}
