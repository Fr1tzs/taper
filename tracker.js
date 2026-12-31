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
  const fresh=()=>({version:1,week:1,day:0,logs:{},dates:{},archives:[],carry:{},carryVersion:2});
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
  // A missing set stays in its original position. Retain the prescribed
  // length so a session with skipped sets cannot imply a weight increase.
  function matchingRows(s,l){
    const rows=l?.entries[s.id];
    if(!rows?.some(r=>r?.done))return null;
    return Array.from({length:s.sets},(_,j)=>{
      const r=rows[j];
      return r?.done&&validRow(s,r)?{w:r.w,r:r.r,done:true}:null;
    });
  }
  function previous(view,id){
    const before=(view.week-1)*7+view.day;
    for(let i=before-1;i>=0;i--){
      const {week,day,key}=slots[i],l=view.logs[key];
      if(!l?.entries[id])continue;
      const s=activeSlots(getSession(week,day),l).find(item=>item.id===id);
      const rows=s&&matchingRows(s,l);
      if(rows)return rows;
    }
    return view.carry?.[id]||[];
  }
  function nextSetCount(view,s){
    const start=(view.week-1)*7+view.day;
    for(let i=start+1;i<slots.length;i++){
      const {week,day}=slots[i];
      const match=getSession(week,day).slots.flatMap(x=>[x,...x.alternatives]).find(x=>x.id===s.id);
      if(match)return match.sets;
    }
    return s.sets;
  }
  // Double progression. Never prescribe a specific plate size or a jump
  // mid-exercise. The user still checks technique and reps in reserve.
  function progression(s,prevRows=[],currentRows=[],nextSets=s.sets){
    const result=(kind,text)=>({kind,text});
    if(!weighted(s.id)||s.unit==='sec')return result('none','');
    const started=currentRows.some(r=>r&&(r.w||r.r||r.ink?.w?.length||r.ink?.r?.length));
    const rows=started?currentRows:prevRows;
    const expected=started?s.sets:rows.length;
    const target=s.max;
    const sets=Array.from({length:expected},(_,i)=>rows[i]);
    const goal='Build to '+target+' clean reps on every set before adding weight.';
    if(!sets.length||sets.some(r=>!r?.done||!validRow(s,r)))return result('build',goal);
    const loads=sets.map(r=>Number(r.w.replace(',','.')));
    const weight=loads[0];
    const when=started?'Next time':'This time';
    if(loads.some(lb=>lb>50))return result('cap','Check the entry. Record pounds per dumbbell, up to 50 lb.');
    if(loads.some(lb=>lb!==weight))return result('mixed','Weights varied. Try one comfortable weight across all sets first.');
    if(weight===0)return result('build','Keep using bodyweight until all sets feel controlled.');
    const count=started?nextSets:s.sets;
    const low=sets.find(r=>Number(r.r)<s.min);
    if(low)return result('hold','Stay at '+weight+' lb or go lighter to reach '+s.min+' clean reps per set.');
    if(count>expected)return result('volume',when+' · Keep '+weight+' lb while you build to '+count+' sets.');
    const short=sets.findIndex(r=>Number(r.r)<target);
    if(short>=count)return result('hold',when+' · Keep '+weight+' lb and aim for '+target+' reps per set.');
    if(short>=0)return result('hold',when+' · Keep '+weight+' lb. Aim for '+(Number(sets[short].r)+1)+' reps on set '+(short+1)+'.');
    if(weight===50)return result('cap','At the 50 lb limit. Try an extra clean rep or a harder variation.');
    return result('increase',when+' · If you had clean reps left, go one small step above '+weight+' lb.');
  }
  // Store only the numeric reference when starting a new cycle.
  function carryForward(view){
    const carry={...view.carry};
    for(const {week,day,key} of slots){
      const l=view.logs[key];if(!l)continue;
      for(const s of activeSlots(getSession(week,day),l)){
        const rows=matchingRows(s,l);
        if(rows)carry[s.id]=rows;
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
    emptyLog,fresh,reconcile,summarize,carryForward,repeat,swipe,recognitionQueue,
    previous,nextSetCount,progression};
})();
