import http from 'node:http';
export const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));};
export function html(res,value){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"});res.end(value)}
export async function body(req){
 let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>12000)throw Error('Request too large');}
 return raw?JSON.parse(raw):{};
}
export function safePost(req,port){return !req.headers.origin||req.headers.origin===`http://127.0.0.1:${port}`||req.headers.origin===`http://localhost:${port}`;}
export function listen(handler,port){const server=http.createServer((req,res)=>Promise.resolve(handler(req,res)).catch(err=>{if(!res.headersSent)json(res,400,{error:err.message});else res.end()}));return new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',()=>resolve(server));});}
