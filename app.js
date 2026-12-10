const $=s=>document.querySelector(s),C=window.CFG;
const day=(t=Date.now())=>Math.floor((t-new Date(t).getTimezoneOffset()*6e4)/864e5);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const fmt=s=>esc(s).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/\n/g,'<br>');
const tm=n=>Math.max(1,Math.round(n*(C.SEC_PER_CARD||20)/60))+' min';
const lbl=d=>d>=30?Math.round(d/30)+'mo':d+'d';
const hid=(s,q)=>{const t=s+'|'+q.toLowerCase().replace(/\s+/g,' ').trim();let a=5381,b=52711;for(const c of t){a=(a*33^c.charCodeAt(0))>>>0;b=(b*31+c.charCodeAt(0))>>>0}return a.toString(36)+b.toString(36)};
/* ---------- storage (IndexedDB) ---------- */
let ssz=0,secf='',undo=null,pz=null,smode='a',hard=[],shuf=false,revD=0,maxrev=100,prac=false,hintOn=false,xOn=false,syncMsg='',db,cards=[],subjects=[],cur,npd,lastbk,days=new Set(),Q=[],shown=false,tab='home',PL=[],chf='';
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
function plan(){const t=day(),s=cards.filter(c=>!c.gone&&c.subj==cur),left=build('').length,done=s.filter(c=>c.last===t&&c.due>t).length,total=left+done,sec=C.SEC_PER_CARD||20,size=ssz>0?ssz:Math.min(Math.floor(240/sec),total>100?12:10);
 return{left,total,done,size,micro:ssz>0?total>ssz:total>(C.MICRO_ABOVE||50),n:Math.ceil(total/size),x:Math.floor(done/size)+1}}
function gap(c,r){const n=next(c,r);let f=1;if(hard.includes(c.subj+'|'+c.ch))f*=C.PRIORITY_FACTOR||.6;if(isImp(c))f*=C.IMPORTANT_FACTOR||.6;if(n.iv>1&&f<1)n.iv=Math.max(1,Math.round(n.iv*f));return n}
function cap(t,iv,id){let d=t+iv;if(revD>t&&d>revD)d=Math.max(t+1,revD-parseInt(id.slice(-2),36)%7);return d}
const isImp=c=>c.imp||c.ix,isHard=c=>c.lr?c.lr<3:(c.lh&&day()-c.lh<=7);
const rk=c=>c.first!=null&&c.due<=day()&&isHard(c)?1:isImp(c)?2:c.first!=null?0:3;
const bk=c=>c.iv<=0?0:c.iv<=1?1:c.iv<=4?2:c.iv<=9?3:4;
const dcol=n=>{let h=0;for(const x of n)h=(h*31+x.charCodeAt(0))%360;return h};
function agoL(s,t,d){const dc=s.filter(c=>c.ch==d),lt=Math.max(0,...dc.map(c=>c.lt||0)),ld=Math.max(0,...dc.map(c=>c.last||0));
 if(lt&&day(lt)==t)return'Today '+new Date(lt).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
 return!ld?'Not yet':ld==t?'Today':ld==t-1?'Yesterday':(t-ld)+'d ago'}
document.head.insertAdjacentHTML('beforeend','<style>.tiles{display:flex;gap:8px;overflow-x:auto;padding:6px 2px 10px}.tile{flex:0 0 96px;border:1px solid var(--line);border-radius:10px;padding:8px;background:var(--card);display:flex;flex-direction:column;gap:2px;cursor:pointer}.tile.on{border-color:var(--acc);box-shadow:0 0 0 2px var(--acc)}.tile b{font-size:13px;line-height:1.2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.tile small{font-size:11px;white-space:nowrap}.ic{width:36px;height:36px;border-radius:8px;color:#fff;display:flex;align-items:center;justify-content:center;font:700 14px Georgia,serif;margin-bottom:4px}</style>');
function build(d){const t=day(),s=cards.filter(c=>!c.gone&&c.subj==cur&&(!d||c.ch==d&&(!secf||c.sec==secf)));
 const rev=s.filter(c=>c.first!=null&&c.due<=t).sort((a,b)=>a.due-b.due);
 const done=s.filter(c=>c.first===t).length;
 return[...(maxrev?rev.slice(0,maxrev):rev),...s.filter(c=>c.first==null).sort((a,b)=>(a.dt||99999999)-(b.dt||99999999)||a.seq-b.seq).slice(0,Math.max(0,npd-done))].sort((a,b)=>rk(a)-rk(b)||(a.first==null)-(b.first==null)||(a.first==null?(a.dt||99999999)-(b.dt||99999999)||a.seq-b.seq:a.due-b.due))}
async function rate(r){if(prac){const k=Q.shift();undo={c:k,snap:null};if(r==1)Q.splice(Math.min(3,Q.length),0,k);shown=hintOn=xOn=false;show();return}
 const c=Q[0],n=gap(c,r),t=day(),snap={...c};
 const dd=cap(t,n.iv,c.id);Object.assign(c,{ease:n.ease,iv:dd-t,reps:n.reps,due:dd,last:t,upd:Date.now()});
 if(n.lapse&&c.la!==t){c.lapses++;c.la=t}c.lr=r;if(r<3)c.lh=t;c.lt=Date.now();if(c.first==null)c.first=t;
 await put('cards',c);const lk=await put('log',{t:Date.now(),id:c.id,r,d:t,s:c.subj,h:c.ch,n:c.sno});undo={c,snap,k:lk};days.add(t);
 Q.shift();if(r==1)Q.splice(Math.min(3,Q.length),0,c);shown=hintOn=xOn=false;show()}
/* ---------- views ---------- */
function go(t){tab=t;['home','browse','backup'].forEach(x=>$('#n-'+x).classList.toggle('on',x==t));({home,browse,backup}[t])()}
function subjSel(id,sel,fn=''){return`<select id="${id}" ${fn}>${subjects.map(s=>`<option ${s==sel?'selected':''}>${esc(s)}</option>`).join('')}</select>`}
function streak(){let t=day(),n=0;if(!days.has(t))t--;while(days.has(t)){n++;t--}return n}
function home(){const s=cards.filter(c=>!c.gone&&c.subj==cur),decks=[...new Set(s.map(c=>c.ch).filter(Boolean))];
 if(!decks.includes(chf))chf=decks[0]||'';
 const tm=n=>Math.max(1,Math.round(n*(C.SEC_PER_CARD||20)/60))+' min',b=build(''),dueN=b.filter(c=>c.first!=null).length,newN=b.length-dueN,dk=s.filter(c=>c.ch==chf&&(!secf||c.sec==secf)),bd=build(chf),
 old=lastbk&&Date.now()-lastbk<6048e5;
 const t=day(),fd=d=>new Date(d*864e5).toISOString().slice(0,10).split('-').reverse().join('-'),nw=s.filter(c=>c.first==null).length,dl=revD-t,need=dl>0?Math.ceil(nw/dl):0,over=maxrev?s.filter(c=>c.first!=null&&c.due<=t).length-maxrev:0,
 pl=plan(),rc=[0,1,2,3].map(k=>b.filter(c=>rk(c)==k).length),bc=[0,1,2,3,4].map(k=>b.filter(c=>c.first!=null&&bk(c)==k).length),ovd=b.filter(c=>c.first!=null&&c.due<t).length,
 tiles=decks.map(d=>{const du=s.filter(c=>c.ch==d&&c.first!=null&&c.due<=t).length,ic=(d.match(/^\d+/)||[d[0]])[0];
  return`<div class="tile ${d==chf?'on':''}" data-d="${esc(d)}" onclick="chf=this.dataset.d;secf='';home()"><div class="ic" style="background:hsl(${dcol(d)},45%,38%)">${esc(ic.slice(0,3))}</div><b>${hard.includes(cur+'|'+d)?'★ ':''}${esc(d.replace(/^\d+[\s_.-]*/,'').slice(0,14)||d)}</b><small>${du} due</small><small>${agoL(s,t,d)}</small></div>`}).join(''),pzBox=pz&&pz.d==t&&pz.ids.length?`<div class="card warn"><b>Paused session</b><br><small>${pz.ids.length} cards left in it.</small><button class="b w" onclick="resume()">Resume</button></div>`:'',secs=[...new Set(s.filter(c=>c.ch==chf&&c.sec).map(c=>c.sec))],
 
 revBox=!revD?`<div class="card warn"><b>Set your first revision date</b><br><small>Open Backup and choose a date. No card will be scheduled after it.</small></div>`:dl<=0?`<div class="card warn"><b>Revision date reached</b><br><small>Set the next revision date in Backup.</small></div>`:`<div class="card"><b>First revision: ${fd(revD)}</b><br><small>${dl} days left${nw?` · ${nw} new cards unseen, about ${need} a day needed${need>npd?' (above your limit of '+npd+')':''}`:''}</small></div>`;
 $('#v').innerHTML=`<h1>${esc(C.TITLE)}</h1><div class="row"><button class="b s" onclick="sync()">Sync decks</button><small>${esc(syncMsg)}</small></div>
 ${cards.length&&!old?`<div class="card warn"><b>Back up your schedule</b><br><small>${lastbk?'Last backup was '+Math.floor((Date.now()-lastbk)/864e5)+' days ago.':'You have not saved a backup yet.'}</small><br><button class="b s" style="margin-top:8px" onclick="exportBk()">Back up now</button></div>`:''}
 ${subjSel('sj',cur,'onchange="setSubj(this.value)"')}
 <label class="row" style="margin:8px 0"><span style="flex:0"><input type="checkbox" ${shuf?'checked':''} onchange="setShuf(this.checked)"></span><span>Show cards in random order</span></label>${pzBox}${revBox}<div class="card"><b>Today's schedule</b><div class="row" style="margin-top:6px"><div><div class="stat">${dueN}</div><small>old · revision</small></div><div><div class="stat">${newN}</div><small>new · first time</small></div><div><div class="stat">${streak()}</div><small>day streak</small></div></div><div style="height:8px;background:var(--line);border-radius:4px;margin:10px 0 2px"><div style="width:${pl.total?Math.round(pl.done*100/pl.total):0}%;height:8px;background:var(--ok);border-radius:4px"></div></div><small>${pl.done} of ${pl.total} done today</small><br><small>Old by stage: 1-day ${bc[1]} · 3-day ${bc[2]} · 7-day ${bc[3]} · 10+ day ${bc[4]}${bc[0]?' · relearn '+bc[0]:''}${ovd?' · '+ovd+' overdue':''}</small><br><small>Order: ${rc[0]} revision · ${rc[1]} marked hard · ${rc[2]} important · ${rc[3]} new</small>
 ${b.length?`${pl.micro?`<p>${pl.total} cards today, split into ${pl.n} short sessions of about ${tm(pl.size)} each.</p><p><b>Session ${pl.x} of ${pl.n}</b> · ${Math.min(pl.size,pl.left)} cards · about ${tm(Math.min(pl.size,pl.left))}</p>`:`<p>${b.length} cards · about ${tm(b.length)}</p>`}${over>0?`<small>${over} more are due, over your daily limit of ${maxrev}.</small>`:''}<button class="b w" onclick="study('a')">${pl.micro?'Start session '+pl.x:"Start today's schedule"}</button><button class="b s w" onclick="study('q')">Quick 3 cards · about 1 min</button>`:`<p class="mut">${s.length?'All done for today.':'No cards yet. Press Sync decks to load your Excel files.'}</p>`}</div>
 ${decks.length?`<div class="card"><b>Revise one deck</b><div class="tiles">${tiles}</div><select onchange="chf=this.value;secf='';home()">${decks.map(d=>`<option value="${esc(d)}" ${d==chf?'selected':''}>${hard.includes(cur+'|'+d)?'★ ':''}${esc(d)}</option>`).join('')}</select>${secs.length?`<select onchange="secf=this.value;home()"><option value="">All sections</option>${secs.map(x=>`<option ${x==secf?'selected':''}>${esc(x)}</option>`).join('')}</select>`:''}
 <p class="mut">${dk.length} cards in this deck · ${bd.length} due or new today${bd.length?' (about '+tm(bd.length)+')':''}</p>
 <button class="b w" onclick="study('d')" ${bd.length?'':'disabled'}>Due today in ${secf?'this section':'this deck'}</button>
 <button class="b s w" onclick="study('p')">Practice all ${dk.length} cards · about ${tm(dk.length)}</button><small>Practice does not change your schedule.</small><hr><button class="b s w" onclick="togHard()">${hard.includes(cur+'|'+chf)?'★ Important deck · tap to unmark':'☆ Mark deck as important / difficult'}</button><small>Important decks come back about 40% sooner each time.</small></div>`:''}
 <div class="card"><b>Collections</b><br><small>Practice only. Your schedule is not changed.</small>${[['w','Weak (forgotten on 2+ days)'],['d','Difficult (Again/Hard this week)'],['i','Important ★']].map(([k,l])=>{const n=s.filter(COL[k]).length;return`<button class="b s w" onclick="coll('${k}')" ${n?'':'disabled'}>${l} · ${n}</button>`}).join('')}</div>
 <p class="mut">${s.length} cards in this subject · ${s.filter(c=>c.iv>=21).length} well learned</p>`}
async function setSubj(v){cur=v;chf='';secf='';await put('kv',v,'cur');home()}
function study(m){prac=m=='p';Q=prac?cards.filter(c=>!c.gone&&c.subj==cur&&c.ch==chf&&(!secf||c.sec==secf)).sort((a,b)=>(a.dt||99999999)-(b.dt||99999999)||a.seq-b.seq):build(m=='d'?chf:'');smode=m;if(m=='q')Q=Q.slice(0,3);undo=null;pz=null;put('kv',null,'pause');if(m=='a'){const p=plan();if(p.micro)Q=Q.slice(0,p.size)}shufQ();
 shown=hintOn=xOn=false;tab='study';show()}
function show(){if(!Q.length){if(pz){pz=null;put('kv',null,'pause')}const p=smode=='a'&&!prac?plan():null,more=p&&p.micro&&p.left>0,k=more?Math.min(p.size,p.left):0;
  $('#v').innerHTML=`<div class="card"><h2>${more?'Session '+(p.x-1)+' of '+p.n+' done':'Session complete'}</h2><p>${more?p.left+' cards left today. Next session: '+k+' cards, about '+tm(k)+'.':'No more cards due right now.'}</p>${more?`<button class="b w" onclick="study('a')">Start session ${p.x}</button>`:''}<button class="b ${more?'s ':''}w" onclick="go('home')">${more?'Take a break':'Back to Today'}</button></div>`;return}
 const c=Q[0];
 $('#v').innerHTML=`<small>${prac?'Practice · ':''}${Q.length} left${c.ch?' · '+esc(c.ch):''}${isImp(c)?' · ★ important':''}${rk(c)==1?' · marked hard before':''}</small><div class="card big" onclick="rev()">${fmt(c.q)}${shown?`<hr>${fmt(c.a)}${c.m?`<p class="mut">Memory trick: ${fmt(c.m)}</p>`:''}`:'<p class="mut">Tap to show the answer</p>'}</div>
 ${!shown&&c.h?`<button class="b s w" onclick="hintOn=true;show()">Hint</button>`:''}
 ${shown&&(c.x||c.r)?`<button class="b s w" onclick="xOn=!xOn;show()">${xOn?'Hide':'Show'} explanation</button>${xOn?`<div class="card">${fmt(c.x||'')}${c.r?`<p class="mut">Reference: ${esc(c.r)}</p>`:''}</div>`:''}`:''}
 ${shown?`<div class="rt" ${prac?'style="grid-template-columns:1fr 1fr"':''}>${(prac?[1,3]:[1,2,3,4]).map(r=>`<button class="b r${r}" onclick="rate(${r})">${prac&&r==3?'Got it':['Again','Hard','Good','Easy'][r-1]}<small>${prac?'practice':r==1?'soon':lbl(cap(day(),gap(c,r).iv,c.id)-day())}</small></button>`).join('')}</div>`:`<button class="b w" onclick="rev()">Show answer</button>`}
 <div class="row" style="margin-top:8px"><button class="b s" onclick="back()">‹ Previous</button><button class="b s" onclick="skip()">Skip ›</button><button class="b s" onclick="togImp()">${c.ix?'★ Important (Excel)':(c.imp?'★':'☆')+' Important'}</button></div><small>Swipe left for previous, right to skip.</small>
 <button class="b s w" onclick="pause()">Pause and leave</button>
 ${hintOn&&c.h&&!shown?`<div class="sheet" onclick="hintOn=false;show()"><b>Hint</b><div>${fmt(c.h)}</div><small>Tap to close</small></div>`:''}`}
function rev(){if(!shown){shown=true;show()}}
addEventListener('keydown',e=>{if(tab!='study'||!Q.length)return;if(e.key==' '||e.key=='Enter'){e.preventDefault();rev()}else if(shown&&'1234'.includes(e.key))rate(+e.key)});
function browse(){$('#v').innerHTML=`<h2>Cards · ${esc(cur)}</h2><small>Read-only. Change cards in your Excel file, then press Sync decks.</small><input id="sq" placeholder="Search question, answer or chapter" oninput="list(this.value)"><div id="bl"></div>`;list('')}
function list(f){const s=cards.filter(c=>!c.gone&&c.subj==cur&&(c.q+c.a+c.ch).toLowerCase().includes(f.toLowerCase())),t=day();
 $('#bl').innerHTML=`<small>${s.length} cards${s.length>60?' (showing 60)':''}</small>`+s.slice(0,60).map(c=>`<div class="card"><small>${c.sno?'S.No '+c.sno+' · ':''}${esc(c.ch||'No chapter')} · ${c.first==null?'new':c.due<=t?'due now':'due in '+lbl(c.due-t)}</small><div>${fmt(c.q)}</div><small>${esc(c.a.slice(0,90).replace(/\*\*/g,''))}</small></div>`).join('')}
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
 <div class="card"><b>Review history</b><br><small>Every rating is saved with the date, deck and S.No, and is included in your backup file. Download it as a CSV for Excel.</small><button class="b s w" onclick="exportHist()">Download history (CSV)</button></div>
 <div class="card"><b>Cards per micro-session</b><br><small>Today's schedule is split into sessions of this size. Automatic splits only when there are more than 50 cards, into sessions of about 3 to 4 minutes.</small><select onchange="ssz=+this.value;put('kv',ssz,'ssz')">${[[0,'Automatic'],[3,'3 cards'],[5,'5 cards'],[7,'7 cards'],[10,'10 cards'],[12,'12 cards'],[15,'15 cards']].map(([v,l])=>`<option value="${v}" ${v==ssz?'selected':''}>${l}</option>`).join('')}</select></div>
 <div class="card"><b>New cards per day</b><input type="number" min="0" value="${npd}" onchange="npd=+this.value;put('kv',npd,'npd')"></div>
 <div class="card"><b>First revision date</b><br><small>No card will be scheduled after this date. Choose a date earlier than your exam.</small><input type="date" value="${revD?new Date(revD*864e5).toISOString().slice(0,10):''}" onchange="setRev(this.value)"></div>
 <div class="card"><b>Reviews per day limit</b><br><small>The most overdue cards come first. 0 means no limit.</small><input type="number" min="0" value="${maxrev}" onchange="maxrev=+this.value;put('kv',maxrev,'maxrev')"></div>`}
/* ---------- sync decks from GitHub (decks/*.xlsx: file = subject, sheet = deck) ---------- */
function parseSheet(r){const H=(r[0]||[]).map(x=>String(x||'').trim()),f=re=>H.findIndex(x=>re.test(x)),
 I={n:f(/^(s\.?\s*no|sr|serial|no\.?$)/i),q:f(/^(q|question|what)/i),h:f(/^hint/i),a:f(/^(a|ans)/i),x:f(/^(expl|long|detail)/i),r:f(/^ref/i),d:f(/^date/i),m:f(/^(mnem|trick)/i),s:f(/^(head|section|group)/i),i:f(/^imp/i)};
 if(I.n<0||I.q<0||I.a<0)return null;const g=(x,i)=>i<0?'':String(x[i]??'').trim();
 return r.slice(1).map(x=>{const p=pdate(I.d<0?'':x[I.d]);return{n:parseInt(x[I.n]),q:g(x,I.q),a:g(x,I.a),h:g(x,I.h),x:g(x,I.x),r:g(x,I.r),m:g(x,I.m),s:g(x,I.s),i:(v=>!!v&&!['no','n','0','false','-'].includes(v.toLowerCase()))(g(x,I.i)),dt:p.k,bd:p.bad||0}}).filter(x=>x.n>0&&x.q&&x.a)}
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
    for(const x of rows){const id=hid(subj+'|'+sh,'#'+x.n);if(seen.has(id)){bad++;continue}seen.add(id);const c=ex.get(id),d={ch:sh,q:x.q,a:x.a,h:x.h,x:x.x,r:x.r,m:x.m,sec:x.s,ix:x.i,dt:x.dt};nd+=x.bd;
     if(c){if(c.gone||Object.keys(d).some(k=>(c[k]||'')!==(d[k]||''))){const o={};['q','a','h','x','r','m'].forEach(k=>{if((c[k]||'')!==(d[k]||''))o[k]=c[k]||''});if(Object.keys(o).length){(c.hist=c.hist||[]).push({d:day(),o});c.mod=day()}Object.assign(c,d,{gone:false,upd:Date.now()});w.push(c);u++}}
     else{const k={id,src:'x',subj,sno:x.n,...d,seq:x.n,ease:2.5,iv:0,reps:0,due:0,lapses:0,first:null,last:null,upd:Date.now()};cards.push(k);w.push(k);n++}}}}
  for(const c of cards)if(c.src=='x'&&!seen.has(c.id)&&!c.gone&&!badSh.has(c.subj+'|'+c.ch)){c.gone=true;c.upd=Date.now();w.push(c)}
  subjects=subjects.filter(s=>files.includes(s)||cards.some(c=>!c.gone&&c.subj==s));if(!subjects.length)subjects=[C.SUBJECT];
  await bulk('cards',w);await put('kv',subjects,'subjects');
  if(files.length&&!subjects.includes(cur)){cur=files[0];await put('kv',cur,'cur')}
  if(files.length&&!cards.some(c=>!c.gone&&c.subj==cur)){cur=files[0];await put('kv',cur,'cur')}
  syncMsg=`${n} new, ${u} updated`+(bad?`, ${bad} skipped (check S.No / headers)`:'')+(nd?`, ${nd} unreadable dates (use dd-mm-yyyy)`:'')}
 catch(e){syncMsg='Sync failed: offline or no decks folder'}
 if(tab=='home')home()}
async function togHard(){const k=cur+'|'+chf,i=hard.indexOf(k);i<0?hard.push(k):hard.splice(i,1);await put('kv',hard,'hard');home()}
async function setShuf(v){shuf=v;await put('kv',v,'shuf')}
async function exportHist(){const m=new Map(cards.map(c=>[c.id,c])),N=['','Again','Hard','Good','Easy'],q=v=>'"'+String(v??'').replace(/"/g,'""')+'"',
 rows=(await all('log')).map(l=>{const c=m.get(l.id)||{};return[new Date(l.d*864e5).toISOString().slice(0,10).split('-').reverse().join('-'),l.s||c.subj,l.h||c.ch,l.n??c.sno,N[l.r]].map(q).join(',')}),
 f=new File(['Date,Subject,Deck,S.No,Rating\n'+rows.join('\n')],`${C.DB}-history.csv`,{type:'text/csv'});
 if(navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f]})}catch(e){}}else{const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=f.name;a.click()}}
const COL={w:c=>c.lapses>=(C.WEAK_LAPSES||2),d:c=>c.lh&&day()-c.lh<=7,i:c=>c.imp||c.ix};
function shufQ(){if(shuf)for(let i=Q.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[Q[i],Q[j]]=[Q[j],Q[i]]}}
function coll(k){Q=cards.filter(c=>!c.gone&&c.subj==cur&&COL[k](c));prac=true;smode='c';undo=null;shufQ();shown=hintOn=xOn=false;tab='study';show()}
async function togImp(){const c=Q[0];if(!c||c.ix)return;c.imp=!c.imp;c.upd=Date.now();await put('cards',c);show()}
function skip(){if(Q.length>1){Q.push(Q.shift());shown=hintOn=xOn=false;show()}}
async function back(){if(!undo)return;const{c,snap,k}=undo;undo=null;const i=Q.indexOf(c);if(i>=0)Q.splice(i,1);
 if(snap){for(const x of Object.keys(c))if(!(x in snap))delete c[x];Object.assign(c,snap);await put('cards',c);if(k!=null)await del('log',k)}
 Q.unshift(c);shown=hintOn=xOn=false;show()}
async function pause(){pz={ids:Q.map(c=>c.id),p:prac,m:smode,d:day()};await put('kv',pz,'pause');go('home')}
function resume(){const t=day(),m=new Map(cards.map(c=>[c.id,c]));Q=pz.ids.map(i=>m.get(i)).filter(c=>c&&!c.gone&&(pz.p||c.first==null||c.due<=t));prac=pz.p;smode=pz.m;undo=null;shown=hintOn=xOn=false;tab='study';show()}
let tx0=0;addEventListener('touchstart',e=>{tx0=e.touches[0].clientX},{passive:true});
addEventListener('touchend',e=>{if(tab!='study')return;const d=e.changedTouches[0].clientX-tx0;if(d>80)skip();else if(d<-80)back()},{passive:true});
async function setRev(v){const d=v?Math.round(Date.parse(v+'T00:00:00Z')/864e5):0;if(d&&d<=day()){alert('Pick a future date.');backup();return}revD=d;await put('kv',d,'revD')}
/* ---------- start ---------- */
(async()=>{await open();cards=await all('cards');subjects=await getkv('subjects')||[C.SUBJECT];cur=await getkv('cur')||subjects[0];npd=await getkv('npd')??C.NEW_PER_DAY;lastbk=await getkv('lastbk');revD=await getkv('revD')||0;maxrev=await getkv('maxrev')??C.MAX_REVIEWS;hard=await getkv('hard')||[];ssz=await getkv('ssz')||0;pz=await getkv('pause');if(pz&&pz.d!=day())pz=null;shuf=!!await getkv('shuf');
 (await all('log')).forEach(l=>days.add(l.d));navigator.storage?.persist?.();await snap();go('home');if(navigator.onLine)sync();
 if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js')})();
