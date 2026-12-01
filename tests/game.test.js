import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDeck,deal,shuffle,sortHand} from '../game.js';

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
