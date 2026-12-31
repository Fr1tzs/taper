(() => {
  'use strict';
  const {getSession}=window.Program;
  const {slots,stamp}=window.TrainingCalendar;
  const weighted=id=>![2,3,10,12,13,14,17].includes(id);
  const getSlot=(s,l)=>s.alternatives.find(a=>a.id===l?.chosen[s.id])||s;
  const activeSlots=(p,l)=>p.slots.map(s=>getSlot(s,l));
  const setCount=(s,l)=>l?.entries[s.id]?.filter(r=>r?.done).length||0;
  const total=(p,l)=>activeSlots(p,l).reduce((sum,s)=>sum+s.sets,0);
  const done=(p,l)=>activeSlots(p,l).reduce((sum,s)=>sum+setCount(s,l),0);
  const emptyLog=()=>({entries:{},chosen:{},notes:'',reflection:['','',''],finished:false});
  const fresh=()=>({version:1,week:1,day:0,logs:{},dates:{},archives:[],carry:{}});
  function validWeight(s,r){
    if(!weighted(s.id))return true;
    if(!r?.w||!/^\d*([.,]\d+)?$/.test(r.w))return false;
    const lb=Number(r.w.replace(',','.'));
    return Number.isFinite(lb)&&lb>=(s.id===15?0:0.01);
  }
  function validRow(s,r){
    return !!r&&/^\d{1,3}$/.test(r.r)&&+r.r>0&&validWeight(s,r);
  }
  function reconcile(p,l,day=stamp()){
    let count=0,expected=0;
    for(const s of activeSlots(p,l)){
      expected+=s.sets;
      for(const r of l.entries[s.id]||[])if(r){
        r.done=validRow(s,r);
        if(r.done)count++;
      }
    }
    if(!expected)return;
    l.finished=count===expected;
    if(l.finished)l.completedOn||=day;
    else delete l.completedOn;
  }
  function summarize(logs){
    let workouts=0,sets=0;
    for(const {week,day,key} of slots){
      const l=logs[key];if(!l)continue;
      const p=getSession(week,day);
      if(l.finished&&p.slots.length)workouts++;
      sets+=done(p,l);
    }
    return {workouts,sets};
  }
  // A small, numeric reference for the next cycle. No ink or full archive
  // reads are needed when displaying the last weight for an exercise.
  function carryForward(view){
    const carry={...view.carry};
    for(const {week,day,key} of slots){
      const l=view.logs[key];if(!l)continue;
      for(const s of activeSlots(getSession(week,day),l)){
        const rows=l.entries[s.id]?.filter(r=>r?.done);
        if(rows?.length)carry[s.id]=rows.map(({w,r})=>({w,r,done:true}));
      }
    }
    return carry;
  }
  function repeat(state,archiveKey){
    if(!archiveKey)throw Error('Archive must be saved first.');
    const next=fresh();
    next.archives=[...state.archives,{key:archiveKey,...summarize(state.logs)}];
    next.carry=carryForward(state);
    return next;
  }
  function swipe(dx,dy,width){
    if(Math.abs(dx)<Math.max(45,Math.min(105,width*.1))||Math.abs(dx)<Math.abs(dy)*1.4)return 0;
    return dx<0?1:-1;
  }
  function recognitionQueue(delay=650){
    const waiting=new Map();
    function cancel(field){
      clearTimeout(waiting.get(field)?.timer);
      waiting.delete(field);
    }
    function flush(field){
      const job=waiting.get(field);
      if(job){cancel(field);job.read()}
    }
    function schedule(field,read){
      cancel(field);
      waiting.set(field,{read,timer:setTimeout(()=>flush(field),delay)});
    }
    return {schedule,cancel,flush,get pending(){return waiting.size>0},flushAll(){for(const f of [...waiting.keys()])flush(f)},
      reset(){for(const f of [...waiting.keys()])cancel(f)}};
  }
  window.Tracker={weighted,getSlot,activeSlots,setCount,total,done,validWeight,validRow,
    emptyLog,fresh,reconcile,summarize,carryForward,repeat,swipe,recognitionQueue};
})();
