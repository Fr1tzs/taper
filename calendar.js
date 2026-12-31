(() => {
  'use strict';
  // Calendar dates label records. Only the current cycle's logs determine
  // what comes next, even when the device clock or time zone changes.
  const two=n=>String(n).padStart(2,'0');
  const stamp=(d=new Date())=>String(d.getFullYear()).padStart(4,'0')+'-'+two(d.getMonth()+1)+'-'+two(d.getDate());
  function validDate(s) {
    if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
    const n=Date.parse(s+'T00:00:00Z');
    return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===s;
  }
  function hasWork(l) {
    return Object.values(l?.entries||{}).some(rows=>Array.isArray(rows)&&rows.some(r=>r&&
      (r.w||r.r||r.done||r.ink?.w?.length||r.ink?.r?.length)));
  }
  const letter=day=>'ABCDEFG'[day];
  const slots=Array.from({length:56},(_,n)=>{
    const week=1+Math.floor(n/7),day=n%7;
    return {week,day,key:week+'-'+day};
  });
  // G is available from the schedule but never belongs to the required queue.
  const required=slots.filter(slot=>slot.day<6);
  function today(state,date=new Date()){
    const logs=state.logs||{};
    const pending=required.filter(slot=>!logs[slot.key]?.finished);
    if(!pending.length)return {...required.at(-1),stamp:stamp(date),complete:true};
    // A real draft takes precedence over empty logs created by browsing.
    // Finishing an out-of-order draft still leaves every earlier gap pending.
    const draft=slot=>hasWork(logs[slot.key]);
    const next=pending.find(slot=>slot.key===state.active&&draft(slot))
      ||pending.find(draft)||pending[0];
    return {...next,stamp:stamp(date)};
  }
  window.TrainingCalendar={today,validDate,stamp,hasWork,letter,slots};
})();
