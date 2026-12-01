import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
const API=process.env.API_URL;if(!API)throw Error('Set API_URL');
async function call(path,token,data){const r=await fetch(API+path,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:data?JSON.stringify(data):undefined});return {status:r.status,...await r.json()};}
for(const count of [2,3,4]){
 const sessions=await Promise.all(Array.from({length:count+1},()=>call('/session','',{})));sessions.forEach(r=>assert.equal(r.status,200));const tokens=sessions.map(s=>s.token),host=tokens[0];
 const created=await call('/rooms',host,{name:'Host',playerCount:count});assert.equal(created.status,201);const path='/rooms/'+created.view.code;
 assert.equal(created.view.playerCount,count);assert.equal(created.view.joinedCount,1);assert.equal(created.view.reserveCount,108-count*21);
 const mutate=(token,view,data)=>call(path+'/action',token,{...data,revision:view.revision,actionId:randomUUID()});
 assert.equal((await mutate(host,created.view,{action:'discard',cardId:created.view.players[0].hand[0].id,slotIndex:0})).status,409);
 const requests=await Promise.all(tokens.slice(1,count).map((token,i)=>call(path+'/join',token,{name:`Friend ${i+1}`})));requests.forEach(j=>assert.equal(j.admission.status,'pending'));const pendingView=(await call(path,host)).view;await Promise.all(pendingView.joinRequests.map(r=>call(path+'/decide',host,{requestId:r.id,decision:'approve'})));const joined=await Promise.all(tokens.slice(1,count).map(token=>call(path,token)));joined.forEach(j=>assert.equal(j.status,200));
 const members=[{token:host,seat:0},...joined.map((j,i)=>({token:tokens[i+1],seat:j.view.seat}))].sort((a,b)=>a.seat-b.seat);assert.equal(new Set(members.map(m=>m.seat)).size,count);
 const full=(await call(path,host)).view;assert.equal(full.status,'playing');assert.equal(full.joinedCount,count);assert.equal((await call(path+'/join',tokens[count],{name:'Extra'})).status,409);
 const buried=[];
 for(let round=0;round<2;round++)for(const m of members){let v=(await call(path,m.token)).view;assert.equal(v.turn,m.seat);while(v.drawPending){const draw=await mutate(m.token,v,{action:'draw'});assert.equal(draw.status,200);v=draw.view;}assert.equal(v.players[m.seat].hand.length,5);const card=v.players[m.seat].hand[0];if(round===0)buried[m.seat]=card.id;const r=await mutate(m.token,v,{action:'discard',cardId:card.id,slotIndex:0});assert.equal(r.status,200);assert.equal(r.view.turn,(m.seat+1)%count);}
 for(const m of members){const v=(await call(path,m.token)).view;for(let seat=0;seat<count;seat++){assert.equal(v.players[seat].discards[0].length,seat===m.seat?2:1);assert.equal(v.players[seat].discardCounts[0],2);assert.equal(JSON.stringify(v).includes(buried[seat]),seat===m.seat);assert.equal(v.players[seat].hand.length,seat===m.seat?v.players[seat].handCount:0);}assert.equal((await call(path+'/live',m.token,{})).status,200);}
 let v=(await call(path,host)).view;while(v.drawPending)v=(await mutate(host,v,{action:'draw'})).view;assert.equal((await mutate(host,v,{action:'play',cardId:buried[0],slotIndex:0,source:{type:'discard',pileIndex:0}})).status,400);
 for(const [i,m] of members.entries()){v=(await call(path,m.token)).view;const r=await mutate(m.token,v,{action:'rematch'});assert.equal(r.status,200);assert.equal(r.view.round,i===count-1?2:1);if(i===count-1){assert.equal(r.view.turn,1);assert(r.view.players.every(p=>p.discardCounts.every(n=>n===0)));}}
 console.log(`PASS ${count} players: concurrent unique seats, waiting/start, private hands, own discard inspection, covered-card privacy and guards, full turn rotation, refills, live authorization and unanimous redeal.`);
}
