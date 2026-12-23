import http from 'http';import fs from 'fs';
const out='public/ui/';fs.mkdirSync(out,{recursive:true});
http.createServer((q,s)=>{s.setHeader('Access-Control-Allow-Origin','*');s.setHeader('Access-Control-Allow-Headers','*');if(q.method!=='POST')return s.end('ok');const n=decodeURIComponent(q.url.slice(1)).replace(/[^\w.-]/g,'');const b=[];q.on('data',d=>b.push(d));q.on('end',()=>{fs.writeFileSync(out+n,Buffer.concat(b));s.end('saved '+n)})}).listen(5199,'127.0.0.1');
