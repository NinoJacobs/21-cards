import {test} from 'node:test';import assert from 'node:assert/strict';
import {deal} from '../game.js';import {viewFor} from '../server/views.js';
test('private views contain only own hand, visible pile tops and public middle cards',()=>{
 const game=deal(['One','Two']);game.players[0].discards[0]=game.players[0].hand.splice(0,3);
 const room={game,code:'ABC234',status:'playing',revision:3,round:1,expires_at:new Date(Date.now()+86400000),rematch:[false,false],message:''};
 for(let seat=0;seat<2;seat++){
  const view=viewFor(room,seat),json=JSON.stringify(view);
  assert.equal(view.players[seat].hand.length,game.players[seat].hand.length);assert.equal(view.players[1-seat].hand.length,0);
  for(const c of game.players[1-seat].hand)assert(!json.includes(c.id));
  for(const p of game.players)for(const c of p.pile.slice(0,-1))assert(!json.includes(c.id));
  for(const c of game.reserve)assert(!json.includes(c.id));
  for(const c of game.players[0].discards[0].slice(0,-1))assert(!json.includes(c.id));
  assert.equal(view.players[0].discardCounts[0],3);assert.equal(view.players[0].discards[0].length,1);
  assert(!('host_id' in view));assert(!('guest_id' in view));assert(!('reserve' in view));
 }
});
