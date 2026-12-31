(() => {
'use strict';
const { days, exercises: moves, getSession } = window.Program;
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const mod = $('#modal');
const ico=(name,size=20)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${Glyphs[name]}</svg>`;
const esc=t=>String(t??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]));
const label=(name,action,icon,extra='')=>`<button class="icon" type="button" title="${name}" aria-label="${name}" data-act="${action}" ${extra}>${ico(icon)}</button>`;
const two=n=>String(n).padStart(2,'0');
function duration(s){
  s=Math.max(0,Math.floor(s));
  return (s>=3600?Math.floor(s/3600)+':':'')+two(Math.floor(s/60)%60)+':'+two(s%60);
}
const fmt=iso=>new Date(iso).toLocaleDateString('en-US',{month:'short',day:'numeric'});
const key='taper.eight.v1';
const blank=()=>({version:1,week:1,day:0,logs:{},dates:{},auto:true,rest:null});
let state=blank(), tab='Workout', openSlot=0, filter='All', search='', pending, toastTimeout, storageOK=true, blocked=false;
const sessions=Array.from({length:56},(_,n)=>({week:1+Math.floor(n/7),day:n%7}));
const idOf=(w,d)=>w+'-'+d;
const current=()=>idOf(state.week,state.day);
const emptyLog=()=>({entries:{},chosen:{},notes:'',reflection:['','',''],elapsed:0,started:0,finished:0});
const log=()=>state.logs[current()]??=emptyLog();
const plan=()=>getSession(state.week,state.day);
const getSlot=(s,l)=>s.alternatives.find(a=>a.id===l?.chosen[s.id])||s;
const entry=(l,id,i)=>l?.entries[id]?.[i];
const reps=s=>s.min+(s.max===s.min?'':'–'+s.max)+' '+s.unit+(s.side?' / '+s.side:'');
const weighted=id=>![2,3,10,12,13,14,17].includes(id);
const activeSlots=(p,l)=>p.slots.map(s=>getSlot(s,l));
const setCount=(s,l)=>l?.entries[s.id]?.filter(r=>r?.done).length||0;
const total=(p,l)=>activeSlots(p,l).reduce((sum,s)=>sum+s.sets,0);
const done=(p,l)=>activeSlots(p,l).reduce((sum,s)=>sum+setCount(s,l),0);
const elapsed=l=>(l?.elapsed||0)+(l?.started?Math.max(0,Date.now()-l.started):0);
function pause(l){l.elapsed=elapsed(l);l.started=0}
function stopOther(){for(const l of Object.values(state.logs))if(l.started)pause(l)}
function start(){const l=log();if(!l.started&&!l.finished){stopOther();l.started=Date.now()}}
function toast(t){const box=$('#toast');box.textContent=t;box.hidden=false;clearTimeout(toastTimeout);toastTimeout=setTimeout(()=>box.hidden=true,3300)}
function alerts(){
  $('#alerts').textContent=blocked?'Saved log could not load. Export a recovery copy in Settings before restoring a backup.':
    !storageOK?'Storage unavailable. Export your log before closing the app.':
    !navigator.onLine?'Offline · Training is available. Videos need an internet connection.':'';
}
function save(){
  if(blocked)return;
  try{localStorage.setItem(key,JSON.stringify(state));storageOK=true}catch{storageOK=false}
  alerts();
}
function validate(v){
  const ok=cond=>{if(!cond)throw Error('Invalid Taper backup')};
  const obj=o=>o&&typeof o==='object'&&!Array.isArray(o);
  const time=n=>Number.isFinite(n)&&n>=0&&n<9e15;
  ok(obj(v)&&v.version===1&&obj(v.logs)&&obj(v.dates)&&typeof v.auto==='boolean');
  getSession(v.week,v.day);
  for(const [w,date] of Object.entries(v.dates))ok(/^[1-8]$/.test(w)&&typeof date==='string'&&(!date||/^\d{4}-\d{2}-\d{2}$/.test(date)));
  for(const [k,l] of Object.entries(v.logs)){
    ok(/^[1-8]-[0-6]$/.test(k)&&obj(l)&&obj(l.entries)&&obj(l.chosen)&&typeof l.notes==='string'&&l.notes.length<=4000);
    ok(Array.isArray(l.reflection)&&l.reflection.length===3&&l.reflection.every(t=>typeof t==='string'&&t.length<=4000));
    ok(time(l.started)&&time(l.finished)&&time(l.elapsed));
    const p=getSession(...k.split('-').map(Number));
    for(const [sid,n] of Object.entries(l.chosen))ok(p.slots.some(s=>String(s.id)===sid&&[s,...s.alternatives].some(a=>a.id===n)));
    for(const [id,rows] of Object.entries(l.entries)){
      const s=p.slots.flatMap(x=>[x,...x.alternatives]).find(x=>String(x.id)===id);
      ok(s&&Array.isArray(rows)&&rows.length<=s.sets);
      for(const r of rows)if(r!==null){
        ok(obj(r)&&typeof r.done==='boolean'&&[r.w,r.r].every(x=>typeof x==='string'&&x.length<=8&&/^[\d.,]*$/.test(x)));
        if(r.done)ok(validRow(s,r));
      }
    }
  }
  if(v.rest!==null)ok(obj(v.rest)&&time(v.rest.end)&&time(v.rest.left));
  return v;
}
function validRow(s,r){
  return Number.isInteger(+r?.r)&&+r.r>0&&+r.r<=999&&(!weighted(s.id)||
    (/^\d*([.,]\d+)?$/.test(r.w)&&Number.isFinite(+r.w.replace(',','.'))&&+r.w.replace(',','.')>=(s.id===15?0:0.01)&&r.w!==''));
}
try {
  const raw=localStorage.getItem(key);
  if(raw)try{state=validate(JSON.parse(raw))}catch{blocked=true}
}catch{storageOK=false}
function selectDay(w,d){
  getSession(w,d);
  state.week=w;state.day=d;
  tab='Workout';openSlot=0;
  if(log().finished)openSlot=-1;
  else {
    const i=activeSlots(plan(),log()).findIndex(s=>setCount(s,log())<s.sets);
    if(i>=0)openSlot=i;
  }
  save();render();window.scrollTo(0,0);
}
function next(){
  if(state.day===6&&state.week===8){tab='Progress';render();window.scrollTo(0,0)}
  else selectDay(state.week+(state.day===6?1:0),(state.day+1)%7);
}
const video=(id,extended=false)=>`<a class="demo ${extended?'large':''}" data-video="${id}" href="https://www.youtube.com/watch?v=${moves[id].video}" target="_blank" rel="noopener noreferrer" aria-label="Watch ${moves[id].name} on YouTube">${ico('CirclePlay',extended?23:19)}<span>${extended?'Watch on YouTube':'Demo'}</span></a>`;
function header(){
  $('#header').innerHTML=`<div class="wrap top"><button class="brand" aria-label="Taper workout" data-act="Workout"><svg width="38" height="38" viewBox="0 0 41 40" aria-hidden="true">${Glyphs.brand}</svg>TAPER</button>
  <nav>${[['Workout','Dumbbell'],['Progress','ChartNoAxesColumn'],['Library','Library']].map(([t,i])=>`<button data-act="${t}" aria-current="${tab===t?'page':'false'}">${ico(i,19)}${t}</button>`).join('')}</nav>
  <div class="tools"><button class="timer" data-act="timer" aria-label="Rest timer">${ico('Timer',20)}<span id="timerText">Rest timer</span></button>${label('Settings','settings','Settings')}</div></div>`;
}
const countWeek=w=>days.slice(0,6).filter((_,d)=>state.logs[idOf(w,d)]?.finished).length;
function weekPanel(){
  const w=state.week,p=plan(),count=countWeek(w);
  return `<aside class="schedule">
  <div class="weekhead"><div><button class="weekselect" aria-label="Choose week, week ${w} of 8" data-act="weeks">Week ${w}<span>of 8</span>${ico('ChevronDown',18)}</button>
  <div class="phase">${p.phase}${state.dates[w]?'<small>Week of '+fmt(state.dates[w]+'T12:00:00')+'</small>':''}</div></div>
  <div class="arrows">${label('Previous week','week-','ChevronLeft',w===1?'disabled':'')}${label('Next week','week+','ChevronRight',w===8?'disabled':'')}</div></div>
  <div class="daylist">${days.map((day,i)=>{
    const sess=getSession(w,i),l=state.logs[idOf(w,i)],sel=i===state.day,short=i!==6?sess.title.split(' ')[0]:sess.optional?'Light':'Rest';
    const icon=l?.finished?'CircleCheck':l?.started?'Activity':done(sess,l)?'CircleDashed':sel?'ChevronRight':'Circle';
    return `<button data-act="day" data-d="${i}" class="day ${sel?'sel':''} ${l?.finished?'finished':''}" aria-label="${day}, ${sess.title}${l?.finished?', finished':''}" aria-pressed="${sel}">
    <span>${day.slice(0,3)}</span><b class="full">${sess.title}</b><b class="short">${short}</b>${ico(icon,sel||l?.finished?20:16)}</button>`
  }).join('')}</div>
  <div class="weekly"><div>Weekly goal <strong>${count} / 6</strong></div><div class="bars">${Array.from({length:6},(_,i)=>`<i class="${i<count?'filled':''}"></i>`).join('')}</div></div>
  <button class="guide" data-act="guide">${ico('BookOpen',19)}Program guide${ico('ChevronRight',16)}</button>
  </aside>`;
}
function hero(){
  const p=plan(),l=log(),n=state.day%3,rest=!p.slots.length;
  const title=rest?'Rest day':p.optional?'Light legs & abs':['Push day','Leg day','Pull & neck'][n];
  const desc=rest?'Take a breather and review your week.':p.optional?'Quads, hamstrings & abs':['Chest, shoulders & triceps','Quads, glutes, hamstrings & calves','Back, biceps, rear delts & neck'][n];
  const time=state.week<3?'15–25':p.optional?'10–15':['25–30','30–40','25–35'][n];
  let buttons='';
  if(l.finished)buttons=`<button class="primary" data-act="next">${current()==='8-6'?'View progress':'Next day'}${ico('ArrowRight')}</button><button class="edit" data-act="edit">${ico('Pencil',16)} Edit</button>`;
  else if(!rest){
    if(!l.started)buttons=`<button class="primary" data-act="start">${ico('Play',17)} ${l.elapsed?'Resume workout':'Start workout'}</button>`;
    if(l.started||l.elapsed)buttons+=`${l.started?label('Pause workout','pause','Pause'):''}<button class="${l.started?'primary':'edit'}" data-act="finish">${ico('Check',18)}Finish</button>`;
  }
  return `<section class="hero"><div class="kicker"><i></i> ${days[state.day]} <em>/</em> DAY ${two((state.week-1)*7+state.day+1)}</div><h1>${title}</h1><p>${desc}</p>
  ${rest&&!l.finished?'':`<div class="heroButtons">${buttons}<span class="time">${ico(l.finished?'CircleCheck':'Clock',17)}${l.finished?'Completed':l.started||l.elapsed?`<span id="elapsed">${duration(elapsed(l)/1000)}</span>`:time+' min'}</span></div>`}</section>`;
}
function previous(id){
  const before=(state.week-1)*7+state.day;
  for(let i=before-1;i>=0;i--){
    const w=1+Math.floor(i/7),d=i%7,l=state.logs[idOf(w,d)];
    if(!l?.entries[id]||!activeSlots(getSession(w,d),l).some(s=>s.id===id))continue;
    if(l.entries[id].some(r=>r?.done))return l.entries[id];
  }
  return [];
}
function setRows(s,l,slot){
  const prev=previous(s.id),w=weighted(s.id),sec=s.unit==='sec';
  return `<div class="setgrid"><div class="setlabels setrow"><span>Set</span><span>Previous</span><span>${w?'Lb / DB':sec?'Type':'Load'}</span><span>${sec?'Sec':'Reps'}${s.side?' / '+s.side:''}</span><span>Done</span></div>
  ${Array.from({length:s.sets},(_,i)=>{
    const r=entry(l,s.id,i),prior=prev[i]?.done?prev[i]:null;
    const prevLabel=prior?(w?esc(prior.w)+' × ':'')+esc(prior.r)+(sec?'s':''):'—';
    function box(field,aria,value,hint){return `<input aria-label="${moves[s.id].name} set ${i+1} ${aria}" data-field="${field}" data-row="${i}" data-id="${s.id}" inputmode="${field==='w'?'decimal':'numeric'}" type="text" autocomplete="off" maxlength="${field==='w'?6:3}" value="${esc(value)}" placeholder="${hint}" ${r?.done||l.finished?'readonly':''}>`}
    return `<div class="setrow ${r?.done?'logged':''}"><b>${i+1}</b><span>${prevLabel}</span>
      ${w?box('w','pounds per dumbbell',r?.w,'—'):`<span class="bw">${sec?'Hand':'BW'}</span>`}
      ${box('r',sec?'seconds':'repetitions',r?.r,sec?s.min:'—')}
      <button class="tick" data-act="set" data-i="${slot}" data-row="${i}" aria-pressed="${!!r?.done}" aria-label="${r?.done?'Uncheck':'Complete'} set ${i+1} for ${moves[s.id].name}" ${l.finished?'disabled':''}>${ico('Check',22)}</button>
    </div>`
  }).join('')}</div>`
}
function exerciseCard(base,i){
  const l=log(),s=getSlot(base,l),m=moves[s.id],expanded=i===openSlot,checked=setCount(s,l);
  return `<article class="lift ${expanded?'expanded':''} ${checked===s.sets?'complete':''}" id="lift${i}">
  <div class="liftHead"><button data-act="expand" data-i="${i}" class="liftName" aria-expanded="${expanded}"><span class="number">${checked===s.sets?ico('CircleCheck',25):two(i+1)}</span>
  <div><h3>${m.name}</h3><div class="target">${s.sets} sets × ${reps(s)} <span>·</span> ${duration(s.rest).slice(1)} rest</div></div></button>
  ${base.alternatives.length&&!l.finished?label('Swap '+m.name,'swap','ArrowLeftRight',`data-i="${i}"`):''}${video(s.id)}${label((expanded?'Collapse ':'Expand ')+m.name,'expand',expanded?'ChevronUp':'ChevronDown',`data-i="${i}"`)}
  </div>
  ${expanded?`<div class="liftBody">${setRows(s,l,i)}
  <div class="cue">${ico('Info',17)}<span>${m.cue}</span></div></div>`:''}
  </article>`;
}
function workout(){
  const p=plan(),l=log(),rest=!p.slots.length;
  const active=Object.entries(state.logs).find(([k,x])=>x.started&&k!==current());
  const continuation=active?`<button class="ongoing" data-act="jump" data-key="${active[0]}">${ico('Activity')} Return to active workout · Week ${active[0][0]}, ${days[+active[0][2]]} ${ico('ArrowRight')}</button>`:'';
  const checkin=`<section class="panel reflections"><h2>Weekly check-in</h2>${['Which lift felt easier?','Any soreness by the next session?','What will you adjust next week?'].map((q,i)=>`<label>${q}<textarea data-ref="${i}" maxlength="4000" rows="2" placeholder="Add a note…">${esc(l.reflection[i])}</textarea></label>`).join('')}${!l.finished?'<button data-act="checkin" class="primary">Finish check-in</button>':''}</section>`;
  const lifts=`<div class="listhead"><h2>Exercises <small>${p.slots.length}</small></h2><div class="progressText">${done(p,l)} / ${total(p,l)} sets <progress aria-label="Sets completed" value="${done(p,l)}" max="${total(p,l)}"></progress></div></div>
  ${p.slots.map(exerciseCard).join('')}
  <div class="effort">${ico('Target',19)}${p.effort}${p.optional?' · Optional session':''}<button data-act="guide">Training tips ${ico('ChevronRight',16)}</button></div>
  ${!l.finished&&(l.elapsed||l.started)?'<button class="finish" data-act="finish">Finish workout '+ico('Check',19)+'</button>':''}
  <details class="notes" ${l.notes?'open':''}><summary>${ico('NotebookPen',19)}Session notes${ico('ChevronDown',18)}</summary><textarea maxlength="4000" aria-label="Session notes" data-notes rows="3" placeholder="How did it feel?">${esc(l.notes)}</textarea></details>`;
  return `<div class="training">${weekPanel()}<div class="session">${continuation}${hero()}${rest?checkin:lifts}</div></div>`;
}

function libraryCards(){
  const subset=moves.filter(m=>(filter==='All'||filter===m.group)&&[m.name,m.muscles,m.equipment].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  return subset.map(m=>`<article class="panel reference"><div class="eyebrow">${m.group}</div><h3>${m.name}</h3><small>${m.muscles} · ${m.equipment}</small><p>${m.cue}</p>
  <div>${video(m.id)} <small>${esc(m.channel)}</small></div></article>`).join('')||'<p class="empty">No matching exercise. Try a muscle group or a shorter name.</p>';
}
function library(){
  return `<div class="page"><div class="pageTitle"><div><div class="eyebrow">18 video demonstrations</div><h1>Exercise library</h1></div>
  <label class="search">${ico('Search',20)}<input id="find" type="search" aria-label="Search exercises" placeholder="Exercise or muscle" value="${esc(search)}"></label></div>
  <div class="filters">${['All',...new Set(moves.map(m=>m.group))].map(t=>`<button data-act="filter" data-group="${t}" aria-pressed="${filter===t}">${t}</button>`).join('')}</div>
  <div class="library">${libraryCards()}</div></div>`;
}
function historyFor(id){
  const data=[];
  for(const {week:w,day:d} of sessions){
    const l=state.logs[idOf(w,d)];if(!l)continue;
    const s=activeSlots(getSession(w,d),l).find(s=>s.id===id);
    if(!s||!setCount(s,l))continue;
    const rows=l.entries[id].filter(r=>r?.done);
    data.push(`<button class="past" data-act="jump" data-key="${idOf(w,d)}"><b>W${w} · ${days[d].slice(0,3)}</b><span>${rows.map(r=>(weighted(id)?esc(r.w)+' lb × ':'')+esc(r.r)+(id===10?'s':'')).join('  /  ')}</span>${ico('ChevronRight',17)}</button>`);
  }
  return data.reverse().join('')||'<p class="empty">Check off a set to see your exercise history here.</p>';
}
let historyId=0;
function progress(){
  const tally=sessions.map(({week,day})=>{
    const p=getSession(week,day),l=state.logs[idOf(week,day)];
    return {key:idOf(week,day),n:done(p,l),finished:!!l?.finished,training:!!p.slots.length,w:week,d:day}
  });
  const completed=tally.filter(t=>t.finished&&t.training).length;
  const sum=tally.reduce((a,b)=>a+b.n,0);
  return `<div class="page"><div class="pageTitle"><div><div class="eyebrow">Eight-week program</div><h1>Progress</h1></div><button class="secondary" data-act="export">${ico('Download',19)}Export log</button></div>
  <div class="tracking"><section class="panel"><h2>Weekly training</h2><p>${completed} workouts finished · ${sum} sets logged</p>
  <div class="matrix"><div></div>${days.map(d=>`<span>${d.slice(0,2)}</span>`).join('')}
  ${tally.map(t=>`${t.d===0?`<b>W${t.w}</b>`:''}<button data-act="jump" data-key="${t.key}" aria-label="Week ${t.w} ${days[t.d]}, ${t.finished?'complete':t.n+' logged'}" class="${t.finished?'achieved':t.n?'underway':''} ${t.key===current()?'picked':''}">${t.finished?ico('Check',16):t.n||(!t.training?'R':'·')}</button>`).join('')}</div>
  <small>Tap a day to view it. Numbers show sets in progress. R marks rest days.</small></section>
  <section class="panel"><h2>Exercise history</h2><p>Completed sets by session</p>
  <select id="history" aria-label="Exercise history">${moves.map(m=>`<option value="${m.id}" ${m.id===historyId?'selected':''}>${m.name}</option>`).join('')}</select><div id="sessions">${historyFor(historyId)}</div></section></div></div>`;
}
function render(){
  header();
  $('#content').className='wrap '+tab.toLowerCase();
  $('#content').innerHTML=tab==='Workout'?workout():tab==='Progress'?progress():library();
  alerts();paintTimer();
}
function dialog(title,body){
  mod.innerHTML=`<div class="modalHead"><h2 id="modalTitle">${title}</h2>${label('Close','close','X')}</div><div class="modalBody">${body}</div>`;
  if(!mod.open)mod.showModal();
  mod.scrollTop=0;
}
function weeks(){
  dialog('Choose week',`<div class="weekGrid">${Array.from({length:8},(_,n)=>{
    const w=n+1;
    return `<button data-act="week" data-w="${w}" class="choice ${w===state.week?'chosen':''}"><b>Week ${w}</b><small>${getSession(w,0).phase}</small><span>${countWeek(w)} / 6 finished</span></button>`
  }).join('')}</div>
  <label class="date">Week ${state.week} starts <input type="date" id="weekDate" value="${esc(state.dates[state.week])}"></label><small>Optional date for your log. Change weeks manually at your own pace.</small>`);
}
function settings(){
  dialog('Settings',`<label class="toggle">Start a rest timer after each set <input type="checkbox" id="auto" ${state.auto?'checked':''}></label>
  <h3>Save your training</h3><p>Weights, reps and notes stay in this app on this device. Export a backup before clearing site data, switching devices or moving from Safari to the Home Screen app.</p>
  <div class="row"><button class="secondary" data-act="export">${ico('Download',18)}Export log</button><button class="secondary" data-act="restore">${ico('Upload',18)}Restore log</button></div>
  <h3>Install on iPad</h3><p>In Safari, tap Share, then Add to Home Screen. Look in View More if needed. Enable Open as Web App if available and tap Add.</p>
  <p id="cacheable">Checking offline status…</p><button data-act="guide" class="secondary">${ico('BookOpen',18)}Program guide</button> <a class="licenses" href="./notices.txt" target="_blank" rel="noopener">Credits</a>`);
  const el=$('#cacheable');
  (async()=>{
    let ready=false;
    try{ready=!!navigator.serviceWorker?.controller&&!!await caches.match(new URL('./index.html',location.href).href)}catch{}
    el.textContent=ready?'Offline training is ready. Videos open on YouTube and need internet.':'Connect to the website and refresh to enable offline training. Videos need internet.';
  })();
}
function guide(){
  dialog('Program guide',`<h3>Eight weeks, three workouts</h3><p>Repeat Push, Legs, then Pull & neck twice each week. Start with an easy warm-up set. If you miss a day, resume where you left off. Avoid doubling up.</p>
  <h3>Weeks 1–2 · Learn the lifts</h3><p>Start with two working sets. Leave about three clean reps in reserve. Use Sunday to rest and check in.</p>
  <h3>Weeks 3–4 · Build volume</h3><p>Add the listed sets if recovered. Leave two good reps in reserve. Sunday is optional, with three reps to spare.</p>
  <h3>Weeks 5–8 · Add reps or weight</h3><p>Leave one or two clean reps in reserve. If recovery suffers, go back to the previous number of sets. Once you hit the top of the range in every set with good form, add the smallest weight increment. At 50 lb, add reps or use a harder variation.</p>
  <h3>Log one set at a time</h3><p>Enter pounds per dumbbell and reps. For a single-sided move, do both sides before checking the set and record reps per side. BW means bodyweight. Rest 2–3 minutes on big lifts and 1–2 minutes on smaller exercises.</p>
  <h3>Neck holds</h3><p>Use gentle hand pressure only. Breathe normally and keep your head still. Log seconds per side. Skip if you have neck problems or a recent injury until cleared by a clinician. Stop and seek medical advice for pain, dizziness, tingling or numbness.</p>
  <p>Demos are for form. Follow your log for sets and reps.</p>`);
}
function exportLog(){
  const snapshot=JSON.parse(JSON.stringify(state));
  for(const l of Object.values(snapshot.logs))if(l.started)pause(l);
  snapshot.rest=null;
  const raw=blocked?localStorage.getItem(key):JSON.stringify(snapshot,null,2);
  const u=URL.createObjectURL(new Blob([raw],{type:'application/json'})),a=document.createElement('a');
  a.download='taper-'+new Date().toISOString().slice(0,10)+'.json';a.href=u;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);
}
$('#restore').addEventListener('change',async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  try{
    if(f.size>2000000)throw Error();
    pending=validate(JSON.parse(await f.text()));
    dialog('Restore log?',`<p>This will replace the log on this device with your backup from week ${pending.week}. You can export your current log first.</p><div class="row"><button class="secondary" data-act="export">Export current log</button><button class="primary" data-act="replace">Restore backup</button></div>`)
  }catch{pending=null;dialog('Cannot restore log','<p>Select a valid Taper JSON backup. Your existing log is unchanged.</p>')}
});
function timerLeft(){
  const t=state.rest;
  return !t?0:t.end?Math.max(0,Math.ceil((t.end-Date.now())/1000)):t.left;
}
function timerDialog(){
  dialog('Rest timer',`<div class="presets">${[30,60,90,120,150,180].map(n=>`<button class="choice" data-act="preset" data-n="${n}">${duration(n)}</button>`).join('')}</div><p>Choose a duration to ${state.rest?'restart':'start'} the timer. Change automatic rests in Settings.</p>`);
}
function beginRest(sec){state.rest=sec?{end:Date.now()+1000*sec,left:0}:null;save();paintTimer()}
function paintTimer(){
  const t=state.rest,bar=$('#restbar'),tt=$('#timerText');
  if(!tt)return;
  tt.textContent=t?duration(timerLeft()):'Rest timer';
  if(!t){bar.innerHTML='';document.body.classList.remove('resting');return}
  document.body.classList.add('resting');
  const left=timerLeft();
  bar.innerHTML=`<div class="clockbox"><b>${ico('Timer',22)}<span id="remaining">${left?duration(left):'Rest done'}</span></b>
  ${left?`<button data-act="more">+15s</button>${label(t.end?'Pause rest':'Resume rest','hold',t.end?'Pause':'Play')}`:''}
  <button data-act="skip">${left?'Skip':'Dismiss'}${ico(left?'SkipForward':'Check',17)}</button></div>`;
}
setInterval(()=>{
  if($('#elapsed'))$('#elapsed').textContent=duration(elapsed(log())/1000);
  if(state.rest){
    const n=timerLeft();
    if(!n&&$('#remaining')?.textContent!=='Rest done')paintTimer();
    else if(n&&$('#remaining'))$('#remaining').textContent=duration(n);
    if($('#timerText'))$('#timerText').textContent=duration(n);
  }
},400);
function chooseSwap(i){
  const base=plan().slots[i],s=getSlot(base,log());
  dialog('Swap exercise',`<p>Choose one movement for this session. Switching back restores any sets already entered.</p>${[base,...base.alternatives].map(a=>`<div class="swaprow"><button data-act="choose" data-id="${a.id}" data-base="${base.id}" class="choice ${a.id===s.id?'chosen':''}"><b>${moves[a.id].name}</b><small>${a.sets} sets × ${reps(a)}</small></button>${video(a.id)}</div>`).join('')}`);
}
function mark(i,j){
  const l=log(),p=plan(),s=getSlot(p.slots[i],l),r=entry(l,s.id,j);
  if(l.finished)return;
  if(r?.done){r.done=false;state.rest=null}
  else {
    if(!validRow(s,r)){
      const needW=weighted(s.id)&&(!r?.w||!Number.isFinite(+r.w.replace(',','.'))||(+r.w.replace(',','.')===0&&s.id!==15));
      const name=needW?'weight per dumbbell':s.id===10?'seconds per side':'rep count';
      const field=$(`[data-row="${j}"][data-field="${needW?'w':'r'}"]`);
      field?.focus();field?.setAttribute('aria-invalid','true');toast('Enter a valid '+name+' first.');return;
    }
    start();r.done=true;
    if(setCount(s,l)===s.sets){
      const nextOpen=activeSlots(p,l).findIndex(x=>setCount(x,l)<x.sets);
      if(nextOpen>=0)openSlot=nextOpen;
    }
    if(state.auto)beginRest(done(p,l)===total(p,l)?0:s.rest);
  }
  save();render();
}
function finish(){
  const p=plan(),l=log();
  if(!done(p,l)){toast('Check off a set before finishing.');return}
  const missing=total(p,l)-done(p,l);
  dialog('Finish workout?',`<p>${done(p,l)} of ${total(p,l)} sets completed. ${missing?'Unchecked sets stay in the log and won’t count toward progress.':'Your sets and session notes are saved on this device.'}</p><div class="row"><button class="secondary" data-act="close">Keep going</button><button class="primary" data-act="confirm">Finish workout</button></div>`)
}
function closeModal(){if(mod.open)mod.close()}
function finishNow(){
  closeModal();const l=log();if(l.started)pause(l);
  l.finished=Date.now();state.rest=null;openSlot=-1;save();render();window.scrollTo(0,0);toast(plan().slots.length?'Workout saved':'Check-in saved')
}
function updateScreen(){save();render()}
document.addEventListener('input',e=>{
  const el=e.target,d=el.dataset;
  if(el.id==='find'){search=el.value;$('.library').innerHTML=libraryCards();return}
  if(d.field){
    const list=log().entries[d.id]??=[];
    const r=list[d.row]??={r:'',w:'',done:false};
    if(r.done||log().finished)return;
    el.removeAttribute('aria-invalid');
    el.value=d.field==='w'?el.value.replace(/[^\d.,]/g,'').replace(',','.').replace(/(\..*)\./g,'$1'):el.value.replace(/\D/g,'');
    r[d.field]=el.value;
  }else if(d.ref!==undefined)log().reflection[d.ref]=el.value;
  else if(d.notes!==undefined)log().notes=el.value;
  else return;
  save();
});
document.addEventListener('change',e=>{
  const x=e.target;
  if(x.id==='auto'){state.auto=x.checked;save()}
  if(x.id==='weekDate'){state.dates[state.week]=x.value;updateScreen()}
  if(x.id==='history'){historyId=+x.value;$('#sessions').innerHTML=historyFor(historyId)}
});
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-act]');
  if(e.target.closest('[data-video]')&&!navigator.onLine){e.preventDefault();toast('Reconnect to open YouTube.');return}
  if(!b)return;
  const d=b.dataset,a=d.act,i=+d.i;
  switch(a){
    case 'Workout':case 'Library':case 'Progress':tab=a;render();window.scrollTo(0,0);break;
    case 'day':selectDay(state.week,+d.d);break;
    case 'week+':case 'week-':selectDay(state.week+(a==='week+'?1:-1),state.day);break;
    case 'week':closeModal();selectDay(+d.w,state.day);break;
    case 'weeks':weeks();break;
    case 'jump':selectDay(...d.key.split('-').map(Number));break;
    case 'next':next();break;
    case 'start':start();if(openSlot===-1)openSlot=0;updateScreen();break;
    case 'pause':pause(log());updateScreen();break;
    case 'edit':log().finished=0;openSlot=0;updateScreen();break;
    case 'expand':openSlot=openSlot===i?-1:i;render();if(openSlot>=0){
      const box=$('#lift'+i);if(box.getBoundingClientRect().top<0||box.getBoundingClientRect().bottom>innerHeight-75)box.scrollIntoView({block:'center'});
    }break;
    case 'swap':chooseSwap(i);break;
    case 'choose':log().chosen[d.base]=+d.id;openSlot=plan().slots.findIndex(x=>x.id===+d.base);closeModal();updateScreen();break;
    case 'set':mark(i,+d.row);break;
    case 'finish':finish();break;
    case 'checkin':case 'confirm':finishNow();break;
    case 'close':closeModal();break;
    case 'guide':guide();break;
    case 'timer':timerDialog();break;
    case 'preset':closeModal();beginRest(+d.n);break;
    case 'skip':beginRest(0);break;
    case 'more':if(state.rest.end)beginRest(timerLeft()+15);else {state.rest.left+=15;save();paintTimer()}break;
    case 'hold':if(state.rest.end){state.rest={left:timerLeft(),end:0};save();paintTimer()}else beginRest(timerLeft());break;
    case 'settings':settings();break;
    case 'export':exportLog();break;
    case 'restore':$('#restore').click();break;
    case 'replace':if(pending){state=pending;blocked=false;pending=null;for(const l of Object.values(state.logs))l.started=0;state.rest=null;closeModal();selectDay(state.week,state.day);toast('Backup restored')}break;
    case 'filter':filter=d.group;render();break;
  }
});
window.addEventListener('online',alerts);
window.addEventListener('offline',alerts);
window.addEventListener('storage',e=>{
  if(e.key===key&&e.newValue){
    try{state=validate(JSON.parse(e.newValue));openSlot=0;render()}catch{toast('Another tab changed your log. Reload to review.')}
  }
});
mod.addEventListener('click',e=>{if(e.target===mod){const r=mod.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeModal()}});
if(log().finished)openSlot=-1;
render();
if('serviceWorker' in navigator&&location.protocol!=='file:'){
  navigator.serviceWorker.register('./sw.js',{scope:'./'}).catch(()=>toast('Offline setup failed. Reconnect and reload to retry.'));
}
})();
