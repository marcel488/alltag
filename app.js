/* Alltag – in Claude liegen die Daten in der Artefakt-Datenbank (ein Dokument pro Eintrag),
   außerhalb von Claude lokal im Browser (localStorage). */
const $ = s => document.querySelector(s);
const WD = ["Sonntag","Montag","Dienstag","Mittwoch","Donnerstag","Freitag","Samstag"];
const WS = ["So","Mo","Di","Mi","Do","Fr","Sa"];
const MO = ["Januar","Februar","März","April","Mai","Juni","Juli","August","September","Oktober","November","Dezember"];
const MINS = [5,10,15,20,30,45,60,90,120,180];
const CATS = [{k:"7reach",n:"7reach"},{k:"crazysuits",n:"CrazySuits"},{k:"privat",n:"Privat"},{k:"social",n:"Social Media"}];
const PRIOS = [{v:1,n:"Hoch"},{v:2,n:"Normal"},{v:3,n:"Niedrig"}];
const WEEK_ORDER = [1,2,3,4,5,6,0];

const pad = n => String(n).padStart(2,"0");
const key = d => d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
const parse = k => { const [y,m,d] = k.split("-").map(Number); return new Date(y,m-1,d); };
const addDays = (k,n) => { const d = parse(k); d.setDate(d.getDate()+n); return key(d); };
const monday = k => { const d = parse(k); d.setDate(d.getDate()-(d.getDay()+6)%7); return key(d); };
const today = () => key(new Date());
const nowHM = () => { const d = new Date(); return pad(d.getHours())+":"+pad(d.getMinutes()); };
const fmtMin = m => { if(!m) return ""; if(m<60) return m+" min"; const h = Math.floor(m/60), r = m%60; return r ? h+" h "+r : h+" h"; };
const uid = () => Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const catName = k => (CATS.find(c => c.k===k)||{}).n || "";
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const checkSvg = '<svg viewBox="0 0 14 14" fill="none"><path d="M3 7.4l2.6 2.6L11 4.4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/* ---------- Daten ---------- */
const KEY = "alltag_v1";
const remote = !!(window.claude && window.claude.use);
function fresh(){
  return { v:1, todos:[], reminders: remote ? [] : [{id:uid(), text:"Dehnen", time:"", days:[0,1,2,3,4,5,6]}], remDone:{}, lists:[], notes:[] };
}
function normalize(d){
  const f = fresh();
  if(!d || typeof d!=="object") return f;
  return { v:1,
    todos: Array.isArray(d.todos) ? d.todos : [],
    reminders: Array.isArray(d.reminders) ? d.reminders : f.reminders,
    remDone: d.remDone && typeof d.remDone==="object" ? d.remDone : {},
    lists: Array.isArray(d.lists) ? d.lists : [],
    notes: Array.isArray(d.notes) ? d.notes : [] };
}
let storageOk = true;
function load(){
  try { const raw = localStorage.getItem(KEY); return raw ? normalize(JSON.parse(raw)) : fresh(); }
  catch(e){ storageOk = false; return fresh(); }
}
let S = remote ? fresh() : load();
let db = null, loaded = !remote, rolled = false;
const shadow = { todos:{}, reminders:{}, lists:{}, notes:{}, remdone:{} };
const seen = new Set(), queue = {};
let pending = 0;
function current(c){
  const m = {};
  if(c==="remdone"){ for(const k in S.remDone) if(Object.keys(S.remDone[k]).length) m[k] = JSON.stringify({ids:S.remDone[k]}); }
  else S[c].forEach(x => { const {id,...r} = x; m[id] = JSON.stringify(r); });
  return m;
}
function write(path, fn){
  pending++;
  queue[path] = (queue[path] || Promise.resolve()).then(fn).catch(() => showMsg("Speichern hat nicht geklappt. Versuch es gleich nochmal.")).then(() => { pending--; });
}
function push(){
  for(const c in shadow){
    const cur = current(c), old = shadow[c], col = db.collection(c);
    for(const id in cur) if(cur[id]!==old[id]){ const data = JSON.parse(cur[id]); write(c+"/"+id, () => col.doc(id).set(data)); }
    for(const id in old) if(!(id in cur)) write(c+"/"+id, () => col.doc(id).delete());
    shadow[c] = cur;
  }
}
function persist(){
  if(remote){ if(db && loaded) push(); else showMsg("Lädt noch – einen Moment."); return; }
  try { localStorage.setItem(KEY, JSON.stringify(S)); storageOk = true; }
  catch(e){ storageOk = false; }
  showMsg(storageOk ? "" : "Speichern klappt gerade nicht – deine Änderungen gehen beim Schließen verloren.");
}
function softRender(){
  if(drag) return;
  const i = $("#lInput"), had = i && document.activeElement===i, v = i ? i.value : "";
  render();
  const j = $("#lInput"); if(j && v){ j.value = v; } if(j && had) j.focus();
}
async function connect(){
  db = await window.claude.use("db");
  if(!db){ loaded = true; render(); showMsg("Alltag lässt sich nur in Claude öffnen und speichern."); return; }
  const timer = setTimeout(() => showMsg("Lädt gerade nicht. Prüf deine Verbindung."), 10000);
  Object.keys(shadow).forEach(c => db.collection(c).onSnapshot(snap => {
    const docs = snap.docs.map(d => ({ ...JSON.parse(JSON.stringify(d.data())), id:d.id }));
    if(c==="remdone"){ S.remDone = {}; docs.forEach(d => S.remDone[d.id] = d.ids || {}); } else S[c] = docs;
    shadow[c] = current(c);
    seen.add(c);
    if(seen.size===5 && !loaded){ loaded = true; clearTimeout(timer); showMsg(""); }
    if(c==="todos" && !(snap.metadata && snap.metadata.fromCache)) rolled = true;
    if(rolled && loaded && !pending && rollover()) push();
    softRender();
  }, () => { clearTimeout(timer); loaded = true; render(); showMsg("Alltag ist gerade nicht erreichbar."); }));
}
function commit(){ persist(); render(); }
function pref(k,v){ try { if(v===undefined) return localStorage.getItem(k); localStorage.setItem(k,v); } catch(e){ return null; } }

let ui = { tab:"heute", sel:today(), view:"day", cat:pref("al_cat")||"all", sort:pref("al_sort")||"manual", list:null };

function showMsg(t){ $("#msg").innerHTML = t ? `<div class="note">${esc(t)}</div>` : ""; }

/* ---------- Reminder ---------- */
const scheduled = (r,k) => !r.days || r.days.includes(parse(k).getDay());
const remIsDone = (r,k) => !!(S.remDone[k] && S.remDone[k][r.id]);
function streak(r){
  let k = today(), n = 0;
  if(!remIsDone(r,k)) k = addDays(k,-1);
  for(let i=0;i<400;i++){
    if(!scheduled(r,k)){ k = addDays(k,-1); continue; }
    if(!remIsDone(r,k)) break;
    n++; k = addDays(k,-1);
  }
  return n;
}
function remDue(r){ const t = today(); return scheduled(r,t) && !remIsDone(r,t) && r.time && r.time <= nowHM(); }
function renderRems(){
  const t = today();
  const rs = S.reminders.filter(r => scheduled(r,t))
    .sort((a,b) => (remIsDone(a,t)-remIsDone(b,t)) || (a.time||"99").localeCompare(b.time||"99"));
  if(!rs.length){
    $("#rems").innerHTML = `<div class="remempty">${S.reminders.length ? "Heute steht kein Reminder an." : "Noch kein Reminder. Leg an, woran du jeden Tag denken willst."}</div>`;
  } else {
    $("#rems").innerHTML = rs.map(r => {
      const done = remIsDone(r,t), due = remDue(r), s = streak(r);
      const meta = [r.time ? r.time+(due?" · fällig":"") : "", s>1 ? s+" Tage in Folge" : ""].filter(Boolean).join(" · ");
      return `<div class="remcard${done?" done":""}${due?" due":""}" data-rid="${r.id}">
        <button class="check" data-ract="toggle" aria-label="${done?"Wieder öffnen":"Erledigt"}: ${esc(r.text)}">${checkSvg}</button>
        <button class="rbody" data-ract="edit"><span class="rt">${esc(r.text)}</span>${meta?`<span class="rm">${meta}</span>`:""}</button>
      </div>`;
    }).join("");
  }
  const n = S.reminders.filter(remDue).length;
  $("#bHeute").hidden = !n; $("#bHeute").textContent = n;
}
function toggleRem(id){
  const t = today(); const d = S.remDone[t] || (S.remDone[t] = {});
  if(d[id]) delete d[id]; else d[id] = 1;
  commit();
}
function remSheet(r){
  const isNew = !r;
  const f = { text: r?r.text:"", time: r?r.time||"":"", days: r&&r.days ? [...r.days] : [0,1,2,3,4,5,6] };
  function draw(){
    openSheet(`
      <input type="text" id="fText" placeholder="Woran willst du denken?" value="${esc(f.text)}" autocomplete="off" enterkeyhint="done">
      <div><div class="lbl">Uhrzeit</div><div class="chips">
        <button type="button" class="chip" id="noTime" aria-pressed="${!f.time}">Ohne</button>
        <span class="chip" aria-pressed="${!!f.time}"><input type="time" id="fTime" value="${esc(f.time)}" aria-label="Uhrzeit"></span>
      </div></div>
      <div><div class="lbl">Tage</div><div class="chips">${WEEK_ORDER.map(d => `<button type="button" class="chip" data-wd="${d}" aria-pressed="${f.days.includes(d)}">${WS[d]}</button>`).join("")}</div></div>
      <div class="row">${isNew?"":'<button type="button" class="btn del" id="fDel">Löschen</button>'}<button type="submit" class="btn primary">${isNew?"Hinzufügen":"Speichern"}</button></div>`,
    host => {
      const keep = () => { f.text = $("#fText").value; draw(); };
      $("#fText").oninput = e => f.text = e.target.value;
      $("#noTime").onclick = () => { f.time = ""; keep(); };
      $("#fTime").onchange = e => { f.time = e.target.value; keep(); };
      host.querySelectorAll("[data-wd]").forEach(b => b.onclick = () => {
        const d = +b.dataset.wd; f.days = f.days.includes(d) ? f.days.filter(x => x!==d) : [...f.days,d]; keep(); });
      if($("#fDel")) $("#fDel").onclick = () => { S.reminders = S.reminders.filter(x => x.id!==r.id); closeSheet(); commit(); };
    },
    () => {
      const text = f.text.trim(); if(!text){ $("#fText").focus(); return; }
      if(!f.days.length) f.days = [0,1,2,3,4,5,6];
      if(isNew) S.reminders.push({id:uid(), text, time:f.time, days:f.days});
      else { const y = S.reminders.find(q => q.id===r.id); if(y) Object.assign(y, {text, time:f.time, days:f.days}); }
      closeSheet(); commit();
    });
  }
  draw(); if(isNew) focusSoon("#fText");
}

/* ---------- To-dos ---------- */
function forDay(k){
  const t = S.todos.filter(x => x.day===k && (ui.cat==="all" || x.cat===ui.cat));
  const byOrder = (a,b) => (a.order??0)-(b.order??0);
  const cmp = ui.sort==="prio" ? (a,b) => (a.prio||2)-(b.prio||2) || byOrder(a,b)
            : ui.sort==="time" ? (a,b) => (a.mins||999)-(b.mins||999) || byOrder(a,b) : byOrder;
  return { open: t.filter(x => !x.done).sort(cmp), done: t.filter(x => x.done).sort((a,b) => (a.doneAt||0)-(b.doneAt||0)) };
}
function isoWeek(d){ const t = new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())); const n = t.getUTCDay()||7; t.setUTCDate(t.getUTCDate()+4-n); const y = new Date(Date.UTC(t.getUTCFullYear(),0,1)); return Math.ceil(((t-y)/864e5+1)/7); }
function nextOrder(day){ const o = S.todos.filter(x => x.day===day && !x.done).map(x => x.order??0); return o.length ? Math.max(...o)+10 : 10; }

function renderHeader(){
  const d = parse(ui.sel), t = today(), mon = monday(ui.sel);
  if(ui.view==="day"){
    $("#title").textContent = ui.sel===t ? "Heute" : ui.sel===addDays(t,1) ? "Morgen" : ui.sel===addDays(t,-1) ? "Gestern" : WD[d.getDay()];
    $("#sub").textContent = WD[d.getDay()]+", "+d.getDate()+". "+MO[d.getMonth()];
  } else {
    const m = parse(mon), s = parse(addDays(mon,6));
    $("#title").textContent = "KW "+isoWeek(m);
    $("#sub").textContent = m.getDate()+". "+(m.getMonth()!==s.getMonth() ? MO[m.getMonth()]+" " : "")+"– "+s.getDate()+". "+MO[s.getMonth()];
  }
  let h = "";
  for(let i=0;i<7;i++){
    const dk = addDays(mon,i), dd = parse(dk);
    const has = S.todos.some(x => x.day===dk && !x.done);
    h += `<button class="day${dk===t?" today":""}${dk===ui.sel&&ui.view==="day"?" sel":""}${has?" has":""}" data-k="${dk}" aria-label="${WD[dd.getDay()]} ${dd.getDate()}."><span class="dl">${WS[dd.getDay()]}</span><span class="dn">${dd.getDate()}</span><span class="dot"></span></button>`;
  }
  $("#days").innerHTML = h;
  const cnt = k => S.todos.filter(x => !x.done && (ui.view==="day" ? x.day===ui.sel : x.day>=mon && x.day<=addDays(mon,6)) && (k==="all" || x.cat===k)).length;
  $("#filters").innerHTML = [{k:"all",n:"Alle"},...CATS].map(c => { const n = cnt(c.k);
    return `<button class="fchip c-${c.k}" data-c="${c.k}" aria-pressed="${ui.cat===c.k}">${c.k!=="all"?'<span class="cdot"></span>':""}${c.n}${n?" · "+n:""}</button>`; }).join("");
  document.querySelectorAll("[data-s]").forEach(b => b.setAttribute("aria-pressed", b.dataset.s===ui.sort));
  $("#vDay").setAttribute("aria-pressed", ui.view==="day");
  $("#vWeek").setAttribute("aria-pressed", ui.view==="week");
  $("#dayView").hidden = ui.view!=="day";
  $("#weekView").hidden = ui.view!=="week";
}
function itemHTML(x, drag){
  return `<li class="item${x.done?" done":""}" data-id="${x.id}">
    ${drag?'<span class="handle" aria-hidden="true"></span>':'<span class="spacer"></span>'}
    <button class="check" data-act="toggle" aria-label="${x.done?"Wieder öffnen":"Abhaken"}">${checkSvg}</button>
    <button class="body" data-act="edit"><span class="txt">${x.prio===1?'<span class="prio" aria-label="Wichtig">!</span>':""}${esc(x.text)}</span>${x.cat?`<span class="meta c-${x.cat}"><span class="cdot"></span>${catName(x.cat)}${x.prio===3?" · niedrig":""}</span>`:(x.prio===3?'<span class="meta">niedrig</span>':"")}</button>
    <span class="mins">${fmtMin(x.mins)}</span>
  </li>`;
}
function renderDay(){
  const {open,done} = forDay(ui.sel);
  const rest = open.reduce((s,x) => s+(x.mins||0), 0);
  $("#sumL").textContent = open.length ? open.length+" offen"+(done.length?" · "+done.length+" erledigt":"") : (done.length ? "Alles erledigt" : "");
  $("#sumR").textContent = rest ? "ca. "+fmtMin(rest) : "";
  if(!loaded){ $("#list").innerHTML = '<li class="empty">Lädt …</li>'; return; }
  if(!open.length && !done.length){ $("#list").innerHTML = '<li class="empty">Nichts geplant.<br>Tipp auf + für ein neues To-do.</li>'; return; }
  $("#list").innerHTML = open.map(x => itemHTML(x, ui.sort==="manual")).join("") + done.map(x => itemHTML(x,false)).join("");
}
function renderWeek(){
  const mon = monday(ui.sel), t = today(); let h = "";
  for(let i=0;i<7;i++){
    const dk = addDays(mon,i), dd = parse(dk); const {open,done} = forDay(dk);
    const rest = open.reduce((s,x) => s+(x.mins||0), 0);
    h += `<section class="wday"><h2 data-k="${dk}">${WD[dd.getDay()]}${dk===t?" · heute":""} <span>${dd.getDate()}.${dd.getMonth()+1}.${rest?" · "+fmtMin(rest):""}</span></h2>`;
    h += open.length||done.length ? `<ul class="list">${open.map(x => itemHTML(x,false)).join("")}${done.map(x => itemHTML(x,false)).join("")}</ul>` : `<div class="none">–</div>`;
    h += "</section>";
  }
  $("#weekView").innerHTML = h;
}
function toggleTodo(id){
  const x = S.todos.find(t => t.id===id); if(!x) return;
  if(x.done) Object.assign(x, {done:false, doneAt:null, order:nextOrder(x.day)});
  else Object.assign(x, {done:true, doneAt:Date.now()});
  commit();
}
/* Offene To-dos aus vergangenen Tagen wandern auf heute. */
function rollover(){
  const t = today();
  const old = S.todos.filter(x => !x.done && x.day<t).sort((a,b) => a.day<b.day ? -1 : a.day>b.day ? 1 : (a.order??0)-(b.order??0));
  if(!old.length) return false;
  let o = nextOrder(t);
  old.forEach((x,i) => Object.assign(x, {day:t, order:o+i*10, carried:(x.carried||0)+1}));
  return true;
}
function todoSheet(x){
  const isNew = !x, t = today();
  const f = { text:x?x.text:"", mins:x?x.mins||0:15, day:x?x.day:(ui.view==="day"?ui.sel:t), cat:x?x.cat||"":(ui.cat!=="all"?ui.cat:""), prio:x?x.prio||2:2 };
  function draw(){
    const custom = f.day!==t && f.day!==addDays(t,1);
    openSheet(`
      <input type="text" id="fText" placeholder="Was steht an?" value="${esc(f.text)}" autocomplete="off" enterkeyhint="done">
      <div><div class="lbl">Kategorie</div><div class="chips">${CATS.map(c => `<button type="button" class="chip c-${c.k}" data-cat="${c.k}" aria-pressed="${f.cat===c.k}"><span class="cdot"></span> ${c.n}</button>`).join("")}</div></div>
      <div><div class="lbl">Wichtigkeit</div><div class="chips">${PRIOS.map(p => `<button type="button" class="chip" data-p="${p.v}" aria-pressed="${f.prio===p.v}">${p.n}</button>`).join("")}</div></div>
      <div><div class="lbl">Dauer ca.</div><div class="chips">${MINS.map(m => `<button type="button" class="chip" data-m="${m}" aria-pressed="${f.mins===m}">${fmtMin(m)}</button>`).join("")}</div></div>
      <div><div class="lbl">Tag</div><div class="chips">
        <button type="button" class="chip" data-d="${t}" aria-pressed="${f.day===t}">Heute</button>
        <button type="button" class="chip" data-d="${addDays(t,1)}" aria-pressed="${f.day===addDays(t,1)}">Morgen</button>
        <span class="chip" aria-pressed="${custom}"><input type="date" id="fDate" value="${f.day}" aria-label="Datum wählen"></span>
      </div></div>
      <div class="row">${isNew?"":'<button type="button" class="btn del" id="fDel">Löschen</button>'}<button type="submit" class="btn primary">${isNew?"Hinzufügen":"Speichern"}</button></div>`,
    host => {
      const keep = () => { f.text = $("#fText").value; draw(); };
      $("#fText").oninput = e => f.text = e.target.value;
      host.querySelectorAll("[data-m]").forEach(b => b.onclick = () => { f.mins = f.mins===+b.dataset.m ? 0 : +b.dataset.m; keep(); });
      host.querySelectorAll("[data-cat]").forEach(b => b.onclick = () => { f.cat = f.cat===b.dataset.cat ? "" : b.dataset.cat; keep(); });
      host.querySelectorAll("[data-p]").forEach(b => b.onclick = () => { f.prio = +b.dataset.p; keep(); });
      host.querySelectorAll("[data-d]").forEach(b => b.onclick = () => { f.day = b.dataset.d; keep(); });
      $("#fDate").onchange = e => { if(e.target.value){ f.day = e.target.value; keep(); } };
      if($("#fDel")) $("#fDel").onclick = () => { S.todos = S.todos.filter(y => y.id!==x.id); closeSheet(); commit(); };
    },
    () => {
      const text = f.text.trim(); if(!text){ $("#fText").focus(); return; }
      if(isNew) S.todos.push({id:uid(), text, mins:f.mins||0, cat:f.cat, prio:f.prio, day:f.day, done:false, order:nextOrder(f.day), created:Date.now()});
      else { const y = S.todos.find(q => q.id===x.id);
        if(y){ if(f.day!==y.day && !y.done) y.order = nextOrder(f.day); Object.assign(y, {text, mins:f.mins||0, cat:f.cat, prio:f.prio, day:f.day}); } }
      closeSheet(); commit();
    });
  }
  draw(); if(isNew) focusSoon("#fText");
}

/* Ziehen zum Sortieren */
let drag = null;
$("#list").addEventListener("pointerdown", e => {
  const h = e.target.closest(".handle"); if(!h) return;
  e.preventDefault();
  const li = h.closest("li"); const items = [...$("#list").querySelectorAll("li.item:not(.done)")];
  const i = items.indexOf(li);
  drag = { li, items, i, ni:i, y0:e.clientY, h:li.getBoundingClientRect().height, centers:items.map(el => { const b = el.getBoundingClientRect(); return b.top+b.height/2; }) };
  li.classList.add("dragging"); h.setPointerCapture(e.pointerId);
});
$("#list").addEventListener("pointermove", e => {
  if(!drag) return; const dy = e.clientY-drag.y0; drag.li.style.transform = `translateY(${dy}px)`;
  const c = drag.centers[drag.i]+dy; let ni = 0;
  drag.centers.forEach((cc,j) => { if(j!==drag.i && cc<c) ni++; });
  drag.ni = ni;
  drag.items.forEach((el,j) => { if(j===drag.i) return; let s = 0; if(j>drag.i && j<=ni) s = -drag.h; if(j<drag.i && j>=ni) s = drag.h; el.style.transform = s ? `translateY(${s}px)` : ""; });
});
function endDrag(){
  if(!drag) return; const {items,i,ni} = drag;
  items.forEach(el => { el.style.transform = ""; el.classList.remove("dragging"); });
  drag = null;
  if(ni===i) return;
  const ids = items.map(el => el.dataset.id);
  const slots = ids.map(id => (S.todos.find(t => t.id===id)||{}).order??0).sort((a,b) => a-b);
  if(new Set(slots).size<slots.length) slots.forEach((_,k) => slots[k] = slots[0]+k*10);
  const [m] = ids.splice(i,1); ids.splice(ni,0,m);
  ids.forEach((id,k) => { const x = S.todos.find(t => t.id===id); if(x) x.order = slots[k]; });
  commit();
}
$("#list").addEventListener("pointerup", endDrag);
$("#list").addEventListener("pointercancel", endDrag);

/* ---------- Listen ---------- */
function renderLists(){
  const L = ui.list && S.lists.find(l => l.id===ui.list);
  $("#listsHome").hidden = !!L; $("#listDetail").hidden = !L;
  if(!L){
    ui.list = null;
    $("#listCards").innerHTML = S.lists.length ? S.lists.map(l => { const o = l.items.filter(i => !i.done).length;
      return `<button class="card" data-list="${l.id}"><h3>${esc(l.name)}</h3><p>${l.items.length ? (o ? o+" offen" : "Alles erledigt")+" · "+l.items.length+" gesamt" : "Noch leer"}</p></button>`; }).join("")
      : '<div class="empty">Noch keine Liste.<br>Tipp auf + für deine erste.</div>';
    return;
  }
  const open = L.items.filter(i => !i.done), done = L.items.filter(i => i.done);
  const row = i => `<li class="item${i.done?" done":""}" data-iid="${i.id}"><button class="check" data-lact="toggle" aria-label="${i.done?"Wieder öffnen":"Abhaken"}">${checkSvg}</button><span class="body"><span class="txt">${esc(i.text)}</span></span><button class="x" data-lact="del" aria-label="Entfernen">×</button></li>`;
  $("#listDetail").innerHTML = `
    <button class="back" id="lBack">‹ Listen</button>
    <div class="top"><div class="date"><h1>${esc(L.name)}</h1><p>${open.length ? open.length+" offen" : (done.length ? "Alles erledigt" : "Noch leer")}</p></div>
      <button class="link" id="lRename">Umbenennen</button></div>
    <form class="addrow" id="lAdd"><input id="lInput" type="text" placeholder="Eintrag hinzufügen" autocomplete="off" enterkeyhint="done" aria-label="Eintrag hinzufügen"><button type="submit">Hinzu</button></form>
    <ul class="list">${open.map(row).join("")}${done.map(row).join("")}</ul>
    <div class="tools"><button id="lClear"${done.length?"":" hidden"}>Erledigte entfernen</button><span></span><button class="del" id="lDel">Liste löschen</button></div>`;
  $("#lBack").onclick = () => { ui.list = null; render(); };
  $("#lRename").onclick = () => listSheet(L);
  $("#lAdd").onsubmit = e => { e.preventDefault(); const v = $("#lInput").value.trim(); if(!v) return;
    $("#lInput").value = ""; L.items.push({id:uid(), text:v, done:false}); commit(); $("#lInput").focus(); };
  $("#lClear").onclick = () => { L.items = L.items.filter(i => !i.done); commit(); };
  $("#lDel").onclick = e => { const b = e.currentTarget; if(b.dataset.sure){ S.lists = S.lists.filter(l => l.id!==L.id); ui.list = null; commit(); } else { b.dataset.sure = 1; b.textContent = "Wirklich löschen?"; } };
}
$("#listDetail").addEventListener("click", e => {
  const a = e.target.closest("[data-lact]"); if(!a) return;
  const L = S.lists.find(l => l.id===ui.list); if(!L) return;
  const id = a.closest("li").dataset.iid;
  if(a.dataset.lact==="toggle"){ const i = L.items.find(i => i.id===id); if(i) i.done = !i.done; }
  else L.items = L.items.filter(i => i.id!==id);
  commit();
});
function listSheet(L){
  openSheet(`<h2>${L?"Liste umbenennen":"Neue Liste"}</h2>
    <input type="text" id="fText" placeholder="z. B. Einkauf" value="${L?esc(L.name):""}" autocomplete="off" enterkeyhint="done">
    <div class="row"><button type="submit" class="btn primary">${L?"Speichern":"Anlegen"}</button></div>`, null,
  () => {
    const name = $("#fText").value.trim(); if(!name){ $("#fText").focus(); return; }
    if(L){ const y = S.lists.find(q => q.id===L.id); if(y) y.name = name; } else { const n = {id:uid(), name, items:[]}; S.lists.push(n); ui.list = n.id; }
    closeSheet(); commit();
  });
  focusSoon("#fText");
}

/* ---------- Notizen ---------- */
function fmtWhen(ts){ const d = new Date(ts), k = key(d), t = today();
  return (k===t ? "Heute" : k===addDays(t,-1) ? "Gestern" : d.getDate()+". "+MO[d.getMonth()])+", "+pad(d.getHours())+":"+pad(d.getMinutes()); }
function renderNotes(){
  const ns = [...S.notes].sort((a,b) => b.updated-a.updated);
  $("#noteCards").innerHTML = ns.length ? ns.map(n => { const [first,...rest] = n.text.trim().split("\n"); const body = rest.join("\n").trim();
    return `<button class="card" data-note="${n.id}"><h3>${esc(first)}</h3>${body?`<p>${esc(body)}</p>`:""}<span class="when">${fmtWhen(n.updated)}</span></button>`; }).join("")
    : '<div class="empty">Noch keine Notiz.<br>Tipp auf + und schreib los.</div>';
}
function noteSheet(n){
  const orig = n ? n.text : "";
  const save = () => { const el = $("#fNote"); if(!el) return; const text = el.value.trim();
    if(text===orig.trim()) return;
    if(!text){ if(n) S.notes = S.notes.filter(x => x.id!==n.id); }
    else if(n){ const y = S.notes.find(q => q.id===n.id); if(y) Object.assign(y, {text, updated:Date.now()}); }
    else S.notes.push({id:uid(), text, updated:Date.now()});
    persist(); };
  openSheet(`<textarea id="fNote" placeholder="Erste Zeile wird der Titel …" aria-label="Notiz">${esc(orig)}</textarea>
    <div class="row">${n?'<button type="button" class="btn del" id="fDel">Löschen</button>':""}<button type="submit" class="btn primary">Fertig</button></div>`,
  () => { if($("#fDel")) $("#fDel").onclick = () => { S.notes = S.notes.filter(x => x.id!==n.id); sheetOnClose = null; closeSheet(); commit(); }; },
  () => closeSheet(), () => { save(); render(); });
  if(!n) focusSoon("#fNote");
}

/* ---------- Einstellungen / Backup ---------- */
function settingsSheet(){
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  openSheet(`<h2>Alltag</h2>
    ${standalone || remote ? "" : "<p><b>Als App aufs iPhone:</b> in Safari auf Teilen tippen, dann „Zum Home-Bildschirm“.</p>"}
    <p>${remote ? "Deine Daten liegen in diesem Artefakt und sind auf all deinen Geräten gleich. Ein Backup ist eine zusätzliche Sicherung." : "Alles liegt nur auf diesem Gerät. Ein Backup schützt dich, falls du das Handy wechselst oder die App löschst."}</p>
    <div class="row"><button type="button" class="btn soft" id="bCopy">Backup kopieren</button></div>
    <div><div class="lbl">Backup einspielen</div><textarea id="bText" class="small" placeholder="Kopiertes Backup hier einfügen" aria-label="Backup-Text"></textarea></div>
    <div class="row"><button type="button" class="btn soft" id="bImport">Einspielen</button></div>
    <p id="bMsg" role="status"></p>`,
  () => {
    const say = t => $("#bMsg").textContent = t;
    $("#bCopy").onclick = async () => { const json = JSON.stringify(S);
      try { await navigator.clipboard.writeText(json); say("Kopiert. Füg es z. B. in eine Notiz oder Mail an dich selbst ein."); }
      catch(e){ $("#bText").value = json; $("#bText").select(); say("Automatisch kopieren ging nicht – der Text steht oben, markier und kopier ihn."); } };
    $("#bImport").onclick = e => { const b = e.currentTarget; let d;
      try { d = JSON.parse($("#bText").value); if(!d || !Array.isArray(d.todos)) throw 0; } catch(err){ say("Das ist kein gültiges Alltag-Backup."); return; }
      if(!b.dataset.sure){ b.dataset.sure = 1; b.textContent = "Aktuelle Daten ersetzen?"; return; }
      S = normalize(d); ui.list = null; closeSheet(); commit(); };
  }, () => closeSheet());
}

/* ---------- Sheet ---------- */
let sheetOnClose = null;
function openSheet(html, bind, onSubmit, onClose){
  const host = $("#sheetHost");
  host.innerHTML = `<div class="scrim" id="scrim"><form class="sheet" id="sheet">${html}</form></div>`;
  sheetOnClose = onClose || null;
  $("#scrim").addEventListener("click", e => { if(e.target.id==="scrim") closeSheet(); });
  $("#sheet").addEventListener("submit", e => { e.preventDefault(); if(onSubmit) onSubmit(); });
  if(bind) bind(host);
}
function closeSheet(){ const f = sheetOnClose; sheetOnClose = null; if(f) f(); $("#sheetHost").innerHTML = ""; }
function focusSoon(sel){ setTimeout(() => { const i = $(sel); if(i) i.focus(); }, 50); }
document.addEventListener("keydown", e => { if(e.key==="Escape" && $("#scrim")) closeSheet(); });

/* ---------- Render + Navigation ---------- */
function render(){
  document.querySelectorAll(".tab").forEach(s => s.hidden = s.id!=="tab-"+ui.tab);
  document.querySelectorAll(".tabs button").forEach(b => b.setAttribute("aria-pressed", b.dataset.tab===ui.tab));
  $("#add").hidden = ui.tab==="listen" && !!ui.list;
  renderRems();
  if(ui.tab==="heute"){ renderHeader(); if(ui.view==="day") renderDay(); else renderWeek(); }
  else if(ui.tab==="listen") renderLists();
  else renderNotes();
}
document.querySelector(".tabs").addEventListener("click", e => {
  const b = e.target.closest("[data-tab]"); if(!b) return;
  if(ui.tab===b.dataset.tab && ui.tab==="listen") ui.list = null;
  if(ui.tab===b.dataset.tab && ui.tab==="heute"){ ui.sel = today(); ui.view = "day"; }
  ui.tab = b.dataset.tab; render(); scrollTo(0,0);
});
$("#tab-heute").addEventListener("click", e => {
  const r = e.target.closest("[data-ract]");
  if(r){ const id = r.closest("[data-rid]").dataset.rid; if(r.dataset.ract==="toggle") toggleRem(id); else remSheet(S.reminders.find(x => x.id===id)); return; }
  const a = e.target.closest("[data-act]");
  if(a){ const id = a.closest("li").dataset.id; if(a.dataset.act==="toggle") toggleTodo(id); else todoSheet(S.todos.find(t => t.id===id)); return; }
  const fc = e.target.closest("[data-c]");
  if(fc){ ui.cat = fc.dataset.c; pref("al_cat",ui.cat); render(); return; }
  const sc = e.target.closest("[data-s]");
  if(sc){ ui.sort = sc.dataset.s; pref("al_sort",ui.sort); render(); return; }
  const d = e.target.closest(".day,.wday h2");
  if(d){ ui.sel = d.dataset.k; ui.view = "day"; render(); }
});
$("#listCards").addEventListener("click", e => { const c = e.target.closest("[data-list]"); if(c){ ui.list = c.dataset.list; render(); scrollTo(0,0); } });
$("#noteCards").addEventListener("click", e => { const c = e.target.closest("[data-note]"); if(c) noteSheet(S.notes.find(n => n.id===c.dataset.note)); });
$("#vDay").onclick = () => { ui.view = "day"; render(); };
$("#vWeek").onclick = () => { ui.view = "week"; render(); };
$("#prev").onclick = () => { ui.sel = addDays(ui.sel,-7); render(); };
$("#next").onclick = () => { ui.sel = addDays(ui.sel,7); render(); };
$("#remAdd").onclick = () => remSheet(null);
$("#settings").onclick = settingsSheet;
$("#add").onclick = () => ui.tab==="heute" ? todoSheet(null) : ui.tab==="listen" ? listSheet(null) : noteSheet(null);

/* ---------- Start ---------- */
(function prune(){ const cut = addDays(today(),-400); Object.keys(S.remDone).forEach(k => { if(k<cut) delete S.remDone[k]; }); })();
if(!remote && rollover()) persist();
render();
if(remote) connect();
if(!storageOk) showMsg("Dieser Browser speichert gerade nichts – öffne die App in Safari bzw. vom Home-Bildschirm.");

/* Tageswechsel und fällige Reminder im Blick behalten, solange die App offen ist. */
let lastDay = today();
function tick(){
  const t = today();
  if(t!==lastDay){ if(ui.sel===lastDay) ui.sel = t; lastDay = t; if(loaded && rollover()) persist(); }
  if(!drag && !$("#scrim") && document.activeElement?.tagName!=="INPUT") render();
}
setInterval(tick, 60000);
document.addEventListener("visibilitychange", () => { if(!document.hidden) tick(); });

if(!remote && "serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
