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
const cal=window.TrainingCalendar;
let currentDate='';
const fmt=iso=>new Date(iso).toLocaleDateString('en-US',{month:'short',day:'numeric'});
const key='taper.eight.v1';
const blank=()=>({version:1,week:1,day:0,logs:{},dates:{}});
let state=blank(), tab='Workout', filter='All', search='', pending, toastTimeout, storageOK=true, blocked=false;
const sessions=Array.from({length:56},(_,n)=>({week:1+Math.floor(n/7),day:n%7}));
const idOf=(w,d)=>w+'-'+d;
const current=()=>idOf(state.week,state.day);
const emptyLog=()=>({entries:{},chosen:{},notes:'',reflection:['','',''],finished:false});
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
  ok(obj(v)&&v.version===1&&obj(v.logs)&&obj(v.dates));
  getSession(v.week,v.day);
  if(v.anchor!==undefined)ok(cal.validDate(v.anchor));
  if(v.restDate!==undefined)ok(cal.validDate(v.restDate));
  for(const field of ['active','lastFinished'])if(v[field]!==undefined)ok(typeof v[field]==='string'&&/^[1-8]-[0-6]$/.test(v[field]));
  delete v.auto;delete v.rest;
  for(const [w,date] of Object.entries(v.dates))ok(/^[1-8]$/.test(w)&&typeof date==='string'&&(!date||/^\d{4}-\d{2}-\d{2}$/.test(date)));
  for(const [k,l] of Object.entries(v.logs)){
    ok(/^[1-8]-[0-6]$/.test(k)&&obj(l)&&obj(l.entries)&&obj(l.chosen)&&typeof l.notes==='string'&&l.notes.length<=4000);
    ok(Array.isArray(l.reflection)&&l.reflection.length===3&&l.reflection.every(t=>typeof t==='string'&&t.length<=4000));
    ok(typeof l.finished==='boolean'||time(l.finished));
    delete l.started;delete l.elapsed;
    if(l.completedOn!==undefined)ok(cal.validDate(l.completedOn));
    if(l.workedOn!==undefined)ok(cal.validDate(l.workedOn));
    if(!l.completedOn&&typeof l.finished==='number'&&l.finished>1e11&&l.finished<253402214400000)l.completedOn=cal.stamp(new Date(l.finished));
    if(l.noteInk!==undefined)ok(Ink.valid(l.noteInk,true));
    const p=getSession(...k.split('-').map(Number));
    for(const [sid,n] of Object.entries(l.chosen))ok(p.slots.some(s=>String(s.id)===sid&&[s,...s.alternatives].some(a=>a.id===n)));
    for(const [id,rows] of Object.entries(l.entries)){
      const s=p.slots.flatMap(x=>[x,...x.alternatives]).find(x=>String(x.id)===id);
      ok(s&&Array.isArray(rows)&&rows.length<=s.sets);
      for(const r of rows)if(r!==null){
        ok(obj(r)&&typeof r.done==='boolean'&&[r.w,r.r].every(x=>typeof x==='string'&&x.length<=8&&/^[\d.,]*$/.test(x)));
        if(r.ink!==undefined)ok(obj(r.ink)&&Object.entries(r.ink).every(([f,a])=>['w','r'].includes(f)&&Ink.valid(a)));
        if(r.done)ok(validRow(s,r));
      }
    }
  }
  return v;
}
function validWeight(s,r){
  if(!weighted(s.id))return true;
  if(!r?.w||!/^\d*([.,]\d+)?$/.test(r.w))return false;
  const lb=Number(r.w.replace(',','.'));
  return Number.isFinite(lb)&&lb>=(s.id===15?0:0.01);
}
function validRow(s,r){
  return Number.isInteger(+r?.r)&&+r.r>0&&+r.r<=999&&validWeight(s,r);
}
try {
  const raw=localStorage.getItem(key);
  if(raw)try{state=validate(JSON.parse(raw))}catch{blocked=true}
}catch{storageOK=false}
function selectDay(w,d){
  getSession(w,d);
  state.week=w;state.day=d;
  tab='Workout';log();
  save();render();window.scrollTo(0,0);
}
function noteActivity(l){
  state.active=current();l.workedOn=cal.stamp();
  delete state.restDate;
}
function complete(l){
  l.finished=true;
  l.completedOn=l.completedOn||cal.stamp();
  state.lastFinished=current();
  if(state.active===current())delete state.active;
  delete state.restDate;
}
function goToday(){
  delete state.previewFinal;
  const t=cal.today(state);
  currentDate=t.stamp;
  selectDay(t.week,t.day);
}
function dateChanged(event){
  if(document.hidden||Ink.busy()||mod.open||$('#demoDialog')?.open)return;
  if(tab!=='Workout')return;
  const today=cal.today(state);
  const resume=event?.type==='pageshow'||event?.type==='visibilitychange';
  if(today.stamp===currentDate&&(!resume||current()===idOf(today.week,today.day)))return;
  if(!resume&&document.activeElement?.matches('textarea,input'))return;
  goToday();
}
const video=id=>`<button type="button" class="demo" data-video="${id}" aria-label="Watch ${esc(moves[id].name)} demo">${ico('CirclePlay',19)}<span>Demo</span></button>`;
const slotName=(w,d)=>d===6?(getSession(w,d).optional?'Light':'Rest'):['Push','Legs','Pull'][d%3];
const countWeek=w=>days.slice(0,6).filter((_,d)=>state.logs[idOf(w,d)]?.finished).length;
const formatDay=iso=>new Date(iso+'T12:00:00').toLocaleDateString('en-US',{weekday:'long',month:'short',day:'numeric'});
function header(){
  const today=cal.today(state);
  const weeks=tab!=='Workout'?'':`<div class="weekbar" role="group" aria-label="Training week"><strong>Week</strong>
    ${Array.from({length:8},(_,i)=>{
      const w=i+1,count=countWeek(w);
      return `<button data-act="week" data-w="${w}" aria-label="Week ${w}, ${count} of 6 workouts complete" aria-pressed="${state.week===w}" ${today.week===w?'aria-current="step"':''} class="${count===6?'complete':''}">${w}</button>`;
    }).join('')}</div>`;
  $('#header').innerHTML=`<div class="wrap top"><button class="brand" aria-label="Taper workout" data-act="Workout"><svg width="38" height="38" viewBox="0 0 41 40" aria-hidden="true">${Glyphs.brand}</svg>TAPER</button>
  <nav>${[['Workout','Dumbbell'],['Progress','ChartNoAxesColumn'],['Library','Library']].map(([t,i])=>`<button data-act="${t}" aria-current="${tab===t?'page':'false'}">${ico(i,21)}${t}</button>`).join('')}</nav>
  ${weeks}${label('Settings','settings','Settings')}</div>`;
}
function weekPanel(){
  const w=state.week,t=cal.today(state);
  return `<div class="daylist" role="group" aria-label="Workouts in week ${w}">${days.map((_,i)=>{
    const sess=getSession(w,i),l=state.logs[idOf(w,i)],here=t.week===w&&t.day===i;
    return `<button data-act="day" data-d="${i}" ${here?'aria-current="step"':''} class="day ${l?.finished?'finished':''}" aria-label="Day ${i+1}, ${sess.title}${l?.finished?', finished':here?', today':''}" aria-pressed="${i===state.day}">
    <span>Day ${i+1}</span><b>${slotName(w,i)}</b>${l?.finished?ico('Check',17):''}</button>`
  }).join('')}</div>`;
}
function hero(){
  const p=plan(),l=log(),n=state.day%3,rest=!p.slots.length;
  const title=rest?'Rest day':p.optional?'Light legs & abs':['Push day','Leg day','Pull & neck'][n];
  const desc=rest?'Take a breather and review your week.':p.optional?'Optional · Quads, hamstrings & abs':['Chest, shoulders & triceps','Quads, glutes, hamstrings & calves','Back, biceps, rear delts & neck'][n];
  const today=cal.today(state),here=today.key===current();
  const when=l.finished?('Completed'+(l.completedOn?' · '+formatDay(l.completedOn):'')):here&&!today.complete?formatDay(today.stamp):'Week '+state.week+' · Day '+(state.day+1);
  let action='';
  if(!here)action=`<button class="edit" data-act="Workout">${ico('ArrowLeft',20)}Today</button>`;
  else if(!l.finished&&!rest&&!p.optional)action=`<button class="edit" data-act="defer">${ico('CalendarDays',20)}Rest today</button>`;
  return `<section class="hero">
  <div><div class="kicker"><i></i> ${when}</div><h1>${title}</h1><p>${desc}</p></div>
  <div class="heroButtons">${l.finished?`<button class="edit" data-act="edit">${ico('Pencil',18)}Edit</button>`:''}${action}</div></section>`;
}
function pauseCard(t){
  return `<section class="hero"><div><div class="kicker"><i></i> ${formatDay(t.stamp)}</div><h1>Rest day</h1><p>Your ${slotName(t.week,t.day).toLowerCase()} workout will be here when you return.</p></div>
    <div class="heroButtons"><button class="edit" data-act="resume">Train today</button></div></section>`;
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
  const last=prev.filter(r=>r?.done).map(r=>(w?esc(r.w)+' × ':'')+esc(r.r)+(sec?'s':''));
  return `<div class="setgrid ${w?'':'single'}"><div class="setlabels setrow"><span>Set</span>${w?'<span>Lbs each</span>':''}<span>${sec?'Sec':'Reps'}${s.side?' / '+s.side:''}</span><span>Done</span></div>
  ${Array.from({length:s.sets},(_,i)=>{
    const r=entry(l,s.id,i),locked=r?.done||l.finished;
    function box(f,aria){
      const text=moves[s.id].name+' set '+(i+1)+' '+aria,value=esc(r?.[f]);
      return `<div class="pad ${locked?'locked':''}">
        <input aria-label="${text}" data-field="${f}" data-row="${i}" data-id="${s.id}" inputmode="${f==='w'?'decimal':'numeric'}" type="text" autocomplete="off" autocorrect="off" spellcheck="false" maxlength="${f==='w'?6:3}" value="${value}" placeholder="—" ${locked?'readonly':''}>
        <canvas class="digits" aria-hidden="true"></canvas>
        <button class="reading" type="button" tabindex="-1" ${locked?'disabled':''}></button>
        ${l.finished?'':label('Clear '+text,'erase','X')}
      </div>`;
    }
    return `<div class="setrow ${r?.done?'logged':''}"><b>${i+1}</b>
      ${w?box('w','pounds per dumbbell'):''}
      ${box('r',sec?'seconds':'repetitions')}
      <button class="tick" data-act="set" data-i="${slot}" data-row="${i}" aria-pressed="${!!r?.done}" aria-label="${r?.done?'Uncheck':'Complete'} set ${i+1} for ${moves[s.id].name}" ${l.finished?'disabled':''}>${ico('Check',22)}</button>
    </div>`
  }).join('')}
  ${last.length?`<div class="previous">Last time <b>${last.join(' &nbsp;·&nbsp; ')}</b></div>`:''}</div>`;
}
function getRow(d){
  const list=log().entries[d.id]??=[];
  return list[d.row]??={r:'',w:'',done:false};
}
function attachInk(){
  const l=log();
  for(const pad of $$('.pad')){
    const field=pad.querySelector('input'),d=field.dataset,f=d.field;
    const canvas=pad.querySelector('canvas'),reading=pad.querySelector('.reading');
    const strokes=entry(l,d.id,d.row)?.ink?.[f]||[];
    function sync(){
      pad.classList.toggle('written',!!strokes.length);
      const clear=pad.querySelector('[data-act=erase]');
      if(clear)clear.disabled=!strokes.length&&!field.value;
      reading.textContent=field.value||'?';
      reading.setAttribute('aria-label',(field.readOnly?'Logged ':'Correct ')+field.getAttribute('aria-label')+', '+(field.value||'unreadable'));
    }
    function type(){
      if(field.readOnly)return;
      field.focus();field.select();
    }
    const ink=Ink.bind(canvas,strokes,{
      locked:field.readOnly,tap:type,limit:()=>toast('Clear this box to write a new number.'),
      onChange(points){
        const r=getRow(d);r.ink??={};
        if(points.length)r.ink[f]=points;else delete r.ink[f];
        field.value=r[f]=Ink.read(points,f==='w');
        field.removeAttribute('aria-invalid');
        if(points.length)noteActivity(l);
        sync();save();
      }
    });
    sync();
    field.addEventListener('focus',()=>pad.classList.add('typing'));
    field.addEventListener('blur',()=>{
      if(!field.value&&strokes.length&&!field.readOnly&&field.dataset.changed)ink.clear();
      delete field.dataset.changed;
      pad.classList.remove('typing');sync();
    });
    field.addEventListener('input',()=>{field.dataset.changed='1';sync()});
    field.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();field.blur()}});
    reading.addEventListener('click',type);
    const erase=pad.querySelector('[data-act=erase]');
    if(erase){
      function clearBox(e){
        if(l.finished||erase.disabled||!erase.isConnected)return;
        e.preventDefault();
        const r=getRow(d);
        if(r.done){
          r.done=false;r[f]='';if(r.ink)delete r.ink[f];
          save();render();
        }else{ink.clear();field.blur()}
      }
      // A pen or touch can dismiss the keyboard before a click fires on iPad.
      erase.addEventListener('pointerdown',e=>e.preventDefault());
      erase.addEventListener('pointerup',clearBox);
      erase.addEventListener('click',e=>{if(!e.detail)clearBox(e)});
    }
  }
  const paper=$('#notePaper');
  if(!paper)return;
  const undo=$('#undoNote'),clear=$('#clearNote'),strokes=l.noteInk||[];
  function tools(){undo.disabled=clear.disabled=!strokes.length}
  const note=Ink.bind(paper,strokes,{
    notes:true,limit:()=>toast('This page is full. Add a typed note below.'),
    onChange(points){l.noteInk=points;tools();save()}
  });
  tools();
  undo.addEventListener('click',()=>note.undo());
  clear.addEventListener('click',()=>{
    dialog('Clear handwriting?',`<p>Only the handwriting in this session’s notes will be erased. Your typed notes will stay.</p>
      <div class="row"><button class="secondary" data-act="close">Cancel</button><button class="primary" id="erasePage">Clear handwriting</button></div>`);
    $('#erasePage').addEventListener('click',()=>{note.clear();closeModal()});
  });
}
function notes(l){
  return `<section class="notes"><h2>${ico('NotebookPen',25)}Session notes</h2>
    <div class="noteTools"><span>${ico('Pencil',16)} Write with Apple Pencil</span>
      <button type="button" id="undoNote">${ico('RotateCcw',16)}Undo</button>
      <button type="button" id="clearNote">${ico('Trash2',16)}Clear</button></div>
    <canvas id="notePaper" aria-label="Handwritten session notes"></canvas>
    <textarea maxlength="4000" aria-label="Session notes" data-notes rows="2" placeholder="Or type a note…">${esc(l.notes)}</textarea></section>`;
}
function exerciseCard(base,i){
  const l=log(),s=getSlot(base,l),m=moves[s.id],checked=setCount(s,l);
  return `<article class="lift ${checked===s.sets?'complete':''}" id="lift${i}">
  <div class="liftHead"><div class="liftName"><span class="number">${checked===s.sets?ico('CircleCheck',34):two(i+1)}</span>
  <div><h3>${m.name}</h3><div class="target">${s.sets} sets × ${reps(s)}</div></div></div>
  ${base.alternatives.length&&!l.finished?label('Swap '+m.name,'swap','ArrowLeftRight',`data-i="${i}"`):''}${video(s.id)}
  </div>
  <div class="liftBody">${setRows(s,l,i)}
  <div class="cue">${ico('Info',20)}<span>${m.cue}</span></div></div>
  </article>`;
}
function workout(){
  const p=plan(),l=log(),rest=!p.slots.length,today=cal.today(state);
  if(today.key===current()&&state.restDate===today.stamp&&!l.finished&&state.day<6)return weekPanel()+pauseCard(today);
  if(today.complete&&today.key===current()&&!state.previewFinal)return weekPanel()+`<section class="hero"><div>
    <div class="kicker"><i></i> 48 workouts</div><h1>Plan complete</h1><p>All eight training weeks are saved.</p></div>
    <div class="heroButtons"><button class="edit" data-act="finalDay">View day 7</button><button class="edit" data-act="Progress">Progress</button></div></section>`;
  const checkin=`<section class="panel reflections"><h2>Weekly check-in</h2>${['Which lift felt easier?','Any soreness by the next session?','What will you adjust next week?'].map((q,i)=>`<label>${q}<textarea data-ref="${i}" maxlength="4000" rows="2" placeholder="Add a note…">${esc(l.reflection[i])}</textarea></label>`).join('')}${!l.finished?'<button data-act="checkin" class="primary">Finish check-in</button>':''}</section>`;
  const lifts=`<div class="listhead"><h2>Exercises <small>${p.slots.length}</small></h2><div class="progressText">${done(p,l)} / ${total(p,l)} sets <progress aria-label="Sets completed" value="${done(p,l)}" max="${total(p,l)}"></progress></div></div>
  ${p.slots.map(exerciseCard).join('')}
  <div class="effort">${ico('Target',19)}${p.effort}${p.optional?' · Optional session':''}<button data-act="guide">Training tips ${ico('ChevronRight',16)}</button></div>
  `;
  const finishButton=!rest&&!l.finished?`<button class="finish" data-act="finish">Finish workout ${ico('Check',19)}</button>`:'';
  return `${weekPanel()}<div class="session">${hero()}${rest?checkin:lifts}${notes(l)}${finishButton}
    ${l.finished?`<div class="saved">${ico('CircleCheck',24)}${rest?'Check-in saved':'Workout saved'}<button data-act="edit">Edit</button></div>`:''}
    </div>`;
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
    data.push(`<button class="past" data-act="jump" data-key="${idOf(w,d)}"><b>W${w} · Day ${d+1}${l.completedOn?`<small>${fmt(l.completedOn+'T12:00:00')}</small>`:''}</b><span>${rows.map(r=>(weighted(id)?esc(r.w)+' lb × ':'')+esc(r.r)+(id===10?'s':'')).join('  /  ')}</span>${ico('ChevronRight',17)}</button>`);
  }
  return data.length?`<section class="historyLift"><h3>${moves[id].name}</h3>${data.reverse().join('')}</section>`:'';
}
function progress(){
  const tally=sessions.map(({week,day})=>{
    const p=getSession(week,day),l=state.logs[idOf(week,day)];
    return {key:idOf(week,day),n:done(p,l),finished:!!l?.finished,training:!!p.slots.length,w:week,d:day}
  });
  const completed=tally.filter(t=>t.finished&&t.training).length;
  const sum=tally.reduce((a,b)=>a+b.n,0);
  return `<div class="page"><div class="pageTitle"><div><div class="eyebrow">Eight-week program</div><h1>Progress</h1></div><button class="secondary" data-act="export">${ico('Download',19)}Export log</button></div>
  <div class="tracking"><section class="panel"><h2>Weekly training</h2><p>${completed} workouts finished · ${sum} sets logged</p>
  <div class="matrix"><div></div>${days.map((_,i)=>`<span>D${i+1}</span>`).join('')}
  ${tally.map(t=>`${t.d===0?`<b>W${t.w}</b>`:''}<button data-act="jump" data-key="${t.key}" aria-label="Week ${t.w} Day ${t.d+1}, ${t.finished?'complete':t.n+' logged'}" class="${t.finished?'achieved':t.n?'underway':''} ${t.key===current()?'picked':''}">${t.finished?ico('Check',16):t.n||(!t.training?'R':'·')}</button>`).join('')}</div>
  <small>Tap a day to open it. Numbers count logged sets. Day 7 is for rest or an optional light session.</small></section>
  <section class="panel"><h2>Exercise history</h2><p>Completed sets by session</p>
  <div id="sessions">${moves.map(m=>historyFor(m.id)).join('')||'<p class="empty">Check off a set to see it here.</p>'}</div></section></div></div>`;
}
function render(){
  Ink.reset();header();
  $('#content').className='wrap '+tab.toLowerCase();
  $('#content').innerHTML=tab==='Workout'?workout():tab==='Progress'?progress():library();
  if(tab==='Workout')attachInk();
  alerts();
}
function dialog(title,body){
  mod.innerHTML=`<div class="modalHead"><h2 id="modalTitle">${title}</h2>${label('Close','close','X')}</div><div class="modalBody">${body}</div>`;
  if(!mod.open)mod.showModal();
  mod.scrollTop=0;
}
function settings(){
  dialog('Settings',`<h3>Apple Pencil</h3><p>Write a number in each box, leaving a gap between digits. Tap the small reading to correct it without losing your ink. Tap × to clear just that box. Check off the last set to save the workout automatically. Recognition runs on this device.</p>
  <h3>Flexible weeks</h3><p>Begin on any weekday. Missed days leave your next workout in place. After six workouts, day 7 is for recovery. Tap a week or day to look ahead, and tap Workout to return.</p>
  <h3>Save your training</h3><p>Weights, reps and notes stay in this app on this device. Export a backup before clearing site data, switching devices or moving from Safari to the Home Screen app.</p>
  <div class="row"><button class="secondary" data-act="export">${ico('Download',18)}Export log</button><button class="secondary" data-act="restore">${ico('Upload',18)}Restore log</button></div>
  <h3>Install on iPad</h3><p>In Safari, tap Share, then Add to Home Screen. Look in View More if needed. Enable Open as Web App if available and tap Add.</p>
  <p id="cacheable">Checking offline status…</p><button data-act="guide" class="secondary">${ico('BookOpen',18)}Program guide</button> <a class="licenses" href="./notices.txt" target="_blank" rel="noopener">Credits</a>`);
  const el=$('#cacheable');
  (async()=>{
    let ready=false;
    try{ready=!!navigator.serviceWorker?.controller&&!!await caches.match(new URL('./index.html',location.href).href)}catch{}
    el.textContent=ready?'Offline training is ready. Embedded demos need internet.':'Connect to the website and refresh to enable offline training. Videos need internet.';
  })();
}
function guide(){
  dialog('Program guide',`<h3>Eight flexible training weeks</h3><p>Repeat Push, Legs, then Pull & neck twice per training week. Start on any weekday with an easy warm-up set. Missing a day leaves your place saved. Avoid doubling up.</p><p>Complete all sets or use Finish workout to end a partial session. Your next workout appears the next day. Day 7 is a recovery day after six completed workouts. The next week follows automatically, even if you leave the check-in blank.</p>
  <h3>Weeks 1–2 · Learn the lifts</h3><p>Start with two working sets. Leave about three clean reps in reserve. Use day 7 to rest and check in.</p>
  <h3>Weeks 3–4 · Build volume</h3><p>Add the listed sets if recovered. Leave two good reps in reserve. Day 7 is optional, with three reps to spare.</p>
  <h3>Weeks 5–8 · Add reps or weight</h3><p>Leave one or two clean reps in reserve. If recovery suffers, go back to the previous number of sets. Once you hit the top of the range in every set with good form, add the smallest weight increment. At 50 lb, add reps or use a harder variation.</p>
  <h3>Log one set at a time</h3><p>Write pounds per dumbbell and reps. Check each reading before logging. Tap a box to type instead. For a single-sided move, do both sides before checking the set and record reps per side. Rest 2–3 minutes on big lifts and 1–2 minutes on smaller exercises.</p>
  <h3>Neck holds</h3><p>Use gentle hand pressure only. Breathe normally and keep your head still. Log seconds per side. Skip if you have neck problems or a recent injury until cleared by a clinician. Stop and seek medical advice for pain, dizziness, tingling or numbness.</p>
  <p>Demos are for form. Follow your log for sets and reps.</p>`);
}
function exportLog(){
  const raw=blocked?localStorage.getItem(key):JSON.stringify(state);
  const u=URL.createObjectURL(new Blob([raw],{type:'application/json'})),a=document.createElement('a');
  a.download='taper-'+cal.stamp()+'.json';a.href=u;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);
}
$('#restore').addEventListener('change',async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  try{
    if(f.size>12000000)throw Error();
    pending=validate(JSON.parse(await f.text()));
    dialog('Restore log?',`<p>This will replace the log on this device with your backup from week ${pending.week}. You can export your current log first.</p><div class="row"><button class="secondary" data-act="export">Export current log</button><button class="primary" data-act="replace">Restore backup</button></div>`)
  }catch{pending=null;dialog('Cannot restore log','<p>Select a valid Taper JSON backup. Your existing log is unchanged.</p>')}
});
function chooseSwap(i){
  const base=plan().slots[i],s=getSlot(base,log());
  dialog('Swap exercise',`<p>Choose one movement for this session. Switching back restores any sets already entered.</p>${[base,...base.alternatives].map(a=>`<div class="swaprow"><button data-act="choose" data-id="${a.id}" data-base="${base.id}" class="choice ${a.id===s.id?'chosen':''}"><b>${moves[a.id].name}</b><small>${a.sets} sets × ${reps(a)}</small></button>${video(a.id)}</div>`).join('')}`);
}
function mark(i,j){
  const l=log(),p=plan(),s=getSlot(p.slots[i],l),r=entry(l,s.id,j);
  if(l.finished)return;
  if(r?.done)r.done=false;
  else {
    if(!validRow(s,r)){
      const needW=!validWeight(s,r);
      const name=needW?'weight per dumbbell':s.id===10?'seconds per side':'rep count';
      const field=$(`#lift${i} [data-row="${j}"][data-field="${needW?'w':'r'}"]`);
      field?.focus();field?.setAttribute('aria-invalid','true');toast('Enter a valid '+name+' first.');return;
    }
    r.done=true;
  }
  noteActivity(l);
  const all=done(p,l)===total(p,l);
  if(all)complete(l);
  save();render();
  if(all)toast('All sets complete. Workout saved.');
}
function finish(){
  const p=plan(),l=log();
  if(!done(p,l)){toast('Check off a set before finishing.');return}
  const missing=total(p,l)-done(p,l);
  dialog('Finish workout?',`<p>${done(p,l)} of ${total(p,l)} sets completed. ${missing?'Unchecked sets stay in the log and won’t count toward progress.':'Your sets and session notes are saved on this device.'}</p><div class="row"><button class="secondary" data-act="close">Keep going</button><button class="primary" data-act="confirm">Finish workout</button></div>`)
}
function closeModal(){if(mod.open)mod.close()}
function finishNow(){
  closeModal();complete(log());save();render();window.scrollTo(0,0);toast(plan().slots.length?'Workout saved':'Check-in saved')
}
function updateScreen(){save();render()}
document.addEventListener('input',e=>{
  const el=e.target,d=el.dataset;
  if(el.id==='find'){search=el.value;$('.library').innerHTML=libraryCards();return}
  if(d.field){
    const r=getRow(d);
    if(r.done||log().finished)return;
    el.removeAttribute('aria-invalid');
    el.value=d.field==='w'?el.value.replace(/[^\d.,]/g,'').replace(',','.').replace(/(\..*)\./g,'$1'):el.value.replace(/\D/g,'');
    r[d.field]=el.value;if(el.value)noteActivity(log());
  }else if(d.ref!==undefined)log().reflection[d.ref]=el.value;
  else if(d.notes!==undefined)log().notes=el.value;
  else return;
  save();
});
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-act]');
  if(!b)return;
  const d=b.dataset,a=d.act,i=+d.i;
  switch(a){
    case 'Workout':goToday();break;
    case 'Library':case 'Progress':tab=a;render();window.scrollTo(0,0);break;
    case 'day':if(state.week===8&&+d.d===6)state.previewFinal=true;selectDay(state.week,+d.d);break;
    case 'week':{
      const w=+d.w,t=cal.today(state);
      const pending=days.findIndex((_,n)=>n<6&&!state.logs[idOf(w,n)]?.finished);
      selectDay(w,t.week===w?t.day:Math.max(0,pending));break;
    }
    case 'defer':state.restDate=cal.stamp();updateScreen();window.scrollTo(0,0);break;
    case 'resume':delete state.restDate;updateScreen();break;
    case 'finalDay':state.previewFinal=true;render();break;
    case 'jump':if(d.key==='8-6')state.previewFinal=true;selectDay(...d.key.split('-').map(Number));break;
    case 'edit':log().finished=false;noteActivity(log());updateScreen();break;
    case 'swap':chooseSwap(i);break;
    case 'choose':log().chosen[d.base]=+d.id;closeModal();updateScreen();break;
    case 'set':mark(i,+d.row);break;
    case 'finish':finish();break;
    case 'checkin':case 'confirm':finishNow();break;
    case 'close':closeModal();break;
    case 'guide':guide();break;
    case 'settings':settings();break;
    case 'export':exportLog();break;
    case 'restore':$('#restore').click();break;
    case 'replace':if(pending){state=pending;blocked=false;pending=null;closeModal();goToday();toast('Backup restored')}break;
    case 'filter':filter=d.group;render();break;
  }
});
window.addEventListener('online',alerts);
window.addEventListener('offline',alerts);
window.addEventListener('storage',e=>{
  if(e.key===key&&e.newValue){
    try{
      const {week,day}=state;
      state=validate(JSON.parse(e.newValue));
      state.week=week;state.day=day;

      render()
    }catch{toast('Another tab changed your log. Reload to review.')}
  }
});
mod.addEventListener('click',e=>{if(e.target===mod){const r=mod.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeModal()}});
goToday();
window.addEventListener('pageshow',dateChanged);
document.addEventListener('visibilitychange',dateChanged);
document.addEventListener('focusout',()=>setTimeout(dateChanged,0));
setInterval(dateChanged,15000);
if('serviceWorker' in navigator&&location.protocol!=='file:'){
  navigator.serviceWorker.register('./sw.js',{scope:'./'}).catch(()=>toast('Offline setup failed. Reconnect and reload to retry.'));
}
})();
