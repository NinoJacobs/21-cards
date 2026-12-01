import {randomUUID} from 'node:crypto';
export class AdmissionError extends Error {
  constructor(status,message){super(message);this.status=status;}
}
export function requestSeat(room,uid,name){
  const previous=room.join_requests.find(r=>r.userId===uid);
  if(previous)return false;
  if(room.status!=='waiting'||!room.seats.includes(null))throw new AdmissionError(409,'All seats are taken. Try another room.');
  if(room.join_requests.length>=40)throw new AdmissionError(429,'This room has received too many requests. Try another room.');
  room.join_requests.push({id:randomUUID(),userId:uid,name,status:'pending',createdAt:new Date().toISOString()});
  return true;
}
export function decideSeat(room,uid,requestId,decision){
  if(uid!==room.host_id)throw new AdmissionError(403,'Only the room creator can approve or deny requests.');
  if(!['approve','deny'].includes(decision))throw new AdmissionError(400,'Choose approve or deny.');
  const entry=room.join_requests.find(r=>r.id===requestId);
  if(!entry)throw new AdmissionError(404,'Join request not found.');
  if(entry.status!=='pending')return false;
  if(decision==='deny'){entry.status='denied';return true;}
  const seat=room.seats.indexOf(null);
  if(room.status!=='waiting'||seat<0)throw new AdmissionError(409,'All seats are taken. Deny the remaining requests.');
  room.seats[seat]=entry.userId;room.guest_id=room.seats[1];room.game.players[seat].name=entry.name;entry.status='approved';
  room.status=room.seats.every(Boolean)?'playing':'waiting';
  room.message=room.status==='playing'?`${entry.name} joined. ${room.game.players[room.game.turn].name} starts.`:`${entry.name} joined. Waiting for ${room.seats.filter(id=>!id).length} more player(s).`;
  if(room.status==='playing')room.join_requests.forEach(r=>{if(r.status==='pending')r.status='full';});
  return true;
}
export function admissionFor(room,uid){
  const entry=room.join_requests.find(r=>r.userId===uid);
  return {code:room.code,hostName:room.game.players[0].name,status:entry?.status||'none',name:entry?.name||''};
}
