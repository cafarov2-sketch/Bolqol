(() => {
const root=document.getElementById('forecast-root'),matchId=new URLSearchParams(location.search).get('match');
const countries=['england','spain','italy','portugal','turkey','germany','france'];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const blockedEditorialText=/əmsal|emsal|odds?|bookmaker|book maker|bukmeker|mərc|koef(?:f|i)?s?iyent|коэффициент|betting odds|implied probability/i;
const cleanEditorialText=value=>String(value??'').split(/(?<=[.!?])\s+|\r?\n/).filter(part=>!blockedEditorialText.test(part)).join(' ').replace(/\s{2,}/g,' ').trim();
const parseFixtureDate=v=>{if(!v)return null;const s=String(v).trim();const normalized=/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(s)?s.replace(' ','T')+'Z':s;const d=new Date(normalized);return Number.isNaN(d.getTime())?null:d;};
const dateISO=d=>{const date=d instanceof Date?d:parseFixtureDate(d);if(!date)return '';const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Baku',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;};
const dateText=v=>{const d=parseFixtureDate(v);return d?d.toLocaleString('az-AZ',{day:'2-digit',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Baku',hourCycle:'h23'}):'Tarix məlum deyil';};
async function get(url){const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),12000);try{const r=await fetch(url,{cache:'no-store',signal:controller.signal});const raw=await r.text();let data;try{data=raw?JSON.parse(raw):{};}catch{throw Error('Server JSON əvəzinə mətn qaytardı (HTTP '+r.status+'): '+String(raw||'').replace(/\\s+/g,' ').slice(0,180));}if(!r.ok)throw Error(data.error||('Server xətası: '+r.status));return data;}catch(error){if(error.name==='AbortError')throw Error('Server cavabı 12 saniyə ərzində gəlmədi. Bir qədər sonra yenidən yoxlayın.');throw error;}finally{clearTimeout(timer);}}
function form(data){const ms=data?.matches||[];if(!ms.length)return null;let gf=0,ga=0,pts=0,w=0,d=0,l=0;ms.forEach(m=>{const sc=String(m.score||'').match(/(\d+)\s*[-:]\s*(\d+)/);if(sc){gf+=+sc[1];ga+=+sc[2];}if(m.result==='W'){pts+=3;w++;}else if(m.result==='D'){pts++;d++;}else if(m.result==='L')l++;});return {matches:ms,count:ms.length,scored:gf/ms.length,conceded:ga/ms.length,points:pts,w,d,l};}
const avg=(arr,fn)=>arr.length?arr.reduce((s,x)=>s+fn(x),0)/arr.length:null;
const fact=n=>n<2?1:n*fact(n-1),pois=(k,l)=>Math.exp(-l)*Math.pow(l,k)/fact(k);
function model(hf,af,hs,as,h2h,homeId,awayId){const h=[],a=[];if(hf&&af){h.push([(hf.scored+af.conceded)/2,.30]);a.push([(af.scored+hf.conceded)/2,.30]);}if(hs?.averageScored!=null&&as?.averageConceded!=null)h.push([(Number(hs.averageScored)+Number(as.averageConceded))/2,.55]);if(as?.averageScored!=null&&hs?.averageConceded!=null)a.push([(Number(as.averageScored)+Number(hs.averageConceded))/2,.55]);if(h2h?.length){const hg=avg(h2h,m=>String(m.teams?.home?.id)===String(homeId)?Number(m.goals?.home??0):Number(m.goals?.away??0)),ag=avg(h2h,m=>String(m.teams?.home?.id)===String(awayId)?Number(m.goals?.home??0):Number(m.goals?.away??0));if(hg!=null&&ag!=null){h.push([hg,.15]);a.push([ag,.15]);}}const wa=x=>x.length?x.reduce((s,v)=>s+v[0]*v[1],0)/x.reduce((s,v)=>s+v[1],0):null;let x=wa(h),y=wa(a);if(x==null||y==null)return null;x=Math.max(.2,Math.min(3.5,x));y=Math.max(.2,Math.min(3.5,y));let one=0,draw=0,two=0,over=0,best='—',bp=0;for(let i=0;i<=8;i++)for(let j=0;j<=8;j++){const p=pois(i,x)*pois(j,y);if(i>j)one+=p;else if(i===j)draw+=p;else two+=p;if(i+j>=3)over+=p;if(p>bp){bp=p;best=i+' : '+j;}}const total=one+draw+two,btts=(1-Math.exp(-x))*(1-Math.exp(-y));return {one:Math.round(one/total*100),draw:Math.round(draw/total*100),two:Math.round(two/total*100),over:Math.round(over*100),under:Math.round((1-over)*100),btts:Math.round(btts*100),best,x:x.toFixed(2),y:y.toFixed(2)};}

const teamBadge=t=>t?.logo?'<img class="forecast-team-logo" src="'+esc(t.logo)+'" alt="" loading="lazy">':'<span class="forecast-team-placeholder">'+esc(String(t?.name||'?').slice(0,1).toUpperCase())+'</span>';
const formChips=d=>{const ms=d?.matches||[];return ms.slice(0,5).map(m=>'<span class="forecast-form-chip '+(m.result==='W'?'win':m.result==='D'?'draw':'loss')+'">'+esc(m.result==='W'?'Q':m.result==='D'?'H':'M')+'</span>').join('')||'<span class="forecast-muted">Məlumat yoxdur</span>';};
const probabilityBar=(label,value)=>'<div class="forecast-prob-row"><div><span>'+esc(label)+'</span><b>'+value+'%</b></div><i><span style="width:'+Math.max(0,Math.min(100,value))+'%"></span></i></div>';
const card=(label,value)=>'<div class="forecast-stat"><b>'+esc(value)+'</b><small>'+esc(label)+'</small></div>';
function lastGames(d){return d?.matches?.length?d.matches.slice(0,5).map(m=>'<div class="forecast-result-row"><span>'+esc(m.opponent||'Rəqib')+'</span><b>'+esc(m.score||'—')+' · '+esc(m.result||'')+'</b></div>').join(''):'<p class="forecast-muted">Son oyun məlumatı yoxdur.</p>';}
async function list(){const today=dateISO(new Date()),start=new Date(today+'T12:00:00Z'),end=new Date(start);end.setUTCDate(end.getUTCDate()+13);const matches=await get('/api/key-fixtures?from='+dateISO(start)+'&to='+dateISO(end));const seen=new Set();const rows=matches.filter(m=>m.fixture?.id&&!['FT','AET','PEN','CANC','PST'].includes(String(m.fixture?.status?.short||'').toUpperCase())).filter(m=>{const k=dateISO(new Date(m.fixture.date))+'|'+m.teams.home.name+'|'+m.teams.away.name;if(seen.has(k))return false;seen.add(k);return true;}).sort((a,b)=>new Date(a.fixture.date)-new Date(b.fixture.date));root.innerHTML='<section class="forecasts-hero"><div class="forecasts-eyebrow">BOLQOL ANALİTİKA</div><h1>Futbol proqnozları</h1><p>Yaxın 14 günün oyunları. Matç seçərək geniş statistik məqaləni açın.</p></section>'+(rows.length?'<div class="forecasts-list">'+rows.map(m=>'<article class="forecast-list-card"><div class="forecast-list-meta"><span>'+esc(m.league?.country||'Futbol')+' · '+esc(m.league?.name||'')+'</span><span>'+esc(dateText(m.fixture.date))+'</span></div><div class="forecast-list-teams"><span>'+esc(m.teams.home.name)+'</span><b>VS</b><span>'+esc(m.teams.away.name)+'</span></div><a class="forecast-list-action" href="/forecasts.html?match='+encodeURIComponent(m.fixture.id)+'">Geniş proqnozu oxu →</a></article>').join('')+'</div>':'<section class="forecast-article-section"><p>Hazırda seçilmiş liqalar üzrə yaxın oyun tapılmadı.</p></section>');}
async function article(id){
 const m=await get('/api/match/'+encodeURIComponent(id));
 const h=m.teams?.home||{},a=m.teams?.away||{};
 const league=[m.league?.country,m.league?.name].filter(Boolean).join(' · ');
 const storeKey='bolqol-editorial-'+String(id);
 const fields=[
  ['intro','Matç haqqında','Bu qarşılaşmanın əhəmiyyəti, turnirdəki vəziyyət və ümumi gözləntilər.'],
  ['home','Ev sahibi komandanın təhlili',h.name+' komandasının forması, üstünlükləri və zəif tərəfləri.'],
  ['away','Qonaq komandanın təhlili',a.name+' komandasının son durumu, oyun üslubu və şansları.'],
  ['h2h','Qarşılıqlı oyunlar','Komandaların əvvəlki görüşləri və diqqət çəkən məqamlar.'],
  ['news','Komanda xəbərləri','Heyət, zədəli və cəzalı futbolçular, mümkün dəyişikliklər.'],
  ['prediction','Matçın proqnozu','Əsas seçim, hesab ehtimalı və proqnozun əsaslandırılması.'],
  ['verdict','Yekun rəy','Məqalənin yekun nəticəsi və oxucu üçün əsas fikir.']
 ];
 let saved={};
 try{saved=JSON.parse(localStorage.getItem(storeKey)||'{}')||{};}catch(_){saved={};}
 const teamBadge=t=>t?.logo?'<img class="forecast-team-logo" src="'+esc(t.logo)+'" alt="" loading="lazy">':'<span class="forecast-team-placeholder">'+esc(String(t?.name||'?').slice(0,1).toUpperCase())+'</span>';
 const bodyHtml=()=>fields.map(([key,title])=>{
  const value=cleanEditorialText(saved[key]||'');
  return value?'<section class="forecast-article-section"><h2>'+esc(title)+'</h2><div class="forecast-editorial-copy">'+esc(value).replace(/\r?\n/g,'<br>')+'</div></section>':'';
 }).join('');
 root.innerHTML='<article class="forecast-article"><a class="forecast-back" href="/forecasts.html">← Bütün proqnozlara qayıt</a><header class="forecast-article-head"><div class="forecasts-eyebrow">'+esc(league||'FUTBOL')+'</div><h1>'+esc(h.name)+' – '+esc(a.name)+': matç proqnozu və geniş təhlil</h1><p class="forecast-muted">'+esc(dateText(m.fixture?.date))+' · BOLQOL ANALİTİKA</p><div class="forecast-match-visual"><div class="forecast-team-visual">'+teamBadge(h)+'<strong>'+esc(h.name)+'</strong><small>EV SAHİBİ</small></div><div class="forecast-vs"><span>VS</span><small>'+esc(dateText(m.fixture?.date))+'</small></div><div class="forecast-team-visual">'+teamBadge(a)+'<strong>'+esc(a.name)+'</strong><small>QONAQ</small></div></div></header><section class="forecast-editor-panel"><div class="forecast-editor-toolbar"><div><h2>Məqalə redaktoru</h2><p>Başlıqları və mətnləri doldurun, sonra yadda saxlayın.</p></div><span class="forecast-editor-status" id="forecast-editor-status">Bu cihazda saxlanılır</span></div><div class="forecast-editor-fields">'+fields.map(([key,title,hint])=>'<label class="forecast-editor-field"><span>'+esc(title)+'</span><textarea data-article-field="'+key+'" rows="'+(key==='intro'||key==='verdict'?3:5)+'" placeholder="'+esc(hint)+'">'+esc(cleanEditorialText(saved[key]||''))+'</textarea></label>').join('')+'</div><div class="forecast-editor-actions"><button type="button" class="forecast-editor-save" id="forecast-editor-save">Məqaləni yadda saxla</button><button type="button" class="forecast-editor-reset" id="forecast-editor-reset">Dəyişiklikləri sıfırla</button></div><p class="forecast-editor-note">Qeyd: mətnlər hazırda yalnız bu brauzerdə və cihazda saxlanılır. Saytın bütün ziyarətçilərinə göstərilməsi üçün ayrıca admin girişi və serverdə yaddaş sistemi qoşulmalıdır.</p></section><div id="forecast-article-content">'+(bodyHtml()||'<section class="forecast-article-section forecast-empty-editorial"><h2>Məqalə hələ hazırlanmayıb</h2><p>Yuxarıdakı redaktor sahələrinə mətnləri daxil edin və “Məqaləni yadda saxla” düyməsinə basın. Doldurduğunuz bölmələr burada görünəcək.</p></section>')+'</div></article>';
 const save=()=>{
  document.querySelectorAll('[data-article-field]').forEach(el=>{saved[el.dataset.articleField]=cleanEditorialText(el.value);});
  try{localStorage.setItem(storeKey,JSON.stringify(saved));}
  catch(_){const status=document.getElementById('forecast-editor-status');if(status)status.textContent='Yadda saxlamaq mümkün olmadı';return;}
  document.getElementById('forecast-article-content').innerHTML=bodyHtml()||'<section class="forecast-article-section forecast-empty-editorial"><h2>Məqalə hələ hazırlanmayıb</h2><p>Mətn əlavə etdikdən sonra bölmələr burada görünəcək.</p></section>';
  const status=document.getElementById('forecast-editor-status');if(status)status.textContent='Yadda saxlanıldı ✓';
 };
 document.getElementById('forecast-editor-save').addEventListener('click',save);
 document.getElementById('forecast-editor-reset').addEventListener('click',()=>{
  if(!confirm('Bu matç üçün saxlanmış bütün məqalə mətnləri silinsin?'))return;
  saved={};try{localStorage.removeItem(storeKey);}catch(_){}
  document.querySelectorAll('[data-article-field]').forEach(el=>{el.value='';});
  document.getElementById('forecast-article-content').innerHTML='<section class="forecast-article-section forecast-empty-editorial"><h2>Məqalə hələ hazırlanmayıb</h2><p>Mətn əlavə etdikdən sonra bölmələr burada görünəcək.</p></section>';
  const status=document.getElementById('forecast-editor-status');if(status)status.textContent='Mətnlər silindi';
 });
}
document.getElementById('year').textContent=new Date().getFullYear();
(matchId?article(matchId):list()).catch(e=>{root.innerHTML='<section class="forecasts-hero"><div class="forecasts-eyebrow">BOLQOL ANALİTİKA</div><h1>Proqnozlar</h1><p>'+esc(e.message||'Məlumatı yükləmək mümkün olmadı.')+'</p><a class="forecast-back" href="/forecasts.html">Yenidən yoxla</a></section>';});
})();