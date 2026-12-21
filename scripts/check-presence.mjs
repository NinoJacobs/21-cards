import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const api=process.env.API_URL;
if(!api)throw Error('Set API_URL');
async function call(path,token,data){
 const r=await fetch(api+path,{method:data?'POST':'GET',headers:{...(data?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},body:data?JSON.stringify(data):undefined});
 return {status:r.status,...await r.json()};
}
const [host,guest,stranger]=await Promise.all(Array.from({length:3},async()=>{const r=await call('/session','',{});assert.equal(r.status,200);return r.token;}));
const created=await call('/rooms',host,{name:'Test Host'});assert.equal(created.status,201);
const path='/rooms/'+created.view.code;
const heartbeat=(token,clientId,sequence,status='online')=>call(path+'/presence',token,{clientId,sequence,status});
const [a,b,c]=Array.from({length:3},()=>randomUUID());
try{
 assert.equal((await heartbeat(stranger,b,1)).status,403);
 assert.deepEqual((await heartbeat(host,a,1)).presence,['online','open']);
 await call(path+'/join',guest,{name:'Test Guest'});
 const waiting=(await call(path,host)).view;
 await call(path+'/decide',host,{requestId:waiting.joinRequests[0].id,decision:'approve'});
 const before=(await call(path,guest)).view;
 assert.equal(before.status,'playing');
 assert.deepEqual((await heartbeat(guest,b,1)).presence,['online','online']);
 assert.deepEqual((await heartbeat(guest,b,2,'left')).presence,['online','left']);
 assert.deepEqual((await heartbeat(guest,b,1)).presence,['online','left'],'A delayed heartbeat cannot revive a departed tab');
 const next=await heartbeat(host,a,2);
 assert.deepEqual(next.presence,['online','left']);
 assert.ok(!JSON.stringify(next).includes('hand'));
 assert.deepEqual((await heartbeat(guest,c,1)).presence,['online','online']);
 const after=(await call(path,guest)).view;
 assert.deepEqual(before.players[1].hand,after.players[1].hand);
 assert.equal(before.revision,after.revision,'Presence does not invalidate a move');
 assert.equal((await call(path+'/close',guest,{})).status,403);
 assert.equal((await call(path+'/close',host,{})).status,200);
 const ended=(await call(path,guest)).view;assert.equal(ended.status,'closed');assert.ok(!('players' in ended));
 assert.equal((await heartbeat(guest,c,2)).status,410);
}finally{await call(path+'/close',host,{});}
console.log('PASS: private presence, visible leave, delayed heartbeat rejection, same-seat return, unchanged revision, and host-only room ending.');
