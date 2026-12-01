import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDeck,deal,shuffle,sortHand,discardCard,placeOnTable} from '../game.js';

test('two standard decks contain exactly two of each card, no jokers',()=>{
 const deck=createDeck();assert.equal(deck.length,104);assert.equal(new Set(deck.map(c=>c.id)).size,104);
 const faces=new Map();for(const c of deck){const face=c.suit+c.rank;faces.set(face,(faces.get(face)||0)+1);}
 assert.equal(faces.size,52);assert([...faces.values()].every(count=>count===2));
});
for(const count of [3,4])test(`${count} players: 16 pile cards, five hand cards, no omissions or duplication`,()=>{
 for(let round=0;round<30;round++){
 const table=deal(Array.from({length:count},(_,i)=>`Player ${i+1}`));
 assert.equal(table.reserve.length,104-count*21);
 for(const player of table.players){assert.equal(player.pile.length,16);assert.equal(player.hand.length,5);assert(player.pile.at(-1));}
 const cards=[...table.reserve,...table.players.flatMap(p=>[...p.pile,...p.hand])];
 assert.equal(cards.length,104);assert.equal(new Set(cards.map(c=>c.id)).size,104);
 }
});
test('shuffle and hand sorting preserve original arrays and card identities',()=>{
 const deck=createDeck(),original=deck.map(c=>c.id);const shuffled=shuffle(deck,()=>0);
 assert.deepEqual(deck.map(c=>c.id),original);assert.notDeepEqual(shuffled.map(c=>c.id),original);
 const hand=[deck[30],deck[4],deck[0],deck[14],deck[40]],snapshot=[...hand];
 assert.equal(sortHand(hand).length,5);assert.deepEqual(hand,snapshot);assert.deepEqual(new Set(sortHand(hand).map(c=>c.id)),new Set(hand.map(c=>c.id)));
 assert.throws(()=>deal(['One','Two']));assert.throws(()=>deal(Array(5).fill('Player')));
});

test('four independent discard piles stack cards without losing or duplicating any',()=>{
 const table=deal(['One','Two','Three']);
 assert(table.players.every(p=>p.discards.length===4&&p.discards.every(d=>d.length===0)));
 const player=table.players[0],original=[...player.hand],sideTop=player.pile.at(-1).id;
 for(const [i,card] of original.entries()){
  const destination=i%4;
  assert.equal(discardCard(table,0,card.id,destination).id,card.id);
  assert.equal(player.discards[destination].at(-1).id,card.id);
  assert.equal(player.hand.length,4-i);
  for (let next=1;next<3;next++) discardCard(table,next,table.players[next].hand[0].id,0);
 }
 assert.equal(player.discards[0].length,2);assert.equal(player.discards[0][0].id,original[0].id);
 assert.equal(player.pile.length,16);assert.equal(player.pile.at(-1).id,sideTop);
 assert.equal(table.reserve.length,41);assert.equal(table.players[1].hand.length,0);
 const cards=[...table.reserve,...table.players.flatMap(p=>[...p.pile,...p.hand,...p.discards.flat()])];
 assert.equal(cards.length,104);assert.equal(new Set(cards.map(c=>c.id)).size,104);
 assert.throws(()=>discardCard(table,0,original[0].id,0));
});
test('invalid piles, another player’s card and repeated discards leave state unchanged',()=>{
 const table=deal(['One','Two','Three','Four']),id=table.players[0].hand[0].id;
 const snapshot=JSON.stringify(table);
 for(const pile of [-1,4,1.5])assert.throws(()=>discardCard(table,0,id,pile));
 assert.throws(()=>discardCard(table,1,id,0));assert.throws(()=>discardCard(table,9,id,0));
 assert.equal(JSON.stringify(table),snapshot);
 discardCard(table,0,id,3);const after=JSON.stringify(table);
 assert.throws(()=>discardCard(table,0,id,3));assert.equal(JSON.stringify(table),after);
});

for (const count of [3,4]) test(`${count}-player discard ends the turn and wraps to the first seat`,()=>{
 const table=deal(Array.from({length:count},(_,i)=>`Player ${i+1}`));
 assert.equal(table.turn,0);assert.equal(table.turnNumber,1);
 for(let i=0;i<count;i++){
  const player=table.players[i];discardCard(table,i,player.hand[0].id,0);
  assert.equal(table.turn,(i+1)%count);assert.equal(table.turnNumber,i+2);
 }
});
test('table placements stack in four slots and keep the same turn',()=>{
 const table=deal(['A','B','C']);const cards=[...table.players[0].hand];
 for(let i=0;i<4;i++)placeOnTable(table,0,cards[i].id,i);
 assert.equal(table.turn,0);assert.equal(table.turnNumber,1);assert.equal(table.players[0].hand.length,1);
 for(let i=0;i<4;i++)assert.equal(table.tablePiles[i].at(-1).id,cards[i].id);
 discardCard(table,0,cards[4].id,0);assert.equal(table.turn,1);
 const second=table.players[1].hand[0];placeOnTable(table,1,second.id,0);
 assert.equal(table.tablePiles[0].length,2);assert.equal(table.tablePiles[0].at(-1).id,second.id);
 const all=[...table.reserve,...table.tablePiles.flat(),...table.players.flatMap(p=>[...p.pile,...p.hand,...p.discards.flat()])];
 assert.equal(all.length,104);assert.equal(new Set(all.map(c=>c.id)).size,104);
});
test('wrong player, invalid slots and repeated actions cannot mutate the table',()=>{
 const table=deal(['A','B','C']);const before=JSON.stringify(table);
 const id=table.players[0].hand[0].id,other=table.players[1].hand[0].id;
 assert.throws(()=>placeOnTable(table,1,other,0));assert.throws(()=>discardCard(table,1,other,0));
 for(const slot of [-1,4,1.5])assert.throws(()=>placeOnTable(table,0,id,slot));
 assert.equal(JSON.stringify(table),before);
 placeOnTable(table,0,id,0);const after=JSON.stringify(table);
 assert.throws(()=>placeOnTable(table,0,id,0));assert.throws(()=>discardCard(table,0,id,0));
 assert.equal(JSON.stringify(table),after);
 discardCard(table,0,table.players[0].hand[0].id,0);const next=JSON.stringify(table);
 assert.throws(()=>discardCard(table,0,table.players[0].hand[0].id,0));
 assert.throws(()=>placeOnTable(table,0,table.players[0].hand[0].id,0));
 assert.equal(JSON.stringify(table),next);
});
