const $=s=>document.querySelector(s),C=window.CFG;
const day=(t=Date.now())=>Math.floor((t-new Date(t).getTimezoneOffset()*6e4)/864e5);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const fmt=s=>esc(s).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/\n/g,'<br>');
const lbl=d=>d>=30?Math.round(d/30)+'mo':d+'d';
const hid=(s,q)=>{const t=s+'|'+q.toLowerCase().replace(/\s+/g,' ').trim();let a=5381,b=52711;for(const c of t){a=(a*33^c.charCodeAt(0))>>>0;b=(b*31+c.charCodeAt(0))>>>0}return a.toString(36)+b.toString(36)};
/* ---------- storage (IndexedDB) ---------- */
let hintOn=false,xOn=false,syncMsg='',db,cards=[],subjects=[],cur,npd,lastbk,days=new Set(),Q=[],shown=false,tab='home',PL=[],chf='';
const open=()=>new Promise((res,rej)=>{const r=indexedDB.open(C.DB,1);r.onupgradeneeded=()=>{const d=r.result;d.createObjectStore('cards',{keyPath:'id'});d.createObjectStore('log',{autoIncrement:true});d.createObjectStore('kv')};r.onsuccess=()=>{db=r.result;res()};r.onerror=()=>rej(r.error)});
const st=(s,m='readonly')=>db.transaction(s,m).objectStore(s);
const p=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
const all=s=>p(st(s).getAll()),put=(s,v,k)=>p(st(s,'readwrite').put(v,k)),getkv=k=>p(st('kv').get(k)),del=(s,k)=>p(st(s,'readwrite').delete(k)),clear=s=>p(st(s,'readwrite').clear());
const bulk=(s,a)=>new Promise((res,rej)=>{const t=db.transaction(s,'readwrite'),o=t.objectStore(s);a.forEach(v=>o.put(v));t.oncomplete=res;t.onerror=()=>rej(t.error)});
/* ---------- spaced repetition (SM-2 style) ---------- */
function next(c,r){let{ease,iv,reps}=c;
 if(r==1)return{ease:Math.max(1.3,ease-.2),iv:0,reps:0,lapse:1};
 if(reps==0)iv=[0,1,1,3][r];
 else if(reps==1)iv=[0,0,2,4,6][r];
 else iv=Math.max(c.iv+1,Math.round(iv*(r==2?1.2:r==3?ease:ease*1.3)));
 return{ease:Math.max(1.3,ease+(r==2?-.15:r==4?.15:0)),iv,reps:reps+1}}
function build(){const t=day(),s=cards.filter(c=>!c.gone&&c.subj==cur&&(!chf||c.ch==chf));
 const rev=s.filter(c=>c.first!=null&&c.due<=t).sort((a,b)=>a.due-b.due);
 const done=s.filter(c=>c.first===t).length;
 return[...rev,...s.filter(c=>c.first==null).sort((a,b)=>(a.dt||99999999)-(b.dt||99999999)||a.seq-b.seq).slice(0,Math.max(0,npd-done))]}
async function rate(r){const c=Q[0],n=next(c,r),t=day();
 Object.assign(c,{ease:n.ease,iv:n.iv,reps:n.reps,due:t+n.iv,last:t,upd:Date.now()});
 if(n.lapse)c.lapses++;if(c.first==null)c.first=t;
 await put('cards',c);await put('log',{t:Date.now(),id:c.id,r,d:t});days.add(t);
 Q.shift();if(r==1)Q.splice(Math.min(3,Q.length),0,c);shown=hintOn=xOn=false;show()}
/* ---------- views ---------- */
function go(t){tab=t;['home','browse','backup'].forEach(x=>$('#n-'+x).classList.toggle('on',x==t));({home,browse,backup}[t])()}
function subjSel(id,sel,fn=''){return`<select id="${id}" ${fn}>${subjects.map(s=>`<option ${s==sel?'selected':''}>${esc(s)}</option>`).join('')}</select>`}
function streak(){let t=day(),n=0;if(!days.has(t))t--;while(days.has(t)){n++;t--}return n}
function home(){const t=day(),s=cards.filter(c=>!c.gone&&c.subj==cur),chs=[...new Set(s.map(c=>c.ch).filter(Boolean))],b=build();
 const dueN=b.filter(c=>c.first!=null).length,newN=b.length-dueN;
 const old=lastbk&&Date.now()-lastbk<6048e5;
 $('#v').innerHTML=`<h1>${esc(C.TITLE)}</h1><div class="row"><button class="b s" onclick="sync()">Sync decks</button><small>${esc(syncMsg)}</small></div>
 ${cards.length&&!old?`<div class="card warn"><b>Back up your schedule</b><br><small>${lastbk?'Last backup was '+Math.floor((Date.now()-lastbk)/864e5)+' days ago.':'You have not saved a backup yet.'}</small><br><button class="b s" style="margin-top:8px" onclick="exportBk()">Back up now</button></div>`:''}
 <div class="row">${subjSel('sj',cur,'onchange="setSubj(this.value)"')}<button class="b s" style="flex:0" onclick="addSubj()">+ Subject</button></div>
 <select onchange="chf=this.value;home()"><option value="">All chapters</option>${chs.map(c=>`<option ${c==chf?'selected':''}>${esc(c)}</option>`).join('')}</select>
 <div class="card row"><div><div class="stat">${dueN}</div><small>to review</small></div><div><div class="stat">${newN}</div><small>new today</small></div><div><div class="stat">${streak()}</div><small>day streak</small></div></div>
 ${b.length?`<button class="b w" onclick="study()">Start studying</button>`:`<p class="mut">${s.length?'All done for today. Come back tomorrow.':'No cards yet. Press Sync decks to load your Excel files.'}</p>`}
 <p class="mut">${s.length} cards in this subject · ${s.filter(c=>c.iv>=21).length} well learned</p>`}
async function setSubj(v){cur=v;chf='';await put('kv',v,'cur');home()}
async function addSubj(){const n=(prompt('New subject name')||'').trim();if(!n||subjects.includes(n))return;subjects.push(n);await put('kv',subjects,'subjects');setSubj(n)}
function study(){Q=build();shown=hintOn=xOn=false;tab='study';show()}
function show(){if(!Q.length){$('#v').innerHTML=`<div class="card"><h2>Session complete</h2><p>No more cards due right now.</p><button class="b w" onclick="go('home')">Back to Today</button></div>`;return}
 const c=Q[0];
 $('#v').innerHTML=`<small>${Q.length} left${c.ch?' · '+esc(c.ch):''}</small><div class="card big" onclick="rev()">${fmt(c.q)}${shown?`<hr>${fmt(c.a)}`:'<p class="mut">Tap to show the answer</p>'}</div>
 ${!shown&&c.h?`<button class="b s w" onclick="hintOn=true;show()">Hint</button>`:''}
 ${shown&&(c.x||c.r)?`<button class="b s w" onclick="xOn=!xOn;show()">${xOn?'Hide':'Show'} explanation</button>${xOn?`<div class="card">${fmt(c.x||'')}${c.r?`<p class="mut">Reference: ${esc(c.r)}</p>`:''}</div>`:''}`:''}
 ${shown?`<div class="rt">${[1,2,3,4].map(r=>`<button class="b r${r}" onclick="rate(${r})">${['Again','Hard','Good','Easy'][r-1]}<small>${r==1?'soon':lbl(next(c,r).iv)}</small></button>`).join('')}</div>`:`<button class="b w" onclick="rev()">Show answer</button>`}
 <button class="b s w" onclick="go('home')">End session</button>
 ${hintOn&&c.h&&!shown?`<div class="sheet" onclick="hintOn=false;show()"><b>Hint</b><div>${fmt(c.h)}</div><small>Tap to close</small></div>`:''}`}
function rev(){if(!shown){shown=true;show()}}
addEventListener('keydown',e=>{if(tab!='study'||!Q.length)return;if(e.key==' '||e.key=='Enter'){e.preventDefault();rev()}else if(shown&&'1234'.includes(e.key))rate(+e.key)});
function browse(){$('#v').innerHTML=`<h2>Cards · ${esc(cur)}</h2><small>Read-only. Change cards in your Excel file, then press Sync decks.</small><input id="sq" placeholder="Search question, answer or chapter" oninput="list(this.value)"><div id="bl"></div>`;list('')}
function list(f){const s=cards.filter(c=>!c.gone&&c.subj==cur&&(c.q+c.a+c.ch).toLowerCase().includes(f.toLowerCase())),t=day();
 $('#bl').innerHTML=`<small>${s.length} cards${s.length>60?' (showing 60)':''}</small>`+s.slice(0,60).map(c=>`<div class="card"><small>${c.sno?'S.No '+c.sno+' · ':''}${esc(c.ch||'No chapter')} · ${c.first==null?'new':c.due<=t?'due now':'due in '+lbl(c.due-t)}</small><div>${fmt(c.q)}</div><small>${esc(c.a.slice(0,90).replace(/\*\*/g,''))}</small></div>`).join('')}
async function edit(id){const c=cards.find(x=>x.id==id),q=prompt('Question',c.q);if(q==null)return;const a=prompt('Answer',c.a);if(a==null)return;Object.assign(c,{q:q.trim(),a:a.trim(),upd:Date.now()});await put('cards',c);list($('#sq').value)}
async function rm(id){if(!confirm('Delete this card and its schedule?'))return;await del('cards',id);cards=cards.filter(c=>c.id!=id);list($('#sq').value)}
/* ---------- add & import ---------- */
function add(){$('#v').innerHTML=`<h2>Add cards</h2>
 <div class="card"><b>Import from Word, Excel or CSV</b><br><small>Excel/CSV: columns Chapter, Question, Answer. Word: headings = chapters; Q:/A: lines, or a 2-column table (Question | Answer).</small>
 <input type="file" accept=".xlsx,.xls,.csv,.docx,.txt" onchange="loadFile(this.files[0])">
 <button class="b s" onclick="tmpl()">Download Excel template</button></div>
 <div class="card"><b>Paste text</b><br><small>One card per line as Question :: Answer. Lines starting with # set the chapter.</small>
 <textarea id="pt" rows="4"></textarea><button class="b s" onclick="preview(toCards(textItems($('#pt').value),''))">Preview</button></div>
 <div id="pv"></div>
 <div class="card"><b>Add one card</b><input id="m1" placeholder="Chapter (optional)"><textarea id="m2" rows="2" placeholder="Question"></textarea><textarea id="m3" rows="2" placeholder="Answer"></textarea>
 <button class="b" onclick="addOne()">Save card</button></div>`}
function tmpl(){const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['Chapter','Question','Answer'],['Residential Status','When is an individual resident in India?','Stay of 182 days or more in the previous year, or 60 days or more in the previous year plus 365 days or more in the 4 preceding years (subject to exceptions).'],['Capital Gains','Which section defines "transfer"?','Section 2(47).']]),'Cards');XLSX.writeFile(wb,'flashcards-template.xlsx')}
function fromRows(r,sh){if(!r.length)return[];const H=r[0].map(x=>String(x||'').trim()),f=re=>H.findIndex(x=>re.test(x));
 let ci=f(/^(chapter|topic|unit|section|heading)/i),qi=f(/^(q|front|question|term)/i),ai=f(/^(a|back|answer|ans|definition)/i),s=1;
 if(qi<0||ai<0){s=0;[ci,qi,ai]=r[0].length>2?[0,1,2]:[-1,0,1]}
 return r.slice(s).map(x=>({ch:String((ci>=0&&x[ci])||sh).trim(),q:String(x[qi]||'').trim(),a:String(x[ai]||'').trim()})).filter(x=>x.q&&x.a)}
function htmlItems(h){const d=new DOMParser().parseFromString(h,'text/html'),o=[];
 const tx=e=>{const c=e.cloneNode(true);c.querySelectorAll('strong,b').forEach(b=>b.replaceWith('**'+b.textContent+'**'));c.querySelectorAll('br').forEach(b=>b.replaceWith('\n'));c.querySelectorAll('p,li').forEach(x=>x.append('\n'));return c.textContent.trim()};
 for(const e of d.body.children){const g=e.tagName;
  if(/^H\d/.test(g))o.push({h:tx(e)});
  else if(g=='TABLE')e.querySelectorAll('tr').forEach(r=>o.push({row:[...r.cells].map(tx)}));
  else if(/^[UO]L$/.test(g))e.querySelectorAll('li').forEach(l=>o.push({t:tx(l)}));
  else if(tx(e))o.push({t:tx(e)})}
 return o}
const textItems=s=>s.split(/\r?\n/).map(l=>l.trim()).filter(Boolean).map(l=>/^#+\s/.test(l)?{h:l.replace(/^#+\s*/,'')}:{t:l});
function toCards(items,ch0){const out=[];let ch=ch0,cur=null;const push=()=>{if(cur&&cur.q&&cur.a)out.push(cur);cur=null};
 for(const it of items){
  if(it.h){push();ch=it.h;continue}
  if(it.row){push();const[x,y,z]=it.row;if(x&&y&&!/^(q|question|front)$/i.test(x.trim()))out.push({ch:z||ch,q:x,a:y});continue}
  const t=it.t;let m;
  if(m=t.match(/^Q\s*\d*\s*[:.)-]\s*(.*)/i)){push();cur={ch,q:m[1],a:'',m:'q'}}
  else if(m=t.match(/^A\s*\d*\s*[:.)-]\s*(.*)/i)){if(cur){cur.a=m[1];cur.m='a'}}
  else if(!cur&&t.includes('::')){const[x,...y]=t.split('::');out.push({ch,q:x,a:y.join('::')})}
  else if(cur)cur[cur.m]+='\n'+t}
 push();return out.map(x=>({ch:(x.ch||'').trim(),q:x.q.trim(),a:x.a.trim()})).filter(x=>x.q&&x.a)}
async function loadFile(f){if(!f)return;const ext=f.name.split('.').pop().toLowerCase();let l=[];
 try{if(/^(xlsx?|csv)$/.test(ext)){const wb=XLSX.read(await f.arrayBuffer());for(const n of wb.SheetNames)l.push(...fromRows(XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1,blankrows:false}),wb.SheetNames.length>1?n:''))}
 else if(ext=='docx')l=toCards(htmlItems((await mammoth.convertToHtml({arrayBuffer:await f.arrayBuffer()})).value),'');
 else l=toCards(textItems(await f.text()),'')}catch(e){alert('Could not read this file: '+e.message);return}
 preview(l)}
function preview(l){PL=l;$('#pv').innerHTML=l.length?`<div class="card warn"><b>${l.length} cards found</b>${l.slice(0,3).map(c=>`<hr><small>${esc(c.ch||'No chapter')}</small><div>${fmt(c.q)}</div><small>${esc(c.a.slice(0,100))}</small>`).join('')}<hr>
 <small>Add to subject</small>${subjSel('ts',cur)}<label class="row"><span style="flex:0"><input type="checkbox" id="up"></span><span><small>Also update answers of cards that already exist (schedule is kept)</small></span></label>
 <button class="b w" onclick="doImport()">Import ${l.length} cards</button></div>`:`<div class="card warn">No cards found. Check the format above.</div>`}
async function commit(l,subj,upd){let n=0,u=0,d=0,seq=cards.filter(c=>c.subj==subj).reduce((m,c)=>Math.max(m,c.seq),0);const ex=new Map(cards.map(c=>[c.id,c])),w=[];
 for(const x of l){const id=hid(subj,x.q),e=ex.get(id);
  if(e){if(upd&&(e.a!=x.a||e.ch!=x.ch)){Object.assign(e,{a:x.a,ch:x.ch,upd:Date.now()});w.push(e);u++}else d++}
  else{const c={id,subj,ch:x.ch,q:x.q,a:x.a,seq:++seq,ease:2.5,iv:0,reps:0,due:0,lapses:0,first:null,last:null,upd:Date.now()};cards.push(c);ex.set(id,c);w.push(c);n++}}
 await bulk('cards',w);return{n,u,d}}
async function doImport(){const s=$('#ts').value,r=await commit(PL,s,$('#up').checked);PL=[];alert(`Added ${r.n}, updated ${r.u}, skipped ${r.d} duplicates.`);if(s!=cur){cur=s;await put('kv',s,'cur')}go('home')}
async function addOne(){const q=$('#m2').value.trim(),a=$('#m3').value.trim();if(!q||!a)return alert('Enter both a question and an answer.');await commit([{ch:$('#m1').value.trim(),q,a}],cur,false);$('#m2').value=$('#m3').value='';alert('Card saved.')}
/* ---------- backup ---------- */
async function snap(){const k='snap-'+day();if(!await getkv(k))await put('kv',JSON.stringify({cards,subjects}),k);
 const ks=(await p(st('kv').getAllKeys())).filter(x=>/^snap-/.test(x)).sort();for(const x of ks.slice(0,-7))await del('kv',x)}
async function exportBk(){const s=JSON.stringify({app:C.DB,v:1,at:Date.now(),subjects,npd,cards,log:await all('log')}),
 f=new File([s],`${C.DB}-${new Date().toISOString().slice(0,10)}.json`,{type:'application/json'});
 if(navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f]})}catch(e){if(e.name=='AbortError')return}}
 else{const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=f.name;a.click()}
 lastbk=Date.now();await put('kv',lastbk,'lastbk');if(tab=='home')home();else if(tab=='backup')backup()}
async function restoreJ(j,mode){if(!Array.isArray(j.cards))throw new Error('Not a valid backup file');
 if(mode=='replace'){await clear('cards');if(j.log)await clear('log');cards=[]}
 const m=new Map(cards.map(c=>[c.id,c])),w=[];
 for(const c of j.cards){const e=m.get(c.id);if(!e||(c.upd||0)>(e.upd||0)){m.set(c.id,c);w.push(c)}}
 cards=[...m.values()];await bulk('cards',w);if(mode=='replace'&&j.log)await bulk('log',j.log);
 subjects=[...new Set([...subjects,...(j.subjects||[])])];await put('kv',subjects,'subjects');if(!subjects.includes(cur))cur=subjects[0];await put('kv',cur,'cur');return w.length}
async function restoreFile(f){if(!f)return;try{const mode=$('#rm').value;if(mode=='replace'&&!confirm('This replaces everything on this device with the backup. Continue?'))return;
 const n=await restoreJ(JSON.parse(await f.text()),mode);alert(`Restored ${n} cards.`);location.reload()}catch(e){alert('Restore failed: '+e.message)}}
async function restoreSnap(k){if(!confirm('Go back to this daily snapshot? Reviews since then will be lost.'))return;await restoreJ(JSON.parse(await getkv(k)),'replace');location.reload()}
async function backup(){const ks=(await p(st('kv').getAllKeys())).filter(x=>/^snap-/.test(x)).sort().reverse();
 $('#v').innerHTML=`<h2>Backup & settings</h2>
 <div class="card"><b>Save a backup file</b><br><small>Holds all cards, subjects and your repetition schedule. ${lastbk?'Last saved '+new Date(lastbk).toLocaleDateString():'Not saved yet.'} Send it to Google Drive or WhatsApp from the share sheet.</small><button class="b w" onclick="exportBk()">Back up now</button></div>
 <div class="card"><b>Restore from a backup file</b><select id="rm"><option value="merge">Merge (keeps the newer version of each card)</option><option value="replace">Replace everything on this device</option></select><input type="file" accept=".json" onchange="restoreFile(this.files[0])"></div>
 <div class="card"><b>Automatic daily snapshots</b><br><small>Kept on this device for 7 days. Use them to undo mistakes. They do not survive clearing browser data, so keep backup files too.</small>${ks.map(k=>`<div class="row" style="margin-top:6px"><span>${new Date(+k.slice(5)*864e5+432e5).toDateString()}</span><button class="b s" style="flex:0" onclick="restoreSnap('${k}')">Restore</button></div>`).join('')}</div>
 <div class="card"><b>New cards per day</b><input type="number" min="0" value="${npd}" onchange="npd=+this.value;put('kv',npd,'npd')"></div>`}
/* ---------- sync decks from GitHub (decks/*.xlsx: file = subject, sheet = deck) ---------- */
function parseSheet(r){const H=(r[0]||[]).map(x=>String(x||'').trim()),f=re=>H.findIndex(x=>re.test(x)),
 I={n:f(/^(s\.?\s*no|sr|serial|no\.?$)/i),q:f(/^(q|question|what)/i),h:f(/^hint/i),a:f(/^(a|ans)/i),x:f(/^(expl|long|detail)/i),r:f(/^ref/i),d:f(/^date/i)};
 if(I.n<0||I.q<0||I.a<0)return null;const g=(x,i)=>i<0?'':String(x[i]??'').trim();
 return r.slice(1).map(x=>{const p=pdate(I.d<0?'':x[I.d]);return{n:parseInt(x[I.n]),q:g(x,I.q),a:g(x,I.a),h:g(x,I.h),x:g(x,I.x),r:g(x,I.r),dt:p.k,bd:p.bad||0}}).filter(x=>x.n>0&&x.q&&x.a)}
function pdate(v){if(v==null||v==='')return{k:0};let d,m,y;
 if(typeof v=='number'){const t=new Date(Math.round((v-25569)*864e5));d=t.getUTCDate();m=t.getUTCMonth()+1;y=t.getUTCFullYear()}
 else{const s=String(v).trim().match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/);if(!s)return{k:0,bad:1};d=+s[1];m=+s[2];y=+s[3]}
 const t=new Date(Date.UTC(y,m-1,d));return t.getUTCDate()==d&&t.getUTCMonth()==m-1&&y>2000?{k:y*1e4+m*100+d}:{k:0,bad:1}}
async function sync(){syncMsg='Syncing…';if(tab=='home')home();
 try{const[o,rp]=C.GH?C.GH.split('/'):[location.hostname.split('.')[0],location.pathname.split('/')[1]];
  const ls=await(await fetch(`https://api.github.com/repos/${o}/${rp}/contents/decks`)).json();
  const ex=new Map(cards.map(c=>[c.id,c])),w=[],seen=new Set(),files=[],badSh=new Set();let n=0,u=0,bad=0,nd=0;
  for(const f of ls.filter(f=>/\.xlsx$/i.test(f.name)&&!f.name.startsWith('~'))){
   const subj=f.name.replace(/\.xlsx$/i,''),wb=XLSX.read(await(await fetch(f.download_url)).arrayBuffer());files.push(subj);
   if(!subjects.includes(subj))subjects.push(subj);
   for(const sh of wb.SheetNames){const rows=parseSheet(XLSX.utils.sheet_to_json(wb.Sheets[sh],{header:1,blankrows:false}));
    if(!rows){bad++;badSh.add(subj+'|'+sh);continue}
    for(const x of rows){const id=hid(subj+'|'+sh,'#'+x.n);if(seen.has(id)){bad++;continue}seen.add(id);const c=ex.get(id),d={ch:sh,q:x.q,a:x.a,h:x.h,x:x.x,r:x.r,dt:x.dt};nd+=x.bd;
     if(c){if(c.gone||Object.keys(d).some(k=>c[k]!==d[k])){Object.assign(c,d,{gone:false,upd:Date.now()});w.push(c);u++}}
     else{const k={id,src:'x',subj,sno:x.n,...d,seq:x.n,ease:2.5,iv:0,reps:0,due:0,lapses:0,first:null,last:null,upd:Date.now()};cards.push(k);w.push(k);n++}}}}
  for(const c of cards)if(c.src=='x'&&!seen.has(c.id)&&!c.gone&&!badSh.has(c.subj+'|'+c.ch)){c.gone=true;c.upd=Date.now();w.push(c)}
  subjects=subjects.filter(s=>files.includes(s)||cards.some(c=>!c.gone&&c.subj==s));if(!subjects.length)subjects=[C.SUBJECT];
  await bulk('cards',w);await put('kv',subjects,'subjects');
  if(files.length&&!subjects.includes(cur)){cur=files[0];await put('kv',cur,'cur')}
  if(files.length&&!cards.some(c=>!c.gone&&c.subj==cur)){cur=files[0];await put('kv',cur,'cur')}
  syncMsg=`${n} new, ${u} updated`+(bad?`, ${bad} skipped (check S.No / headers)`:'')+(nd?`, ${nd} unreadable dates (use dd-mm-yyyy)`:'')}
 catch(e){syncMsg='Sync failed: offline or no decks folder'}
 if(tab=='home')home()}
/* ---------- start ---------- */
(async()=>{await open();cards=await all('cards');subjects=await getkv('subjects')||[C.SUBJECT];cur=await getkv('cur')||subjects[0];npd=await getkv('npd')??C.NEW_PER_DAY;lastbk=await getkv('lastbk');
 (await all('log')).forEach(l=>days.add(l.d));navigator.storage?.persist?.();await snap();go('home');if(navigator.onLine)sync();
 if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js')})();
