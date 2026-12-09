export type ActionStatus = 'assigned'|'acknowledged'|'in_progress'|'blocked'|'completed'|'cancelled';
export type Command = 'acknowledge'|'start'|'block'|'resume'|'complete'|'reassign'|'cancel';
export interface FieldAction {
  id:string; title:string; instructions:string; department:string; assigned_to:string;
  assignee:string; created_by:string; location:string; equipment_ref:string; flight_ref:string;
  priority:'normal'|'urgent'; status:ActionStatus; due_at:string; created_at:string; updated_at:string;
  revision:number; overdue:boolean; needs_reassignment:boolean; allowed_commands:Command[];
  document:{id:string;title:string}|null;
  events?:Array<{id:number;revision:number;kind:Command|'assigned';actor:string;assignee:string;status:ActionStatus;note:string;created_at:string}>;
}
export interface ActionList {items:FieldAction[];total:number;counts:{open:number;blocked:number;overdue:number};can_create:boolean}
export interface ActionOptions {can_create:boolean;people:Array<{id:string;name:string;department:string}>}
export const statusLabels:Record<ActionStatus,string> = {
  assigned:'Așteaptă confirmarea', acknowledged:'Primire confirmată', in_progress:'În lucru',
  blocked:'Blocată', completed:'Finalizată', cancelled:'Anulată',
};
export const commandLabels:Record<Command,string> = {
  acknowledge:'Confirm primirea', start:'Încep lucrarea', block:'Raportez un blocaj',
  resume:'Reiau lucrarea', complete:'Finalizez lucrarea', reassign:'Reatribuie', cancel:'Anulează acțiunea',
};
export const eventLabels:Record<Command|'assigned',string> = {
  assigned:'Acțiune atribuită', acknowledge:'Primire confirmată', start:'Lucrare începută',
  block:'Blocaj raportat', resume:'Lucrare reluată', complete:'Lucrare finalizată', reassign:'Responsabil schimbat', cancel:'Acțiune anulată',
};
export const dateTime = (value:string) => new Date(value).toLocaleString('ro-RO', {dateStyle:'short',timeStyle:'short'});
