import assert from 'node:assert/strict';
const API=process.env.API_URL;if(!API)throw Error('Set API_URL');
async function call(path,token,data){const r=await fetch(API+path,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:data?JSON.stringify(data):undefined});return {status:r.status,...await r.json()};}
const tokens=await Promise.all(Array.from({length:5},async()=>{const r=await call('/session','',{});assert.equal(r.status,200);return r.token;}));const [host,a,b,c,outsider]=tokens;
assert.equal((await call('/rooms','')).status,401);
const created=await call('/rooms',host,{name:'Admission QA',playerCount:2});assert.equal(created.status,201);const code=created.view.code,path='/rooms/'+code;
const list=await call('/rooms',a);assert.equal(list.status,200);const summary=list.rooms.find(r=>r.code===code);assert.equal(summary.joinedCount,1);for(const key of ['game','players','hand','joinRequests','host_id','seats','join_requests'])assert(!(key in summary));
const asks=await Promise.all([a,b,c].map((t,i)=>call(path+'/join',t,{name:'Request '+i})));asks.forEach(r=>{assert.equal(r.admission.status,'pending');assert(!r.view);});
assert.equal((await call(path+'/join',a,{name:'Duplicate'})).admission.status,'pending');
for(const token of [a,b,c,outsider]){assert.equal((await call(path,token)).status,403);assert.equal((await call(path+'/live',token,{})).status,403);}
assert.equal((await call(path+'/admission',outsider)).admission.status,'none');
let v=(await call(path,host)).view;assert.equal(v.joinRequests.length,3);assert.equal(v.joinedCount,1);const denied=v.joinRequests.find(r=>r.name==='Request 0');
assert.equal((await call(path+'/decide',a,{requestId:denied.id,decision:'approve'})).status,403);
assert.equal((await call(path+'/decide',host,{requestId:denied.id,decision:'deny'})).status,200);assert.equal((await call(path+'/admission',a)).admission.status,'denied');assert.equal((await call(path+'/join',a,{name:'Retry'})).admission.status,'denied');
v=(await call(path,host)).view;const decisions=await Promise.all(v.joinRequests.map(r=>call(path+'/decide',host,{requestId:r.id,decision:'approve'})));decisions.forEach(d=>assert.equal(d.status,200));
v=(await call(path,host)).view;assert.equal(v.joinedCount,2);assert.equal(v.status,'playing');assert.equal(v.joinRequests.length,0);
const results=await Promise.all([b,c].map(t=>call(path+'/admission',t)));assert.equal(results.filter(r=>r.view).length,1);assert.equal(results.filter(r=>r.admission?.status==='full').length,1);const index=results.findIndex(r=>r.view),member=[b,c][index],view=results[index].view;assert.equal(view.seat,1);assert.equal(view.players[1].hand.length,5);assert.equal(view.players[0].hand.length,0);assert.deepEqual(view.joinRequests,[]);
assert.equal((await call(path+'/join',member,{name:'Recover'})).view.seat,1);const before=v.revision;await call(path+'/decide',host,{requestId:denied.id,decision:'approve'});assert.equal((await call(path,host)).view.revision,before);
console.log('PASS admission: authenticated safe room browser, pending isolation, creator-only denial/approval, persistent rejection, concurrent last-seat approval, full status, seat recovery and private hands. Room:',code);
