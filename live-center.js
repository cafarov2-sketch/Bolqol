(() => {
const $=id=>document.getElementById(id);
const state={date:localDate(),filter:'all',matches:[],expanded:new Set(),events:new Map(),timer:null,busy:false};
function localDate(offset=0){const d=new Date();d.setDate(d.getDate()+offset);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function status(m){const s=m.fixture?.status||{};return String(s.short||s.long||'').toUpperCase()}
function live(m){return ['LIVE','1H','2H','HT','ET','P','BT','INPLAY','IN_PLAY','1ST','2ND'].includes(status(m))||/live|in.?play|progress|first half|second half|half.?time|extra.?time|penalt/i.test(status(m))}
function finished(m){return ['FT','AET','PEN','FINISHED','COMPLETED'].includes(status(m))}
function team(m,side){const t=m.teams?.[side]||{};return '<div class="game-team '+(side==='away'?'away':'')+'">'+(t.logo?'<img src="'+esc(t.logo)+'" alt="" loading="lazy" onerror="this.style.display=\'none\'">':'')+'<span>'+esc(t.name||'Naməlum')+'</span></div>'}
function minute(m){const s=m.fixture?.status||{};if(s.minute!=null)return s.minute+"'";const x=status(m);if(x==='HT'||x==='BT')return 'FASİL';return live(m)?'CANLI':finished(m)?'BİTİB':new Date(m.fixture?.date||Date.now()).toLocaleTimeString('az-AZ',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Baku'})}
function key(m){return String(m.fixture?.id??m.sportApiId??'')}
function merge(a,b){const map=new Map();[...(a||[]),...(b||[])].forEach(m=>{const k=key(m);if(k)map.set(k,m)});return [...map.values()]}
async function json(url){const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error(url+' '+r.status);return r.json()}
async function refresh(){
 if(state.busy)return;state.busy=true;$('update-label').textContent='Yenilənir…';
 const urls=['/api/fixtures?date='+state.date,'/api/football-data/matches?date='+state.date,'/api/sportapi/matches?date='+state.date+'&all=1'];
 const results=await Promise.allSettled(urls.map(json));let all=[];
 results.forEach((r,i)=>{if(r.status==='fulfilled'){const d=r.value;const arr=Array.isArray(d)?d:Array.isArray(d.matches)?d.matches:[];all=merge(all,arr)}});
 state.matches=all.sort((a,b)=>new Date(a.fixture?.date||0)-new Date(b.fixture?.date||0));
 render();$('update-label').textContent='Son yenilənmə: '+new Date().toLocaleTimeString('az-AZ',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
 state.busy=false;
}
function render(){
 $('selected-date').textContent=new Date(state.date+'T12:00:00').toLocaleDateString('az-AZ',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
 const liveN=state.matches.filter(live).length,finishedN=state.matches.filter(finished).length;
 $('live-count').textContent=liveN;$('tab-live-count').textContent=liveN;
 $('live-summary').innerHTML='<span class="summary-chip"><b>'+state.matches.length+'</b> oyun</span><span class="summary-chip"><b>'+liveN+'</b> canlı</span><span class="summary-chip"><b>'+finishedN+'</b> bitmiş</span><span class="summary-chip"><b>'+(state.matches.length-liveN-finishedN)+'</b> gözlənilən</span>';
 const q=$('match-search').value.trim().toLocaleLowerCase('az');
 let list=state.matches.filter(m=>state.filter==='live'?live(m):state.filter==='finished'?finished(m):state.filter==='scheduled'?(!live(m)&&!finished(m)):true);
 if(q)list=list.filter(m=>[m.teams?.home?.name,m.teams?.away?.name,m.league?.name,m.league?.country].join(' ').toLocaleLowerCase('az').includes(q));
 if(!list.length){$('matches-list').innerHTML='<div class="state-card">'+(state.filter==='live'?'Hazırda canlı oyun yoxdur. Canlı matç başlayanda burada avtomatik görünəcək.':'Bu seçim üzrə oyun tapılmadı.')+'</div>';return}
 const groups=new Map();list.forEach(m=>{const l=m.league||{};const k=(l.country||'')+'|'+(l.name||'Digər oyunlar');if(!groups.has(k))groups.set(k,{name:l.name||'Digər oyunlar',country:l.country||'',items:[]});groups.get(k).items.push(m)});
 $('matches-list').innerHTML=[...groups.values()].map(g=>'<section class="league-block"><div class="league-heading"><span>'+esc([g.country,g.name].filter(Boolean).join(' · '))+'</span><small>'+g.items.length+' oyun</small></div>'+g.items.map(row).join('')+'</section>').join('');
}
function row(m){const id=key(m),isLive=live(m),isFin=finished(m),open=state.expanded.has(id);const score=m.goals||{};const statusLabel=isLive?minute(m):isFin?'TAMAMLANIB':minute(m);return '<article class="game-row '+(isLive?'live':'')+'" data-id="'+esc(id)+'">'+ '<div class="game-time '+(isLive?'live':isFin?'finished':'')+'">'+esc(minute(m))+'</div>'+team(m,'home')+'<div class="game-score">'+(score.home??'–')+' : '+(score.away??'–')+'</div>'+team(m,'away')+'<div class="game-state">'+(isLive?'● CANLI':isFin?'YEKUN':esc(statusLabel))+'</div>'+(open?'<div class="game-details" data-detail="'+esc(id)+'"><div class="details-head"><span>OYUN HADİSƏLƏRİ</span><span>'+esc(m.league?.name||'')+'</span></div>'+eventHtml(m)+'</div>':'')+'</article>'}
function eventHtml(m){const ev=state.events.get(key(m));if(!ev)return '<div class="details-empty">Hadisələr yüklənir…</div>';if(ev.error)return '<div class="details-empty">Hadisələr hazırda əlçatan deyil.</div>';if(!ev.events.length)return '<div class="details-empty">Bu oyun üçün hələ hadisə qeydə alınmayıb.</div>';return '<div class="event-list">'+ev.events.map(e=>'<div class="event-item"><span class="event-minute">'+esc((e.minute??e.time?.elapsed??'')+(e.extra_minute?'+ '+e.extra_minute:'') )+'\'</span><span class="event-icon">'+icon(e)+'</span><span><span class="event-name">'+esc(e.player_name||e.player||e.type||e.event_type||'Hadisə')+'</span>'+(e.related_player||e.related_player_name?'<br><span class="event-note">'+esc(e.related_player||e.related_player_name)+'</span>':'')+'</span><span class="event-score">'+esc(e.result||'')+'</span></div>').join('')+'</div>'}
function icon(e){const t=String(e.event_type||e.type||e.detail||'').toLowerCase();if(/goal|scored/.test(t))return '⚽';if(/red/.test(t))return '🟥';if(/yellow/.test(t))return '🟨';if(/sub/.test(t))return '🔄';return '•'}
async function loadEvents(m){const id=key(m);if(state.events.has(id))return;state.events.set(id,{events:[]});render();try{const url=m.provider==='SportAPI'?'/api/sportapi/events/'+encodeURIComponent(m.sportApiId||id.replace(/^sp-/,'')):'/api/match/'+encodeURIComponent(id);const data=await json(url);state.events.set(id,{events:Array.isArray(data.events)?data.events:[]})}catch(e){state.events.set(id,{events:[],error:true})}render()}
$('matches-list').addEventListener('click',e=>{const row=e.target.closest('.game-row');if(!row)return;const id=row.dataset.id;const m=state.matches.find(x=>key(x)===id);if(!m)return;if(state.expanded.has(id)){state.expanded.delete(id);render()}else{state.expanded.add(id);render();loadEvents(m)}});
document.querySelectorAll('[data-filter]').forEach(b=>b.addEventListener('click',()=>{state.filter=b.dataset.filter;document.querySelectorAll('[data-filter]').forEach(x=>x.classList.toggle('active',x===b));render()}));
$('match-search').addEventListener('input',render);$('refresh-now').addEventListener('click',refresh);
$('prev-day').addEventListener('click',()=>{const d=new Date(state.date+'T12:00:00');d.setDate(d.getDate()-1);state.date=d.toISOString().slice(0,10);state.events.clear();refresh()});
$('next-day').addEventListener('click',()=>{const d=new Date(state.date+'T12:00:00');d.setDate(d.getDate()+1);state.date=d.toISOString().slice(0,10);state.events.clear();refresh()});
refresh();state.timer=setInterval(refresh,30000);
})();