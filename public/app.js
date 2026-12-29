// Public metadata is joined locally and discarded on the next import
const catalog=new Map()
const canonical=v=>String(v||'').normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'").replace(/[–—]/g,'-').replace(/\s+/g,' ').trim()
function runtimeIndex(items){
 const index=new Map()
 for(const [title,value] of items){
  const key=canonical(title)
  if(!key)continue
  index.set(key,index.has(key)?0:(Number.isFinite(value)&&value>0?value:0))
 }
 return index
}
function parseFeed(xml){
 if(/<!DOCTYPE/i.test(xml))throw Error()
 const doc=new DOMParser().parseFromString(xml,'application/xml')
 const channel=doc.querySelector('channel')
 if(!channel||doc.querySelector('parsererror'))throw Error()
 const cat=Array.from(channel.children).find(n=>n.localName==='category')
 const genre=cat?.getAttribute('text')||cat?.textContent.trim()
 const items=Array.from(channel.querySelectorAll('item')).map(item=>{
  const duration=Array.from(item.children).find(n=>n.localName==='duration')?.textContent.trim()||''
  const sec=/^\d+(?::[0-5]?\d){0,2}(?:\.\d+)?$/.test(duration)?duration.split(':').reduce((t,n)=>t*60+Number(n),0):0
  return [item.querySelector('title')?.textContent,sec*1000]
 })
 return {name:channel.querySelector(':scope > title')?.textContent.trim(),genre,times:runtimeIndex(items),source:'RSS'}
}
function metadataFor(x){
 const entry=catalog.get(x.s)
 return {genre:entry?.genre||liveGenres.get(x.s)||knownGenres[artKey(x.s)],ms:entry?.times.get(canonical(x.e))}
}
function setupCatalog(){
 const panel=el('catalogPanel'),choice=el('showChoice'),status=el('lookupStatus'),results=el('candidates')
 let generation=0
 function clear(){
  generation++;results.replaceChildren();status.textContent='';el('findShow').disabled=false
 }
 function refresh(){
  clear()
  const entry=catalog.get(choice.value)
  if(!entry)return
  const episodes=group(rows.filter(r=>r.s===choice.value),true)
  status.textContent=entry.source+'   '+(entry.genre||'No category')+'   '+episodes.filter(x=>metadataFor(x).ms).length+' of '+episodes.length+' episode runtimes matched across all years'
 }
 window.openCatalog=()=>{
  const shows=group(qualifying(rows.filter(r=>!+year.value||r.d.getFullYear()==year.value)),false)
  choice.replaceChildren(...shows.map(({s})=>new Option(s,s)))
  panel.querySelectorAll('details').forEach(d=>d.open=false)
  el('spotifyLink').value='';el('extraError').textContent=''
  refresh();panel.showModal()
 }
 choice.onchange=()=>{el('spotifyLink').value='';refresh()}
 el('addCover').onclick=async()=>{
  const m=el('spotifyLink').value.trim().match(/^https:\/\/open\.spotify\.com\/(?:intl-[\w-]+\/)?show\/([a-zA-Z0-9]{22})(?:[/?#]|$)/)
  if(!m){status.textContent='Paste a Spotify show link';return}
  const name=choice.value
  status.textContent='Loading artwork…'
  const ok=await loadLibraryArt([{name,uri:'spotify:show:'+m[1]}],true)
  if(name!==choice.value)return
  if(ok){go(0);el('spotifyLink').value=''}
  status.textContent=ok?'Spotify cover updated':'Could not load artwork for this show'
 }
 panel.onclose=clear
 el('forget').onclick=()=>{catalog.clear();stopLookup(true);go(0);refresh();status.textContent='Cleared added metadata'}
 el('replayMeta').onclick=()=>{panel.close();go(0);showSlide(0)}
 el('rssFiles').onchange=async e=>{
  clear()
  const token=generation,files=[...e.target.files],names=[...new Set(rows.map(r=>r.s))]
  e.target.value=''
  let added=0
  for(const file of files){
   try{
    const feed=parseFeed(await file.text())
    if(token!==generation)return
    const matches=names.filter(n=>canonical(n)===canonical(feed.name))
    if(matches.length!==1||!feed.name)continue
    catalog.set(matches[0],feed);added++
   }catch{}
  }
  if(token!==generation)return
  go(0);refresh()
  status.textContent='Matched '+added+' of '+files.length+' feeds by show title   '+(status.textContent||'Select a matched show to check coverage')
 }
 async function query(url){
  const res=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(12000)})
  if(!res.ok)throw Error()
  return (await res.json()).results
 }
 el('findShow').onclick=async()=>{
  clear()
  const token=generation,show=choice.value
  el('findShow').disabled=true;status.textContent='Searching Apple Podcasts…'
  try{
   const found=await query('https://itunes.apple.com/search?term='+encodeURIComponent(show)+'&media=podcast&limit=5')
   if(token!==generation)return
   status.textContent=found.length?'Select the matching show to look up its public episode titles and runtimes':'No shows found   Try importing an RSS file'
   for(const item of found){
    if(!Number.isSafeInteger(item.collectionId))continue
    const button=document.createElement('button')
    button.textContent=item.collectionName+'   '+item.artistName
    button.onclick=async()=>{
     clear()
     const load=generation
     el('findShow').disabled=true;status.textContent='Matching episode titles on this device…'
     let times=new Map(),failed=false
     try{
      const items=await query('https://itunes.apple.com/lookup?id='+item.collectionId+'&entity=podcastEpisode&limit=200')
      times=runtimeIndex(items.filter(x=>x.kind==='podcast-episode'&&x.collectionId===item.collectionId).map(x=>[x.trackName,x.trackTimeMillis]))
     }catch{failed=true}
     if(load!==generation)return
     catalog.set(show,{art:/^https:\/\/[a-z0-9.-]+\.mzstatic\.com\/[a-zA-Z0-9._~%/-]+$/.test(item.artworkUrl100)?item.artworkUrl100:null,genre:item.primaryGenreName,times,source:'Apple Podcasts'})
     go(0);refresh()
     if(failed)status.textContent+='   Episode lookup failed'
     if(/^https:\/\//i.test(item.feedUrl||'')){
      const a=document.createElement('a')
      a.href=item.feedUrl;a.rel='noopener noreferrer';a.target='_blank';a.textContent='Open publisher RSS ↗'
      results.append(a)
     }
    }
    results.append(button)
   }
  }catch{if(token===generation)status.textContent='Directory unavailable   Try again later or load a saved RSS file'}
  finally{if(token===generation)el('findShow').disabled=false}
 }
}
const icon=d=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg>'
const phones=icon('M3 15v-3a9 9 0 0118 0v3M3 14h4v7H5q-2 0-2-2zM21 14h-4v7h2q2 0 2-2z')
upload.insertAdjacentHTML('afterbegin',icon('M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5'))
const names=['The Daily','Hard Fork','This American Life','Planet Money','99% Invisible','Science Friday','Decoder','The Journal','Acquired','Fresh Air','Normal Gossip','On the Media','Hidden Brain','Serial','The Ezra Klein Show','The Indicator','Conan O’Brien Needs a Friend','Everything Everywhere Daily','Today, Explained','Freakonomics Radio','Song Exploder','The Moth','Reply All','Search Engine']
const covers=names.map(name=>demoArt[name].file)
const retries=new Map()
async function retryCover(img,index){
 const entry=demoArt[names[index]]
 if(!entry)return img.remove()
 if(!img.dataset.retry){
  img.dataset.retry='cdn'
  img.src=entry.url
  return
 }
 img.onerror=null
 if(!retries.has(index)){
  retries.set(index,fetch('/api/covers?term='+encodeURIComponent(entry.name))
   .then(r=>r.json()).then(items=>items.find(x=>x.name===entry.name)?.url).catch(()=>null))
 }
 const url=await retries.get(index)
 if(url && url!==entry.url){
  img.onerror=()=>img.remove()
  img.src=url
 }else img.remove()
}
covers.forEach(file=>{
 const img=new Image()
 img.fetchPriority='low'
 img.src=file+'.webp'
})
const topics=['The cost of a promise','Inside the attention economy','A turning point','The secret life of cities','An unexpected discovery','How we got here','The next big bet','An unlikely alliance']
let extras=[],sampleMode=true
const idOf=v=>String(v||'').match(/(?:spotify:episode:|open\.spotify\.com\/(?:intl-\w+\/)?episode\/)([a-zA-Z0-9]{22})(?![a-zA-Z0-9])/)?.[1]
const keyOf=r=>idOf(r.id)||JSON.stringify([r.s,r.e])
function sceneTitle(value,max=56){
 const chars=Array.from(value)
 return chars.length<=max?value:chars.slice(0,max-1).join('').trimEnd()+'…'
}
const safeText=v=>esc(String(v).replace(/\.+$/,''))
function intake(raw){
 if(!raw.trim())return []
 const parsed=JSON.parse(raw)
 const items=Array.isArray(parsed)?parsed:parsed.items?.map(x=>({...x.episode,saved:true,added:x.added_at}))
 if(!Array.isArray(items)||!items.length)throw Error()
 return items.map(x=>{
 let id=idOf(x.uri||x.spotify_episode_uri)
 if(!id||x.added&&!/^\d{4}-\d{2}-\d{2}/.test(x.added))throw Error()
 return {id:'spotify:episode:'+id,e:String(x.name||x.episode_name||id),s:String(x.show?.name||x.showName||x.show||x.episode_show_name||'Spotify episode'),added:x.added,saved:x.saved===true,genre:x.genre||x.show?.genres?.[0],ms:+x.duration_ms,complete:x.fully_played??x.resume_point?.fully_played,others:x.otherListeners}
 })
}
let archive={prior:{}},insight
const dayKey=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
const monKey=d=>dayKey(d).slice(0,7)
const labelDate=(s,short=false)=>new Date(s+'T12:00:00').toLocaleDateString('en-US',{month:short?'short':'long',day:'numeric',year:short?undefined:'numeric'})
const sumOf=a=>a.reduce((s,r)=>s+r.v,0)
const liveArt=new Map()
function artKey(s){return [...s.trim().toLowerCase()].reduce((n,c)=>(31*n+c.codePointAt(0))>>>0,0)}
function coverArt(s){
 const c=covers[names.indexOf(s)],art=liveArt.get(s)||artwork[artKey(s)]||(c?`${c}.webp`:catalog.get(s)?.art)
 const hue=[...s].reduce((a,b)=>(a*31+b.codePointAt(0))%360,0)
 const letters=s.replace(/^the /i,'').split(/\s+/).slice(0,2).map(v=>v[0]).join('')
 return `<span class="tile" data-art="${artKey(s)}" style="--h:${hue}">${esc(letters)}${art?`<img class="cover" alt="" referrerpolicy="no-referrer" src="${art}" onerror="retryCover(this,${names.indexOf(s)})">`:''}</span>`
}
function byTime(data,fn){
 const map=new Map()
 for(const r of data){const k=fn(r.d);if(!map.has(k))map.set(k,[]);map.get(k).push(r)}
 return [...map].sort(([a],[b])=>a.localeCompare(b)).map(([key,plays])=>({key,plays,v:sumOf(plays)}))
}
function compute(data,shows,eps,total){
 const sorted=[...data].sort((a,b)=>a.d-b.d),daily=byTime(sorted,dayKey),series=byTime(sorted,monKey)
 const peak=a=>a.reduce((m,r)=>r.v>m.v?r:m)
 const big=peak(daily),busy=peak(series)
 const calendar=[],leaders=new Map(),finalists=shows.slice(0,5).map(x=>x.s)
 for(const s of finalists)leaders.set(s,{s,v:0,ids:new Set()})
 const years=[...new Set(sorted.map(r=>r.d.getFullYear()))]
 for(const y of years)months.forEach((label,i)=>{
  const key=y+'-'+String(i+1).padStart(2,'0'),m=series.find(x=>x.key===key)
  const plays=m?.plays||[]
  for(const r of plays){
   if(!leaders.has(r.s))continue
   let a=leaders.get(r.s);a.v+=r.v;a.ids.add(keyOf(r))
  }
  const race=[...leaders.values()].sort((a,b)=>b.v-a.v).slice(0,5).map(a=>({s:a.s,v:a.v,n:a.ids.size}))
  calendar.push({key,tag:label.slice(0,3)+' '+y,race})
 })
 const prior=archive.prior[Number(year.value)-1]
 let cumulative=0,cross
 for(const d of daily){cumulative+=d.v;if(prior&&cumulative>prior&&!cross)cross=d.key}
 const lineup=group(big.plays,false)

 insight={calendar,daily,big,busy,lineup,prior,cross,shows,total,eps}
}
function storyCards(){
 const {calendar,prior,total,shows}=insight
 const card=(title,type,len)=>[title,'','',type,null,false,len]
 if(prior)scenes.splice(1,0,card(total>prior?'Your podcast glow-up':'Your year in perspective','growth',3600))
 scenes.push(card(shows.length>=5?'Your top five podcasts':'Your top podcasts','race',3300+Math.min(14500,calendar.length*1050)),
 card('Your listening peaks','peaks',5400))
}
function sportsCar(s,i){
 const color=['#ccff34','#ff4885','#08e5ef','#ffaa30','#b88aff'][i]
 return `<div class="car" style="--paint:${color}" aria-label="${esc(s).replaceAll('"','&quot;')}">
 <svg viewBox="0 0 100 200" aria-hidden="true"><defs>
 <linearGradient id="body${i}"><stop stop-color="#341934"/><stop offset=".09" stop-color="${color}"/><stop offset=".17" stop-color="#fff"/><stop offset=".26" stop-color="${color}"/><stop offset=".76" stop-color="${color}"/><stop offset=".91" stop-color="#ffffff"/><stop offset="1" stop-color="${color}"/></linearGradient>
 <linearGradient id="glass${i}" x2="1" y2="1"><stop stop-color="#171325"/><stop offset=".4" stop-color="#28233f"/><stop offset=".5" stop-color="#827ab0"/><stop offset=".55" stop-color="#352a64"/><stop offset=".95" stop-color="#080619"/></linearGradient></defs>
 <path fill="#080812" d="M4 32H96V66H4ZM3 143H97V177H3Z"/>
 <path fill="url(#body${i})" stroke="#110822" stroke-width="3" d="M8 33Q10 5 22 5Q50 -1 78 5Q90 5 92 33L87 123Q99 164 89 184L73 192H27L11 184Q1 164 13 123Z"/>
 <path stroke="#201136" stroke-width="4" fill="url(#glass${i})" d="M15 67Q50 48 85 67L80 146L68 164H32L20 146Z"/>
 <path d="M14 34L29 55M86 34L71 55M13 101L20 131M87 101L80 131" stroke="#160d26" stroke-width="6"/>
 <path d="M29 9L34 42H66L71 9Z" fill="#0c0922" opacity=".65"/>
 <path d="M20 13L14 30M80 13L86 30" stroke="white" stroke-width="7"/>
 <path d="M2 77L20 81M98 77L80 81M9 177H91" stroke="#130d22" stroke-width="8"/>
 <path d="M14 183H37M63 183H86" stroke="#ff1337" stroke-width="6"/>
 <path d="M35 194H45M55 194H65" stroke="#090510" stroke-width="6"/></svg>
 ${coverArt(s)}<b></b></div>`
}
function gridStart(){
 const entries=insight.calendar.at(-1).race
 const order=[3,1,4,0,2].filter(i=>i<entries.length)
 return `<div class="speedDate">On the grid</div><div class="speedway"><div class="finishLine"></div>${order.map((j,i)=>`<div class="strip">${sportsCar(entries[j].s,i)}</div>`).join('')}</div><div class="detail raceCall">Start your engines!</div>`
}
function drive(){
 const {calendar}=insight
 const t=elapsed,period=Math.min(1050,14500/calendar.length),start=2000,end=start+period*calendar.length
 if(t>=lengths[slide]-1){
  if(!shot.querySelector('.lanes')){
   shot.innerHTML='<div class=caption>Final standings</div>'+raceBody()+'<div class=detail></div>'
   raceFrame(shot,calendar.at(-1));fitText();shot.querySelector('.raceDate').textContent=year.value
  }
  return
 }
 const road=shot.querySelector('.speedway')
 if(!road)return
 const ix=Math.max(0,Math.min(calendar.length-1,Math.floor((t-start)/period)))
 const month=calendar[ix],racers=month.race
 const z=Math.max(0,Math.min(1,(t-start)/period-ix)),smooth=z*z*(3-2*z)
 const progress=Math.max(0,(t-end)/1300)
 road.style.setProperty('--offset',Math.max(0,t-start)*.5+'px')
 road.querySelector('.finishLine').style.top=(progress*160-8)+'%'
 const cars=[...road.querySelectorAll('.car')]
 cars.forEach((car,i)=>{
  const name=car.getAttribute('aria-label')
  const position=frame=>{
   if(!frame)return 70
   const idx=frame.race.findIndex(a=>a.s===name),entry=frame.race[idx]
   return !entry.v?70:13+idx*10+13*(1-entry.v/frame.race[0].v)
  }
  const a=position(calendar[ix-1]),b=position(month)
  const y=a+(b-a)*smooth+Math.sin(t/285+i*4)*.8
  car.style.top=(y-progress*95)+'%'
  car.style.transform='translateX(-50%) rotate('+Math.sin(t/340+i)*2+'deg)'
  const rank=racers.findIndex(r=>r.s===name)
  const value=t>=start&&racers[rank].v?rank+1:''
  if(car.firstRank!==value){car.querySelector('b').textContent=value;car.firstRank=value}
 })
 const label=t<start?['Ready','Set','Go!'][Math.min(2,Math.floor(t/750))]:progress?'Finish!':month.tag
 const date=shot.querySelector('.speedDate')
 if(date.textContent!==label){
  date.textContent=label
  shot.querySelector('.raceCall').textContent=t<start?'Your most-played shows take the grid':racers[0].v?sceneTitle(racers[0].s)+' leads with '+Math.round(racers[0].v).toLocaleString('en-US')+' min':'Waiting for the first play'
 }
}
function raceFrame(root,month){
 const arena=root.querySelector('.lanes')
 if(!arena||arena.dataset.key===month.key)return
 arena.dataset.key=month.key
 root.querySelector('.raceDate').textContent=month.tag
 if(root===shot){
 const final=month===insight.calendar.at(-1)
 const gaps=month.race.slice(1).map((r,i)=>({a:month.race[i].s,b:r.s,sec:Math.round((month.race[i].v-r.v)*60)})).sort((a,b)=>a.sec-b.sec)
 const close=gaps[0]
 root.querySelector('.detail').textContent=final?(close&&close.sec>0&&close.sec<600?sceneTitle(close.a,30)+' edged out '+sceneTitle(close.b,30)+' by '+Math.floor(close.sec/60)+'m '+close.sec%60+'s!':'Final standings! That’s quite a lineup'):'Every minute counts toward the finish line'
 }
 const prev=[...arena.children]
 const live=new Set()
 month.race.forEach(({s,v,n},i)=>{
  let row=prev.find(x=>x.show===s)
  if(!row){
   row=document.createElement('div');row.show=s;row.className='runner'
   row.innerHTML='<i></i>'+coverArt(s)+'<div><b>'+esc(s)+'</b><small></small></div><strong></strong>'
   arena.append(row);row.offsetHeight
  }
  live.add(row);row.style.transform='translateY('+i*108+'%)';row.style.opacity=1
  row.style.setProperty('--score',(100*v/month.race[0].v)+'%')
  row.querySelector('i').textContent=i+1
  row.querySelector('small').textContent=n+(n===1?' episode':' episodes')
  row.querySelector('strong').innerHTML=num(v)+' min'
 })
 prev.filter(x=>!live.has(x)).forEach(x=>x.remove())
}
function raceBody(){return '<div class=raceDate></div><div class=lanes></div>'}
function sceneBody(type){
 const {big,busy,lineup,prior,total,cross}=insight
 if(type==='race')return gridStart()

 if(type==='growth'){
  const high=Math.max(total,prior)
  return `<div class="meter">${[prior,total].map((v,i)=>`<div><small>${+year.value-1+i}${i?'':' Wrapped'}</small><div><i style="--level:${100*v/high}%"></i></div><b>${num(v)} min</b></div>`).join('')}</div><div class="impact">${(total/prior).toFixed(2)}×</div><div class=detail>${cross?'You passed last year’s Wrapped total on '+labelDate(cross,true)+'!':'Your pace, your playlist'}</div>`
 }
 if(type==='peaks'){
  const names=lineup.slice(0,6)
  return `<div class="dial">${illustration('Peak listening day')}${names.map((x,i)=>`<span class="sat" style="--turn:${360*i/names.length}deg;--delay:${i*.22}s">${coverArt(x.s)}</span>`).join('')}</div>
  <div class=peakPair><div><small>Busiest month</small><b>${months[+busy.key.slice(5)-1]}</b>${num(busy.v)} min</div><div><small>Busiest day</small><b>${labelDate(big.key,true)}</b>${duration(big.v)}</div></div>
  <div class=detail>${lineup.length} ${lineup.length===1?'show':'shows'} on ${labelDate(big.key,true)}!<br><span class="headliner"></span></div>`
 }
 return ''
}
function animateCard(type){
 const {lineup}=insight
 if(type==='race')drive()

 if(type==='peaks'){
  const r=lineup[Math.floor(time/1950)%lineup.length]
  const caption=shot.querySelector('.headliner'),text=sceneTitle(r.s)+' played for '+duration(r.v);if(caption.textContent!==text)caption.textContent=text
 }
}
function analyse(data,shows,eps,total,days,best){
 let meta=new Map(extras.map(x=>[keyOf(x),x]))
 let seen=new Set(),all=new Map(),genres=new Map(),dur=[]
 for(let r of rows){
 let k=keyOf(r)
 if(!all.has(k)||all.get(k).d<r.d)all.set(k,r)
 if(r.ended)seen.add(k)
 }
 const inc=(map,k,v)=>map.set(k,(map.get(k)||0)+v)
 const ranked=m=>[...m].sort((a,b)=>b[1]-a[1])
 for(let x of eps){
 let k=keyOf(x),m=meta.get(k)||{},info=metadataFor(x),g=m.genre||x.genre||info.genre,len=m.ms||x.ms||info.ms
 if(g)inc(genres,String(g),1)
 if(len>0&&isFinite(len))dur.push([x,len])
 }
 let longest=dur.sort((a,b)=>b[1]-a[1])[0],gs=ranked(genres).slice(0,5)
 minutesTotal=total
 episodeHeadline=(longest?longest[0]:eps[0]).e
 const count=(v,n)=>num(v)+' '+n+(Math.round(v)===1?'':'s')
 scenes=[['Your listening time','', 'You listened for '+(total<1?'under one minute':count(total,'minute'))+' across '+count(eps.length,'episode')+'<br>'+(total>=1440?'That’s '+(total/1440).toFixed(1)+' days of nonstop listening if you skip sleep!':eps.length>=20?'That’s a lot of episodes!':'Look at you making time for yourself!'),1]]
 compute(data,shows,eps,total)
 storyCards()
 if(gs.length)scenes.push([gs.length===5?'Your top five genres':'Your top genres','',gs.map(([g],i)=>`<div class="ribbon genre"><i>0${i+1}</i><b>${safeText(sceneTitle(g,36))}</b></div>`).join(''),5,null,true])
 scenes.push(longest?[dur.length===eps.length?'Longest episode':'Longest matched episode','',safeText(sceneTitle(longest[0].s))+'<br>'+duration(longest[1]/60000)+' long! Hope you packed snacks',3]:['Most time with one episode','',duration(eps[0].v)+' of listening! A little obsessed?',3],
 ['Longest streak',count(best,'day'),duration(total/days.length)+' per active day! Now that’s a habit',1])
 const saved=new Map()
 for(const r of [...rows,...extras]){
  if(!r.saved)continue
  const added=r.added?.slice(0,4)
  if(+year.value&&added&&added!==year.value)continue
  saved.set(keyOf(r),r)
 }
 const states=[...saved].map(([key,r])=>meta.get(key)?.complete??(seen.has(key)?true:all.get(key)?.complete??r.complete))
 if(states.length&&states.every(v=>typeof v==='boolean')){
  const finished=states.filter(Boolean).length
  scenes.push(['Saved episodes finished',num(finished)+' of '+num(states.length),'You finished '+num(finished)+' of '+count(states.length,'saved episode')+'<br>'+(finished===states.length?'A clean sweep!':finished?'Look at you following through!':'Your future self has plans!'),4])
 }
 chapters=['Your Podcast Wrapped',...scenes.map(s=>s[0]),'The encore']
 lengths=[2200,5400,...scenes.slice(1).map(x=>x[6]||1650),2200]

}
let rows=[],page=0,unit=0
const nav=document.querySelector('nav'),tabs=['Overview','Shows','Insights']
nav.innerHTML=tabs.map((t,i)=>`<button title="${t}" aria-label="${t}" onclick="go(${i})">${icon(["M3 10L12 3l9 7v11h-6v-7H9v7H3Z","M4 4v16M9 4v16M14 5l6 15","M4 20V9m7 11V4m7 16v-7","M3 5h18M3 11h18M3 17h9m5-2 5 3-5 3Z"][i])}<span>${t}</span></button>`).join('')
let filters={},searchTerm=''
const months='January February March April May June July August September October November December'.split(' ')
function filterPanel(source){
 const tags=new Map(extras.map(x=>[keyOf(x),x.genre]))
 const genre=r=>String(tags.get(keyOf(r))||r.genre||metadataFor(r).genre||'')
 const distinct=f=>[...new Set(source.map(f))].sort((a,b)=>a.localeCompare(b))
 const categories=distinct(genre).filter(Boolean)
 if(!categories.includes(filters.Genre))delete filters.Genre
 const fields=[
 ['Podcast',distinct(r=>r.s),r=>r.s],
 ...(categories.length?[['Genre',categories,genre]]:[]),
 ['Month',months,r=>months[r.d.getMonth()]],
 ['Weekday','Monday Tuesday Wednesday Thursday Friday Saturday Sunday'.split(' '),r=>['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][r.d.getDay()]],
 ]
 let data=source
 const html=fields.map(([name,values,get])=>{
 if(!values.includes(filters[name]))delete filters[name]
 if(filters[name])data=data.filter(r=>get(r)===filters[name])
 return `<label>${name}<select onchange="setFilter('${name}',this)" aria-label="${name}"><option value="">All</option>${values.map(v=>`<option ${filters[name]===v?'selected':''}>${esc(v)}</option>`).join('')}</select></label>`
 }).join('')
 return {data,controls:`<section class="refine">${html}<button class=link onclick="filters={};searchTerm='';render()">Reset</button></section>`}
}
function setFilter(name,input){
 filters[name]=input.value
 render()
 view.querySelector('[aria-label="'+name+'"]')?.focus({preventScroll:true})
}

function go(i){if(i!==2){filters={};searchTerm=''}page=i;render();scrollTo(0,0)}
function sample(){
archive={prior:{2025:8700}}
catalog.clear()
stopLookup();rows=[];extras=[];sampleMode=true;extra.value="";document.querySelector("#settingsBtn").hidden=true
let seed=38,rand=()=> (seed=seed*16807%2147483647)/2147483647
for(let y of [2026]) [31,24,39,33,42,36,46,55,41,48,34,38].forEach((n,m)=>{
for(let i=0;i<n*(y===2026?1:.7);i++){
let s=Math.floor(names.length*rand()**2.8),d=new Date(y,m,1+Math.floor(rand()*28),Math.floor(6+rand()**1.6*17))
if(s<4)s=(s+Math.floor(m/3))%4
rows.push({d,s:names[s],e:topics[(i+m)%8]+' ('+(m+1)+'/'+d.getDate()+')',v:Math.round(9+rand()*60)})
}})
rows.forEach((r,i)=>{
r.saved=i%3!==0;r.ms=(r.v+(i%5===0?25:0))*60000;r.complete=i%5!==0
r.genre=['News','Technology','Society & culture','Business'][names.indexOf(r.s)]||['Comedy','Science','Culture','News'][i%4]


})
demo.textContent='Demo data';setup()
}
function setup(){year.innerHTML=[...new Set(rows.map(r=>r.d.getFullYear()))].sort((a,b)=>b-a).map(y=>'<option>'+y+'</option>').join('')+'<option>All time</option>';go(0);if(!sampleMode||!document.body.classList.contains('landing'))showSlide(0)}
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const num=x=>x>0&&x<.5?'&lt;1':Math.round(x).toLocaleString('en-US')
const duration=x=>x>=60?Math.floor(Math.round(x)/60)+'h '+Math.round(x)%60+'m':num(x)+' min'
function group(data,episodes){
let map=new Map
for(let r of data){
let key=episodes?JSON.stringify([r.s,r.id||r.e]):r.s
if(!map.has(key))map.set(key,{...r,v:0,set:new Set})
let a=map.get(key);if(r.d<a.d)a.d=r.d;a.v+=r.v;a.set.add(r.id||r.e)
}
return [...map.values()].sort((a,b)=>b.v-a.v)
}
function list(items,episodes){
 return items.map(({s,set,v},i)=>{
  const content=`<span class=rank>${i+1}</span>${coverArt(s)}<b>${esc(s)}<small>${set.size} episode${set.size===1?'':'s'}</small></b><span class=time>${duration(v)}</span>`
  if(!episodes)return `<button class="row showRow" onclick="openShow(${i})">${content}</button>`
  const children=episodes.filter(e=>e.s===s).sort((a,b)=>a.d-b.d).map(e=>`<div class="episodeLine"><b>${esc(e.e)}</b><time>${[...e.listenDates].join(', ')}</time><span>${duration(e.v)}</span></div>`).join('')
  return `<details class=showGroup><summary class="row showRow">${content}<span class=caret>⌄</span></summary><div class=episodeList>${children}</div></details>`
 }).join('')
}
function qualifying(source){
 const totals=new Map()
 for(const r of source)totals.set(keyOf(r),(totals.get(keyOf(r))||0)+Math.round(r.v*60000))
 return source.filter(r=>totals.get(keyOf(r))>180000)
}
function activity(data){
 const days=[...new Set(data.map(({d})=>Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())))].sort((a,b)=>a-b)
 let streak=0,best=0
 days.forEach((d,i)=>best=Math.max(best,streak=d-days[i-1]===86400000?streak+1:1))
 return {days,best}
}
function chart(data,labels,key){
let vals=labels.map(()=>0)
data.forEach(r=>vals[key(r.d)]+=unit?1:r.v)
let max=Math.max(...vals),p=vals.indexOf(max),step=Math.ceil(max/4/(max>400?100:1))*(max>400?100:1)
return '<div class=chart>'+[0,1,2,3,4].map(i=>`<div class=line style="bottom:${25*i}%"><span>${num(i*step)}</span></div>`).join('')+'<div class=bars>'+vals.map((v,i)=>`<div tabindex="0" data-index="${i}" class="bar ${i===p?'peak':''}" style="animation-delay:${i*35}ms;height:max(3px,${100*v/(step*4)}%)" data-tip="${num(v)} ${unit?'plays':'min'}"><span>${labels[i]}</span></div>`).join('')+'</div></div><p class=note>Peak listening   <b>'+labels[p]+'</b> with '+num(max)+(unit?' plays':' minutes')+'</p>'
}
let habitChoice='',habitDate=''
function habitExplorer(data,eps){
 const days=byTime(data,dayKey)
 const pairs=new Map(),visits=new Map(),dives=[]
 for(const day of days){
  day.shows=group(day.plays,false)
  day.episodes=group(day.plays,true)
  const names=day.shows.map(x=>x.s).sort()
  names.forEach((a,i)=>names.slice(i+1).forEach(b=>{
   const id=JSON.stringify([a,b])
   if(!pairs.has(id))pairs.set(id,{names:[a,b],dates:[]})
   pairs.get(id).dates.push(day)
  }))
  for(const e of day.episodes){
   const id=keyOf(e)
   if(!visits.has(id))visits.set(id,[])
   visits.get(id).push(day)
  }
  for(const show of day.shows)dives.push({show,day})
 }
 const date=(day,full=false)=>day.plays[0].d.toLocaleDateString('en-US',{month:full?'long':'short',day:'numeric',year:full||!+year.value?'numeric':undefined})
 const highlights=[]
 const pairRank=[...pairs.values()].sort((a,b)=>b.dates.length-a.dates.length)
 for(const p of pairRank){
  if(p.dates.length<2||p.dates.length!==pairRank[0].dates.length)break
  highlights.push({label:'Double acts',names:p.names,dates:p.dates,stat:p.dates.length+' days together',text:p.names.join(' and ')+' shared the most listening days'})
 }
 const dive=dives.sort((a,b)=>b.show.set.size-a.show.set.size||b.show.v-a.show.v)[0]
 if(dive.show.set.size>1)highlights.push({label:'Deep dive',names:[dive.show.s],dates:[dive.day],stat:dive.show.set.size+' episodes',text:'You played '+duration(dive.show.v)+' of '+dive.show.s+' on '+date(dive.day)+' alone'})
 const widest=days.reduce((a,b)=>b.shows.length>a.shows.length?b:a)
 if(widest.shows.length>1)highlights.push({label:'Show hopping',names:widest.shows.slice(0,2).map(x=>x.s),dates:[widest],stat:widest.shows.length+' shows in a day',text:'On '+date(widest)+' you played '+widest.episodes.length+' episodes in '+duration(widest.v)+' of listening'})
 const multi=eps.filter(e=>visits.get(keyOf(e)).length>1).sort((a,b)=>visits.get(keyOf(b)).length-visits.get(keyOf(a)).length)
 if(multi.length){
  const e=multi[0],dates=visits.get(keyOf(e))
  highlights.push({label:'Return visits',names:[e.s],dates,stat:multi.length+' of '+eps.length+' episodes',text:'You returned to these on different days, including '+e.e+' on '+dates.length+' different days'})
 }
 const peak=days.reduce((a,b)=>b.v>a.v?b:a)
 highlights.push({label:'Marathon',names:peak.shows.slice(0,2).map(x=>x.s),dates:[peak],stat:duration(peak.v),text:'Your biggest day was '+date(peak,true)+' with '+Math.round(100*peak.shows[0].v/peak.v)+'% of that time going to '+peak.shows[0].s})
 const labels=[...new Set(highlights.map(x=>x.label))]
 const top=document.createElement('article')
 top.className='records'
 top.innerHTML='<div class="recordTabs">'+labels.map(x=>'<button>'+x+'</button>').join('')+'</div><div class="recordFace" aria-live="polite"></div>'
 view.querySelector('.stats').after(top)
 const book=document.createElement('article')
 book.className='dayBook'
 book.innerHTML='<div><div class="monthHead"><h2>Listening calendar</h2><select aria-label="Calendar month"></select></div><div class="heat"></div><div class="heatKey">Less <i></i><i></i><i></i><i></i> More minutes</div></div><div class="dayTracks" aria-live="polite"></div>'
 view.append(book)
 const selector=book.querySelector('select')
 for(const k of new Set(days.map(x=>x.key.slice(0,7))))selector.add(new Option(months[+k.slice(5)-1]+' '+k.slice(0,4),k))
 const calendar=book.querySelector('.heat')
 const maximum=Math.max(...days.map(x=>x.v))
 function display(day){
  habitDate=day.key
  const d=day.plays[0].d,y=d.getFullYear(),m=d.getMonth()
  selector.value=day.key.slice(0,7)
  const current=days.filter(x=>x.key.startsWith(selector.value))
  const first=(new Date(y,m,1).getDay()+6)%7
  calendar.innerHTML='Mon Tue Wed Thu Fri Sat Sun'.split(' ').map(x=>'<small>'+x+'</small>').join('')+'<span></span>'.repeat(first)
  for(let i=1;i<=new Date(y,m+1,0).getDate();i++){
   const entry=current.find(x=>x.plays[0].d.getDate()===i)
   const cell=document.createElement(entry?'button':'span')
   cell.textContent=i
   if(entry){
    cell.dataset.level=Math.min(4,Math.ceil(4*Math.sqrt(entry.v/maximum)))
    cell.setAttribute('aria-pressed',entry===day)
    cell.title=date(entry,true)+' — '+duration(entry.v)
    cell.setAttribute('aria-label',cell.title)
    cell.onclick=()=>{display(entry);calendar.querySelector('[aria-pressed=true]').focus({preventScroll:true})}
   }
   calendar.append(cell)
  }
  book.querySelector('.dayTracks').innerHTML='<div class="dayHeading"><h2>'+date(day,true)+'</h2><b>'+duration(day.v)+'</b></div><div class="tracks">'+day.episodes.map(e=>'<div>'+coverArt(e.s)+'<div><strong>'+esc(e.e)+'</strong><small>'+esc(e.s)+'</small></div><b>'+duration(e.v)+'</b></div>').join('')+'</div>'
 }
 selector.onchange=()=>display(days.filter(x=>x.key.startsWith(selector.value)).sort((a,b)=>b.v-a.v)[0])
 display(days.find(x=>x.key===habitDate)||peak)
 function select(label,index=0){
  habitChoice=label
  const set=highlights.filter(x=>x.label===label),item=set[index]
  top.querySelectorAll('.recordTabs button').forEach(b=>b.setAttribute('aria-pressed',b.textContent===label))
  const face=top.querySelector('.recordFace')
  face.innerHTML=`<div class="pressing"><div class="vinyl"></div>${item.names.map(coverArt).join('')}</div><div class="recordText"><div class="recordNumber">${item.stat}</div><p>${esc(item.text)}</p><div class="recordDates">${item.dates.map(d=>'<button>'+date(d)+' ↗</button>').join('')}</div>${set.length>1?'<button class="tie">Next tied pair &nbsp; '+(index+1)+' / '+set.length+' →</button>':''}</div>`
  face.querySelectorAll('.recordDates button').forEach((b,i)=>b.onclick=()=>{
   display(item.dates[i]);book.scrollIntoView({behavior:reduced()?'instant':'smooth',block:'center'})
   calendar.querySelector('[aria-pressed=true]').focus({preventScroll:true})
  })
  if(set.length>1)face.querySelector('.tie').onclick=()=>select(label,(index+1)%set.length)
 }
 top.querySelectorAll('.recordTabs button').forEach(b=>b.onclick=()=>select(b.textContent))
 select(labels.includes(habitChoice)?habitChoice:labels[0])
}

let clockMode='local'
function hourlyMinutes(data){
 const bins=Array(24).fill(0)
 for(const r of data){
  let end=r.utcEnd??r.d.getTime(),left=Math.round(r.v*60000)
  // Estimate continuous play backwards from the export's end timestamp
  if(!Number.isSafeInteger(left)||!Number.isFinite(end)||left>86400000*365)continue
  while(left>0){
   const stamp=new Date(end-1)
   const local=clockMode==='local'||r.utcEnd==null
   const wall=new Date(end-1-(local?stamp.getTimezoneOffset()*60000:0))
   const take=Math.min(left,wall.getUTCMinutes()*60000+wall.getUTCSeconds()*1000+wall.getUTCMilliseconds()+1)
   bins[wall.getUTCHours()]+=take/60000
   left-=take;end-=take
  }
 }
 return bins
}
function dayClock(data){
 const bins=hourlyMinutes(data),max=Math.max(...bins),peak=bins.indexOf(max)
 const label=h=>(h%12||12)+(h%24<12?'am':'pm')
 const read=h=>label(h)+' – '+label(h+1)+'   '+duration(bins[h])
 const panel=document.createElement('article')
 panel.className='hourPanel'
 panel.innerHTML=`<div class="hourHeader"><h2>Listening by time of day</h2>${data.some(x=>x.utcEnd!=null)?'<select aria-label="Chart time zone"><option value="local">Local time</option><option value="utc">UTC</option></select>':''}</div>
 <div class="hourBars">${bins.map((v,h)=>`<button aria-label="${read(h).replace('&lt;','under ')}" aria-pressed="${h===peak}" style="--level:${v?Math.max(2,100*v/max):0}%;--tone:${285+37*Math.sin((h-6)*Math.PI/12)}"><i></i>${h%3?'':'<span>'+label(h)+'</span>'}</button>`).join('')}</div>
 <div class="hourRead" aria-live="polite"></div>`
 view.querySelector('.dailyMix').parentElement.after(panel)
 const zone=panel.querySelector('select')
 if(zone){
  zone.value=clockMode
  zone.onchange=()=>{clockMode=zone.value;panel.remove();dayClock(data);view.querySelector('.hourHeader select').focus({preventScroll:true})}
 }
 const graph=panel.querySelector('.hourBars')
 const bars=graph.querySelectorAll('button')
 let selected=peak
 const controls=document.createElement('div')
 controls.className='hourControls'
 controls.innerHTML='<button aria-label="Previous hour">'+icon('M15 5l-7 7 7 7')+'</button><button aria-label="Next hour">'+icon('M9 5l7 7-7 7')+'</button>'
 graph.after(controls)
 controls.firstChild.after(panel.querySelector('.hourRead'))
 controls.firstChild.onclick=()=>choose((selected+23)%24)
 controls.lastChild.onclick=()=>choose((selected+1)%24)
 graph.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0)return
  graph.setPointerCapture(e.pointerId)
  scrub(e)
 }
 function scrub(e){
  if(!graph.hasPointerCapture(e.pointerId))return
  const box=graph.getBoundingClientRect()
  choose(Math.max(0,Math.min(23,Math.floor((e.clientX-box.left)*24/box.width))))
 }
 graph.onpointermove=scrub
 function choose(h){
  selected=h
  bars.forEach((b,i)=>b.setAttribute('aria-pressed',h===i))
  panel.querySelector('.hourRead').innerHTML=(h===peak?'Peak hour':'Selected hour')+' <b>'+read(h)+'</b> <small>Estimated listening time</small>'
 }
 bars.forEach((bar,h)=>{
  bar.onfocus=bar.onclick=()=>choose(h)
  bar.onpointerenter=e=>{if(e.pointerType==='mouse')choose(h)}
  bar.onkeydown=e=>{
   if(!['ArrowLeft','ArrowRight'].includes(e.key))return
   e.preventDefault()
   bars[(h+(e.key==='ArrowLeft'?23:1))%24].focus()
  }
 })
 choose(peak)
}

function episodeHabits(data){
 const counts=[0,0,0,0]
 const daily=byTime(data,dayKey)
 for(const day of daily){
  const n=new Set(day.plays.map(keyOf)).size
  counts[Math.min(4,n)-1]++
 }
 const multi=daily.length-counts[0]
 const labels=['1 episode','2 episodes','3 episodes','4+ episodes']
 const bars=counts.map((count,i)=>`<div class="dayMix"><span>${labels[i]}</span><div><i style="width:${100*count/daily.length}%"></i></div><b>${count} ${count===1?'day':'days'}</b></div>`).join('')
 return `<article class="dailyMix"><h2>Episodes per listening day</h2><div>${bars}</div><p class=note>You played multiple episodes on <b>${multi} of ${daily.length}</b> listening ${daily.length===1?'day':'days'}</p></article>`
}
function refreshGenreOptions(){
 if(page!==2)return
 const panel=view.querySelector('.refine')
 if(!panel)return
 if(filters.Genre&&!panel.contains(document.activeElement)){render();return}
 const source=qualifying(rows.filter(r=>!+year.value||r.d.getFullYear()==year.value))
 const temp=document.createElement('div')
 temp.innerHTML=filterPanel(source).controls
 const label=temp.querySelector('[aria-label="Genre"]')?.parentElement
 if(!label)return
 const old=panel.querySelector('[aria-label="Genre"]')
 if(old){
  if(old===document.activeElement){old.onblur=()=>{old.onblur=null;refreshGenreOptions()};return}
  old.parentElement.replaceWith(label)
 }else panel.firstElementChild.after(label)
}
function render(){
Array.from(nav.children).forEach((b,i)=>{
 b.classList.toggle('active',i===page)
 b.setAttribute('aria-current',i===page?'page':'false')
})
let data=qualifying(rows.filter(r=>!+year.value||r.d.getFullYear()==year.value))
document.querySelector('.library')?.remove()
if(!data.length){
 lengths=[];scenes=[];chapters=[]
 view.innerHTML='<article><h2>No episodes over three minutes</h2><p>Try another year or import a different Account Data file</p><button class=launch onclick="modal.showModal()">Import data</button></article>'
 return
}
if(!page){
 const {days,best}=activity(data)
 analyse(data,group(data,false),group(data,true),sumOf(data),days,best)
}
let controls='' 
if(page===2){
 const filtered=filterPanel(data)
 controls=filtered.controls;data=filtered.data
 if(!data.length){view.innerHTML=controls+'<article>No plays match these filters</article>';return}
}
let shows=group(data,false),eps=group(data,true),total=data.reduce((t,r)=>t+r.v,0)
let {days,best}=activity(data)
window.openShow=j=>{go(1);const card=view.querySelectorAll('.showGroup')[j];if(card){card.open=true;card.scrollIntoView({block:'start'})}}
if(page===1){
 const dates=new Map(eps.map(e=>[keyOf(e),e.listenDates=new Set()]))
 const fmt=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric'})
 for(const r of [...data].sort((a,b)=>a.d-b.d))dates.get(keyOf(r)).add(fmt.format(r.d))
 view.innerHTML='<article class=showsPanel><h2>Top shows</h2>'+list(shows,eps)+'</article>'
 return
}
let stats=(items)=>'<div class=stats>'+items.map(([n,t,c,d])=>`<article class=stat><div class=icon style="color:${c}">${icon(d)}</div><div><small>${t}</small><strong>${n}</strong></div></article>`).join('')+'</div>'
let mic='M9 6a3 3 0 016 0v5a3 3 0 01-6 0zM5 10v1a7 7 0 0014 0v-1M12 18v4',play='M22 12a10 10 0 11-20 0 10 10 0 0120 0M10 8l6 4-6 4z',fire='M13 2c1 7-6 6-4 12-2 0-3-2-3-4-7 15 17 17 13 3-1-4-3-8-6-11z'
if(page===2){unit=0;view.innerHTML=controls+stats([[days.length,'Active days','#87efd2',mic],[duration(total/days.length),'Per active day','#ffad80',play],[best+'d','Longest streak','#c1a3ff',fire]])+'<div class=grid><article><h2>Minutes by weekday</h2>'+chart(data,'Mon Tue Wed Thu Fri Sat Sun'.split(' '),d=>(d.getDay()+6)%7)+'</article>'+episodeHabits(data)+'</div>';dayClock(data);habitExplorer(data,eps);return}
periods=Array.from({length:12},(_,i)=>group(data.filter(r=>r.d.getMonth()===i),false)[0])
view.innerHTML=`<section class=hero><div class=sleeves aria-hidden=true>${shows.slice(0,3).reverse().map(x=>coverArt(x.s)).join('')}</div><div><div class=label>Podcast listening time</div><div class=big>${num(total)} <span>minutes</span></div><p>${days.length} active days averaging ${duration(total/days.length)} each</p><button class=launch onclick="showSlide(0)">${icon('M4 2L21 12 4 22Z')} Replay Wrapped</button></div></section>`+
stats([[num(shows.length),'Shows listened to','#86efd0',mic],[num(eps.length),'Episodes played','#baa0ff',play],[best+(best===1?' day':' days'),'Longest streak','#ffab7f',fire]])+
`<div class=grid><article><div class=flex><h2>Listening activity</h2><select aria-label="Activity metric" onchange="unit=this.selectedIndex;render()"><option>Minutes</option><option ${unit?'selected':''}>Plays</option></select></div>${chart(data,'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' '),d=>d.getMonth())}${!+year.value?' <small>Months combined across years</small>':''}</article><article><div class=flex><h2>Top shows</h2><button class=link onclick="go(1)">View all →</button></div>${list(shows.slice(0,4))}</article></div>`
}
year.onchange=()=>render()
upload.onclick=()=>modal.showModal()
demo.onclick=()=>demo.textContent==='Demo data'?modal.showModal():sample()
function normalizePlay(r){
 if(!r||typeof r!=='object')return
 const title=v=>typeof v==='string'?v.trim():''
 const s=title(r.episode_show_name||r.podcastName),e=title(r.episode_name||r.episodeName)
 const ms=Number(r.ms_played??r.msPlayed)
 if(!s||!e||!Number.isSafeInteger(ms)||ms<=0||ms>86400000*365)return
 const raw=title(r.ts||r.endTime)
 const fields=raw.match(/^(\d{4}-\d\d-\d\d)[T ]([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(Z|[+-]\d\d:\d\d)?$/)
 if(!fields||+raw.slice(0,4)<2006)return
 const calendar=new Date(fields[1]+'T00:00:00Z')
 if(!isFinite(calendar)||calendar.toISOString().slice(0,10)!==fields[1])return
 const iso=raw.replace(' ','T'),d=new Date(iso),utcEnd=Date.parse(iso+(fields[3]?'':'Z'))
 if(!Number.isFinite(utcEnd)||!isFinite(d))return
 const id=idOf(r.spotify_episode_uri)
 return {s,e,v:ms/60000,d,utcEnd,id:id?'spotify:episode:'+id:undefined,saved:r.saved===true,added:title(r.added),genre:title(r.genre),ms:Number(r.duration_ms),ended:r.reason_end==='trackdone',complete:r.fully_played??r.resume_point?.fully_played}
}
let importToken=0
modal.addEventListener('close',()=>{importToken++;el('pick').disabled=false;error.textContent=''})
files.onchange=async()=>{
 const token=++importToken,selected=[...files.files],seenFiles=new Set()
 files.value=''
 if(!selected.length)return
 let next=[],library=[],extraData={prior:{}},invalid=false
 el('pick').disabled=true
 error.textContent='Reading files…'
 function read(bytes,name){
  const json=new TextDecoder().decode(bytes)
  if(seenFiles.has(json))return
  seenFiles.add(json)
  let arr
  try{arr=JSON.parse(json)}catch{invalid=true;return}
  if(/YourLibrary\.json$/i.test(name)&&Array.isArray(arr?.shows))library=arr.shows
  const priorYear=name.match(/Wrapped(\d{4})\.json$/i)?.[1]
  const prior=Number(arr?.topPodcasts?.totalPodcastMilliseconds)
  if(priorYear&&prior>0&&isFinite(prior))extraData.prior[priorYear]=prior/60000
  if(Array.isArray(arr))for(const raw of arr){
   const play=normalizePlay(raw)
   if(play)next.push(play)
  }
 }
 try{
  for(const f of selected){
   const bytes=new Uint8Array(await f.arrayBuffer())
   if(token!==importToken||!modal.open)return
   if(/\.zip$/i.test(f.name)){
    const parts=fflate.unzipSync(bytes,{filter:x=>/(?:YourLibrary|StreamingHistory_podcast_\d+|Wrapped\d{4})\.json$/i.test(x.name)&&!x.name.includes('__MACOSX')})
    for(const [name,part] of Object.entries(parts))read(part,name)
   }else read(bytes,f.name)
  }
  if(!next.length){
   error.textContent=invalid?'Could not read the JSON — try the original Spotify ZIP':'No podcast plays found — choose your Account Data ZIP or the StreamingHistory_podcast JSON files'
   return
  }
  extras=[];extra.value='';el('settingsBtn').hidden=false;archive=extraData;catalog.clear();sampleMode=false;rows=next
  habitChoice='';habitDate='';loadLibraryArt(library);demo.textContent='Reset to demo';setup();modal.close()
 }catch{error.textContent='Could not open this export — try the original Spotify ZIP or podcast JSON files'}
 finally{if(token===importToken)el('pick').disabled=false}
}
const systemMotion=matchMedia('(prefers-reduced-motion: reduce)')
document.body.classList.toggle('still',systemMotion.matches)
systemMotion.onchange=e=>{
 document.body.classList.toggle('still',e.matches)
 if(document.body.classList.contains('screening'))cut(slide)
}
let gemId=0
let episodeHeadline='',minutesTotal=0,scenes=[],slide=0,periods=[]
let elapsed=0,playing=false,lastFrame=0,frameId=0,swipeStart=null
const stage=document.createElement('section')
stage.id='movie'
stage.innerHTML=`<canvas></canvas><div id="shot" aria-live="polite"></div>
<div class="movieTop"><div id="segments"></div><button id="exitStory" onclick="finish()">Dashboard ${icon('M5 12h14m-6-6 6 6-6 6')}</button></div>
<dialog id="episodeTitle" aria-labelledby="titleLabel"><div class="flex"><h2 id="titleLabel">Episode title</h2><button aria-label="Close" onclick="this.closest('dialog').close()">✕</button></div><p></p></dialog>
<button id="prev" aria-label="Previous scene" onclick="seek(-1)">${icon('M15 4l-8 8 8 8')}</button>
<button id="next" aria-label="Next scene" onclick="seek(1)">${icon('M9 4l8 8-8 8')}</button>`
document.body.append(stage)
const el=id=>document.getElementById(id),canvas=stage.querySelector('canvas'),ctx=canvas.getContext('2d'),shot=el('shot')
let lengths=[],chapters=[]
const extra=document.querySelector('#extra')
document.querySelector('#updateList').onclick=()=>{
try{
 if(sampleMode){el('extraError').textContent='Choose your history files below to replace the demo';return}
 extras=intake(extra.value);el('extraError').textContent='';el('catalogPanel').close();go(0);showSlide(0)
}catch{el('extraError').textContent='Check your Spotify episode links or JSON format'}
}
const reduced=()=>document.body.classList.contains('still')
function syncPlay(){
 stage.classList.toggle('frozen',!playing)
 lastFrame=performance.now()
}
function toggle(){if(reduced())return;playing=!playing;syncPlay()}
function showSlide(i=0){
 if(!lengths.length){document.body.classList.remove('landing');finish();return}
 document.body.classList.remove('landing');document.body.classList.add('screening');scrollTo(0,0)
 document.querySelector('main').inert=document.querySelector('header').inert=true
 el('segments').innerHTML=lengths.map((_,j)=>`<button aria-label="${chapters[j]}" onclick="cut(${j})"><i></i></button>`).join('')
 playing=!reduced()
 cut(i);syncPlay();cancelAnimationFrame(frameId);tick(performance.now());el("next").focus({preventScroll:true})
}
function illustration(kind){
 const repeat=(n,draw)=>Array.from({length:n},(_,i)=>draw(i)).join('')
 const spark=(x,y)=>`<g transform="translate(${x} ${y})"><path class="twinkle" d="M0 -22Q2 -3 17 0Q2 2 0 22Q-2 2 -17 0Q-2 -3 0 -22" fill="#cefa53" stroke-width="2"/></g>`
 const reel=x=>`<g transform="translate(${x} 92)"><circle r="30" fill="#201333"/><g class="wind">${repeat(6,i=>`<path transform="rotate(${60*i})" d="M0 -26V-14" stroke="#fcdfbf" stroke-width="6"/>`)}<circle r="12" fill="#bcff45"/></g></g>`
 const tape=`<g class="floatProp"><rect x="38" y="24" width="244" height="158" rx="9" fill="#6334b2"/><rect x="31" y="16" width="244" height="158" rx="9" fill="#a181fb"/><rect x="41" y="27" width="224" height="108" rx="8" fill="#f9e4bf"/><path d="M43 66H263V119H43Z" fill="#ff619e" stroke="none"/><path d="M58 43H240M58 53H200" stroke-width="2"/><rect x="65" y="63" width="176" height="58" rx="28" fill="#291637"/>${reel(96)}${reel(210)}<path d="M135 81H172V102H135Z" fill="#eb80cc"/><path d="M80 174L92 143H216L228 174Z" fill="#ff8c41"/><circle cx="109" cy="160" r="5"/><circle cx="197" cy="160" r="5"/></g>`
 const clock=`<g class="ring"><path d="M125 145L103 181M197 145L217 181M160 35V16M147 15H173" stroke-width="12"/><path d="M72 70Q50 -6 133 18ZM187 18Q270 -6 248 70Z" fill="#ff6088"/><circle cx="160" cy="100" r="79" fill="#a886ff"/><circle cx="160" cy="100" r="65" fill="#fff0c9"/>${repeat(12,i=>`<path d="M160 45v6" transform="rotate(${30*i} 160 100)"/>`)}<path d="M160 100L132 80" stroke-width="9"/><path class="handSpin" d="M160 100V55" stroke="#df175b" stroke-width="7"/><circle cx="160" cy="100" r="6" fill="#171122"/></g><path class="twinkle" d="M37 24L55 39M22 58L45 61M280 27L266 43M296 58L275 63" stroke="#fff8d1"/>`
 const rocket=`<g class="floatProp"><g transform="rotate(43 160 100)"><path class="fireJet" d="M136 143Q125 173 160 206Q192 174 184 143Z" fill="#ff6b22"/><path d="M147 144Q142 163 160 181Q174 162 173 144Z" fill="#cbff38"/><path d="M125 84Q81 102 96 167L144 133M195 84Q239 102 224 167L176 133" fill="#ff4492"/><path d="M132 143Q99 58 160 0Q221 58 188 143Z" fill="#ffe6bd"/><path d="M132 41Q140 18 160 0Q179 17 188 41Z" fill="#e73c92"/><circle cx="160" cy="82" r="25" fill="#9267f2"/><circle cx="160" cy="82" r="16" fill="#291650"/><path d="M149 81L158 71" stroke="white"/></g></g>`
 const cup=`<g class="floatProp"><path d="M215 80Q296 54 264 119Q250 144 211 133" fill="none" stroke-width="22"/><path d="M215 80Q296 54 264 119Q250 144 211 133" fill="none" stroke="#ab7bff" stroke-width="12"/><path d="M70 65H233Q236 182 176 182H127Q72 180 70 65Z" fill="#c0ed44"/><ellipse cx="151" cy="65" rx="81" ry="17" fill="#381439"/><path class="steam" d="M121 50C146 32 95 31 126 6M163 50C188 32 137 31 168 6M197 50C222 32 171 31 202 6" fill="none" stroke="#fff7d1" stroke-width="7"/><path d="M125 109v10m42-10v10M124 133Q145 158 171 130" fill="none" stroke-width="8"/></g>`
 const savedIcon=`<g class="floatProp"><path d="M92 14H228V186L160 146L92 186Z" fill="#a181fb"/><path d="M108 33H213V153L160 123L108 153Z" fill="#291650"/><path d="M112 84L146 121L217 49L203 34L146 90L127 69Z" fill="#c0ed44"/></g>`
 const obj=kind==='Saved episodes finished'?savedIcon:kind==='Peak listening day'?clock:kind==='Peak listening month'?rocket:kind==='Longest streak'?cup:tape
 let id='gem'+(++gemId)
 const palettes=[
 ['#fdf5ff','#a976ff','#4015ae','#d638e7','#401176'],
 ['#ffffe3','#deff59','#75b922','#348a73','#d4ff6b'],
 ['#ffddff','#f979cc','#b60068','#600567','#ff94be'],
 ['#ffffff','#a5caff','#735de7','#6c407f','#efceff'],
 ['#745bbe','#291350','#0d0719','#3d155b','#160c35']]
 const glass=palettes.map((colors,i)=>`<linearGradient id="${id+i}" x1="10%" y1="0%" x2="78%" y2="100%">${colors.map((col,j)=>`<stop offset="${[0,.18,.59,.82,1][j]}" stop-color="${col}"/>`).join('')}</linearGradient>`).join('')
 const shape=obj.replace(/fill="(#[a-fA-F0-9]+)"/g,(_,v)=>{
 const k=['#201333','#291637','#291650','#381439','#171122'].includes(v)?4:/^#(ff[ef]|f9|fc)/i.test(v)?3:/^#(ff|e7|de|f3|e9)/i.test(v)?2:/^#(c|b)/i.test(v)?1:0
 return 'fill="url(#'+id+k+')"'
 })
 return `<svg class="storyArt" viewBox="0 0 320 205" aria-hidden="true" stroke="url(#${id}3)" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round"><defs>${glass}
 <filter id="${id}light" x="-30%" y="-30%" width="160%" height="160%">
 <feGaussianBlur in="SourceAlpha" stdDeviation="3.4" result="height"/>
 <feSpecularLighting in="height" surfaceScale="8" specularConstant="1.3" specularExponent="16" lighting-color="#fbdfff" result="shine"><fePointLight x="80" y="-55" z="115"/></feSpecularLighting>
 <feComposite in="shine" in2="SourceAlpha" operator="in" result="rim"/>
 <feComposite in="SourceGraphic" in2="rim" operator="arithmetic" k2="1" k3="1"/>
 </filter></defs><g filter="url(#${id}light)">${shape}</g>${spark(27,120)}${spark(290,73)}${spark(263,173)}</svg>`

}
function nightTrain(){
 const units=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('')
 return `<div class="night" aria-hidden="true"><svg viewBox="0 0 1200 240" preserveAspectRatio="xMidYMax slice"><circle cx="890" cy="112" r="83" fill="#fd6589"/>${units(29,i=>`<g transform="translate(${i*44} ${90+Math.sin(i*27)*45})"><rect width="46" height="220" fill="${i%3?'#180d33':'#351367'}"/>${units(7,j=>`<path d="M8 ${14+j*15}h7m8 0h10" stroke="${(i+j)%3?'#713ba0':'#fbbc65'}" stroke-width="5"/>`)}</g>`)}
 <path d="M0 204H1200M0 222H1200" stroke="#0e091c" stroke-width="10"/><g class="rail">${units(4,i=>`<g transform="translate(${i*152} 153)"><rect width="150" height="48" rx="7" fill="#e7cbca" stroke="#160e25" stroke-width="3"/><rect y="33" width="149" height="9" fill="#a32e86"/>${units(5,j=>`<rect x="${7+j*28}" y="7" width="22" height="19" fill="${j===3?'#fff5b1':'#3d196c'}"/>`)}</g>`)}</g></svg></div>`
}

function cut(i){
 previousPaint='';slide=i;elapsed=reduced()?lengths[i]:0;playing=!reduced();syncPlay()
 let [title,headline,detail,style,cover,ranking]=scenes[i-1]||[]
 let yr=year.value
 shot.className='s'+(style||0)
 shot.innerHTML=typeof style==='string'?`<div class=caption>${title}</div>${sceneBody(style)}`:ranking?`<div class="caption">${title}</div><div class="ranking">${detail}</div>`:i===1?`<div class="headline"><span id=minutes></span><small> minutes</small></div><div class="detail">${detail}</div>`:i===0?`${illustration("tape")}<div class="poster"><div>YOUR</div><div>PODCAST</div><div>WRAPPED</div><b>${yr}</b></div><div class=detail>One more episode turned into quite a year!</div>`:
 i===lengths.length-1?`<div class="poster"><div>THAT’S</div><div>A WRAP</div><b>${yr}</b></div><div class=detail>Well done! Your ears can take five now</div>`:
 `<div class="caption">${title}</div>${cover?`<img src="${cover}.webp" alt="">`:''}<div class="headline">${headline}</div><div class="detail">${detail}</div>`
 if(ranking)shot.insertAdjacentHTML('beforeend','<div class=detail>'+(style===5?'Your ears have range!':'So much for playing favorites!')+'</div>')
 if(typeof style!=='string'&&i>1&&!ranking&&title&&!cover)shot.querySelector('.caption').insertAdjacentHTML('afterend',illustration(title))
 if(i===1||i===lengths.length-1)shot.insertAdjacentHTML('afterbegin',nightTrain())
 shot.classList.toggle('opening',i===0||i===lengths.length-1)
 el('next').setAttribute('aria-label',i===lengths.length-1?'View dashboard':'Next scene')
 el('prev').disabled=i===0
 el('segments').querySelectorAll('button').forEach((b,n)=>{if(n===i)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current')})
 fitText()
}
function fitText(){
 if(shot.classList.contains('s3')&&shot.querySelector('.headline')){
  const limit=innerHeight<480?44:innerWidth<540?58:96
  const short=sceneTitle(episodeHeadline,limit)
  const title=short===episodeHeadline?short:short.replace(/\s+\S{1,12}…$/u,'…')
  const h=shot.querySelector('.headline')
  h.textContent=title.replace(/\.+$/,'')
  let more=shot.querySelector('.fullTitle')
  if(title===episodeHeadline)more?.remove()
  else if(!more){
   more=document.createElement('button')
   more.className='fullTitle'
   more.textContent='View full title'
   more.onclick=()=>{
    const dialog=el('episodeTitle')
    dialog.querySelector('p').textContent=episodeHeadline
    dialog.showModal()
   }
   h.after(more)
  }
 }
 const h=shot.querySelector('.headline,.poster')
 if(h){
  let lo=8,hi=Math.min(innerWidth*.23,innerHeight*.22)
  const number=h.querySelector('#minutes')
  if(number)number.textContent=minutesTotal<1?'Under 1':num(minutesTotal)
  for(let i=0;i<10;i++){
   const mid=(lo+hi)/2
   h.style.fontSize=mid+'px'
   const height=[...shot.children].reduce((v,n)=>v+(getComputedStyle(n).position==='absolute'?0:n.offsetHeight),0)
   if(h.scrollWidth>h.clientWidth+1||h.offsetHeight>innerHeight*(h.textContent.length>45?.39:.47)||height>innerHeight*.72)hi=mid
   else lo=mid
  }
  h.style.fontSize=lo+'px'
 }
 for(const label of shot.querySelectorAll('.runner b')){
  label.style.fontSize=''
  let sz=parseFloat(getComputedStyle(label).fontSize)
  while(sz>12&&(label.parentElement.offsetHeight>label.closest('.runner').clientHeight-4||label.scrollHeight>label.clientHeight+1))label.style.fontSize=(sz-=.5)+'px'
 }
}
window.addEventListener('resize',fitText)
document.fonts.ready.then(fitText)
function seek(n){if(slide+n>=lengths.length){finish()}else if(slide+n>=0)cut(slide+n)}
function finish(){
 cancelAnimationFrame(frameId);playing=false
 document.body.classList.remove('screening')
 document.querySelector('main').inert=document.querySelector('header').inert=false
 go(0)
}
document.addEventListener('keydown',e=>{
 if(!document.body.classList.contains('screening')||modal.open||el('episodeTitle').open)return
 if(e.key==='ArrowRight')seek(1)
 if(e.key==='ArrowLeft')seek(-1)
 if(e.key==='Escape')finish()
 if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();toggle()}
})
stage.addEventListener('touchstart',e=>{
 if(el('episodeTitle').open||e.target.closest('button')){swipeStart=null;return}
 const t=e.touches[0]
 swipeStart=e.touches.length===1?{x:t.clientX,y:t.clientY,id:t.identifier}:null
},{passive:true})
stage.addEventListener('touchcancel',()=>{swipeStart=null})
stage.addEventListener('touchend',e=>{
 const start=swipeStart,t=e.changedTouches[0]
 swipeStart=null
 if(!start||!t||t.identifier!==start.id)return
 const dx=t.clientX-start.x,dy=t.clientY-start.y
 if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.25)seek(dx<0?1:-1)
},{passive:true})
const tau=Math.PI*2
// Street coordinates are anchored to the listener's hips. Track the ear, then the phone.
function cityWalk(c,w,h,t){
 const ink='#151220',paper='#fff6db',skin='#df906c',hot='#fb55ad'
 const {sin,cos,PI}=Math,clock=t*12,phase=clock*PI*.64,bob=5*cos(2*phase),mobile=w<h
 const ease=(a,b)=>{let u=Math.max(0,Math.min(1,(clock-a)/(b-a)));return u*u*(3-2*u)}
 const ear=ease(2.6,4.65),phone=ease(7.55,9.8),dive=ease(10.55,12)
 const lift=6*sin(phase)* (1-phone),px=110,py=-120+lift
 const base=Math.min(h/590,w/365),close=Math.min(h/215,w/275)
 let scale=base+(close-base)*ear+(Math.min(w/94,h/126)-close)*phone
 scale*=1+(Math.max(w,h)/24/scale-1)*dive**3
 let cx=ear*(mobile?26:58)*(1-phone)+px*phone,cy=-16+(-159+bob+(mobile?-19:0))*ear+(55+lift+(mobile?19:0))*phone-5*dive+phone
 c.save()
 const draw=(f,s=ink,l=2)=>{if(f){c.fillStyle=f;c.fill()}if(s){c.lineWidth=l;c.strokeStyle=s;c.stroke()}}
 function disc(x,y,r,f,s=null,l){c.beginPath();c.arc(x,y,r,0,2*PI);draw(f,s,l)}
 function rect(x,y,a,b,f,r=0,s=null,l){c.beginPath();c.rect(x,y,a,b);draw(f,s,l)}
 function path(d,f,s=ink,l=2){let p=new Path2D(d);if(f){c.fillStyle=f;c.fill(p)}if(s){c.lineWidth=l;c.strokeStyle=s;c.stroke(p)}}
 function line(x,y,X,Y,col,l){c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);draw(null,col,l)}
 function txt(str,x,y,size,col,font='Circular, "Circular Std", "CircularXX", DM'){c.fillStyle=col;c.textAlign='center';c.font='800 '+size+'px '+font;c.fillText(str,x,y)}
 c.lineCap=c.lineJoin='round'
 const bg=c.createLinearGradient(0,0,w*.28,h)
 ;['#13052f','#5307ac','#bc1e8d','#160b41'].forEach((v,i)=>bg.addColorStop(i/3,v))
 c.fillStyle=bg;c.fillRect(0,0,w,h)
 if(c===ctx){c.globalAlpha=.58;c.drawImage(liquid,0,0,w,h);c.globalAlpha=1}
 c.translate(w/2,h/2);c.scale(scale,scale);c.translate(-cx,-cy)
 const material=(x,y,X,Y,colors)=>{
 const g=c.createLinearGradient(x,y,X,Y)
 colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g}
 const orb=(x,y,r)=>{
 const g=c.createRadialGradient(x-r*.39,y-r*.49,1,x,y,r)
 ;['#fffaff','#bde2ffb0','#762dff48','#38118373','#eb44b9ae','#daedff'].forEach((v,i)=>g.addColorStop([0,.08,.32,.8,.95,1][i],v))
 disc(x,y,r,g,'#f8ecff99',1)
 c.beginPath();c.arc(x,y,r*.91,3.6,4.6);draw(null,'#fff7fcce',r*.033)
 }
 for(let i=0;i<54;i++){
 const x=(i*227-clock*10+2000)%1550-775,y=83-((i*101)%450)
 disc(x,y,1.6+sin(clock*1.4+i),i%2?'#d5ff79':'#ffdcff')
 }
 for(let i=-6;i<7;i++){
 const x=i*147-clock*17%147,y=-68-75*sin((i-Math.floor(clock*17/147))*38)**2
 const pane=material(x,y,x+145,y+40,['#eaccff90','#571abb4d','#35098784','#fd68bf88'])
 rect(x,y,133,350,pane,0,'#ffebff51',1)
 for(let j=0;j<6;j++)line(x+10+j*21,y+9,x+10+j*21,142,'#ffe7ff33',1)
 }
 for(let i=-4;i<=5;i++){
 const x=i*192-(clock*66)%192,y=34-80*cos((i-Math.floor(clock*66/192))*24)**2
 rect(x,y,183,230,material(x,y,x+125,y+150,['#8058ce92','#1d0b4cd9','#4e1669ed']),0,'#d0b8ff91',1)
 line(x,y,x+182,y,i%2?'#ed74cf':'#aff5e1',2)
 for(let j=0;j<7;j++)for(let k=0;k<6;k++)rect(x+12+j*24,y+12+22*k,13,8,(k*7+j*11+i)%3?'#cdabff47':'#e0ff91bc')
 }
 const floor=material(0,133,0,355,['#a886fc','#552094','#160a38','#090622'])
 rect(-2000,133,4000,500,floor)
 for(let i=-12;i<=12;i++){const x=i*108-clock*181%108;line(x,133,x*2,420,'#ffadff62',1.6)}
 for(let y of [139,154,181,224,294])line(-2000,y,2000,y,'#e3cfff86',1)
 for(let j=-3;j<=4;j++){
 const x=j*240+142-clock*41%240
 orb(x,-125+70*sin(j*23+clock*.48),j%2?31:61)
 }
 for(let i=-1;i<2;i++){
 c.beginPath();c.moveTo(-870,65+i*8)
 for(let x=-870;x<900;x+=8)c.lineTo(x,68+i*8+19*sin(x*.015+clock+i*.2))
 draw(null,i?'#d5bfff95':'#dfff7b',i?1:3)
 }
 const purple=material(-64,-115,55,-6,['#f7c2ff','#b35afd','#5422ca','#361785','#cf49c4'])
 const acid=material(-33,-198,11,-154,['#fffde8','#d4fc52','#7dd441','#50b9ac','#ebffd6'])
 c.beginPath();c.ellipse(3,170,105,10,0,0,PI*2);draw(ink,null)
 // Two-link walk cycle with a planted heel during each support phase.
 function leg(offset,col){
 let u=(phase/(2*PI)+offset)%1
 let a=u<.5?56-224*u:-56*cos((u-.5)*2*PI),b=151-(u<.5?0:42*sin((u-.5)*2*PI))
 let dy=b-bob,dist=Math.hypot(a,dy),k=Math.sqrt(Math.max(0,84**2-dist**2/4))
 let x=a/2+dy*k/dist,y=bob+dy/2-a*k/dist
 for(let [color,width] of [[ink,43],[col,38]]){
 line(0,bob,x,y,color,width);line(x,y,a,b-8,color,width)}
 line(x-8,y,a-9,b-10,paper,2)
 c.save();c.translate(a,b);c.rotate(u<.5?0:.55*sin((u-.5)*PI*2))
 path('M-19 -10L9 -10Q20 0 33 1Q43 4 41 17H-20Z',paper,ink,3)
 path('M-18 8L-4 0L13 10L28 5',null,hot,5)
 rect(-21,12,64,7,acid,2,ink);c.restore()
 }
 leg(.5,'#303249')
 // Back arm swings in counterpoint.
 let ax=-28-40*cos(phase),ay=-53+6*sin(phase)
 line(-5,-109+bob,ax,ay,ink,39);line(ax,ay,ax+12,ay+55,ink,34)
 disc(ax+13,ay+61,13,skin,ink)
 leg(0,material(-22,20,45,120,['#b898ff','#5b29b9','#2a185f','#725edf']))
 c.save();c.translate(0,bob)
 path('M-15 -165L-17 -120L16 -108L19 -152Z',skin,ink,3)
 path('M-14 -157L19 -152L17 -130Z',ink)
 path('M-33 -120Q-91 -138 -67 -94L-50 -76L-59 -4Q-18 13 41 0L40 -78Q38 -114 9 -125Z',purple,ink,4)
 path('M-49 -82Q-45 -45 -3 -11L-53 -15Z','#6131cb',null)
 rect(-56,-9,98,16,'#6433c7',6,ink,3)
 path('M-61 -110Q-40 -109 -18 -92M-50 -67L-37 -64M-54 -35L-23 -31',null,ink,2)
 // Profile, curls, and over-ear headphones.
 path('M-23 -198Q13 -224 36 -196L39 -175L49 -162L39 -159Q38 -132 24 -136Q5 -138 -11 -150Z',skin,ink,3)
 path('M23 -181Q29 -185 34 -182M27 -151Q31 -149 38 -153',null,ink,2.5)
 if(sin(clock*3)<.99)disc(31,-174,2.6,ink);else line(28,-174,34,-174,ink,2)
 for(let j=0;j<9;j++){let a=j*.43+2.16;disc(-3+32*cos(a),-184+30*sin(a),17+3*sin(j*26),ink)}
 disc(-19,-188,28,ink);disc(22,-207,13,ink)
 path('M-9 -174Q-18 -228 14 -229Q32 -228 37 -205',null,ink,12)
 path('M-9 -174Q-18 -228 14 -229Q32 -228 37 -205',null,acid,7)
 disc(-9,-174,25,ink);disc(-12,-174,21,acid,ink,2);disc(-12,-174,15,acid,ink,1)
 for(let j=-2;j<=2;j++){let z=(9-2*Math.abs(j))*(.8+.22*cos(clock*10+j));line(-12+j*3.6,-174-z,-12+j*3.6,-174+z,ink,2.2)}
 for(let j=-1;j<=1;j++)line(-42,-174+j*10,-52-4*sin(clock*8),-174+j*14,acid,3)
 c.restore()
 // Sleeve, hand and animated player.
 let ex=33-5*sin(phase),ey=-38+bob
 for(let [col,l] of [[ink,46],[purple,40]]){
 line(-9,-95+bob,ex,ey,col,l);line(ex,ey,87,py+35,col,l-5)}
 line(73,py+23,95,py+48,ink,9);line(73,py+23,95,py+48,acid,5)
 line(94,py+30,112,py+19,ink,26);line(94,py+30,112,py+19,skin,22)
 c.save();c.translate(px,py+bob);c.rotate(.24*(1-phone))
 rect(-17,-31,34,64,ink,5,ink,1.4);rect(-15,-29,30,60,'#292533',4)
 rect(-5,-28,10,2,ink,1)
 txt('NOW PLAYING',0,-21,2.6,acid)
 rect(-12,-17,24,24,ink,1)
 if(c===ctx){const a=liquid.width/liquid.height;c.save();c.beginPath();c.rect(-12,-17,24,24);c.clip();const W=24*Math.max(1,a),H=W/a;c.drawImage(liquid,-W/2,-5-H/2,W,H);c.restore()}else for(let i=0;i<7;i++){c.beginPath();c.ellipse(0,-5,2+i*1.42,1+i,clock*.7+i*.11,0,2*PI);draw(null,i%3?purple:acid,.55)}
 rect(-12,10,24,.8,paper);rect(-12,10,20,.8,acid)
 disc(0,18,5,acid);rect(-1.7,16,1.2,4,ink);rect(.5,16,1.2,4,ink)
 
 for(let i=0;i<3;i++)rect(11,6+i*5,9,5,skin,2,ink,.7)
 c.restore()
 c.restore()
}
let previousPaint='',time=0,renderFluid,renderLimit=1200,samples=0,frameTime=0
let liquid=document.createElement('canvas')
liquid.id='liquid'
canvas.before(liquid)
function fluidEngine(){
 const g=liquid.getContext('webgl',{alpha:false,antialias:false,depth:false})
 if(!g)return softFluid()
 const program=g.createProgram()
 function compile(type,src){
  const shader=g.createShader(type);g.shaderSource(shader,src);g.compileShader(shader)
  if(!g.getShaderParameter(shader,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(shader))
  g.attachShader(program,shader)
 }
 compile(g.VERTEX_SHADER,'attribute vec2 vertex;void main(){gl_Position=vec4(vertex,0.,1.);}')
 compile(g.FRAGMENT_SHADER,`
 precision highp float;
 uniform vec2 size;
 uniform float t,scene;
 void main(){
 vec2 uv=gl_FragCoord.xy/size;
 vec2 q=(uv-.5)*size/min(size.x,size.y);
 float a=scene*1.72+.5*sin(t);
 q=mat2(cos(a),sin(a),-sin(a),cos(a))*q;
 vec2 p=q*2.65+vec2(cos(t),sin(t))*.47;
 p+=.65*sin(p.yx*1.25+vec2(t,-t)+scene);
 p+=.29*cos(p.yx*2.45+vec2(-t,t));
 p+=.064*sin(p.yx*6.+t*2.);
 float v=p.x+.54*sin(2.*p.y-t)+.27*cos(p.x*2.7+t);
 float f=.5+.5*sin(v*2.+t+scene);
 vec3 violet=vec3(.105,.006,.35), pink=vec3(1.,.005,.54), lime=vec3(.74,1.,.025);
 vec3 base=mix(violet,vec3(.39,.055,1.),smoothstep(.04,.46,f));
 base=mix(base,pink,smoothstep(.39,.79,f));
 float mask=sin(p.y*1.54+t+scene)*.5+.5;
 base=mix(base,lime,smoothstep(.48,.83,mask)*smoothstep(.15,.62,f));
 float rim=abs(sin(v*2.+t+scene+.64));
 base*=.53+.63*smoothstep(.04,.7,rim);
 base+=vec3(.78,.69,.94)*(.56*exp(-rim*35.)+.23*exp(-rim*6.));
 base+=.22*pow(max(0.,cos(p.y*4.+v+t)),13.);
 base+=.22*exp(-abs(f-.81)*95.);
 float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))+sin(t)*.012));
 gl_FragColor=vec4(base+(grain-.5)*.065,1.);
 }`)
 g.linkProgram(program);g.useProgram(program)
 const buffer=g.createBuffer();g.bindBuffer(g.ARRAY_BUFFER,buffer)
 g.bufferData(g.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),g.STATIC_DRAW)
 const loc=g.getAttribLocation(program,'vertex');g.enableVertexAttribArray(loc);g.vertexAttribPointer(loc,2,g.FLOAT,false,0,0)
 const [size,t,s]=['size','t','scene'].map(k=>g.getUniformLocation(program,k))
 return (w,h,a)=>{
 const scale=Math.min(1.5,renderLimit/Math.max(w,h))
 w=Math.round(w*scale);h=Math.round(h*scale)
 if(liquid.width!==w||liquid.height!==h){liquid.width=w;liquid.height=h;g.viewport(0,0,w,h);g.uniform2f(size,w,h)}
 g.uniform1f(t,a);g.uniform1f(s,slide);g.drawArrays(g.TRIANGLES,0,3)
 }
}
function softFluid(){
 const c=liquid.getContext('2d')
 liquid.width=320;liquid.height=210
 const buf=c.createImageData(320,210),{sin,cos}=Math
 return(w,h,t)=>{
 for(let y=0,j=0;y<210;y++)for(let x=0;x<320;x++){
 let u=x/47+slide,v=y/42+t
 u+=sin(v+.65*cos(u+t));v+=.64*cos(u-t)
 const z=u+sin(v*1.4+t)*.64+.15*sin(4*u+v),f=.5+.5*sin(z*2+t),m=Math.max(0,Math.min(1,2*sin(v)-.42)),r=95/(1+50*Math.abs(sin(z*2+t+.68)))
 buf.data[j++]=40+200*f+r;buf.data[j++]=12+250*m*f+r;buf.data[j++]=(210-90*f)*(1-m*f)+r;buf.data[j++]=255
 }
 c.putImageData(buf,0,0)
 }
}
function tick(now){
 const dt=Math.min(250,Math.max(0,now-lastFrame))
 if(playing&&!document.hidden&&dt>0){
  frameTime+=dt
  if(++samples===12){
   if(frameTime>300)renderLimit=Math.max(480,Math.round(renderLimit*.72))
   frameTime=0;samples=0
  }
 }
 lastFrame=now
 if(playing&&!document.hidden){time+=dt;elapsed=Math.min(lengths[slide],elapsed+dt)}
 const w=stage.clientWidth,h=stage.clientHeight,stamp=[time,w,h,slide,elapsed].join('/')
 if(stamp===previousPaint){frameId=requestAnimationFrame(tick);return}
 previousPaint=stamp
 const angle=time%18000/18000*tau
 if(!renderFluid){
  try{renderFluid=fluidEngine()}catch{
   const fresh=liquid.cloneNode(false);liquid.replaceWith(fresh);liquid=fresh;renderFluid=softFluid()
  }
 }
 renderFluid(w,h,angle)
 const walk=slide===1,city=walk&&elapsed<3900
 canvas.hidden=!city
 if(city){
 const d=Math.min(1.5,devicePixelRatio)
 if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)}
 ctx.setTransform(d,0,0,d,0,0)
 cityWalk(ctx,w,h,Math.min(elapsed/3800,1))
 canvas.style.opacity=Math.min(1,(3900-elapsed)/300)
 }
 const p=elapsed/lengths[slide],u=Math.min(1,Math.max(0,(elapsed-(walk?3660:0))/820)),enter=(1-u)**3
 shot.style.opacity=Math.min(1,u*3)
 shot.style.transform='scale('+(1-enter*.55)+') rotate('+(-8*enter)+'deg)'
 if(typeof scenes[slide-1]?.[3]==='string')animateCard(scenes[slide-1][3])
 const sleeve=shot.querySelector('img:not(.cover)')
 if(sleeve)sleeve.style.transform='perspective(850px) rotateY('+(enter*130+9*Math.sin(angle*2))+'deg) rotate('+(Math.cos(angle*3)*5)+'deg)'
 const number=shot.querySelector('#minutes')
 if(number)number.textContent=minutesTotal<1?'Under 1':Math.round(minutesTotal*(1-Math.max(0,1-(elapsed-3660)/1450)**4)).toLocaleString('en-US')
 shot.querySelectorAll('.ribbon').forEach((node,j)=>{
 const f=Math.min(1,Math.max(0,(elapsed-120*j)/560))
 node.style.opacity=f
 node.style.transform='translate('+((1-f)**3*(j%2?-65:65)+Math.sin(angle*2+j)*1.35)+'%,0) rotate('+((j%2?1:-1)*1.8+.65*Math.sin(angle*3+j))+'deg)'
 })
 Array.from(el('segments').children).forEach((b,j)=>b.firstChild.style.transform='scaleX('+(j<slide?1:j===slide?p:0)+')')
 frameId=requestAnimationFrame(tick)
}
function focusPeriod(bar){
 let chart=bar.closest('.chart'),note=chart.nextElementSibling
 if(!note.dataset.original)note.dataset.original=note.innerHTML
 note.innerHTML='<b>'+bar.textContent+'</b>   '+bar.dataset.tip
 if(!page){
 let top=periods[+bar.dataset.index]
 if(top)note.innerHTML+='   Top show by time: '+esc(top.s)+' ('+duration(top.v)+')'
 }
}
view.addEventListener('pointerover',e=>{if(e.target.matches('.bar'))focusPeriod(e.target)})
view.addEventListener('focusin',e=>{if(e.target.matches('.bar'))focusPeriod(e.target)})
for(let ev of ['pointerout','focusout'])view.addEventListener(ev,e=>{
 if(e.target.matches('.bar')){
 let note=e.target.closest('.chart').nextElementSibling
 if(note.dataset.original)note.innerHTML=note.dataset.original
 }
})

const home=el('welcome')
function paintWelcome(){
 if(!document.body.classList.contains('landing'))return
 const c=el('skyline'),w=c.clientWidth,h=c.clientHeight,d=Math.min(2,devicePixelRatio)
 c.width=Math.round(w*d);c.height=Math.round(h*d)
 const brush=c.getContext('2d')
 brush.scale(d,d)
 cityWalk(brush,w,h,w>h*1.25?.415:.255)
}
function startDemo(video){
 document.body.classList.remove('landing')
 if(!sampleMode)sample()
 if(video)showSlide()
 else finish()
}
function goHome(){
 document.body.classList.add('landing')
 scrollTo(0,0);paintWelcome()
}
window.addEventListener('resize',paintWelcome)
setupCatalog()
document.fonts.ready.then(paintWelcome)
sample()
paintWelcome()
