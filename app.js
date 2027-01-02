/* Alltag – die Daten liegen lokal auf dem Gerät (localStorage) und werden, wenn ein Zugangsschlüssel
   hinterlegt ist, mit einer Datei in einem privaten GitHub-Repo abgeglichen. */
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
const COLS = ["todos","reminders","lists","notes","focus","content","dates","know","conf"];
const obj = o => o && typeof o==="object" && !Array.isArray(o) ? o : {};
function blank(){ const d = { v:2, remDone:{}, meta:{}, tomb:{} }; COLS.forEach(c => d[c] = []); return d; }
function fresh(){ const d = blank(); d.reminders.push({id:"dehnen", text:"Dehnen", time:"", days:[0,1,2,3,4,5,6]}); return d; }
function normalize(d, isRemote){
  if(!d || typeof d!=="object") return isRemote ? blank() : fresh();
  const o = blank();
  COLS.forEach(c => { if(Array.isArray(d[c])) o[c] = d[c].filter(x => x && x.id); });
  /* Bereiche, die diese Version noch nicht kennt, bleiben erhalten und werden mit abgeglichen */
  for(const k in d) if(!(k in o)) o[k] = Array.isArray(d[k]) ? d[k].filter(x => x && x.id) : d[k];
  o.remDone = obj(d.remDone); o.meta = obj(d.meta); o.tomb = obj(d.tomb);
  if(!isRemote){ /* der mitgelieferte Reminder bekommt eine feste Kennung, damit er auf zwei Geräten nicht doppelt entsteht */
    const old = o.reminders.find(r => r.text==="Dehnen" && r.id!=="dehnen");
    if(old && !o.reminders.some(r => r.id==="dehnen")){
      for(const k in o.remDone) if(o.remDone[k][old.id]){ delete o.remDone[k][old.id]; o.remDone[k].dehnen = 1; }
      old.id = "dehnen";
    }
  }
  return o;
}
let storageOk = true;
function load(){
  try { const raw = localStorage.getItem(KEY); return raw ? normalize(JSON.parse(raw)) : fresh(); }
  catch(e){ storageOk = false; return fresh(); }
}
let S = load();

/* Jeder Eintrag bekommt beim Ändern einen Zeitstempel (meta), Gelöschtes einen Grabstein (tomb).
   Damit lassen sich zwei Stände Eintrag für Eintrag zusammenführen: der neuere gewinnt. */
const allCols = d => Object.keys(d).filter(c => Array.isArray(d[c]));
function flat(d){
  const m = {};
  allCols(d).forEach(c => d[c].forEach(x => m[c+"/"+x.id] = JSON.stringify(x)));
  for(const k in d.remDone) m["remdone/"+k] = JSON.stringify(d.remDone[k]);
  return m;
}
let shadow = flat(S);
function stamp(){
  const cur = flat(S), now = Date.now();
  for(const k in cur) if(cur[k]!==shadow[k]){ S.meta[k] = now; delete S.tomb[k]; }
  for(const k in shadow) if(!(k in cur)){ S.tomb[k] = now; delete S.meta[k]; }
  shadow = cur;
}
function merge(A, B){
  const out = blank(), af = flat(A), bf = flat(B), cut = Date.now()-90*864e5;
  const keys = new Set([...Object.keys(af), ...Object.keys(bf), ...Object.keys(A.tomb), ...Object.keys(B.tomb)]);
  for(const k of keys){
    const c = [];
    if(k in af) c.push([A.meta[k]||0, 1, af[k]]);
    if(k in bf) c.push([B.meta[k]||0, 1, bf[k]]);
    if(A.tomb[k]) c.push([A.tomb[k], 0, ""]);
    if(B.tomb[k]) c.push([B.tomb[k], 0, ""]);
    c.sort((x,y) => y[0]-x[0] || y[1]-x[1] || (x[2]<y[2] ? -1 : x[2]>y[2] ? 1 : 0));
    const [u, alive, json] = c[0];
    if(!alive){ if(u>cut) out.tomb[k] = u; continue; }
    const i = k.indexOf("/"), col = k.slice(0,i), id = k.slice(i+1);
    if(col==="remdone") out.remDone[id] = JSON.parse(json);
    else (out[col] || (out[col] = [])).push(JSON.parse(json));
    if(u) out.meta[k] = u;
  }
  for(const src of [B, A]) for(const k in src) if(!(k in out)) out[k] = Array.isArray(src[k]) ? [] : src[k];
  return out;
}
const sorted = o => Object.keys(o).sort().map(k => [k, o[k]]);
const canon = d => JSON.stringify([sorted(flat(d)), sorted(d.meta), sorted(d.tomb)]);

function saveLocal(){
  try { localStorage.setItem(KEY, JSON.stringify(S)); storageOk = true; }
  catch(e){ storageOk = false; }
  showMsg(storageOk ? "" : "Speichern klappt gerade nicht – deine Änderungen gehen beim Schließen verloren.");
}
let syncTimer = 0;
function persist(){ stamp(); saveLocal(); clearTimeout(syncTimer); syncTimer = setTimeout(sync, 1500); }
function softRender(){
  if(drag) return;
  const i = $("#lInput"), had = i && document.activeElement===i, v = i ? i.value : "";
  render();
  const j = $("#lInput"); if(j && v) j.value = v; if(j && had) j.focus();
}

/* ---------- Abgleich über ein privates GitHub-Repo ---------- */
const GH = { owner:"marcel488", repo:"alltag-daten", path:"data.json" };
const enc = s => { const b = new TextEncoder().encode(s); let bin = ""; for(let i=0;i<b.length;i+=0x8000) bin += String.fromCharCode.apply(null, b.subarray(i,i+0x8000)); return btoa(bin); };
const dec = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,"")), c => c.charCodeAt(0)));
let syncing = false, syncAgain = false, syncState = "off", syncAt = 0;
function setSync(st){ syncState = st; if(st==="ok") syncAt = Date.now(); const b = $("#settings"); if(b) b.classList.toggle("warn", st==="auth" || st==="err"); const el = $("#syncMsg"); if(el) el.textContent = syncText(); }
function syncText(){
  return syncState==="off" ? "Nicht verbunden – die Daten liegen nur auf diesem Gerät."
    : syncState==="busy" ? "Gleicht gerade ab …"
    : syncState==="auth" ? "Der Zugangsschlüssel wird nicht angenommen. Prüf ihn oder erstell einen neuen."
    : syncState==="err" ? "Abgleich gerade nicht möglich (kein Netz?). Es wird automatisch wieder versucht."
    : "Verbunden – zuletzt abgeglichen um "+pad(new Date(syncAt).getHours())+":"+pad(new Date(syncAt).getMinutes())+" Uhr.";
}
async function sync(){
  const tok = pref("alltag_token"); if(!tok){ setSync("off"); return; }
  if(syncing){ syncAgain = true; return; }
  syncing = true; setSync("busy");
  try {
    const url = `https://api.github.com/repos/${GH.owner}/${GH.repo}/contents/${GH.path}`;
    const h = { Authorization:"Bearer "+tok, Accept:"application/vnd.github+json", "X-GitHub-Api-Version":"2022-11-28" };
    let done = false;
    for(let n=0; n<3 && !done; n++){
      const r = await fetch(url, { headers:h, cache:"no-store" });
      let remote = null, sha;
      if(r.status===200){ const j = await r.json(); sha = j.sha; remote = normalize(JSON.parse(dec(j.content)), true); }
      else if(r.status===401 || r.status===403) throw new Error("auth");
      else if(r.status!==404) throw new Error("http");
      stamp();
      const merged = remote ? merge(S, remote) : S;
      if(canon(merged)!==canon(S)){ S = merged; shadow = flat(S); saveLocal(); softRender(); }
      if(remote && canon(merged)===canon(remote)){ done = true; break; }
      const p = await fetch(url, { method:"PUT", headers:h, body:JSON.stringify({ message:"Alltag-Abgleich", content:enc(JSON.stringify(S, null, 1)), sha }) });
      if(p.ok) done = true;
      else if(p.status===401 || p.status===403 || p.status===404) throw new Error("auth");
      else if(p.status!==409 && p.status!==422) throw new Error("http");
    }
    setSync(done ? "ok" : "err");
  } catch(e){ setSync(e.message==="auth" ? "auth" : "err"); }
  syncing = false;
  if(syncAgain){ syncAgain = false; sync(); }
}
function commit(){ persist(); render(); }
function pref(k,v){ try { if(v===undefined) return localStorage.getItem(k); localStorage.setItem(k,v); } catch(e){ return null; } }

let ui = { tab:"heute", sel:today(), view:"day", cat:pref("al_cat")||"all", sort:pref("al_sort")||"manual", list:null, cview:pref("al_cview")||"jetzt", isort:pref("al_isort")||"best", kopen:null };

function showMsg(t){ $("#msg").innerHTML = t ? `<div class="note">${esc(t)}</div>` : ""; }

/* ---------- Reminder ---------- */
/* from/until: Reminder, die nur in einem Zeitraum laufen (z. B. eine Challenge) */
const scheduled = (r,k) => (!r.from || k>=r.from) && (!r.until || k<=r.until) && (!r.days || r.days.includes(parse(k).getDay()));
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
      const meta = [r.time ? r.time+(due?" · fällig":"") : "", r.from&&r.until ? "Tag "+(dayDiff(t,r.from)+1)+" von "+(dayDiff(r.until,r.from)+1) : "", s>1 ? s+" in Folge" : ""].filter(Boolean).join(" · ");
      return `<div class="remcard${done?" done":""}${due?" due":""}" data-rid="${r.id}">
        <button class="check" data-ract="toggle" aria-label="${done?"Wieder öffnen":"Erledigt"}: ${esc(r.text)}">${checkSvg}</button>
        <button class="rbody" data-ract="edit"><span class="rt">${esc(r.text)}</span>${meta?`<span class="rm">${meta}</span>`:""}</button>
      </div>`;
    }).join("");
  }
  const n = S.reminders.filter(remDue).length;
  $("#bHeute").hidden = !n; $("#bHeute").textContent = n;
}
const dayDiff = (a,b) => Math.round((parse(a)-parse(b))/864e5);
function toggleRem(id){
  const t = today(), r = S.reminders.find(x => x.id===id);
  if(r && r.ask && !remIsDone(r,t)){ askSheet(r, t); return; }
  const d = S.remDone[t] || (S.remDone[t] = {});
  if(d[id]) delete d[id]; else d[id] = 1;
  commit();
}
/* Reminder mit Frage (ask): beim Abhaken einen Satz festhalten, gesammelt in r.log[Tag] */
function askSheet(r, k){
  const old = (r.log||{})[k] || "";
  const done = text => { const y = S.reminders.find(q => q.id===r.id); if(!y) return closeSheet();
    if(text) y.log = {...(y.log||{}), [k]:text}; else if(y.log && y.log[k]){ y.log = {...y.log}; delete y.log[k]; }
    (S.remDone[k] || (S.remDone[k] = {}))[r.id] = 1; closeSheet(); commit(); };
  openSheet(`
    <div class="lbl">${esc(r.text)} · ${k===today() ? "heute" : fmtDate(k)}</div>
    <textarea id="fAsk" class="short" placeholder="${esc(r.ask)}">${esc(old)}</textarea>
    <div class="row"><button type="button" class="btn" id="fSkip">Nur abhaken</button><button type="submit" class="btn primary">Speichern</button></div>`,
    () => { $("#fSkip").onclick = () => done(old); }, () => done($("#fAsk").value.trim()));
  focusSoon("#fAsk");
}
function remSheet(r){
  const isNew = !r;
  const f = { text: r?r.text:"", time: r?r.time||"":"", days: r&&r.days ? [...r.days] : [0,1,2,3,4,5,6] };
  const logKeys = r && r.log ? Object.keys(r.log).sort().reverse() : [];
  function draw(){
    openSheet(`
      <input type="text" id="fText" placeholder="Woran willst du denken?" value="${esc(f.text)}" autocomplete="off" enterkeyhint="done">
      <div><div class="lbl">Uhrzeit</div><div class="chips">
        <button type="button" class="chip" id="noTime" aria-pressed="${!f.time}">Ohne</button>
        <span class="chip" aria-pressed="${!!f.time}"><input type="time" id="fTime" value="${esc(f.time)}" aria-label="Uhrzeit"></span>
      </div></div>
      <div><div class="lbl">Tage</div><div class="chips">${WEEK_ORDER.map(d => `<button type="button" class="chip" data-wd="${d}" aria-pressed="${f.days.includes(d)}">${WS[d]}</button>`).join("")}</div></div>
      ${r && r.ask ? `<div><div class="lbl">Tagebuch · ${logKeys.length} ${logKeys.length===1?"Eintrag":"Einträge"}</div>${logKeys.length ? `<div class="rlog">${logKeys.map(k => `<button type="button" data-logk="${k}"><b>${fmtDate(k)}</b>${esc(r.log[k])}</button>`).join("")}</div>` : `<p class="hint">${esc(r.ask)} Beim Abhaken kannst du einen Satz dazu schreiben.</p>`}</div>` : ""}
      <div class="row">${isNew?"":'<button type="button" class="btn del" id="fDel">Löschen</button>'}<button type="submit" class="btn primary">${isNew?"Hinzufügen":"Speichern"}</button></div>`,
    host => {
      const keep = () => { f.text = $("#fText").value; draw(); };
      $("#fText").oninput = e => f.text = e.target.value;
      $("#noTime").onclick = () => { f.time = ""; keep(); };
      $("#fTime").onchange = e => { f.time = e.target.value; keep(); };
      host.querySelectorAll("[data-logk]").forEach(b => b.onclick = () => askSheet(r, b.dataset.logk));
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

/* ---------- Heute fürs Video: genau ein nächster Schritt ---------- */
function todayVideo(){
  return S.content.filter(x => cstage(x)==="aktiv" && !x.hold && nextStep(x))
    .sort((a,b) => (a.pub||a.due||"9").localeCompare(b.pub||b.due||"9") || pct(b)-pct(a))[0];
}
function renderVid(){
  const x = todayVideo(), el = $("#vidToday"); if(!el) return;
  if(!x){ el.innerHTML = ""; return; }
  const ns = nextStep(x), when = x.pub ? "erscheint "+fmtDay(x.pub) : x.due ? "bis "+fmtDay(x.due) : "ohne Termin";
  el.innerHTML = `<div class="rem"><div class="remhead"><span class="lbl">Heute fürs Video</span><button class="link" data-vact="all">Alle Videos</button></div>
    <div class="remcard" data-vid="${x.id}">
      <button class="check" data-vact="step" aria-label="${ns.n} erledigt: ${esc(x.title)}">${checkSvg}</button>
      <button class="rbody" data-vact="open"><span class="rt">${ns.n}: ${esc(x.title)}</span><span class="rm">${x.part?x.part+" % geschafft · ":""}${when} · Video zu ${pct(x)} % fertig</span></button>
    </div></div>`;
}

/* ---------- Wochenfokus ---------- */
function renderFocus(){
  const wk = monday(today());
  const fs = S.focus.filter(f => f.week===wk).sort((a,b) => (a.created||0)-(b.created||0));
  $("#focusLbl").textContent = "Fokus · KW "+isoWeek(parse(wk));
  $("#focusAdd").hidden = fs.length>=3;
  $("#focus").innerHTML = fs.length ? fs.map(f => `<li class="item${f.done?" done":""}" data-fid="${f.id}">
      <button class="check" data-fact="toggle" aria-label="${f.done?"Wieder öffnen":"Geschafft"}">${checkSvg}</button>
      <button class="body" data-fact="edit"><span class="txt">${esc(f.text)}</span></button></li>`).join("")
    : '<li class="hint">Was soll diese Woche auf jeden Fall passieren? Bis zu drei Ziele.</li>';
}
function focusSheet(x){
  openSheet(`<h2>${x?"Wochenziel":"Neues Wochenziel"}</h2>
    <input type="text" id="fText" placeholder="z. B. 3 Videos drehen" value="${x?esc(x.text):""}" autocomplete="off" enterkeyhint="done">
    <div class="row">${x?'<button type="button" class="btn del" id="fDel">Löschen</button>':""}<button type="submit" class="btn primary">${x?"Speichern":"Hinzufügen"}</button></div>`,
  () => { if($("#fDel")) $("#fDel").onclick = () => { S.focus = S.focus.filter(f => f.id!==x.id); closeSheet(); commit(); }; },
  () => {
    const text = $("#fText").value.trim(); if(!text){ $("#fText").focus(); return; }
    if(x){ const y = S.focus.find(f => f.id===x.id); if(y) y.text = text; }
    else S.focus.push({id:uid(), week:monday(today()), text, done:false, created:Date.now()});
    closeSheet(); commit();
  });
  if(!x) focusSoon("#fText");
}

/* ---------- Fristen & Countdowns ---------- */
function nextDate(x){
  if(!x.yearly) return x.date;
  const t = today(), md = x.date.slice(4);
  const k = t.slice(0,4)+md;
  return k>=t ? k : (+t.slice(0,4)+1)+md;
}
const daysTo = k => Math.round((parse(k)-parse(today()))/864e5);
function renderDates(){
  const ds = S.dates.map(x => ({x, n:daysTo(nextDate(x))})).filter(d => d.n>=0).sort((a,b) => a.n-b.n);
  $("#dates").innerHTML = ds.length ? ds.map(({x,n}) => { const d = parse(nextDate(x));
    return `<button class="dchip${n<=3?" soon":""}" data-did="${x.id}"><b>${n===0?"Heute":n===1?"Morgen":n+" Tage"}</b><span>${esc(x.text)}</span><i>${d.getDate()}.${d.getMonth()+1}.</i></button>`; }).join("")
    : '<span class="hint">Noch keine Frist. Trag ein, worauf du hinarbeitest.</span>';
}
function dateSheet(x){
  const f = { text:x?x.text:"", date:x?x.date:addDays(today(),7), yearly:x?!!x.yearly:false };
  function draw(){
    openSheet(`<h2>${x?"Frist":"Neue Frist"}</h2>
      <input type="text" id="fText" placeholder="z. B. Fasching, Abgabe, Geburtstag" value="${esc(f.text)}" autocomplete="off" enterkeyhint="done">
      <div><div class="lbl">Datum</div><div class="chips">
        <span class="chip" aria-pressed="true"><input type="date" id="fDate" value="${f.date}" aria-label="Datum"></span>
        <button type="button" class="chip" id="fYear" aria-pressed="${f.yearly}">Jedes Jahr</button>
      </div></div>
      <div class="row">${x?'<button type="button" class="btn del" id="fDel">Löschen</button>':""}<button type="submit" class="btn primary">${x?"Speichern":"Hinzufügen"}</button></div>`,
    () => {
      $("#fText").oninput = e => f.text = e.target.value;
      $("#fDate").onchange = e => { if(e.target.value) f.date = e.target.value; };
      $("#fYear").onclick = () => { f.yearly = !f.yearly; f.text = $("#fText").value; draw(); };
      if($("#fDel")) $("#fDel").onclick = () => { S.dates = S.dates.filter(d => d.id!==x.id); closeSheet(); commit(); };
    },
    () => {
      const text = f.text.trim(); if(!text){ $("#fText").focus(); return; }
      if(x){ const y = S.dates.find(d => d.id===x.id); if(y) Object.assign(y, {text, date:f.date, yearly:f.yearly}); }
      else S.dates.push({id:uid(), text, date:f.date, yearly:f.yearly});
      closeSheet(); commit();
    });
  }
  draw(); if(!x) focusSoon("#fText");
}

/* ---------- Content (moe.haa) ----------
   Bewusst schlank: höchstens 3 Videos gleichzeitig in Arbeit, pro Video genau ein nächster Schritt,
   ein Wochenziel mit Serie und nach dem Posten die Views als Rückmeldung. */
const STEPS = [{k:"skript",n:"Skript"},{k:"vorb",n:"Vorbereitung"},{k:"dreh",n:"Dreh"},{k:"schnitt",n:"Schnitt"},{k:"post",n:"Posten"}];
const SHOW = 3; /* so viele Videos zeigt „Jetzt“ auf einmal, damit es übersichtlich bleibt */
const POTS = [{v:3,n:"Stark"},{v:2,n:"Gut"},{v:1,n:"Okay"}];
const EFFS = [{v:1,n:"Wenig"},{v:2,n:"Mittel"},{v:3,n:"Viel"}];
/* part: wie weit der gerade laufende Schritt schon ist (0–90 %) */
const pct = x => cstage(x)==="gepostet" ? 100 : cstage(x)==="idee" ? 0 : Math.round((STEPS.filter(s => csteps(x)[s.k]).length + (nextStep(x) ? (x.part||0)/100 : 0))/STEPS.length*100);
const sundays = () => { const s = addDays(monday(today()),6); return [0,7,14,21].map(n => addDays(s,n)); };
const slotOf = x => x.pub ? addDays(monday(x.pub),6) : "";
/* Beste zuerst: viel Potenzial bei wenig Aufwand */
const ISORT = { best:(a,b) => ((b.pot||2)*2-(b.effort||2))-((a.pot||2)*2-(a.effort||2)) || (a.effort||2)-(b.effort||2),
                pot:(a,b) => (b.pot||2)-(a.pot||2) || (a.effort||2)-(b.effort||2),
                eff:(a,b) => (a.effort||2)-(b.effort||2) || (b.pot||2)-(a.pot||2) };
const cstage = x => x.stage || (x.status==="gepostet" ? "gepostet" : x.status && x.status!=="idee" ? "aktiv" : "idee");
const csteps = x => x.steps || {};
const nextStep = x => STEPS.find(s => !csteps(x)[s.k]);
const fmtDay = k => { const d = parse(k), t = today(); return k===t ? "heute" : k===addDays(t,1) ? "morgen" : WS[d.getDay()]+" "+d.getDate()+"."+(d.getMonth()+1)+"."; };
const goal = () => (S.conf.find(c => c.id==="content")||{}).goal || 2;
const postedIn = wk => S.content.filter(x => cstage(x)==="gepostet" && x.posted && monday(x.posted)===wk).length;
function weekStreak(){
  let wk = monday(today()), n = 0;
  if(postedIn(wk)>=goal()) n++;
  for(let i=0;i<104;i++){ wk = addDays(wk,-7); if(postedIn(wk)>=goal()) n++; else break; }
  return n;
}
const dots = n => "●".repeat(n)+"○".repeat(3-n);
/* Auswertung: rechnet sich selbst aus den eingetragenen Views.
   Maßstab ist der Median. Eine Schätzung zählt nur, wenn beim Video ein Potenzial gesetzt wurde. */
function insight(){
  const ps = S.content.filter(x => cstage(x)==="gepostet" && x.views>0);
  if(ps.length<3) return "";
  const med = a => { const s = [...a].sort((x,y) => x-y), m = s.length>>1; return s.length%2 ? s[m] : Math.round((s[m-1]+s[m])/2); };
  const nf = n => Math.round(n).toLocaleString("de-DE"), m = med(ps.map(x => x.views));
  const fac = x => { const f = x.views/m; return f>=1.5 ? nf(f)+"-mal so viel wie üblich" : f<=0.67 ? "nur "+nf(f*100)+" % vom Üblichen" : "im üblichen Bereich"; };
  const line = x => `<li><b>${nf(x.views)}</b> · ${esc(x.title)} <span class="muted">(${fac(x)})</span></li>`;
  const by = [...ps].sort((a,b) => b.views-a.views);
  const est = ps.filter(x => x.pot);
  const verdict = x => x.pot===3 ? (x.views>=m ? 0 : 1) : x.pot===1 ? (x.views<=m ? 0 : -1) : (x.views>=m*3 ? -1 : x.views<=m/3 ? 1 : 0);
  const over = est.filter(x => verdict(x)===1), under = est.filter(x => verdict(x)===-1);
  let e;
  if(est.length<3) e = `<ul class="klist"><li>Noch zu wenig Videos mit eigener Schätzung: ${est.length} von mindestens 3. Jedes neue Video zählt automatisch mit, sobald du Views einträgst.</li></ul>`;
  else e = `<ul class="klist"><li><b>${est.length-over.length-under.length} von ${est.length}</b> Schätzungen lagen richtig.</li>
    ${POTS.map(p => { const g = est.filter(x => x.pot===p.v); return g.length ? `<li>Potenzial „${p.n}“: ${g.length} ${g.length===1?"Video":"Videos"}, üblich ${nf(med(g.map(x => x.views)))} Views</li>` : ""; }).join("")}
    ${over.length ? `<li>Überschätzt: ${over.map(x => esc(x.title)).join(" · ")}</li>` : ""}
    ${under.length ? `<li>Unterschätzt: ${under.map(x => esc(x.title)).join(" · ")}</li>` : ""}</ul>`;
  return `<details class="know" data-kid="auto"${ui.kopen==="auto"?" open":""}><summary><h3>Auswertung: Was bei dir läuft</h3><p>Rechnet sich von selbst aus deinen Views. Üblich sind bei dir ${nf(m)} Views pro Video.</p><span class="when">${ps.length} Videos ausgewertet</span></summary>
    <h4>Am besten gelaufen</h4><ul class="klist">${by.slice(0,3).map(line).join("")}</ul>
    <h4>Am schwächsten gelaufen</h4><ul class="klist">${by.slice(-3).reverse().map(line).join("")}</ul>
    <h4>Deine Schätzung gegen das Ergebnis</h4>${e}</details>`;
}
function renderContent(){
  document.querySelectorAll("[data-cv]").forEach(b => b.setAttribute("aria-pressed", b.dataset.cv===ui.cview));
  const el = $("#cView");
  const act = S.content.filter(x => cstage(x)==="aktiv").sort((a,b) => (a.hold?1:0)-(b.hold?1:0) || (a.pub||"9999").localeCompare(b.pub||"9999") || pct(b)-pct(a) || (a.created||0)-(b.created||0));
  const ideas = S.content.filter(x => cstage(x)==="idee").sort((a,b) => (ISORT[ui.cview==="ideen"?ui.isort:"best"]||ISORT.best)(a,b) || (b.created||0)-(a.created||0));
  const done = S.content.filter(x => cstage(x)==="gepostet").sort((a,b) => (b.posted||"").localeCompare(a.posted||""));
  const ideaRow = x => `<li class="item" data-cid="${x.id}"><button class="body" data-cact="edit"><span class="txt">${esc(x.title)}</span><span class="meta">Potenzial <span class="pot" aria-label="${x.pot||2} von 3">${dots(x.pot||2)}</span> · Aufwand <span class="pot" aria-label="${x.effort||2} von 3">${dots(x.effort||2)}</span>${x.pub?" · geplant "+fmtDay(x.pub):""}</span></button><button class="go" data-cact="start">Starten</button></li>`;
  if(ui.cview==="ideen"){
    el.innerHTML = `<form class="addrow" id="iAdd"><input id="lInput" type="text" placeholder="Neue Idee festhalten" autocomplete="off" enterkeyhint="done" aria-label="Neue Idee"><button type="submit">Hinzu</button></form>
      <div class="sortrow sec2">Sortieren<div class="seg" role="group" aria-label="Sortierung">${[["best","Beste"],["pot","Potenzial"],["eff","Aufwand"]].map(([k,n]) => `<button data-isort="${k}" aria-pressed="${ui.isort===k}">${n}</button>`).join("")}</div></div>
      <div class="sum"><span>${ideas.length} Ideen · ${ui.isort==="eff"?"wenig Aufwand zuerst":ui.isort==="pot"?"größtes Potenzial zuerst":"viel Potenzial bei wenig Aufwand zuerst"}</span><span></span></div>
      <ul class="list">${ideas.map(ideaRow).join("") || '<li class="empty">Noch keine Idee. Schreib die erste oben rein.</li>'}</ul>`;
    $("#iAdd").onsubmit = e => { e.preventDefault(); const v = $("#lInput").value.trim(); if(!v) return;
      $("#lInput").value = ""; S.content.push({id:uid(), title:v, stage:"idee", pot:2, created:Date.now()}); commit(); $("#lInput").focus(); };
    return;
  }
  if(ui.cview==="plan"){
    const suns = sundays(), all = S.content.filter(x => slotOf(x));
    const slots = suns.map(d => ({d, vids:all.filter(x => slotOf(x)===d)}));
    const total = Math.round(slots.reduce((n,s) => n + (s.vids.length ? Math.max(...s.vids.map(pct)) : 0), 0)/slots.length);
    const ready = slots.filter(s => s.vids.some(x => pct(x)>=80)).length;
    const later = all.filter(x => cstage(x)!=="gepostet" && slotOf(x)>suns[3]).sort((a,b) => a.pub.localeCompare(b.pub));
    const open = S.content.filter(x => cstage(x)==="aktiv" && !x.pub);
    const dd = d => { const n = Math.round((parse(d)-parse(today()))/864e5); return n===0 ? "heute" : n===1 ? "morgen" : "in "+n+" Tagen"; };
    el.innerHTML = `<div class="goal"><span class="lbl">Nächste 4 Sonntage</span>
        <span class="gtxt"><b>${total} %</b> fertig</span>
        <span class="pbar"><i style="width:${total}%"></i></span>
        <span class="when">${slots.filter(s => s.vids.length).length} von 4 Sonntagen belegt · ${ready} ${ready===1?"Video":"Videos"} fertig oder nur noch zu posten</span></div>
      ${slots.map(s => `<div class="slot"><div class="remhead"><span class="lbl">${(d => WS[parse(d).getDay()]+" "+parse(d).getDate()+". "+MO[parse(d).getMonth()])(s.vids.length ? s.vids[0].pub : s.d)}</span><span class="when">${dd(s.vids.length ? s.vids[0].pub : s.d)}</span></div>
        ${s.vids.map(x => { const p = pct(x), ns = nextStep(x), st = cstage(x);
          return `<button class="pv" data-cid="${x.id}" data-cact="edit"><span class="pvt"><span class="txt">${esc(x.title)}</span><b>${p} %</b></span><span class="pbar"><i style="width:${p}%"></i></span><span class="meta">${st==="gepostet"?"Gepostet":st==="idee"?"Noch nicht gestartet":x.hold?"Wartet: "+esc(x.hold):"Nächster Schritt: "+(ns?ns.n+(x.part?" ("+x.part+" % geschafft)":""):"–")}</span></button>`; }).join("")
          || `<button class="free" data-slot="${s.d}">Frei – Video einplanen</button>`}</div>`).join("")}
      ${later.length?`<div class="remhead sec"><span class="lbl">Danach</span></div><ul class="list">${later.map(x => `<li class="item" data-cid="${x.id}"><button class="body" data-cact="edit"><span class="txt">${esc(x.title)}</span><span class="meta">${fmtDay(x.pub)} · ${pct(x)} %${x.hold?" · wartet: "+esc(x.hold):""}</span></button></li>`).join("")}</ul>`:""}
      ${open.length?`<p class="hint">${open.length} ${open.length===1?"Video":"Videos"} in Arbeit noch ohne Termin.</p>`:""}`;
    return;
  }
  if(ui.cview==="wissen"){
    const ks = [...S.know].sort((a,b) => (a.order||0)-(b.order||0));
    el.innerHTML = insight() + (ks.length ? ks.map(k => `<details class="know" data-kid="${k.id}"${ui.kopen===k.id?" open":""}><summary><h3>${esc(k.title)}</h3><p>${esc(k.sum||"")}</p>${k.date?`<span class="when">Stand ${fmtDate(k.date)}</span>`:""}</summary>
      ${(k.sections||[]).map((sec,si) => `<h4>${esc(sec.h)}</h4><ul class="${sec.check?"klist kdo":"klist"}">${(sec.items||[]).map((it,ii) => sec.check
        ? `<li class="item${it.done?" done":""}"><button class="check" data-kact="${si}.${ii}" aria-label="${it.done?"Wieder öffnen":"Erledigt"}">${checkSvg}</button><span class="body"><span class="txt">${esc(it.t)}</span></span></li>`
        : `<li>${esc(it.t||it)}</li>`).join("")}</ul>`).join("")}
      ${k.src?`<p class="src">${esc(k.src)}</p>`:""}</details>`).join("")
      : '<div class="empty">Hier landen Trends und deine Kanal-Analyse.</div>');
    return;
  }
  const wk = monday(today()), g = goal(), p = postedIn(wk), st = weekStreak();
  const card = x => { const ns = nextStep(x), n = STEPS.filter(s => csteps(x)[s.k]).length, late = x.due && x.due<today();
    return `<div class="vcard" data-cid="${x.id}">
      <button class="vhead" data-cact="edit"><h3>${esc(x.title)}</h3>${x.serie?`<span class="meta">${esc(x.serie)}</span>`:""}</button>
      <div class="steps" role="img" aria-label="${n} von ${STEPS.length} Schritten erledigt">${STEPS.map(s => `<i class="${csteps(x)[s.k]?"on":""}"></i>`).join("")}</div>
      ${x.hold?`<button class="wait" data-cact="edit"><small>Wartet auf</small>${esc(x.hold)}</button>`:ns?`<button class="next" data-cact="step"><span><small>Nächster Schritt</small><b>${ns.n}${x.part?" · "+x.part+" % geschafft":""}</b></span><span class="${late?"late":"muted"}">${x.due?(late?"überfällig seit ":"bis ")+fmtDay(x.due):x.pub?"kommt "+fmtDay(x.pub):"ohne Termin"}</span><span class="tick">${checkSvg}</span></button>`:""}
    </div>`; };
  const waiting = done.filter(x => x.views==null && x.posted && x.posted<=addDays(today(),-2)).slice(0,2);
  const cmsg = ui.cmsg; ui.cmsg = "";
  el.innerHTML = `${cmsg?`<div class="note" role="status">${esc(cmsg)}</div>`:""}
    <button class="goal" id="goalBtn" aria-label="Wochenziel ändern">
      <span class="lbl">Diese Woche</span>
      <span class="gtxt"><b>${p} von ${g}</b> gepostet${p>=g?" – Ziel erreicht":""}</span>
      <span class="gbar">${Array.from({length:g},(_,i) => `<i class="${i<p?"on":""}"></i>`).join("")}</span>
      <span class="when">${st>0 ? st+(st===1?" Woche":" Wochen")+" in Folge geschafft" : "Schaff das Ziel und starte deine Serie"}</span>
    </button>
    ${waiting.map(x => `<button class="ask" data-cid="${x.id}" data-cact="edit">Wie lief „${esc(x.title)}“? Views eintragen ›</button>`).join("")}
    <div class="remhead sec"><span class="lbl">${act.length>SHOW && !ui.allact ? "Als Nächstes dran · "+SHOW+" von "+act.length : "In Arbeit · "+act.length}</span>${act.length>SHOW?`<button class="link" id="allAct">${ui.allact?"Weniger":"Alle zeigen"}</button>`:""}</div>
    ${(ui.allact?act:act.slice(0,SHOW)).map(card).join("") || '<p class="hint">Nichts in Arbeit. Such dir unten eine Idee aus und starte sie.</p>'}
    <div class="remhead sec"><span class="lbl">Beste Ideen</span><button class="link" data-cv="ideen">Alle ${ideas.length} Ideen</button></div>
    <ul class="list">${ideas.slice(0,3).map(ideaRow).join("") || '<li class="hint">Keine Idee auf Lager. Tipp auf +.</li>'}</ul>
    ${done.length?`<div class="remhead sec"><span class="lbl">Zuletzt gepostet</span></div><ul class="list">${done.slice(0,3).map(x => `<li class="item" data-cid="${x.id}"><button class="body" data-cact="edit"><span class="txt">${esc(x.title)}</span><span class="meta">${x.posted?fmtDay(x.posted):""}${x.views!=null?" · "+Number(x.views).toLocaleString("de-DE")+" Views":""}</span></button></li>`).join("")}</ul>`:""}`;
}
const fmtDate = k => { const d = parse(k); return d.getDate()+". "+MO[d.getMonth()]+" "+d.getFullYear(); };
function startVideo(x){
  Object.assign(x, {stage:"aktiv", steps:csteps(x)}); commit(); contentSheet(x, true);
}
function doStep(x){
  const ns = nextStep(x); if(!ns) return;
  x.steps = {...csteps(x), [ns.k]:true}; x.due = ""; x.part = 0;
  if(ns.k==="post") Object.assign(x, {stage:"gepostet", posted:today()});
  commit();
}
function contentSheet(x, planning){
  const f = x ? { title:x.title, serie:x.serie||"", pot:x.pot||2, effort:x.effort||2, pub:x.pub||"", hold:x.hold||"", part:x.part||0, stage:cstage(x), steps:{...csteps(x)}, due:x.due||"", note:x.note||"", views:x.views??"", posted:x.posted||"" }
              : { title:"", serie:"", pot:2, effort:2, pub:"", hold:"", part:0, stage:"idee", steps:{}, due:"", note:"", views:"", posted:"" };
  const t = today();
  function draw(){
    const ns = STEPS.find(s => !f.steps[s.k]);
    openSheet(`
      ${planning?`<div><h2>Los geht's</h2><p>Leg fest, wann du den ersten Schritt machst. Ein fester Termin macht es viel wahrscheinlicher, dass es passiert.</p></div>`:""}
      <input type="text" id="fText" placeholder="Worum geht das Video?" value="${esc(f.title)}" autocomplete="off" enterkeyhint="done">
      <div><div class="lbl">Stand</div><div class="chips">${[["idee","Idee"],["aktiv","In Arbeit"],["gepostet","Gepostet"]].map(([k,n]) => `<button type="button" class="chip" data-stg="${k}" aria-pressed="${f.stage===k}">${n}</button>`).join("")}</div></div>
      ${f.stage==="aktiv"?`<div><div class="lbl">Erledigt</div><div class="chips">${STEPS.map(s => `<button type="button" class="chip" data-stp="${s.k}" aria-pressed="${!!f.steps[s.k]}">${s.n}</button>`).join("")}</div></div>
      ${ns?`<div><div class="lbl">${ns.n} schon zu</div><div class="chips">${[0,25,50,75,90].map(n => `<button type="button" class="chip" data-part="${n}" aria-pressed="${f.part===n}">${n} %</button>`).join("")}</div></div>`:""}
      <div><div class="lbl">${ns?ns.n+" bis":"Termin"}</div><div class="chips">
        <button type="button" class="chip" data-d="${t}" aria-pressed="${f.due===t}">Heute</button>
        <button type="button" class="chip" data-d="${addDays(t,1)}" aria-pressed="${f.due===addDays(t,1)}">Morgen</button>
        <span class="chip" aria-pressed="${!!f.due && f.due!==t && f.due!==addDays(t,1)}"><input type="date" id="fDate" value="${f.due}" aria-label="Datum"></span>
        <button type="button" class="chip" data-d="" aria-pressed="${!f.due}">Offen</button>
      </div></div>`:""}
      ${f.stage==="gepostet"?`<div><div class="lbl">Views nach 48 Stunden</div><input type="text" inputmode="numeric" id="fViews" placeholder="z. B. 12000" value="${esc(f.views)}" autocomplete="off"></div>`:""}
      ${f.stage==="idee"?`<div><div class="lbl">Potenzial</div><div class="chips">${POTS.map(p => `<button type="button" class="chip" data-pot="${p.v}" aria-pressed="${f.pot===p.v}">${p.n}</button>`).join("")}</div></div>`:""}
      ${f.stage!=="gepostet"?`<div><div class="lbl">Aufwand</div><div class="chips">${EFFS.map(p => `<button type="button" class="chip" data-eff="${p.v}" aria-pressed="${f.effort===p.v}">${p.n}</button>`).join("")}</div></div>
      ${f.stage==="aktiv"?`<div><div class="lbl">Wartet auf</div><input type="text" id="fHold" placeholder="leer lassen, wenn du weitermachen kannst" value="${esc(f.hold)}" autocomplete="off"></div>`:""}
      <div><div class="lbl">Erscheint am</div><div class="chips">${sundays().map(d => `<button type="button" class="chip" data-pub="${d}" aria-pressed="${f.pub===d}">${parse(d).getDate()}.${parse(d).getMonth()+1}.</button>`).join("")}<span class="chip" aria-pressed="${!!f.pub && !sundays().includes(f.pub)}"><input type="date" id="fPub" value="${f.pub}" aria-label="Anderes Datum"></span><button type="button" class="chip" data-pub="" aria-pressed="${!f.pub}">Offen</button></div></div>`:""}
      <div><div class="lbl">Serie</div><input type="text" id="fSerie" placeholder="optional, z. B. Dubiose Wege" value="${esc(f.serie)}" autocomplete="off"></div>
      <div><div class="lbl">Notiz</div><textarea id="fNoteC" class="short" placeholder="Hook, Ort, was du brauchst …" aria-label="Notiz">${esc(f.note)}</textarea></div>
      <div class="row">${x?'<button type="button" class="btn del" id="fDel">Löschen</button>':""}<button type="submit" class="btn primary">${x?"Speichern":"Hinzufügen"}</button></div>`,
    host => {
      const grab = () => { f.title = $("#fText").value; f.serie = $("#fSerie").value; f.note = $("#fNoteC").value; if($("#fViews")) f.views = $("#fViews").value; if($("#fHold")) f.hold = $("#fHold").value; };
      const keep = () => { grab(); draw(); };
      host.querySelectorAll("[data-stg]").forEach(b => b.onclick = () => { f.stage = b.dataset.stg; keep(); });
      host.querySelectorAll("[data-stp]").forEach(b => b.onclick = () => { f.steps[b.dataset.stp] = !f.steps[b.dataset.stp]; f.part = 0; keep(); });
      host.querySelectorAll("[data-part]").forEach(b => b.onclick = () => { f.part = +b.dataset.part; keep(); });
      host.querySelectorAll("[data-pot]").forEach(b => b.onclick = () => { f.pot = +b.dataset.pot; keep(); });
      host.querySelectorAll("[data-eff]").forEach(b => b.onclick = () => { f.effort = +b.dataset.eff; keep(); });
      host.querySelectorAll("[data-pub]").forEach(b => b.onclick = () => { f.pub = b.dataset.pub; keep(); });
      host.querySelectorAll("[data-d]").forEach(b => b.onclick = () => { f.due = b.dataset.d; keep(); });
      if($("#fDate")) $("#fDate").onchange = e => { f.due = e.target.value; keep(); };
      if($("#fDel")) $("#fDel").onclick = () => { S.content = S.content.filter(c => c.id!==x.id); closeSheet(); commit(); };
      if($("#fPub")) $("#fPub").onchange = e => { f.pub = e.target.value; keep(); };
      host._grab = grab;
    },
    () => {
      $("#sheetHost")._grab();
      const title = f.title.trim(); if(!title){ $("#fText").focus(); return; }
      const views = String(f.views).replace(/\D/g,"");
      const v = { title, serie:f.serie.trim(), pot:f.pot, effort:f.effort, pub:f.pub, hold:f.stage==="aktiv"?f.hold.trim():"", part:f.stage==="aktiv"?f.part:0, stage:f.stage, steps:f.steps, due:f.stage==="aktiv"?f.due:"", note:f.note.trim(),
                  posted:f.stage==="gepostet" ? (f.posted||t) : "", views:f.stage==="gepostet" && views ? +views : null };
      if(f.stage==="gepostet") v.steps = Object.fromEntries(STEPS.map(s => [s.k,true]));
      if(x){ const y = S.content.find(c => c.id===x.id); if(y) Object.assign(y, v); }
      else S.content.push({id:uid(), created:Date.now(), ...v});
      closeSheet(); commit();
    });
  }
  draw(); if(!x) focusSoon("#fText");
}
function planSheet(day){
  const free = S.content.filter(x => cstage(x)!=="gepostet" && !x.pub).sort((a,b) => (cstage(a)==="aktiv"?0:1)-(cstage(b)==="aktiv"?0:1) || pct(b)-pct(a) || ISORT.best(a,b)).slice(0,8);
  openSheet(`<h2>Video für So ${parse(day).getDate()}. ${MO[parse(day).getMonth()]}</h2><p>Angefangene Videos zuerst, danach deine besten Ideen.</p>
    <ul class="list">${free.map(x => `<li class="item"><button type="button" class="body" data-pick="${x.id}"><span class="txt">${esc(x.title)}</span><span class="meta">${cstage(x)==="aktiv" ? pct(x)+" % fertig" : "Idee · Potenzial "+dots(x.pot||2)+" · Aufwand "+dots(x.effort||2)}</span></button></li>`).join("") || '<li class="hint">Kein freies Video. Leg zuerst eine Idee an.</li>'}</ul>`,
  host => host.querySelectorAll("[data-pick]").forEach(b => b.onclick = () => { const x = S.content.find(c => c.id===b.dataset.pick); if(x) x.pub = day; closeSheet(); commit(); }), () => closeSheet());
}
function goalSheet(){
  openSheet(`<h2>Wochenziel</h2><p>Wie viele moe.haa-Videos willst du pro Woche posten? Lieber ein Ziel, das du sicher schaffst – die Serie zählt mehr als die Zahl.</p>
    <div class="chips">${[1,2,3,4,5,7].map(n => `<button type="button" class="chip" data-g="${n}" aria-pressed="${goal()===n}">${n}</button>`).join("")}</div>`,
  host => host.querySelectorAll("[data-g]").forEach(b => b.onclick = () => {
    const c = S.conf.find(c => c.id==="content"); if(c) c.goal = +b.dataset.g; else S.conf.push({id:"content", goal:+b.dataset.g});
    closeSheet(); commit(); }), () => closeSheet());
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
  if(!open.length && !done.length){ $("#list").innerHTML = '<li class="empty">Nichts geplant.<br>Tipp auf + für ein neues To-do.</li>'; return; }
  $("#list").innerHTML = open.map(x => itemHTML(x, ui.sort==="manual")).join("") + done.map(x => itemHTML(x,false)).join("");
}
/* Wochenansicht: oben die Woche auf einen Blick, darunter ein Block pro Tag mit Fristen, Videos und To-dos. */
function renderWeek(){
  const mon = monday(ui.sel), t = today();
  const days = Array.from({length:7}, (_,i) => { const k = addDays(mon,i), f = forDay(k);
    const ev = [
      ...S.dates.filter(x => nextDate(x)===k).map(x => ({tag:"Frist", text:x.text, did:x.id})),
      ...S.content.filter(x => cstage(x)!=="gepostet" && x.pub===k).map(x => ({tag:"Video", text:x.title+" erscheint · "+pct(x)+" %"})),
      ...S.content.filter(x => cstage(x)==="aktiv" && x.due===k && x.pub!==k && nextStep(x)).map(x => ({tag:"Video", text:x.title+": "+nextStep(x).n})),
      ...S.content.filter(x => cstage(x)==="gepostet" && x.posted===k).map(x => ({tag:"Gepostet", text:x.title})) ];
    return { k, ...f, ev, mins:f.open.reduce((n,x) => n+(x.mins||0), 0) }; });
  const open = days.reduce((n,d) => n+d.open.length, 0), done = days.reduce((n,d) => n+d.done.length, 0), all = open+done;
  const mins = days.reduce((n,d) => n+d.mins, 0), max = Math.max(60, ...days.map(d => d.mins)), p = all ? Math.round(done/all*100) : 0;
  let h = `<div class="wsum">
      <div class="wsumtop"><span class="gtxt"><b>${p} %</b> erledigt</span><span class="when">${done} von ${all} To-dos${mins?" · noch "+fmtMin(mins):""}</span></div>
      <span class="pbar"><i style="width:${p}%"></i></span>
      <div class="wbars" role="group" aria-label="Auslastung pro Tag">${days.map(d => { const dd = parse(d.k);
        return `<button data-jump="${d.k}" class="${d.k===t?"now":""}${d.k<t?" past":""}" aria-label="${WD[dd.getDay()]}: ${d.open.length} offen${d.mins?", "+fmtMin(d.mins):""}"><span class="wbar"><i style="height:${d.mins?Math.max(8,Math.round(d.mins/max*100)):0}%"></i></span><span class="wl">${WS[dd.getDay()]}</span><span class="wn">${d.open.length||(d.ev.length?"•":"")}</span></button>`; }).join("")}</div>
    </div>`;
  days.forEach(d => { const dd = parse(d.k), past = d.k<t, empty = !d.open.length && !d.done.length && !d.ev.length;
    h += `<section class="wday${d.k===t?" now":""}${past?" past":""}${empty?" empty":""}" id="wd-${d.k}">
      <div class="whead"><button class="wname" data-k="${d.k}"><b>${WD[dd.getDay()]}</b><span>${dd.getDate()}. ${MO[dd.getMonth()]}${d.k===t?" · heute":""}</span></button>
        <span class="wmeta">${d.open.length ? d.open.length+" offen"+(d.mins?" · "+fmtMin(d.mins):"") : empty ? "frei" : d.done.length ? "alles erledigt" : ""}</span>
        ${past?"":`<button class="wadd" data-addday="${d.k}" aria-label="To-do für ${WD[dd.getDay()]} hinzufügen">+</button>`}</div>
      ${d.ev.map(e => `<${e.did?`button data-did="${e.did}"`:"div"} class="wev"><span class="wtag">${e.tag}</span><span>${esc(e.text)}</span></${e.did?"button":"div"}>`).join("")}
      ${d.open.length ? `<ul class="list">${d.open.map(x => itemHTML(x,false)).join("")}</ul>` : ""}
      ${d.done.length ? `<details class="wdone"><summary>${d.done.length} erledigt</summary><ul class="list">${d.done.map(x => itemHTML(x,false)).join("")}</ul></details>` : ""}
    </section>`; });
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
function todoSheet(x, presetDay){
  const isNew = !x, t = today();
  const f = { text:x?x.text:"", mins:x?x.mins||0:15, day:x?x.day:(presetDay||(ui.view==="day"?ui.sel:t)), cat:x?x.cat||"":(ui.cat!=="all"?ui.cat:""), prio:x?x.prio||2:2 };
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
    $("#listCards").innerHTML = S.lists.length ? [...S.lists].sort((a,b) => a.name.localeCompare(b.name,"de")).map(l => { const o = l.items.filter(i => !i.done).length;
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
/* Notiz → Video-Idee: per Knopf, oder von selbst, wenn die erste Zeile mit „Video:“, „Idee:“ oder „/video“ beginnt */
const IDEA_RE = /^\s*(\/video|video-?idee\s*:|video\s*:|idee\s*:)\s*/i;
function noteToIdea(text, n){
  const [first, ...rest] = text.replace(IDEA_RE, "").trim().split("\n");
  const title = first.trim(); if(!title) return null;
  const x = {id:uid(), created:Date.now(), title, serie:"", pot:2, effort:2, stage:"idee", steps:{}, due:"", note:rest.join("\n").trim(), hold:"", pub:"", part:0, posted:"", views:null};
  S.content.push(x);
  if(n) S.notes = S.notes.filter(q => q.id!==n.id);
  return x;
}
function noteSheet(n){
  const orig = n ? n.text : "";
  const toIdea = text => { const x = noteToIdea(text, n); if(!x) return false;
    sheetOnClose = null; closeSheet(); ui.tab = "content"; ui.cview = "ideen"; pref("al_cview", ui.cview); commit(); scrollTo(0,0); contentSheet(x); return true; };
  const save = () => { const el = $("#fNote"); if(!el) return; const text = el.value.trim();
    if(text===orig.trim()) return;
    if(!text){ if(n) S.notes = S.notes.filter(x => x.id!==n.id); }
    else if(n){ const y = S.notes.find(q => q.id===n.id); if(y) Object.assign(y, {text, updated:Date.now()}); }
    else S.notes.push({id:uid(), text, updated:Date.now()});
    persist(); };
  openSheet(`<textarea id="fNote" placeholder="Erste Zeile wird der Titel …" aria-label="Notiz">${esc(orig)}</textarea>
    <button type="button" class="btn" id="fIdea">Als Video-Idee in Content übernehmen</button>
    <div class="row">${n?'<button type="button" class="btn del" id="fDel">Löschen</button>':""}<button type="submit" class="btn primary">Fertig</button></div>`,
  () => { if($("#fDel")) $("#fDel").onclick = () => { S.notes = S.notes.filter(x => x.id!==n.id); sheetOnClose = null; closeSheet(); commit(); };
    $("#fIdea").onclick = () => { if(!toIdea($("#fNote").value)) $("#fNote").focus(); }; },
  () => { const t = $("#fNote").value; if(IDEA_RE.test(t) && toIdea(t)) return; closeSheet(); }, () => { save(); render(); });
  if(!n) focusSoon("#fNote");
}

/* ---------- Einstellungen / Backup ---------- */
function settingsSheet(){
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  const tok = pref("alltag_token");
  openSheet(`<h2>Alltag</h2>
    ${standalone ? "" : "<p><b>Als App aufs iPhone:</b> in Safari auf Teilen tippen, dann „Zum Home-Bildschirm“.</p>"}
    <div><div class="lbl">Abgleich</div><p id="syncMsg" role="status">${esc(syncText())}</p></div>
    ${tok ? `<div class="row"><button type="button" class="btn soft" id="sNow">Jetzt abgleichen</button><button type="button" class="btn del" id="sOff">Trennen</button></div>`
          : `<input type="password" id="sTok" placeholder="Zugangsschlüssel einfügen" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Zugangsschlüssel">
             <div class="row"><button type="button" class="btn primary" id="sOn">Verbinden</button></div>`}
    <div><div class="lbl">Backup</div><p>Zusätzliche Sicherung als Text, unabhängig vom Abgleich.</p></div>
    <div class="row"><button type="button" class="btn soft" id="bCopy">Backup kopieren</button></div>
    <textarea id="bText" class="small" placeholder="Kopiertes Backup hier einfügen" aria-label="Backup-Text"></textarea>
    <div class="row"><button type="button" class="btn soft" id="bImport">Einspielen</button></div>
    <p id="bMsg" role="status"></p>`,
  () => {
    const say = t => $("#bMsg").textContent = t;
    if($("#sOn")) $("#sOn").onclick = () => { const v = $("#sTok").value.trim(); if(!v){ $("#sTok").focus(); return; } pref("alltag_token", v); closeSheet(); settingsSheet(); sync(); };
    if($("#sNow")) $("#sNow").onclick = () => sync();
    if($("#sOff")) $("#sOff").onclick = () => { try { localStorage.removeItem("alltag_token"); } catch(e){} setSync("off"); closeSheet(); settingsSheet(); };
    $("#bCopy").onclick = async () => { const json = JSON.stringify(S);
      try { await navigator.clipboard.writeText(json); say("Kopiert. Füg es z. B. in eine Notiz oder Mail an dich selbst ein."); }
      catch(e){ $("#bText").value = json; $("#bText").select(); say("Automatisch kopieren ging nicht – der Text steht oben, markier und kopier ihn."); } };
    $("#bImport").onclick = e => { const b = e.currentTarget; let d;
      try { d = JSON.parse($("#bText").value); if(!d || !Array.isArray(d.todos)) throw 0; } catch(err){ say("Das ist kein gültiges Alltag-Backup."); return; }
      if(!b.dataset.sure){ b.dataset.sure = 1; b.textContent = "Aktuelle Daten ersetzen?"; return; }
      const keep = { meta:S.meta, tomb:S.tomb }; S = normalize(d); Object.assign(S, keep); ui.list = null; closeSheet(); commit(); };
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
  if(ui.tab==="heute"){ renderFocus(); renderVid(); renderDates(); renderHeader(); if(ui.view==="day") renderDay(); else renderWeek(); }
  else if(ui.tab==="listen") renderLists();
  else if(ui.tab==="content") renderContent();
  else renderNotes();
}
document.querySelector(".tabs").addEventListener("click", e => {
  const b = e.target.closest("[data-tab]"); if(!b) return;
  if(ui.tab===b.dataset.tab && ui.tab==="listen") ui.list = null;
  if(ui.tab===b.dataset.tab && ui.tab==="heute"){ ui.sel = today(); ui.view = "day"; }
  ui.tab = b.dataset.tab; render(); scrollTo(0,0);
});
$("#tab-heute").addEventListener("click", e => {
  const fa = e.target.closest("[data-fact]");
  if(fa){ const f = S.focus.find(x => x.id===fa.closest("[data-fid]").dataset.fid); if(!f) return;
    if(fa.dataset.fact==="toggle"){ f.done = !f.done; commit(); } else focusSheet(f); return; }
  const va = e.target.closest("[data-vact]");
  if(va){ if(va.dataset.vact==="all"){ ui.tab = "content"; ui.cview = "jetzt"; render(); scrollTo(0,0); return; }
    const x = S.content.find(c => c.id===va.closest("[data-vid]").dataset.vid); if(!x) return;
    if(va.dataset.vact==="step") doStep(x); else contentSheet(x); return; }
  const dc = e.target.closest("[data-did]");
  if(dc){ dateSheet(S.dates.find(x => x.id===dc.dataset.did)); return; }
  const r = e.target.closest("[data-ract]");
  if(r){ const id = r.closest("[data-rid]").dataset.rid; if(r.dataset.ract==="toggle") toggleRem(id); else remSheet(S.reminders.find(x => x.id===id)); return; }
  const jp = e.target.closest("[data-jump]");
  if(jp){ const el = document.getElementById("wd-"+jp.dataset.jump); if(el) el.scrollIntoView({behavior:"smooth", block:"start"}); return; }
  const ad = e.target.closest("[data-addday]");
  if(ad){ todoSheet(null, ad.dataset.addday); return; }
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
$("#focusAdd").onclick = () => focusSheet(null);
$("#dateAdd").onclick = () => dateSheet(null);
$("#tab-content").addEventListener("click", e => {
  if(e.target.closest("#allAct")){ ui.allact = !ui.allact; render(); return; }
  const cv = e.target.closest("[data-cv]");
  if(cv){ ui.cview = cv.dataset.cv; pref("al_cview", ui.cview); render(); scrollTo(0,0); return; }
  if(e.target.closest("#goalBtn")){ goalSheet(); return; }
  const ka = e.target.closest("[data-kact]");
  if(ka){ const k = S.know.find(k => k.id===ka.closest("[data-kid]").dataset.kid); const [si,ii] = ka.dataset.kact.split(".").map(Number);
    const it = k && k.sections[si] && k.sections[si].items[ii]; if(it){ it.done = !it.done; ui.kopen = k.id; commit(); } return; }
  const is = e.target.closest("[data-isort]");
  if(is){ ui.isort = is.dataset.isort; pref("al_isort", ui.isort); render(); return; }
  const sl = e.target.closest("[data-slot]");
  if(sl){ planSheet(sl.dataset.slot); return; }
  const a = e.target.closest("[data-cact]"); if(!a) return;
  const x = S.content.find(c => c.id===a.closest("[data-cid]").dataset.cid); if(!x) return;
  if(a.dataset.cact==="edit") contentSheet(x);
  else if(a.dataset.cact==="start") startVideo(x);
  else doStep(x);
});
$("#tab-content").addEventListener("toggle", e => { const d = e.target.closest && e.target.closest("details.know"); if(d) ui.kopen = d.open ? d.dataset.kid : (ui.kopen===d.dataset.kid ? null : ui.kopen); }, true);
$("#add").onclick = () => ui.tab==="heute" ? todoSheet(null) : ui.tab==="listen" ? listSheet(null) : ui.tab==="content" ? contentSheet(null) : noteSheet(null);

/* ---------- Start ---------- */
(function prune(){ const cut = addDays(today(),-400); Object.keys(S.remDone).forEach(k => { if(k<cut) delete S.remDone[k]; }); })();
if(rollover()) persist();
render();
sync();
if(!storageOk) showMsg("Dieser Browser speichert gerade nichts – öffne die App in Safari bzw. vom Home-Bildschirm.");

/* Tageswechsel und fällige Reminder im Blick behalten, solange die App offen ist. */
let lastDay = today();
function tick(){
  const t = today();
  if(t!==lastDay){ if(ui.sel===lastDay) ui.sel = t; lastDay = t; if(rollover()) persist(); }
  if(!drag && !$("#scrim") && document.activeElement?.tagName!=="INPUT") render();
  if(!document.hidden) sync();
}
setInterval(tick, 60000);
document.addEventListener("visibilitychange", () => { if(!document.hidden) tick(); });

if("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
