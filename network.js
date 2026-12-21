import {createRealtimeClient} from '@neon/realtime/client';
import {API_URL} from './config.js';
const KEY='21-cards-guest-v1';
let token=localStorage.getItem(KEY)||'',client,sub,epoch=0,renewTimer,fallbackTimer,sessionPromise;
export async function request(path,data,authenticate=true,{keepalive=false,timeout=20000}={}){
 const response=await fetch(API_URL+path,{method:data?'POST':'GET',headers:{...(data?{'Content-Type':'application/json'}:{}),...(authenticate&&token?{Authorization:`Bearer ${token}`}:{})},body:data?JSON.stringify(data):undefined,credentials:'omit',keepalive,signal:AbortSignal.timeout(timeout)});
 const result=await response.json();if(!response.ok){const error=new Error(result.error||'Connection failed. Please try again.');error.status=response.status;throw error;}return result;
}
export async function ensureSession(){if(token)return;if(!sessionPromise)sessionPromise=(async()=>{const result=await request('/session',{},false);token=result.token;localStorage.setItem(KEY,token);})().finally(()=>sessionPromise=undefined);return sessionPromise;}
export function hasSession(){return Boolean(token);}
export function resetSession(){token='';localStorage.removeItem(KEY);}
export function stopLive(){epoch++;clearInterval(renewTimer);clearInterval(fallbackTimer);sub?.unsubscribe();client?.close();sub=undefined;client=undefined;}
export async function startLive(code,onView,onStatus,onError){
 stopLive();const generation=epoch;let connecting=false;
 const renew=async()=>{
  if(connecting)return;connecting=true;
  try{const data=await request(`/rooms/${code}/live`,{});if(generation!==epoch)return;
   if(sub){sub.renew(data.query);return;}
   client=createRealtimeClient({url:data.url});sub=client.subscribe(data.query);
   sub.onChange(snapshot=>{if(generation!==epoch)return;
    onStatus(snapshot.status==='live'?'Live':snapshot.status==='error'?'Syncing':'Reconnecting');
    if(snapshot.data?.length){let state=snapshot.data[0].state;if(typeof state==='string')state=JSON.parse(state);onView(state);}
    if(snapshot.status==='stale')renew().catch(()=>{});
   });
  }finally{connecting=false;}
 };
 try{await renew();}catch{if(generation===epoch)onStatus('Syncing');}
 renewTimer=setInterval(()=>renew().catch(()=>{if(generation===epoch)onStatus('Syncing');}),4*60*1000);
 fallbackTimer=setInterval(async()=>{if(generation!==epoch||document.hidden)return;try{const result=await request(`/rooms/${code}`);if(generation!==epoch)return;onView(result.view);if(!sub){onStatus('Syncing');await renew();}}catch(error){if(generation===epoch){onStatus('Offline');onError(error);}}},6000);
}
