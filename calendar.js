(() => {
  'use strict';
  // Use days on the device's local calendar. Training weeks have six
  // workouts and one recovery day, independent of the calendar week.
  const two=n=>String(n).padStart(2,'0');
  const stamp=(d=new Date())=>String(d.getFullYear()).padStart(4,'0')+'-'+two(d.getMonth()+1)+'-'+two(d.getDate());
  function validDate(s) {
    if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
    const n=Date.parse(s+'T00:00:00Z');
    return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===s;
  }
  const nextDate=s=>new Date(Date.parse(s+'T00:00:00Z')+86400000).toISOString().slice(0,10);
  function hasWork(l) {
    return !!l&&Object.values(l.entries).some(rows=>rows.some(r=>r&&
      (r.w||r.r||r.done||r.ink?.w?.length||r.ink?.r?.length)));
  }
  const days=Array.from({length:56},(_,n)=>{
    const week=1+Math.floor(n/7),day=n%7;
    return {week,day,key:week+'-'+day};
  });
  function today(state,date=new Date()){
    const now=stamp(date);
    const make=(slot,extra)=>({...slot,stamp:now,...extra});
    const log=slot=>state.logs[slot.key];
    // Browsing a different day never moves the queue. Only actual entries
    // or explicitly revisiting a completed workout for editing can do so.
    const active=days.find(d=>d.key===state.active);
    if(active&&!log(active)?.finished&&hasWork(log(active))&&
       (active.day!==6||log(active).workedOn===now))return make(active);
    // A completed workout remains on the home screen for the rest of today.
    const completed=days.filter(d=>log(d)?.finished&&log(d).completedOn===now);
    if(completed.length)return make(completed.find(d=>d.key===state.lastFinished)||completed.at(-1));
    // Older versions stored day slots and even empty logs when merely viewed.
    // Preserve real partial workouts but never turn an empty log into a start.
    const partial=days.find(d=>d.day<6&&!log(d)?.finished&&hasWork(log(d)));
    if(partial)return make(partial);
    for(let i=0;i<56;i+=7){
      const required=days.slice(i,i+6);
      const pending=required.find(d=>!log(d)?.finished);
      if(pending)return make(pending);
      const recovery=days[i+6];
      const last=required.map(d=>log(d).completedOn).filter(Boolean).sort().at(-1);
      // If the app was closed for several days the intervening rest already
      // happened. Neither the reflection nor the light session blocks progress.
      if(last&&nextDate(last)===now&&!log(recovery)?.finished)return make(recovery);
    }
    return make(days.at(-1),{complete:true});
  }
  window.TrainingCalendar={today,validDate,stamp,hasWork};
})();
