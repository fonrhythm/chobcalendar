function ticketEventIds(records=[]){return new Set(records.filter(r=>r.kind==='task'&&/^(ticketing|开票|购票)$/.test(r.task_type||'')).map(r=>r.event_id).filter(Boolean));}
function ticketed(e,ids=new Set()){
 if(e.kind==='task')return false;
 const terms=[e.participation_label,e.participation_condition,e.participation_rules].filter(Boolean).join(' ');
 // Explicit free admission overrides inferred ticket requirements.
 if(/无需购票|無需購票|免费|免費|免票|free\s*(admission|entry)|no\s*tickets?\s*(required|needed)/i.test(terms))return false;
 if(ids.has(e.id)||ids.has(e.parent_event?.id))return true;
 if(/购票|購票|持票|ticket(?:ed|ing|[_ -]?holders?|[_ -]?required)?/i.test(terms))return true;
 if(e.activity_type==='meet')return true;
 const text=[e.activity_type,e.type,e.activity,e.name,e.title].filter(Boolean).join(' ');
 return /见面会|見面會|签售|簽售|fan[\s_-]*(con(?:cert)?|meet(?:ing)?|sign)(?![a-z])|meet[\s&_-]*and[\s&_-]*greet/i.test(text);
}
module.exports={ticketed,ticketEventIds};
