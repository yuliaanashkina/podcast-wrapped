import test from 'node:test'
import assert from 'node:assert/strict'
import handler from '../api/covers.js'
async function call(query,method='GET'){
 const res={headers:{},setHeader(k,v){this.headers[k]=v},end(body){this.body=JSON.parse(body)}}
 await handler({url:'/api/covers?'+query,method,headers:{}},res)
 return res
}
delete process.env.SPOTIFY_CLIENT_ID
delete process.env.SPOTIFY_CLIENT_SECRET
test('No credentials required for standalone fallback',async()=>{
 assert.deepEqual((await call('term=Radiolab')).body,[])
 assert.deepEqual((await call('status=1')).body,{spotifyConfigured:false})
})
test('Only public directory queries accepted',async()=>{
 for(const arg of ['','id=bad','provider=other&term=X','term=a&term=b','term='+('x'.repeat(181))])assert.equal((await call(arg)).statusCode,400)
 assert.equal((await call('term=query','POST')).statusCode,405)
})
test('Spotify app credentials, token reuse and field selection',async t=>{
 process.env.SPOTIFY_CLIENT_ID='testapp'
 process.env.SPOTIFY_CLIENT_SECRET='private-value'
 let tokens=0
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  if(url.includes('/api/token')){
   tokens++
   assert.equal(init.headers.Authorization,'Basic '+Buffer.from('testapp:private-value').toString('base64'))
   return Response.json({access_token:'testbearer',expires_in:3600})
  }
  assert.equal(init.headers.Authorization,'Bearer testbearer')
  if(url.includes('/search?'))return Response.json({shows:{items:[{id:'a'.repeat(22),name:'Example',images:[{url:'https://i.scdn.co/image/abc'}]}]}})
  return Response.json({items:[{name:'An episode',unneeded:'extra'}]})
 })
 const a=await call('term=Example')
 assert.deepEqual(a.body,[{name:'Example',url:'https://i.scdn.co/image/abc',titles:['An episode']}])
 assert.ok(a.headers['Vercel-CDN-Cache-Control'])
 await call('term=Example')
 assert.equal(tokens,1)
})
test('Provider failures expose no secrets',async t=>{
 t.mock.method(globalThis,'fetch',async()=>{throw Error('private-value')})
 const r=await call('term=Example')
 assert.equal(r.statusCode,503)
 assert.deepEqual(r.body,[])
 assert.equal(r.headers['Cache-Control'],'no-store')
})
