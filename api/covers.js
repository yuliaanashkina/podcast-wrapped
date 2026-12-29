// Only public directory metadata leaves this function. No user OAuth or file uploads.
const market=/^[A-Z]{2}$/.test(process.env.SPOTIFY_MARKET||'')?process.env.SPOTIFY_MARKET:'US'
let access,refresh,backoff=0
const requests=new Map()
const clean=s=>String(s??'').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
const configured=()=>Boolean(process.env.SPOTIFY_CLIENT_ID&&process.env.SPOTIFY_CLIENT_SECRET)

async function json(url,init={},spotify=false){
 const res=await fetch(url,{...init,redirect:'error',signal:AbortSignal.timeout(3000)})
 if(!res.ok){
  if(spotify&&res.status===429)backoff=Date.now()+1000*(Number(res.headers.get('retry-after'))||60)
  throw Object.assign(Error('Directory unavailable'),{status:res.status})
 }
 return res.json()
}
async function token(){
 if(access&&Date.now()<access.until)return access.token
 if(!refresh)refresh=(async()=>{
  const auth=Buffer.from(process.env.SPOTIFY_CLIENT_ID+':'+process.env.SPOTIFY_CLIENT_SECRET).toString('base64')
  const body=await json('https://accounts.spotify.com/api/token',{
   method:'POST',headers:{Authorization:'Basic '+auth,'Content-Type':'application/x-www-form-urlencoded'},
   body:'grant_type=client_credentials'
  },true)
  if(!body.access_token)throw Error('No app token')
  access={token:body.access_token,until:Date.now()+1000*(Number(body.expires_in||3600)-60)}
  return access.token
 })().finally(()=>{refresh=null})
 return refresh
}
async function spotify(path,params){
 if(Date.now()<backoff)throw Error('Backoff')
 const bearer=await token()
 try{
  return await json('https://api.spotify.com/v1/'+path+'?'+new URLSearchParams({...params,market}),
   {headers:{Authorization:'Bearer '+bearer}},true)
 }catch(e){
  if(e.status===401)access=null
  throw e
 }
}
async function search(term){
 const data=await spotify('search',{q:term,type:'show',limit:5})
 const name=clean(term)
 const shows=(data.shows?.items||[]).filter(x=>{
  const n=clean(x?.name)
  return n&&x.images?.length&&/^[a-zA-Z0-9]{22}$/.test(x.id)&&(n===name||n.startsWith(name+' ')||name.startsWith(n+' '))
 }).slice(0,3)
 const result=await Promise.allSettled(shows.map(async x=>{
  const episodes=await spotify('shows/'+x.id+'/episodes',{limit:10})
  return {name:x.name,url:x.images[0].url,titles:(episodes.items||[]).map(e=>e?.name).filter(Boolean)}
 }))
 return result.filter(x=>x.status==='fulfilled').map(x=>x.value)
}
async function apple(term,id){
 const root='https://itunes.apple.com/'
 if(id){
  const data=await json(root+'lookup?'+new URLSearchParams({id,entity:'podcastEpisode',limit:200}))
  return data.results.filter(x=>x.kind==='podcast-episode'&&String(x.collectionId)===id).map(x=>x.trackName)
 }
 const data=await json(root+'search?'+new URLSearchParams({term,media:'podcast',limit:5}))
 return data.results.filter(x=>Number.isSafeInteger(x.collectionId)).map(x=>({
  name:x.collectionName,id:x.collectionId,genre:x.primaryGenreName,url:x.artworkUrl600||x.artworkUrl100
 }))
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store')
 const reply=(status,body)=>{res.statusCode=status;res.setHeader('Content-Type','application/json');res.end(JSON.stringify(body))}
 if(req.method!=='GET'){res.setHeader('Allow','GET');return reply(405,[])}
 if(req.headers['sec-fetch-site']==='cross-site')return reply(403,[])
 const q=new URL(req.url,'https://localhost').searchParams
 const term=q.get('term')?.trim(),id=q.get('id'),provider=q.get('provider')||'spotify'
 if(q.size===1&&q.get('status')==='1')return reply(200,{spotifyConfigured:configured()})
 if(!((q.size===1&&/^\d{1,15}$/.test(id))||
     (q.size===(q.has('provider')?2:1)&&['spotify','apple'].includes(provider)&&term&&term.length<=180&&clean(term)&&!id)))return reply(400,[])
 const useSpotify=!id&&provider==='spotify'
 if(useSpotify&&!configured())return reply(200,[])
 // Warm-instance guard. Use Vercel Firewall for distributed rate limits.
 const now=Date.now(),ip=(req.headers['x-vercel-forwarded-for']||req.headers['x-real-ip']||req.socket?.remoteAddress||'local').split(',')[0]
 if(requests.size>4096)requests.clear()
 let bucket=requests.get(ip)
 if(!bucket||now>bucket.until){bucket={count:0,until:now+60000};requests.set(ip,bucket)}
 if(++bucket.count>150){res.setHeader('Retry-After','60');return reply(429,[])}
 try{
  const body=await (useSpotify?search(term):apple(term,id))
  if(body.length){
   res.setHeader('Cache-Control','public, max-age=300')
   res.setHeader('Vercel-CDN-Cache-Control','public, s-maxage=21600')
  }
  return reply(200,body)
 }catch{return reply(503,[])}
}
