import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
const API=process.env.API_URL;if(!API)throw Error('Set API_URL');
async function call(path,token,data){const r=await fetch(API+path,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:data?JSON.stringify(data):undefined});return {status:r.status,...await r.json()};}
const [host,guest,pending,outsider]=await Promise.all([0,1,2,3].map(async()=>{const r=await call('/session','',{});assert.equal(r.status,200);return r.token;}));
const codes=[];try{
 for(let i=0;i<5;i++){const r=await call('/rooms',host,{name:'Closure QA',playerCount:3});assert.equal(r.status,201);codes.push(r.view.code);}
 const quota=await call('/rooms',host,{name:'Closure QA'});assert.equal(quota.status,429);assert.match(quota.error,/Close one/);
 const code=codes[0],path='/rooms/'+code;
 await call(path+'/join',guest,{name:'Friend'});let v=(await call(path,host)).view;await call(path+'/decide',host,{requestId:v.joinRequests[0].id,decision:'approve'});await call(path+'/join',pending,{name:'Pending Friend'});
 for(const t of [guest,pending,outsider])assert.equal((await call(path+'/close',t,{})).status,403);
 assert.equal((await call(path+'/close','',{})).status,401);
 const revision=(await call(path,host)).view.revision;
 const duplicate=await Promise.all([0,1].map(()=>call(path+'/close',host,{})));duplicate.forEach(r=>{assert.equal(r.status,200);assert.equal(r.closed,true);});
 for(const t of [host,guest]){const r=await call(path,t);assert.equal(r.status,200);assert.equal(r.view.status,'closed');assert.equal(r.view.revision,revision+1);assert(!('players' in r.view));assert(!('events' in r.view));assert.equal((await call(path+'/live',t,{})).status,410);assert.equal((await call(path+'/action',t,{action:'rematch',revision:r.view.revision,actionId:randomUUID()})).status,410);}
 assert.equal((await call(path+'/join',outsider,{name:'Late guest'})).status,410);assert.equal((await call(path+'/admission',pending)).status,410);assert.equal((await call(path+'/decide',host,{requestId:randomUUID(),decision:'approve'})).status,410);
 const list=await call('/rooms',host);assert(!list.rooms.some(r=>r.code===code));
 const replacement=await call('/rooms',host,{name:'Closure QA'});assert.equal(replacement.status,201);codes.push(replacement.view.code);
 console.log('PASS: host-only idempotent closure, final card-free player snapshots, no join/action/live after close, hidden from browser, and closing frees the five-room quota immediately.');
}finally{for(const code of codes)await call('/rooms/'+code+'/close',host,{});}
