import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {handler,PilotGate,wantsBalance} from './worker.mjs';
const now=Date.parse('2026-12-15T20:00:00Z'), from='18095550123', phone='123456789';
const env={META_TEST_PHONE_NUMBER_ID:phone,META_VERIFY_TOKEN:'verify-test',META_APP_SECRET:'app-test',
  META_TEST_RECIPIENTS:from,META_ACCESS_TOKEN:'secret-test',META_GRAPH_VERSION:'v27.0',
  PILOT_PUBLIC_ORIGIN:'https://pilot.example.com',PILOT_ENABLED:'true'};
function rig(seed){
  const sent=[],rows=new Map(seed), alarms=[];
  let queue=Promise.resolve();
  const storage={transaction(fn){
    const run=queue.then(()=>fn({get:async k=>rows.get(k),put:async(k,v)=>{rows.set(k,v);}}));
    queue=run.catch(()=>{});return run;
  },getAlarm:async()=>alarms.at(-1)??null,setAlarm:async v=>alarms.push(v)};
  const gate=new PilotGate({storage});
  const it={...env,PILOT_GATE:{idFromName:x=>x,get:()=>({fetch:(u,o)=>gate.fetch(new Request(u,o))})}};
  const app=handler({clock:()=>now,send:async(url,opt)=>{sent.push([url,JSON.parse(opt.body)]);return new Response('{}');}});
  return {sent,rows,it,app};
}
function payload({patch={},id='wamid.a1',number=phone}={}){
  return {object:'whatsapp_business_account',entry:[{changes:[{field:'messages',value:{
    metadata:{phone_number_id:number},messages:[{id,from,timestamp:String(now/1000),type:'text',text:{body:'¿Cuánto debo?'},...patch}]
  }}]}]};
}
function delivery(event,secret=env.META_APP_SECRET){
  const data=JSON.stringify(event);
  const sig=createHmac('sha256',secret).update(data).digest('hex');
  return new Request('https://pilot.example.com/whatsapp',{method:'POST',body:data,headers:{'X-Hub-Signature-256':'sha256='+sig}});
}
test('verificación Meta, token correcto e incorrecto',async()=>{
  const {app,it}=rig();
  for(const [token,status] of [['verify-test',200],['incorrecto',403]]) {
    const r=await app(new Request('https://x.test/whatsapp?hub.mode=subscribe&hub.challenge=42&hub.verify_token='+token),it);
    assert.equal(r.status,status);
    if(status===200)assert.equal(await r.text(),'42');
  }
});
test('una pregunta genera exactamente un botón al demo; no incluye monto ni datos en la URL',async()=>{
  const {app,it,sent}=rig();
  const r=await app(delivery(payload()),it);
  assert.equal(r.status,200);assert.equal(sent.length,1);
  const [url,msg]=sent[0];
  assert.equal(url,'https://graph.facebook.com/v27.0/'+phone+'/messages');
  assert.equal(msg.to,from);assert.equal(msg.interactive.type,'cta_url');
  assert.deepEqual(msg.interactive.action.parameters,{display_text:'Ver mi saldo',url:'https://pilot.example.com/demo/saldo'});
  assert.doesNotMatch(msg.interactive.body.text,/RD\$|4500/);
  const d=await app(new Request(msg.interactive.action.parameters.url),it);
  assert.match(await d.text(),/Datos ficticios.*RD\$4,500/);
  assert.equal(d.headers.get('cache-control'),'no-store');
});
test('firma falsa no puede iniciar un envío',async()=>{
  const {app,it,sent}=rig();
  assert.equal((await app(delivery(payload(),'incorrecto'),it)).status,403);assert.deepEqual(sent,[]);
});
test('ignora otro número, remitente fuera de lista, mensajes viejos, notificaciones y temas ajenos',async()=>{
  const {app,it,sent}=rig();
  for(const o of [payload({number:'123456788'}),payload({patch:{from:'18095550124'}}),
    payload({patch:{timestamp:String(now/1000-86401)}}),payload({patch:{type:'image'}}),payload({patch:{text:{body:'hola'}}})]){
    assert.equal((await app(delivery(o),it)).status,200);
  }
  assert.equal(sent.length,0);
});
test('dos entregas simultáneas y un reintento de Meta no duplican respuesta',async()=>{
  const {app,it,sent}=rig();
  await Promise.all([1,2,3].map(()=>app(delivery(payload()),it)));
  assert.equal(sent.length,1);
});
test('al alcanzar el tope interno queda en silencio',async()=>{
  const {app,it,sent}=rig([['counter',{period:'2026-12',count:899}]]);
  await app(delivery(payload()),it);await app(delivery(payload({id:'wamid.b2'})),it);
  assert.equal(sent.length,1);
});
test('el piloto apagado no envía y las frases equivalentes sí se reconocen',async()=>{
  const {app,it,sent}=rig();
  await app(delivery(payload()),{...it,PILOT_ENABLED:'false'});
  assert.equal(sent.length,0);
  for(const phrase of ['¿Cuánto tengo que pagar?', 'Mi próxima cuota', 'Saldo pendiente', 'Quiero saber cuánto me falta'])assert.ok(wantsBalance(phrase));
});
