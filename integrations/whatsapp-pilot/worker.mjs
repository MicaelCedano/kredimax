const HORIZON = 24 * 60 * 60 * 1000;
const RESPONSE = 'Para consultar cuánto debes y cuándo vence tu próxima cuota, entra a KrediMax. Esta prueba abre una ficha ficticia; no muestra datos de clientes.';
const headers = {'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const reply = (body, status=200) => new Response(body,{status,headers});
const month = now => new Date(now).toISOString().slice(0,7); //UTC; safely below Meta’s allowance.
const normalize = text => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[^a-z0-9]+/g,' ').trim();
export function wantsBalance(text) {
  return /\b(saldo|cuanto (?:debo|adeudo|me falta|tengo que pagar|queda por pagar)|(?:proxima|siguiente) cuota)\b/.test(normalize(text));
}
async function hmac(secret, signature, bytes) {
  if (!secret || !/^sha256=[a-f0-9]{64}$/i.test(signature ?? '')) return false;
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  const sig=Uint8Array.from(signature.slice(7).match(/../g), x=>Number.parseInt(x,16));
  return crypto.subtle.verify('HMAC',key,sig,bytes);
}
async function readCapped(body) {
  const reader=body?.getReader();
  if (!reader) return new Uint8Array();
  const parts=[]; let length=0;
  try {
    for (;;) {
      const {value,done}=await reader.read();
      if(done) break;
      length+=value.byteLength;
      if(length>256*1024){await reader.cancel(); return null;}
      parts.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes=new Uint8Array(length);let i=0;
  for (const part of parts) { bytes.set(part,i); i+=part.length; }
  return bytes;
}
function demo(){
  return new Response('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>KrediMax · Demostración</title><main><h1>KrediMax · Demostración</h1><p>Datos ficticios. No es una cuenta de cliente.</p><dl><dt>Saldo pendiente</dt><dd>RD$4,500</dd><dt>Monto vencido</dt><dd>RD$0</dd><dt>Próxima cuota</dt><dd>RD$1,500 · 27 de diciembre (ejemplo)</dd></dl></main></html>',{headers:{...headers,'Content-Type':'text/html; charset=utf-8','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'"}});
}
async function reserve(storage,id,now,cap) {
  return storage.transaction(async tx=>{
    const period=month(now), key='sent:'+id;
    if(await tx.get(key)) return 'duplicate';
    const counter=await tx.get('counter');
    const count=counter?.period===period ? counter.count : 0;
    if(count>=cap) return 'limit';
    await tx.put(key, now);
    await tx.put('counter',{period,count:count+1});
    return 'allowed';
  });
}
export class PilotGate {
  constructor(ctx) {this.storage=ctx.storage;}
  async fetch(request) {
    const {id,now}=await request.json();
    const result=await reserve(this.storage,id,now,900);
    if(result==='allowed' && await this.storage.getAlarm()===null) await this.storage.setAlarm(Date.now()+HORIZON);
    return reply(result);
  }
  async alarm() {
    const cutoff=Date.now()-2*HORIZON;let startAfter;
    for (;;) {
      const records=await this.storage.list({prefix:'sent:',limit:200,...(startAfter&&{startAfter})});
      for(const [key,stamp] of records){ if(stamp<cutoff) await this.storage.delete(key); startAfter=key; }
      if(records.size<200)break;
    }
    if((await this.storage.list({prefix:'sent:',limit:1})).size) await this.storage.setAlarm(Date.now()+HORIZON);
  }
}
export function handler({send=fetch,clock=Date.now}={}) {
  return async (request,env) => {
    const url=new URL(request.url);
    if(url.pathname==='/demo/saldo' && request.method==='GET') return demo();
    if(url.pathname!=='/whatsapp') return reply('Not found',404);
    if(request.method==='GET'){
      const challenge=url.searchParams.get('hub.challenge');
      return env.META_VERIFY_TOKEN && url.searchParams.get('hub.mode')==='subscribe' &&
        url.searchParams.get('hub.verify_token')===env.META_VERIFY_TOKEN && challenge && /^\d{1,40}$/.test(challenge)
        ? reply(challenge) : reply('Forbidden',403);
    }
    if(request.method!=='POST') return reply('Method not allowed',405);
    const bytes=await readCapped(request.body);
    if(!bytes) return reply('Too large',413);
    if(!await hmac(env.META_APP_SECRET,request.headers.get('X-Hub-Signature-256'),bytes))return reply('Forbidden',403);
    let event; try {event=JSON.parse(new TextDecoder().decode(bytes));} catch{return reply('Invalid JSON',400);}
    if(event?.object!=='whatsapp_business_account' || env.PILOT_ENABLED!=='true')return reply('OK');
    const phone=env.META_TEST_PHONE_NUMBER_ID, graph=env.META_GRAPH_VERSION;
    const testers=new Set((env.META_TEST_RECIPIENTS??'').split(',').map(s=>s.trim()).filter(s=>/^\d{8,15}$/.test(s)));
    let demoUrl;
    try {
      const allowed=new URL(env.PILOT_PUBLIC_ORIGIN);
      if(allowed.protocol!=='https:'||allowed.username||allowed.password||allowed.pathname!=='/'||allowed.search||allowed.hash)throw new Error();
      demoUrl=new URL('/demo/saldo',allowed.origin).href;
    }catch{return reply('Configuration incomplete',503);}
    if(!/^\d{5,24}$/.test(phone??'')||!/^v\d+\.\d+$/.test(graph??'')||!env.META_ACCESS_TOKEN||!testers.size||!env.PILOT_GATE)return reply('Configuration incomplete',503);
    let failed=false;
    const now=clock();
    for(const entry of Array.isArray(event.entry)?event.entry:[]) {
      for(const change of Array.isArray(entry?.changes)?entry.changes:[]) {
        const value=change?.value;
        if(change?.field!=='messages'||value?.metadata?.phone_number_id!==phone||!Array.isArray(value.messages))continue;
        for(const m of value.messages){
          const then=Number(m?.timestamp)*1000;
          if(!testers.has(m?.from)||!Number.isFinite(then)||then<=now-HORIZON||then>now+60_000||
            !/^wamid\.[A-Za-z0-9_+\/=.-]{1,250}$/.test(m?.id??'')||m.type!=='text'||
            typeof m.text?.body!=='string'||!wantsBalance(m.text.body))continue;
          try {
            const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(m.id))),b=>b.toString(16).padStart(2,'0')).join('');
            const gate=env.PILOT_GATE.get(env.PILOT_GATE.idFromName(phone));
            const slot=await gate.fetch('https://pilot.internal/reserve',{method:'POST',body:JSON.stringify({id,now})});
            if(!slot.ok)throw new Error();
            const reservation=await slot.text();
            if(reservation==='duplicate'||reservation==='limit')continue;
            if(reservation!=='allowed')throw new Error();
            const sent=await send('https://graph.facebook.com/'+graph+'/'+phone+'/messages',{
              method:'POST',redirect:'error',signal:AbortSignal.timeout(4000),
              headers:{Authorization:'Bearer '+env.META_ACCESS_TOKEN,'Content-Type':'application/json'},
              body:JSON.stringify({messaging_product:'whatsapp',recipient_type:'individual',to:m.from,type:'interactive',
                interactive:{type:'cta_url',body:{text:RESPONSE},action:{name:'cta_url',parameters:{display_text:'Ver mi saldo',url:demoUrl}}}})
            });
            if(!sent.ok)throw new Error();
          }catch{failed=true; console.warn('whatsapp_pilot_delivery_failed');}
        }
      }
    }
    return failed ? reply('Delivery not confirmed',502) : reply('OK');
  };
}
export default {fetch:handler()};
