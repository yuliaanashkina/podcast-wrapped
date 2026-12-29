// Compare public catalog entries on the listener's device
window.catalogServer=location.protocol.startsWith('http')
if(window.catalogServer)document.getElementById('sharedNotice').textContent='through this site, which may cache public results for six hours'
const liveGenres=new Map()
const coverStore='wrapped.covers.2'
let artRun,manualCovers=new Set()
const cleanTitle=v=>canonical(v).replace(/[^\p{L}\p{N}]+/gu,' ').trim()
const imageAllowed=url=>typeof url==='string'&&/^https:\/\/(?:[a-z0-9-]+\.spotifycdn\.com|i\.scdn\.co|[a-z0-9-]+\.mzstatic\.com)\/[a-z0-9._~%/-]+$/i.test(url)
function savedArt(){
 try{return JSON.parse(localStorage.getItem(coverStore))||{}}catch{return {}}
}
function cacheArt(key,url,genre){
 try{
  const items=Object.entries(savedArt()).filter(([k,v])=>k!==key&&v.until>Date.now()).slice(-399)
  items.push([key,{url,genre,until:Date.now()+30*86400000}])
  localStorage.setItem(coverStore,JSON.stringify(Object.fromEntries(items)))
 }catch{}
}
function stopLookup(clear=false){
 artRun?.abort();manualCovers.clear();liveArt.clear();liveGenres.clear()
 if(clear)try{localStorage.removeItem(coverStore)}catch{}
}
async function artJSON(url,signal){
 const res=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(10000)]),credentials:'omit',referrerPolicy:'no-referrer'})
 if(!res.ok)throw Error('Catalog unavailable')
 return res.json()
}
async function spotifyCover(id,signal){
 if(!/^[a-z0-9]{22}$/i.test(id))return
 return (await artJSON('https://open.spotify.com/oembed?url=https://open.spotify.com/show/'+id,signal)).thumbnail_url
}
async function verifiedCandidate(show,items,getTitles){
 const name=cleanTitle(show.name)
 const matches=[]
 for(const item of items.filter(x=>imageAllowed(x.url)&&cleanTitle(x.name)).sort((a,b)=>Number(cleanTitle(b.name)===name)-Number(cleanTitle(a.name)===name)).slice(0,4)){
  const other=cleanTitle(item.name)
  if(other!==name&&!other.startsWith(name+' ')&&!name.startsWith(other+' '))continue
  const titles=await getTitles(item)
  const hits=new Set(titles.map(cleanTitle).filter(t=>t.length>=4&&show.titles.has(t)&&! /^(trailer|intro|episode \d+|bonus|preview|teaser)$/.test(t)))
  if(hits.size)matches.push({url:item.url,score:hits.size*2+Number(name===other)})
 }
 matches.sort((a,b)=>b.score-a.score)
 if(matches.length&&matches[0].score!==matches[1]?.score)return matches[0].url
}
async function loadLibraryArt(library,force=false){
 if(!force)stopLookup()
 if(!force||!artRun||artRun.signal.aborted)artRun=new AbortController()
 const run=artRun.signal
 if(force){
  const {name,uri}=library[0]
  try{
   const url=await spotifyCover(uri.slice(13),run)
   if(run.aborted||!imageAllowed(url))return false
   manualCovers.add(name);liveArt.set(name,url);return true
  }catch{return false}
 }
 if(!document.getElementById('autoArt').checked)return
 const ids=new Map()
 for(const x of library){
  if(!/^spotify:show:[a-zA-Z0-9]{22}$/.test(x?.uri))continue
  const key=canonical(x.name),id=x.uri.slice(13)
  ids.set(key,ids.has(key)&&ids.get(key)!==id?null:id)
 }
 const index=new Map()
 for(const r of rows){
  if(!index.has(r.s))index.set(r.s,{name:r.s,titles:new Set(),minutes:0,id:ids.get(canonical(r.s))})
  const show=index.get(r.s);show.titles.add(cleanTitle(r.e));show.minutes+=r.v
 }
 const queue=[...index.values()].sort((a,b)=>b.minutes-a.minutes)
 const cache=savedArt()
 let nextApple=0
 async function apple(path){
  const when=Math.max(Date.now(),nextApple)
  nextApple=when+3100
  if(when>Date.now())await new Promise(resolve=>setTimeout(resolve,when-Date.now()))
  run.throwIfAborted()
  return (await artJSON('https://itunes.apple.com/'+path,run)).results
 }
 async function find(show){
  const {name,id}=show
  const key=id?'show:'+id:'name:'+artKey(name)+':'+artKey([...name].reverse().join(''))
  function apply(url,save=true){
   if(run.aborted||manualCovers.has(name)||!imageAllowed(url))return false
   liveArt.set(name,url)
   if(save)cacheArt(key,url)
   document.querySelectorAll('[data-art="'+artKey(name)+'"]').forEach(tile=>tile.outerHTML=coverArt(name))
   return true
  }
  const cached=cache[key]?.until>Date.now()?cache[key]:null
  const preloaded=artwork[artKey(name)]||covers[names.indexOf(name)]
  if(cached?.genre&&typeof cached.genre==='string')liveGenres.set(name,cached.genre)
  let hasCover=apply(cached?.url,false)
  if(!hasCover&&id)try{hasCover=apply(await spotifyCover(id,run))}catch{}
  hasCover=hasCover||!!preloaded
  if(run.aborted||!cleanTitle(name)||(hasCover&&(liveGenres.has(name)||knownGenres[artKey(name)])))return
  async function matchApple(items,getTitles){
   const exact=items.filter(x=>cleanTitle(x.name)===cleanTitle(name))
   let match=exact.length===1?exact[0]:null
   if(!hasCover||!match){
    const url=await verifiedCandidate(show,items,getTitles)
    if(run.aborted)return
    if(url){
     match=items.find(x=>x.url===url)
     if(!hasCover)apply(url)
    }
   }
   if(!run.aborted&&typeof match?.genre==='string'&&match.genre.trim()&&match.genre!=='Podcasts'){
    liveGenres.set(name,match.genre.trim())
    cacheArt(key,liveArt.get(name),match.genre.trim())
    refreshGenreOptions()
   }
  }
  const term=encodeURIComponent(name.trim().slice(0,180))
  if(!hasCover&&window.catalogServer){
   try{
    const items=await artJSON('/api/covers?term='+term,run)
    hasCover=apply(await verifiedCandidate(show,items,x=>x.titles))
   }catch{}
  }
  if(window.catalogServer){
   try{
    const items=await artJSON('/api/covers?provider=apple&term='+term,run)
    await matchApple(items,x=>artJSON('/api/covers?id='+x.id,run))
    return
   }catch{}
  }
  const found=await apple('search?term='+term+'&media=podcast&limit=5')
  const items=found.filter(x=>Number.isSafeInteger(x.collectionId)).map(x=>({id:x.collectionId,name:x.collectionName,genre:x.primaryGenreName,url:x.artworkUrl600||x.artworkUrl100}))
  await matchApple(items,async x=>{
   const episodes=await apple('lookup?id='+x.id+'&entity=podcastEpisode&limit=200')
   return episodes.filter(y=>y.kind==='podcast-episode'&&y.collectionId===x.id).map(y=>y.trackName)
  })
 }
 async function worker(){
  while(queue.length&&!run.aborted){
   try{await find(queue.shift())}catch{}
  }
 }
 await Promise.all([worker(),worker(),worker()])
}
