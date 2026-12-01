import test from 'node:test';
import assert from 'node:assert/strict';
import {deal} from '../game.js';
import {requestSeat,decideSeat,admissionFor} from '../server/admission.js';
import {viewFor} from '../server/views.js';
const room=()=>({host_id:'host',seats:['host',null],join_requests:[],game:deal(['Host','Open']),status:'waiting',expires_at:new Date(),rematch:[false,false]});
test('requests never grant seats or expose cards; only creator sees pending request names',()=>{
 const r=room();assert(requestSeat(r,'guest','Guest'));assert.equal(requestSeat(r,'guest','Other'),false);assert.deepEqual(r.seats,['host',null]);assert.equal(admissionFor(r,'guest').status,'pending');assert(!JSON.stringify(admissionFor(r,'guest')).includes('hand'));assert.equal(viewFor(r,0).joinRequests.length,1);assert.deepEqual(viewFor(r,1).joinRequests,[]);assert(!JSON.stringify(viewFor(r,0)).includes('userId'));
 assert.throws(()=>decideSeat(r,'guest',r.join_requests[0].id,'approve'),{status:403});
});
test('approval fills one seat once, closes full table and denies other pending admissions',()=>{
 const r=room();requestSeat(r,'a','A');requestSeat(r,'b','B');const id=r.join_requests[0].id;assert(decideSeat(r,'host',id,'approve'));assert.equal(r.status,'playing');assert.deepEqual(r.seats,['host','a']);assert.equal(decideSeat(r,'host',id,'approve'),false);assert.equal(admissionFor(r,'b').status,'full');assert.throws(()=>requestSeat(r,'c','C'),{status:409});
});
test('denial persists and cannot be converted to approval by replay',()=>{
 const r=room();requestSeat(r,'a','A');const id=r.join_requests[0].id;assert(decideSeat(r,'host',id,'deny'));assert.equal(decideSeat(r,'host',id,'approve'),false);assert.equal(requestSeat(r,'a','A'),false);assert.equal(admissionFor(r,'a').status,'denied');assert.equal(r.seats[1],null);
});
