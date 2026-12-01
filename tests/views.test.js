import {test} from 'node:test';import assert from 'node:assert/strict';
import {deal} from '../game.js';import {viewFor} from '../server/views.js';
test('private views allow own discard inspection but hide opponent covered cards',()=>{
 const game=deal(['One','Two']);game.players[0].discards[0]=game.players[0].hand.splice(0,3);
 const room={game,code:'ABC234',status:'playing',revision:3,round:1,expires_at:new Date(Date.now()+86400000),rematch:[false,false],message:''};
 for(let seat=0;seat<2;seat++){
  const view=viewFor(room,seat),json=JSON.stringify(view);
  assert.equal(view.players[seat].hand.length,game.players[seat].hand.length);assert.equal(view.players[1-seat].hand.length,0);
  for(const c of game.players[1-seat].hand)assert(!json.includes(c.id));
  for(const p of game.players)for(const c of p.pile.slice(0,-1))assert(!json.includes(c.id));
  for(const c of game.reserve)assert(!json.includes(c.id));
  for(const c of game.players[0].discards[0].slice(0,-1))assert.equal(json.includes(c.id),seat===0);
  assert.equal(view.players[0].discardCounts[0],3);assert.equal(view.players[0].discards[0].length,seat===0?3:1);
  assert(!('host_id' in view));assert(!('guest_id' in view));assert(!('reserve' in view));
 }
});

test('knowing a covered discard ID does not make it playable',async()=>{
 const {placeOnTable}=await import('../game.js');const game=deal(['One','Two']);
 game.players[0].discards[1]=game.players[0].hand.splice(0,2);
 const buried=game.players[0].discards[1][0],before=JSON.stringify(game);
 assert.throws(()=>placeOnTable(game,0,buried.id,0,{type:'discard',pileIndex:1}),/top card/);
 assert.equal(JSON.stringify(game),before);
});

test('draw movement identities are visible only to their owner, public plays stay public',()=>{
 const game=deal(['A','B','C','D']),drawn=game.players[0].hand[0],played=game.players[0].hand[1];
 game.events=[{id:'draw-event',kind:'draw',actor:0,card:drawn,count:1,at:'2026-12-01T00:00:00Z'},{id:'play-event',kind:'play',actor:0,card:played,source:{type:'hand'},slotIndex:2}];
 const room={game,code:'ABC234',status:'playing',revision:8,round:1,expires_at:new Date(),rematch:[false,false,false,false]};
 for(let seat=0;seat<4;seat++){const view=viewFor(room,seat);assert.equal(view.events[0].card?.id,seat===0?drawn.id:undefined);assert.equal(view.events[0].count,1);assert.equal(view.events[1].card.id,played.id);if(seat!==0)assert(!JSON.stringify(view.events[0]).includes(drawn.id));}
});

test('older discard animations do not expose a covered opponent card on refresh',()=>{
 const game=deal(['A','B']),cards=game.players[0].hand.splice(0,2);game.players[0].discards[1]=cards;
 game.events=cards.map((card,index)=>({id:`discard-${index}`,kind:'discard',actor:0,slotIndex:1,source:{type:'hand'},card}));
 const room={game,code:'ABC234',status:'playing',revision:5,round:1,expires_at:new Date(),rematch:[false,false]};
 const own=viewFor(room,0),other=viewFor(room,1);assert.equal(own.events[0].card.id,cards[0].id);assert.equal(other.events[0].card,undefined);assert.equal(other.events[1].card.id,cards[1].id);assert(!JSON.stringify(other).includes(cards[0].id));
});

test('closed rooms publish only a card-free closure marker to every seated player',()=>{
 const room={code:'ABC234',closed_at:new Date(),revision:12,game:{secret:'hidden'}};
 for(const seat of [0,1,2,3])assert.deepEqual(viewFor(room,seat),{code:'ABC234',seat,revision:12,status:'closed',message:'The host closed this room.'});
});
