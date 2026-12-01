import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
const API=process.env.API_URL;if(!API)throw Error('Set API_URL');
async function call(path,token,data){const r=await fetch(API+path,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:data?JSON.stringify(data):undefined});return {status:r.status,...await r.json()};}
const guests=await Promise.all([0,1,2].map(()=>call('/session','',{})));guests.forEach(g=>assert.equal(g.status,200));const [a,b,c]=guests.map(g=>g.token);
let created=await call('/rooms',a,{name:'API Host'});assert.equal(created.status,201);const code=created.view.code,path='/rooms/'+code;
assert.equal(created.view.players.length,2);assert.equal(created.view.reserveCount,66);assert.equal(created.view.status,'waiting');assert.equal(created.view.players[0].hand.length,5);assert.equal(created.view.players[1].hand.length,0);
assert.equal((await call(path,'')).status,401);assert.equal((await call(path,c)).status,403);assert.equal((await call(path+'/live',c,{})).status,403);
assert.equal((await call(path+'/action',a,{action:'discard',cardId:created.view.players[0].hand[0].id,slotIndex:0,revision:created.view.revision,actionId:randomUUID()})).status,409);
const joined=await call(path+'/join',b,{name:'API Friend'});assert.equal(joined.status,200);assert.equal(joined.view.seat,1);assert.equal(joined.view.players[0].hand.length,0);assert.equal(joined.view.players[1].hand.length,5);assert.equal((await call(path+'/join',c,{name:'Outsider'})).status,409);
let host=(await call(path,a)).view,guest=(await call(path,b)).view;
function privacy(view){assert.equal(view.players[1-view.seat].hand.length,0);for(const [index,p] of view.players.entries()){assert(p.pile.length<=1);if(index!==view.seat)p.discards.forEach(d=>assert(d.length<=1));}assert(!('reserve' in view));assert(!('game' in view));}
privacy(host);privacy(guest);assert.equal(new Set([...host.players[0].hand,...guest.players[1].hand].map(c=>c.id)).size,10);
const action=(view,payload)=>({...payload,revision:view.revision,actionId:randomUUID()});
assert.equal((await call(path+'/action',b,action(guest,{action:'discard',cardId:guest.players[1].hand[0].id,slotIndex:0}))).status,403);
assert.equal((await call(path+'/action',a,action(host,{action:'play',cardId:guest.players[1].hand[0].id,slotIndex:0,source:{type:'hand'}}))).status,400);
const invalid=host.players[0].hand.find(c=>!['A','K','JOKER'].includes(c.rank));if(invalid)assert.equal((await call(path+'/action',a,action(host,{action:'play',cardId:invalid.id,slotIndex:0,source:{type:'hand'}}))).status,400);
const payload=action(host,{action:'discard',cardId:host.players[0].hand[0].id,slotIndex:0});const duplicate=await Promise.all([call(path+'/action',a,payload),call(path+'/action',a,payload)]);duplicate.forEach(r=>assert.equal(r.status,200));assert.equal(duplicate.filter(r=>r.replayed).length,1);
host=(await call(path,a)).view;assert.equal(host.turn,1);assert.equal(host.players[0].hand.length,4);assert.equal(host.players[0].discardCounts[0],1);privacy(host);
assert.equal((await call(path+'/action',b,{action:'discard',cardId:guest.players[1].hand[0].id,slotIndex:0,revision:guest.revision,actionId:randomUUID()})).status,409);
guest=(await call(path,b)).view;const second=await call(path+'/action',b,action(guest,{action:'discard',cardId:guest.players[1].hand[0].id,slotIndex:1}));assert.equal(second.status,200);assert.equal(second.view.turn,0);host=(await call(path,a)).view;assert.equal(host.players[0].hand.length,5);assert.equal(host.lastDraw,1);privacy(host);
assert.equal((await call(path+'/join',a,{name:'Host again'})).view.seat,0);assert.equal((await call(path+'/live',a,{})).status,200);
const firstVote=await call(path+'/action',a,action(host,{action:'rematch'}));assert.equal(firstVote.view.round,1);assert.equal(firstVote.view.rematch[0],true);guest=(await call(path,b)).view;
const reset=await call(path+'/action',b,action(guest,{action:'rematch'}));assert.equal(reset.status,200);assert.equal(reset.view.round,2);assert.equal(reset.view.turn,1);assert.equal(reset.view.reserveCount,66);assert(reset.view.tablePiles.every(p=>p.length===0));assert.equal(reset.view.players[1].hand.length,5);privacy(reset.view);
const badOrigin=await fetch(API+'/health',{headers:{Origin:'https://example.com'}});assert.equal(badOrigin.status,403);
console.log('PASS: two seats, waiting/join, private hands/covered piles, membership, rule/turn guards, idempotent concurrent discard, stale revision, hand refill, seat recovery, private live query, mutual redeal and CORS. Room:',code);
