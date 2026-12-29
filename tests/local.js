import http from 'node:http'
import {readFile} from 'node:fs/promises'
import handler from '../api/covers.js'
const config=JSON.parse(await readFile('vercel.json'))
const types={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',ttf:'font/ttf',webp:'image/webp',txt:'text/plain'}
http.createServer(async(req,res)=>{
 for(const {key,value} of config.headers[0].headers)res.setHeader(key,value)
 const path=new URL(req.url,'http://localhost').pathname
 if(path==='/api/covers')return handler(req,res)
 const file=path==='/'?'index.html':path.slice(1)
 if(/^[\w-]+\.\w+$/.test(file)){
  try{
   const data=await readFile('public/'+file)
   res.setHeader('Content-Type',types[file.split('.').pop()]||'application/octet-stream')
   return res.end(data)
  }catch{}
 }
 res.writeHead(404).end()
}).listen(Number(process.env.PORT)||3091,'127.0.0.1')
