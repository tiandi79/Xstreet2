import {createWanted} from './roguelike.js';
import {neighbors} from "./neighbors.js";
import {createStreetCats,hasPetted} from './street-animals.js';
import {sightseeing} from './tram.js';
import {createBattle} from './battle.js';
import {createJournal} from './debug-log.js';
import {profileSummary,H,district,districtLots,baseSlots,freeSlot,validProfile,profileEligible,ensureDistrictFacilities} from './street-rules.js';
import * as T from './three.module.js';
import {classifyByFollowers,model,release,ground,cityBackdrop,setLampLevel,setRoomLevel,renderFx,settleLot,selectDetail,restoreCanvasTextures,installRoofShadows} from './models.js';

const $=id=>document.getElementById(id);
const battleTest=['localhost','127.0.0.1','[::1]'].includes(location.hostname)&&
  new URLSearchParams(location.search).get('cod212')==='1';
const online=!battleTest&&document.querySelectorAll('meta[name="street-d1"]').length>0;
const browserKey='xstreet2_browser_v1';
function browserId(create=false){
  try{
    let id=localStorage.getItem(browserKey);
    if(!id&&create){
      id=crypto.randomUUID();
      localStorage.setItem(browserKey,id);
    }
    return id;
  }catch{return null}
}
browserId(true);
async function battlePost(action,payload,browser=browserId(),mode='battle'){
  const res=await fetch('/api/'+mode+'/'+action,{
    method:'POST',headers:{'X-Street':'1','Content-Type':'application/json'},
    body:JSON.stringify({...payload,browser}),keepalive:true
  });
  if(!res.ok)throw new Error('HTTP '+res.status);
  return res.json();
}
let homeSync=Promise.resolve();
function bindHome({x,z}){
  homeSync=homeSync.then(()=>battlePost('home',{x,z})).catch(()=>{
    notice.textContent='起点已保存，排行榜绑定失败，请重新设置';
    return null;
  });
}
async function submitBattle(won,placement,elapsedMs){
  const home=await homeSync;
  // A failed home change must never credit the previous resident.
  return battlePost('result',{won,placement,elapsedMs},home===null?null:browserId());
}
async function submitRogue(result){
  const home=await homeSync;
  return battlePost('result',result,home===null?null:browserId(),'rogue');
}
async function fetchRogue(){
  const res=await fetch('/api/rogue/leaderboard',{cache:'no-store',signal:AbortSignal.timeout(4500)});
  if(!res.ok)throw new Error('HTTP '+res.status);
  return res.json();
}
const record=createJournal($);
const rateMessage='接口请求频率限制，请稍候再试。';
class RateLimited extends Error{
  constructor(question=false){
    super(rateMessage);
    this.question=question;
  }
}
async function loadStreet(path){
  const response=await fetch(path,online?{cache:'no-store'}:undefined);
  if(response.status===429){
    $('status').textContent=rateMessage;
    record('街区加载',path,{街区响应:'HTTP 429',页面提示:rateMessage});
    throw new RateLimited();
  }
  if(!response.ok)throw new Error(`街区加载失败 HTTP ${response.status}`);
  return response.json();
}
function setIntroDetail(text){
  const el=$('introDetail');
  if(el)el.textContent=text;
}
setIntroDetail(online?'正在下载街区数据':'正在下载街区数据');
const [data,plots]=online?await loadStreet('/api/state'):await Promise.all(['data','plots'].map(n=>loadStreet('./'+n+'.json')));
setIntroDetail('正在整理住户和地块');
const avatars=online?{}:await loadStreet('./avatars.json');
const portraitJobs=new Map();
let portraitsPaused=false;
function showPortrait(image){
  const url=image?.avatarUrl;
  if(!url||image.portraitSettled)return;
  if(image.portraitHost)image.portraitHost.portraitImage=image;
  if(avatars[url]){
    image.src=avatars[url];
    image.portraitHost?.append(image);
    image.portraitSettled=true;
    return;
  }
  if(!online){
    const local=avatars[url.replace('_normal.', '_400x400.')];
    if(!local)return;
    image.src=local;
    image.portraitHost?.append(image);
    image.portraitSettled=true;
    return;
  }
  if(image.portraitPending)return;
  if(portraitsPaused){image.portraitSettled=true;return}
  image.portraitPending=true;
  portraitJob(url).then(src=>{
    image.portraitPending=false;
    if(image.portraitHost?.portraitImage!==image||image.avatarUrl!==url||image.portraitSettled)return;
    if(src){
      image.src=src;
      image.portraitHost?.append(image);
    }
    image.portraitSettled=true;
  });
}
function portraitJob(url){
  if(!portraitJobs.has(url))portraitJobs.set(url,loadPortrait(url));
  return portraitJobs.get(url);
}
function npcPortrait(url){
  const src=avatars[url]||avatars[url.replace('_normal.', '_400x400.')];
  if(!src&&online&&!portraitsPaused)portraitJob(url);
  return src;
}
async function loadPortrait(url){
  const path='/api/portrait?url='+encodeURIComponent(url);
  try{
    const response=await fetch(path,{cache:'no-store'});
    if(response.status===429){
      portraitsPaused=true;
      $('notice').textContent=rateMessage;
      record('头像',path,{街区响应:'HTTP 429',页面提示:rateMessage});
      return '';
    }
    if(!response.ok)return url;
    const body=await response.json();
    if(typeof body?.image==='string'&&body.image.startsWith('data:image/')){
      avatars[url]=body.image;
      return body.image;
    }
    return url;
  }catch{return url}
}
const exclusionKey=id=>'street2.excluded.v1.'+id.toLowerCase();
function excluded(id){
  if(online)return false;
  if(id.toLowerCase()===data.me.handle.toLowerCase())return false;
  try{return window.localStorage?.getItem(exclusionKey(id))==='1'}catch{return false}
}
const hiddenIds=new Set(data.following.filter(u=>excluded(u.handle)).map(u=>u.handle));
for(let i=plots.length-1;i>=0;i--)if(hiddenIds.has(plots[i].id))plots.splice(i,1);
data.following=data.following.filter(u=>!hiddenIds.has(u.handle));
const people=new Map([data.me,...data.following].map(p=>[p.handle,p]));
if(people.size){
  $('introCount').textContent='已收录了 '+people.size+' 个用户';
  $('introCount').hidden=false;
}
setIntroDetail('已读取街区数据，正在准备画面');
const yieldPaint=()=>new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
await yieldPaint();

const FX_KEY='street2.effects.v1';
const fxDefault={battleModel:true,footsteps:true,shadows:true,shadowSize:'device',wet:true,water:true,antialias:true,pixel:'1.5',distance:'current'};
function loadFx(){
  try{
    const saved=JSON.parse(localStorage.getItem(FX_KEY)||'null');
    if(!saved||typeof saved!=='object')return {...fxDefault};
    return {...fxDefault,...saved};
  }catch{return {...fxDefault}}
}
const pixelOptions=['0.5','0.75','1','1.2','1.5','device'];
const viewRanges={
  current:{load:66,release:73,near:31,far:63},
  near:{load:54,release:59,near:25,far:43},
  short:{load:41,release:45,near:18,far:31}
};
let fx=loadFx();
if(!Object.hasOwn(viewRanges,fx.distance))fx.distance='current';
if(!pixelOptions.includes(fx.pixel))fx.pixel=fxDefault.pixel;
let range=viewRanges[fx.distance];
// Synthesize one heel impact and a softer sole scuff per foot and gait.
let stepContext,stepVoice;
const soles=new Map();
function unlockSteps(){
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!Audio)return;
  try{
    stepContext??=new Audio();
    if(stepContext.state!=='running')stepContext.resume().catch(()=>{});
  }catch{} // Audio is optional on restricted browsers.
}
for(const event of ['keydown','pointerdown','touchend','click'])
  window.addEventListener(event,unlockSteps,{capture:true,passive:true});
function quietSteps(){
  if(stepVoice){stepVoice.stop();stepVoice=null}
}
window.addEventListener('blur',quietSteps);
document.addEventListener('visibilitychange',quietSteps);
function soleBuffer(ctx,run,side){
  const key=2*Number(run)+side;
  if(soles.has(key))return soles.get(key);
  const rate=ctx.sampleRate,duration=.14;
  const b=ctx.createBuffer(1,Math.ceil(rate*duration),rate);
  const samples=b.getChannelData(0);
  // A single pressure pulse with a soft rebound, no sustained oscillator.
  function knock(t,hz){
    const x=Math.PI*hz*t-3;
    return (1-2*x*x)*Math.exp(-x*x);
  }
  const heelHz=(run?255:290)*(side?.96:1.04);
  const roll=(run?.029:.048)+side*.003;
  const soften=1-Math.exp(-2*Math.PI*900/rate);
  const bass=1-Math.exp(-2*Math.PI*320/rate);
  let a=0,c=0,d=0,body=0,peak=0;
  for(let i=0;i<samples.length;i++){
    const t=i/rate,toe=Math.max(0,t-roll);
    // Three low-pass stages keep the leather contact dull even on hard pavement.
    a+=soften*(Math.random()*2-1-a);
    c+=soften*(a-c);
    d+=soften*(c-d);
    body+=bass*(d-body);
    const heel=(1-Math.exp(-t*750))*Math.exp(-t*66);
    const sole=(1-Math.exp(-toe*360))*Math.exp(-toe*75);
    const impact=knock(t,heelHz)+.32*knock(t,620)+.43*knock(toe,185);
    const texture=(body*2.4+d*.65)*(heel+.65*sole);
    samples[i]=(impact+texture)*Math.min(1,(duration-t)*140);
    peak=Math.max(peak,Math.abs(samples[i]));
  }
  const gain=(run?.52:.29)/Math.max(.001,peak);
  for(let i=0;i<samples.length;i++)samples[i]*=gain;
  soles.set(key,b);
  return b;
}
function footfall(run,side){
  const ctx=stepContext;
  if(!fx.footsteps||ctx?.state!=='running'||document.hidden)return;
  quietSteps();
  const src=ctx.createBufferSource();
  src.buffer=soleBuffer(ctx,run,side);
  src.playbackRate.value=.97+Math.random()*.06;
  src.connect(ctx.destination);
  src.onended=()=>{src.disconnect();if(stepVoice===src)stepVoice=null};
  src.start();
  stepVoice=src;
}
function saveFx(){
  try{localStorage.setItem(FX_KEY,JSON.stringify({
    battleModel:fx.battleModel,footsteps:fx.footsteps,shadows:fx.shadows,shadowSize:fx.shadowSize,wet:fx.wet,water:fx.water,antialias:fx.antialias,pixel:fx.pixel,distance:fx.distance,
  }))}catch{}
}
renderFx.wet=fx.wet!==false;
renderFx.water=fx.water!==false;
setIntroDetail('正在创建三维画面');
const view=$('view'), renderer=new T.WebGLRenderer({canvas:view,antialias:fx.antialias!==false});
renderer.toneMapping=T.NeutralToneMapping;
renderer.toneMappingExposure=1.05;
installRoofShadows(renderer.shadowMap);
const fxAntialiasBoot=fx.antialias!==false;
const scene=new T.Scene(), camera=new T.PerspectiveCamera(70,1,.08,145);
await yieldPaint();
setIntroDetail('正在生成远处城市');
// Load in parallel with neighbourhood construction. Keep the status inside the overlay.
let kaya=null,previous='';
const kayaError='Kaya 加载失败，已保留漫游视角。请刷新重试。';
const skinKey='street.kaya.skin';
const skinButtons=document.querySelectorAll('#skinOptions button');
function displaySkin(message='Kaya 皮肤',busy=false){
  $('skinStatus').textContent=message;
  for(const button of skinButtons){
    button.disabled=busy||!kaya;
    button.setAttribute('aria-pressed',String(button.dataset.skin===kaya?.skin));
  }
}
for(const button of skinButtons)button.onclick=async()=>{
  if(!kaya||button.dataset.skin===kaya.skin)return;
  displaySkin('正在加载'+button.textContent+'…',true);
  try{
    await kaya.switchSkin(button.dataset.skin);
    previous='';
    displaySkin();
    try{localStorage.setItem(skinKey,kaya.skin)}catch{}
  }catch(error){
    console.error('Kaya skin',error);
    displaySkin('切换失败，请重试');
  }
};
const kayaTask=/^https?:$/.test(window.location?.protocol)?startKaya():null;
async function startKaya(){
  try{
    const {loadKaya}=await import('./kaya.js');
    let saved='daily';
    try{if(localStorage.getItem(skinKey)==='purple')saved='purple'}catch{}
    kaya=await loadKaya(scene,saved);
    displaySkin();
    previous='';
  }catch(error){
    console.error('Kaya',error);
    const progress=document.createElement('div');
    progress.id='kayaProgress';
    progress.style.cssText='margin-top:8px;font-size:13px;color:#dcfff3';
    $('introDetail')?.after(progress);
    progress.textContent=kayaError;
    $('notice').textContent=kayaError;
  }
}
const skyline=cityBackdrop();
await yieldPaint();
scene.add(skyline);
scene.fog=new T.Fog('#a0afaf',range.near,range.far);
const sun=new T.DirectionalLight(0xffefd9,4.85);
// Static world: redraw a small neighbourhood shadow map only after a walk.
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFShadowMap;
renderer.shadowMap.autoUpdate=false;
sun.castShadow=true;
function shadowPixels(){
  if(fx.shadowSize==='2048')return 2048;
  if(fx.shadowSize==='1024')return 1024;
  return window.matchMedia?.('(pointer:coarse)').matches?1024:2048;
}
function applyShadows(){
  const size=shadowPixels();
  renderer.shadowMap.enabled=!!fx.shadows;
  sun.castShadow=!!fx.shadows;
  if(sun.shadow.mapSize.x!==size||sun.shadow.mapSize.y!==size){
    sun.shadow.mapSize.set(size,size);
    sun.shadow.map?.dispose();
    sun.shadow.map=null;
  }
  renderer.shadowMap.needsUpdate=true;
  scene.traverse(obj=>{
    const mats=obj.material?(Array.isArray(obj.material)?obj.material:[obj.material]):[];
    for(const m of mats)m.needsUpdate=true;
  });
}
sun.shadow.mapSize.set(shadowPixels(),shadowPixels());
applyShadows();
Object.assign(sun.shadow.camera,{left:-36,right:36,top:36,bottom:-36,near:1,far:145});
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.bias=-.00025;
sun.shadow.normalBias=.035;
function updateSun(){
  if(Math.hypot(pos.x-sun.target.position.x,pos.z-sun.target.position.z)<10 && sun.position.y===55)return;
  sun.target.position.set(pos.x,0,pos.z);
  sun.target.updateMatrixWorld();
  sun.position.set(pos.x+56,55,pos.z+49);
  renderer.shadowMap.needsUpdate=true;
}
const ambient=new T.HemisphereLight(0xe6efff,0xd9c5af,1.45);
scene.add(ambient,sun);
// Shanghai hour, sunlight, intensity, hemisphere sky/ground, intensity, sky tint, fog, lamps.
const night=[0x97afff,.56,0xa6c5ff,0x998bae,.74,0x283867,0x293855,1];
const day=[0xffefd9,4.85,0xe6efff,0xd9c5af,1.45,0xffffff,0xa0afaf,0];
const lightKeys=[
  [0,...night],[4,...night],
  [6,0xffac89,1.24,0xd1caff,0xc4a8ac,1,0xc58fa4,0x967f90,.55],
  [9,...day],[17,...day],
  [18.5,0xff9959,2.65,0xffd3b9,0xda9989,1.15,0xff9869,0xd48772,.48],
  [20,...night],[24,...night]
];
const clockKey='xstreet2_debug_minute',slider=$('streetMinute');
let debugMinute=null,lastMinute=-1,darkness=0;
try{
  const saved=localStorage.getItem(clockKey);
  if(saved!==null && /^\d{1,4}$/.test(saved) && +saved<1440)debugMinute=+saved;
}catch{}
function updateClock(){
  const minute=debugMinute??((Math.floor(Date.now()/60000)+480)%1440);
  if(lastMinute===minute)return false;
  lastMinute=minute;
  const time=[Math.floor(minute/60),minute%60].map(n=>String(n).padStart(2,'0')).join(':');
  slider.value=minute;
  slider.setAttribute('aria-valuetext',time);
  $('clockStatus').textContent=(debugMinute===null?'实际时间 ':'调试时间 ')+time;
  const hour=minute/60,i=lightKeys.findIndex(key=>key[0]>hour);
  const a=lightKeys[i-1],b=lightKeys[i],t=T.MathUtils.smoothstep(hour,a[0],b[0]);

  const color=k=>new T.Color(a[k]).lerp(new T.Color(b[k]),t);
  const value=k=>a[k]+(b[k]-a[k])*t;
  sun.color.copy(color(1));sun.intensity=value(2);
  ambient.color.copy(color(3));ambient.groundColor.copy(color(4));ambient.intensity=value(5);
  skyline.userData.tintSky(color(6),color(7),sun.intensity);scene.fog.color.copy(color(7));
  darkness=value(8);
  setLampLevel(darkness);
  // The clock has minute precision. Keep the full 22:00 minute lit.
  setRoomLevel(minute<=22*60?T.MathUtils.smoothstep(hour,18,20):0);
  previous='';
  return true;
}

updateClock();

let resumeDraw=false,restoreFrames=0;
function resumeScene(){
  restoreCanvasTextures();
  restoreFrames=3;
  renderFx.revision++;previous='';
  lastMinute=-1;
  updateClock();
  resumeDraw=true;
}
renderer.domElement.addEventListener('webglcontextrestored',()=>{
  installRoofShadows(renderer.shadowMap);
  renderer.shadowMap.needsUpdate=true;
  resumeScene();
});
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden)resumeScene();
});
window.addEventListener('pageshow',resumeScene);

function pixelCap(){
  return fx.pixel==='device'?(devicePixelRatio||1):Number(fx.pixel);
}
function resize(){
  renderFx.revision++;
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,pixelCap()));
  renderer.setSize(innerWidth,innerHeight);
  $('fxResolution').textContent=view.width+' × '+view.height;
  camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix();
}
resize(); window.addEventListener('resize',resize);
window.visualViewport?.addEventListener('resize',resize);
function fxNeedsRestart(){
  return fx.antialias!==fxAntialiasBoot;
}
function noteFxApply(){
  const note=$('fxApplyNote'), reload=$('fxReload');
  if(!note||!reload)return;
  if(fxNeedsRestart()){
    note.hidden=false;
    note.classList.remove('ok');
    note.textContent='这项修改需要刷新页面后才会生效。';
    reload.hidden=false;
  }else{
    note.hidden=false;
    note.classList.add('ok');
    note.textContent='已生效，不用刷新。';
    reload.hidden=true;
  }
}
function syncFxForm(){
  $('fxBattleModel').checked=fx.battleModel!==false;
  $('fxSteps').checked=!!fx.footsteps;
  $('fxShadows').checked=!!fx.shadows;
  $('fxShadowSize').value=['device','2048','1024'].includes(fx.shadowSize)?fx.shadowSize:'device';
  $('fxWet').checked=!!fx.wet;
  $('fxWater').checked=!!fx.water;
  $('fxAA').checked=!!fx.antialias;
  $('fxPixel').value=fx.pixel;
  $('fxDistance').value=fx.distance;
  $('fxAANote').textContent=fx.antialias!==fxAntialiasBoot
    ?'抗锯齿已记下，刷新页面后再生效。'
    :'抗锯齿在创建画面时决定，改完后刷新页面再生效。';
}
function applyFxLive(){
  range=viewRanges[fx.distance];
  scene.fog.near=range.near;
  scene.fog.far=range.far;
  renderFx.wet=!!fx.wet;
  renderFx.water=!!fx.water;renderFx.revision++;
  applyShadows();
  resize();
  saveFx();
  syncFxForm();
  previous='';
  renderStreet();
  noteFxApply();
}
$('fxOpen').addEventListener('click',()=>{
  const open=$('fxPanel').hidden;
  $('fxPanel').hidden=!open;
  $('fxOpen').setAttribute('aria-expanded',open?'true':'false');
});
$('fxClose').addEventListener('click',()=>{
  $('fxPanel').hidden=true;
  $('fxOpen').setAttribute('aria-expanded','false');
});
$('fxBattleModel').addEventListener('change',()=>{
  fx.battleModel=$('fxBattleModel').checked;
  saveFx();noteFxApply();
});
$('fxSteps').addEventListener('change',()=>{
  fx.footsteps=$('fxSteps').checked;
  if(fx.footsteps)unlockSteps();else quietSteps();
  saveFx();noteFxApply();
});
$('fxShadows').addEventListener('change',()=>{fx.shadows=$('fxShadows').checked;applyFxLive()});
$('fxShadowSize').addEventListener('change',()=>{fx.shadowSize=$('fxShadowSize').value;applyFxLive()});
$('fxWet').addEventListener('change',()=>{fx.wet=$('fxWet').checked;applyFxLive()});
$('fxWater').addEventListener('change',()=>{fx.water=$('fxWater').checked;applyFxLive()});
$('fxAA').addEventListener('change',()=>{fx.antialias=$('fxAA').checked;saveFx();syncFxForm();noteFxApply()});
$('fxReload').addEventListener('click',()=>location.reload());
$('fxPixel').addEventListener('change',()=>{fx.pixel=$('fxPixel').value;applyFxLive()});
$('fxDistance').addEventListener('change',()=>{
  fx.distance=$('fxDistance').value;
  applyFxLive();
});
$('fxReset').addEventListener('click',()=>{
  fx={...fxDefault,antialias:fx.antialias};
  unlockSteps();
  applyFxLive();
});
syncFxForm();

const roads=[],districts=[],nodes=new Map(),streets=new Map();
const pointKey=(x,z)=>x+','+z;
function junction(x,z,zone){
  const key=pointKey(x,z);
  if(!nodes.has(key)){
    const node={x,z,zone,junction:true,links:new Set()};
    nodes.set(key,node);roads.push(node);
  }
  return nodes.get(key);
}
function street(x,z,horizontal,zone){
  const key=(horizontal?'h':'v')+pointKey(x,z);
  if(streets.has(key))return;
  const a=junction(x,z,zone),b=junction(x+(horizontal?H:0),z+(horizontal?0:H),zone);
  a.links.add(b);b.links.add(a);
  streets.set(key,{x,z,horizontal,zone,a,b});
  for(let j=0;j<5;j++){
    const offset=17+22*j;
    roads.push({x:x+(horizontal?offset:0),z:z+(horizontal?0:offset),horizontal,zone});
  }
}
function extend(zone){
  while(districts.length<zone){
    const d=district(districts.length+1);
    districts.push(d);
    street(d.x,d.z,true,d.zone);street(d.x,d.z+H,true,d.zone);
    street(d.x,d.z,false,d.zone);street(d.x+H,d.z,false,d.zone);
  }
}
function rollback(zone){
  if(!zone||zone!==districts.length||plots.some(p=>p.zone===zone))return;
  districts.pop();
  for(const [key,s] of streets)if(s.zone===zone){
    s.a.links.delete(s.b);s.b.links.delete(s.a);streets.delete(key);
  }
  while(roads.at(-1)?.zone===zone){
    const road=roads.pop(),it=active.get(road);
    if(road.junction)nodes.delete(pointKey(road.x,road.z));
    if(it){scene.remove(it.root);release(it.root);active.delete(road)}
  }
  if(!lanes(pos).length)home();
}
extend(Math.max(4,...plots.map(p=>p.zone||4)));
ensureDistrictFacilities(plots);
function roadPaint(color=0xffffff){
  const paint=new T.MeshStandardMaterial({color,roughness:.93});
  paint.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 paintUV;varying vec2 roadPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      paintUV=uv;roadPoint=(modelMatrix*instanceMatrix*vec4(position,1.)).xz;
    `);
    shader.fragmentShader='varying vec2 paintUV;varying vec2 roadPoint;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float edge=max(abs(paintUV.x-.5),abs(paintUV.y-.5));
      float grain=sin(dot(roadPoint,vec2(27.,19.)))*cos(dot(roadPoint,vec2(9.,31.)));
      float nearWeight=1.-smoothstep(.025,.095,length(fwidth(roadPoint)));
      diffuseColor.rgb*=.85+nearWeight*(.075*grain-.54*smoothstep(.423,.5,edge)*smoothstep(.12,.69,grain));
    `);
  };
  return paint;
}
await yieldPaint();
setIntroDetail('正在铺设地面');
const lawn=ground('grass',336,336,-.03);
await yieldPaint();
scene.add(lawn);
function road(r){
  const g=new T.Group();
  g.position.set(r.x,0,r.z);
  if(r.horizontal)g.rotation.y=Math.PI/2;
  const crossing=r.horizontal&&plots.some(p=>p.id==='商场'&&p.x===r.x&&p.z+17===r.z);
  g.add(ground('road',r.junction?12:8,r.junction?12:22,0,crossing,[r.x,r.z,+!!r.horizontal]));
  if(r.junction){
    const markings=new T.InstancedMesh(new T.BoxGeometry(),roadPaint(0xe0dfd5),32);
    let n=0;
    for(const side of [-1,1])for(let j=0;j<8;j++){
      const p=(j-3.5)*.93;
      markings.setMatrixAt(n++,new T.Matrix4().makeScale(.46,.012,1.56).setPosition(p,.009,side*5));
      markings.setMatrixAt(n++,new T.Matrix4().makeScale(1.56,.012,.46).setPosition(side*5,.009,p));
    }
    markings.receiveShadow=true;
    g.add(markings);
  }else{
    const stripes=new T.InstancedMesh(new T.PlaneGeometry().rotateX(-Math.PI/2),roadPaint(),7);
    let n=0;
    function stripe(x,y,z,w,d,color){
      stripes.setMatrixAt(n,new T.Matrix4().makeScale(w,1,d).setPosition(x,y,z));
      stripes.setColorAt(n++,new T.Color(color));
    }
    for(const side of [-1,1])stripe(side*3.7,.015,0,.12,22,'#deddd2');
    for(let j=-9;j<10;j+=4.5)if(!crossing||Math.abs(j)!==4.5)stripe(0,.01,j,.13,2.2,'#ebbf68');
    stripes.count=n;stripes.receiveShadow=true;g.add(stripes);
  }
  return g;
}
const active=new Map(), pos=new T.Vector3();
let unloaded=0;
function address({x,z,zone}){
  const block=zone||(1+Number(x>0)+2*Number(z>0));
  return block+'区 · '+Math.abs(x)+'-'+Math.abs(z)+'号';
}
function makeTag(p,person,house){
  const tag=document.createElement('div');
  tag.hidden=true;
  tag.className=person?'tag':'tag public';
  if(!person){
    tag.textContent='◆ '+p.id;
    return tag;
  }
  const portrait=document.createElement('a');
  portrait.className='portrait';
  portrait.textContent=p.id[0].toUpperCase();
  const image=document.createElement('img');
  image.alt='';
  image.referrerPolicy='no-referrer';
  image.onerror=()=>image.remove();
  if(person.avatar_url){image.avatarUrl=person.avatar_url;image.portraitHost=portrait;tag.portraitImage=image}
  const name=document.createElement('a'),fans=document.createElement('span');
  const type=document.createElement('span'),number=document.createElement('span');
  name.className='nickname';
  name.textContent=person.name||p.id;
  for(const link of [portrait,name]){
    link.href='https://x.com/'+encodeURIComponent(person.handle);
    link.target='_blank';
    link.rel='noopener noreferrer';
    link.title='打开 @'+person.handle+' 的 X 个人页（新标签页）';
    link.ariaLabel=link.title;
  }
  const account=document.createElement('span');
  account.className='account';
  account.textContent='@'+p.id;
  if(p.owner)tag.className+=' owner';
  fans.textContent=person.followers.toLocaleString('zh-CN')+' 粉丝';
  type.textContent=house;
  number.textContent=address(p);
  tag.append(portrait,name,account,fans,type,number);
  if(person.question){
    const mark=document.createElement('b');
    mark.className='question';
    mark.textContent='?';
    mark.title='上次未能读取资料，已保留原资料';
    mark.ariaLabel=mark.title;
    tag.prepend(mark);
  }
  if(refreshing.has(p)){
    const badge=document.createElement('span');
    badge.className='refreshBadge';badge.textContent='更新中';
    tag.prepend(badge);
  }
  return tag;
}
// World units, centered on the same pavement point used by navigation.
const zoneWidth=3.6,zoneDepth=1.5;
const refreshing=new Set();
const refreshInterval=60*60*1000;
const profileCache=new Map();
const profileKey=id=>'street2.profile.v1.'+id.toLowerCase();
function lastSuccess(id){
  if(online)return profileCache.get(profileKey(id));
  const key=profileKey(id);
  const memory=profileCache.get(key);
  try{
    const saved=JSON.parse(window.localStorage.getItem(key));
    if(saved && Number.isSafeInteger(saved.at) && saved.at>0 &&
       saved.at>(memory?.at??0) && validProfile(saved.user,id)){
      profileCache.set(key,saved);
      return saved;
    }
  }catch{ /* Storage may be unavailable for file URLs. */ }
  return memory;
}
function rememberProfile(user){
  const key=profileKey(user.handle);
  const record={at:Date.now(),user:{...user}};
  profileCache.set(key,record);
  if(online)return;
  try{window.localStorage.setItem(key,JSON.stringify(record))}catch{}
}
function eligibleAfter(id){
  const saved=lastSuccess(id);
  return saved?saved.at+refreshInterval:0;
}
let visit=null;
function inVisitZone(p,point,forHome=false){
  const end=doorstep(p),side=Math.abs(p.turn)===1;
  const dx=point.x-end.x,dz=point.z-end.z;
  if(Math.abs(side?dz:dx)>zoneWidth/2+1e-9)return false;
  // Positive depth points from the navigation target towards the house.
  const depth=side?dx*Math.sign(p.x-end.x):dz*Math.sign(p.z-end.z);
  const limit=forHome?walkHalfWidth-5:zoneDepth/2;
  return depth>=-zoneDepth/2 && depth<=limit+1e-9;
}
function tickVisit(now){
  if(document.hidden)return;
  if(!visit||!inVisitZone(visit.plot,pos)){
    visit=null;
    for(const [p,item] of active){
      if(item.tag&&people.has(p.id)&&inVisitZone(p,pos)){
        visit={plot:p,start:now,sent:false};break;
      }
    }
  }
  if(visit&&!visit.sent&&now-visit.start>5000){
    const time=Date.now();
    if(time<=(visit.waitUntil??0))return;
    visit.waitUntil=eligibleAfter(visit.plot.id);
    if(time<=visit.waitUntil)return;
    visit.sent=true;
    if(!refreshing.has(visit.plot))refreshResident(visit.plot);
  }
}
document.addEventListener('visibilitychange',()=>{
  if(visit&&!visit.sent)visit=null;
});
function redrawCard(p){
  const item=active.get(p);
  if(!item)return;
  const tag=makeTag(p,people.get(p.id),item.root.userData.house);
  item.tag.replaceWith(tag);item.tag=tag;
  previous='';
}
async function refreshResident(p){
  const log=record('门口更新',p.id);
  const failure='@'+p.id+' 更新失败，已保留原资料';
  if(notice.textContent===failure||notice.textContent===rateMessage)notice.textContent='';
  refreshing.add(p);
  redrawCard(p);
  try{
    const u=await requestProfile(p.id,'refresh',log);
    if(u.ineligible&&p.owner)throw new Error('主人资料不可用');
    if(u.ineligible){
      const person=people.get(p.id);
      residents.delete(norm(p.id));people.delete(p.id);
      if(visit?.plot===p)visit=null;
      if(trip?.plot===p)stopTrip();
      removePlot(p);
      const index=additions.indexOf(person);
      if(index>=0){additions.splice(index,1);saveAdditions()}
      profileCache.delete(profileKey(p.id));
      if(!online)try{
        window.localStorage.setItem(exclusionKey(p.id),'1');
        window.localStorage.removeItem(profileKey(p.id));
      }catch{}
      suggest();
      if($('overview').open)showOverview();
      notice.textContent='@'+p.id+' '+u.reason+'，已移出街区';
      log({结果:'移出街区',页面提示:notice.textContent});
      return;
    }
    const person=people.get(p.id);
    const changed=classifyByFollowers(person.followers)!==classifyByFollowers(u.followers);
    if(changed){
      fitNew(p,u);
      const it=active.get(p);
      if(it){
        scene.remove(it.root);it.tag.remove();release(it.root);active.delete(p);
        renderer.shadowMap.needsUpdate=true;previous='';
      }
    }
    Object.assign(person,{name:u.name,followers:u.followers,avatar_url:u.avatar_url,question:!!u.question});
    if(!online)try{localStorage.setItem('street2.question.'+norm(p.id),'0')}catch{}
    rememberProfile(u);
    log({结果:u.existing?'沿用已有资料':online?'资料已更新至 D1':'已更新本机资料'});
    if(additions.includes(person))saveAdditions();
    if(!list.hidden)suggest();
  }catch(err){
    // Only a confirmed profile failure is shared, not an offline browser.
    if(!online||err.question){
      const person=people.get(p.id);
      if(person)person.question=true;
      if(!online)try{localStorage.setItem('street2.question.'+norm(p.id),'1')}catch{}
    }
    const message=err instanceof RateLimited?rateMessage:failure;
    const show=visit?.plot===p&&!trip;
    if(show)notice.textContent=message;
    log({结果:'更新失败，保留原资料',页面提示:show?message:'已离开，未显示提示'});
  }finally{
    refreshing.delete(p);
    redrawCard(p);
  }
}

function construction(p){
  const root=new T.Group();
  root.rotation.y=(p.turn-2)*Math.PI/2;
  // Leave enough viewing distance from the doorstep for portrait screens.
  const front=7.5;
  root.position.set(p.x+front*Math.round(Math.sin(p.turn*Math.PI/2)),0,p.z+front*Math.round(Math.cos(p.turn*Math.PI/2)));
  const surface=document.createElement('canvas');
  surface.width=768;surface.height=320;
  const c=surface.getContext('2d');
  c.fillStyle='#49535b';c.fillRect(0,0,768,320);
  c.strokeStyle='#b8c1c5';c.lineWidth=5;c.strokeRect(14,14,740,292);
  c.fillStyle='white';c.textAlign='center';c.font='bold 82px sans-serif';
  c.fillText('正在建造',384,149);
  c.font='46px sans-serif';c.fillText('@'+p.id,384,240,690);
  const map=new T.CanvasTexture(surface);map.colorSpace=T.SRGBColorSpace;
  const board=new T.Mesh(new T.BoxGeometry(2.4,1,.08),new T.MeshBasicMaterial({map}));
  board.position.y=1.38;root.add(board);
  for(const x of [-.91,.91]){
    const post=new T.Mesh(new T.BoxGeometry(.09,1.28,.09),new T.MeshStandardMaterial({color:0x596268}));
    post.position.set(x,.64,.09);root.add(post);
  }
  return root;
}
let lastRange=range;
function stream(budget=Infinity){
  // Apply a shorter range immediately, then keep a buffer against churn.
  const {load}=range;
  const unload=range===lastRange?range.release:load;
  lastRange=range;
  let built=0;
  // Only loaded objects can leave the streaming radius. Check them first
  // so even a teleport can retire the previous street in a single frame.
  for(const [p,old] of active){
    const dx=pos.x-p.x,dz=pos.z-p.z;
    if(dx*dx+dz*dz>unload*unload){
      scene.remove(old.root); release(old.root); old.tag?.remove();
      active.delete(p); unloaded++;
    }
  }
  for(const list of [roads,plots])for(const p of list){
    const dx=pos.x-p.x;
    if(dx<=-load||dx>=load)continue;
    const dz=pos.z-p.z;
    if(dx*dx+dz*dz<load*load&&!active.has(p)){
      const person=people.get(p.id);
      if(built>=budget)return built;
      built++;
      const root=p.building?construction(p):p.id?model(p,person):road(p);
      if(p.autoFit && p.fit==null && !p.building && person){
        const box=new T.Box3().setFromObject(root);
        const extent=Math.max(p.x-box.min.x,box.max.x-p.x,p.z-box.min.z,box.max.z-p.z);
        if(Number.isFinite(extent)) p.fit=Math.min(1,10.5/extent);
      }
      if(p.narrow && !p.fit && root.userData.house==='大庄园'){
        root.scale.x=.94;
      }
      if(p.fit && p.fit<1){
        root.scale.setScalar(p.fit);
        root.userData.door.sub(root.position).multiplyScalar(p.fit).add(root.position);
      }
      scene.add(root);
      settleLot(root);
      const item={root};
      // Gate lamps use additive ground pools, without real point lights.
      for(const pool of root.children){
        if(pool.material?.blending===T.AdditiveBlending&&pool.geometry?.parameters?.width===3.6){
          (item.lamps??=[]).push(new T.Vector3().setFromMatrixPosition(pool.matrixWorld));
        }
      }
      if(p.id&&!p.building){
        const tag=makeTag(p,person,root.userData.house);
        $('labels').append(tag);
        const a=p.turn*Math.PI/2;
        item.front=new T.Vector3(Math.sin(a),0,Math.cos(a));
        item.anchor=root.userData.door||new T.Vector3(p.x,1.6,p.z).addScaledVector(item.front,9.6);
        item.tag=tag;
      }
      active.set(p,item);
    }
  }
  return built;
}
const ctx=$('map').getContext('2d');
function hudBounds(){
  if(battle.active)return [];
  const panels='header,aside,nav,footer,#screenTools,#runToggle,#petCat,#fxPanel,#matches,#notice,.startGuide,#tramSeats';
  return Array.from(document.querySelectorAll(panels),el=>el.getBoundingClientRect())
    .filter(r=>r.width&&r.height);
}
function hud(){
  $('saveStart').disabled=!atHouseDoor();
  const nearby=[];
  for(const [p,it] of active){
    if(!it.tag||battle.active)continue;
    const delta=pos.clone().sub(it.anchor),distance=delta.length();
    const v=it.anchor.clone().project(camera);

    if(distance>29||delta.dot(it.front)<0.42*distance||Math.abs(v.z)>1||
       Math.abs(v.x)>1||Math.abs(v.y)>1){
      it.tag.hidden=true;
      continue;
    }
    nearby.push({it,distance,x:(1+v.x)*innerWidth/2,y:(1-v.y)*innerHeight/2});
  }
  // Use the free side of the doorway. Never push a label away from its door.
  const occupied=hudBounds();
  crowd.reserveLabels(camera,occupied);
  if(kaya)occupied.push({left:innerWidth/2-innerHeight*.086,right:innerWidth/2+innerHeight*.086,
    top:innerHeight*.345,bottom:innerHeight*.81});
  for(const {it,x,y,distance} of nearby.sort((a,b)=>a.distance-b.distance)){
    const tag=it.tag;
    tag.hidden=false;
    const w=tag.offsetWidth,h=tag.offsetHeight,top=y-h/2;
    const gap=7+camera.projectionMatrix.elements[5]*innerHeight*.3/distance;
    const choices=[[x+gap,top],[x-gap-w,top]];
    if(kaya&&innerWidth<innerHeight)choices.push([Math.max(5,Math.min(innerWidth-w-5,x-w/2)),y-h-16]);
    if(distance<12)choices.push([Math.max(5,Math.min(innerWidth-w-5,x-w/2)),y+12]);
    const placement=choices.find(([l,t])=>l>=5&&l+w<=innerWidth-5&&t>=5&&t+h<=innerHeight-5&&
      occupied.every(r=>l+w+5<r.left||l>r.right+5||t+h+5<r.top||t>r.bottom+5));
    if(!placement){tag.hidden=true;continue}
    const [left,cardTop]=placement;
    tag.style.left=left+'px';
    tag.style.top=cardTop+'px';
    occupied.push({left,top:cardTop,right:left+w,bottom:cardTop+h});
    if(tag.portraitImage)showPortrait(tag.portraitImage);
  }
  const scale=battle.active?0.78:280/256;
  const extent=battle.active?212:155;
  ctx.setTransform(1,0,0,1,0,0);
  ctx.fillStyle='#dce8da';ctx.fillRect(0,0,320,320);
  ctx.setTransform(scale,0,0,scale,160-pos.x*scale,160-pos.z*scale);
  for(const d of districts){
    if(Math.abs(d.x+H/2-pos.x)>215||Math.abs(d.z+H/2-pos.z)>215)continue;
    ctx.fillStyle='#eff5e7';ctx.fillRect(d.x,d.z,H,H);
    ctx.fillStyle='#638077';ctx.font='bold 25px sans-serif';ctx.textAlign='center';
    ctx.fillText(String(d.zone),d.x+H/2,d.z+H/2+8);
  }
  ctx.fillStyle='#859a96';
  for(const {x,z,horizontal} of streets.values()){
    if(x>pos.x+extent||z>pos.z+extent||x+(horizontal?H:0)<pos.x-extent||z+(horizontal?0:H)<pos.z-extent)continue;
    ctx.fillRect(x-5,z-5,horizontal?H+10:10,horizontal?10:H+10);
  }
  for(const p of plots){
    if(Math.abs(p.x-pos.x)>extent||Math.abs(p.z-pos.z)>extent)continue;
    ctx.fillStyle=p.building?'#717c86':p.owner?'#cb6737':people.has(p.id)?(active.has(p)?'#187660':'#bfd0b7'):'#ed982a';
    ctx.save();ctx.translate(p.x,p.z);
    if(!people.has(p.id))ctx.rotate(Math.PI/4);
    ctx.fillRect(-6,-6,12,12);ctx.restore();
  }
  battle.drawMap(ctx);
  // Draw last in CSS pixels, independent of the street and battle map scales.
  ctx.save();
  const pixels=.64*ctx.canvas.width/Math.max(64,ctx.canvas.clientWidth);
  ctx.setTransform(pixels,0,0,pixels,ctx.canvas.width/2,ctx.canvas.height/2);
  ctx.rotate(yaw);
  const pulse=.5+.5*Math.sin(performance.now()*.004);
  ctx.beginPath();ctx.arc(0,0,10+1.5*pulse,0,Math.PI*2);
  ctx.fillStyle='#052e49a8';ctx.fill();
  ctx.strokeStyle='#78fff2';ctx.lineWidth=1.4;ctx.stroke();
  ctx.beginPath();ctx.moveTo(0,-9);ctx.lineTo(6.5,6);ctx.lineTo(0,3);ctx.lineTo(-6.5,6);ctx.closePath();
  ctx.lineJoin='round';ctx.strokeStyle='white';ctx.lineWidth=3.4;ctx.stroke();
  ctx.strokeStyle='#12384a';ctx.lineWidth=1.25;ctx.stroke();
  ctx.fillStyle='#ffd229';ctx.fill();ctx.restore();
}

// Draw from the same occupied cells and street edges used by the walker.
for(const [id,title] of [['foldSearch','搜索'],['foldMap','地图']]){
  const button=$(id);
  button.onclick=()=>{
    const folded=button.parentElement.classList.toggle('folded');
    button.setAttribute('aria-expanded',String(!folded));
    button.setAttribute('aria-label',(folded?'展开':'收起')+title);
    previous='';
  };
}
const scrollMap=$('atlasScroll'),overview=$('overview');
let mapOffset,pan;
scrollMap.onpointerdown=e=>{
  if(e.pointerType!=='mouse'||e.button!==0||overview.classList.contains('all'))return;
  scrollMap.setPointerCapture(e.pointerId);
  pan=[e.clientX+scrollMap.scrollLeft,e.clientY+scrollMap.scrollTop];
};
scrollMap.onpointermove=e=>{
  if(pan&&scrollMap.hasPointerCapture(e.pointerId))scrollMap.scrollTo(pan[0]-e.clientX,pan[1]-e.clientY);
};
scrollMap.onlostpointercapture=()=>{pan=null};
$('allZones').onclick=()=>showOverview(!overview.classList.contains('all'));
function showOverview(all=overview.open&&overview.classList.contains('all')){
  const canvas=$('overviewMap'),c=canvas.getContext('2d');
  const rings=Math.ceil(Math.sqrt(districts.length)/2);
  const r=all?rings:Math.max(1,rings-2),limit=Math.min(districts.length,4*r*r);
  const scale=580/(r*H),size=2*r*128*600/580;
  if(!overview.open)mapOffset=null;
  else if(!overview.classList.contains('all'))mapOffset=[scrollMap.scrollLeft,scrollMap.scrollTop];
  overview.classList.toggle('all',all);
  $('allZones').textContent=all?'退出全部':'显示全部';
  $('allZones').setAttribute('aria-pressed',String(all));
  $('atlas').style.setProperty('--map-size',size+'px');
  // Keep the same 1200-unit coordinate system for the canvas and portrait.
  canvas.width=canvas.height=all?1200:Math.min(4096,Math.ceil(size*2));
  const pixels=canvas.width/1200;
  c.setTransform(pixels,0,0,pixels,0,0);c.fillStyle='#eff4ef';c.fillRect(0,0,1200,1200);
  c.translate(600,600);c.scale(scale,scale);
  c.beginPath();c.rect(-r*H-5,-r*H-5,2*r*H+10,2*r*H+10);c.clip();
  const colors=['#096557','#448b77','#779397'];
  for(const d of districts.slice(0,limit)){
    const tier=Math.ceil(Math.sqrt(d.zone)/2)-1;
    c.fillStyle=['#bce3c9','#d5eadc','#dbe6e8'][Math.min(2,tier)];
    c.fillRect(d.x,d.z,H,H);
    c.fillStyle='#163e38';c.textAlign='center';c.textBaseline='middle';c.font='bold 25px system-ui';
    c.fillText(String(d.zone),d.x+H/2,d.z+H/2);
  }
  c.strokeStyle='#fafbf7';c.lineWidth=10;c.lineCap='round';
  for(const {a,b} of streets.values()){
    c.beginPath();c.moveTo(a.x,a.z);c.lineTo(b.x,b.z);c.stroke();
  }
  for(const p of plots){
    if(p.zone>limit)continue;
    c.save();c.translate(p.x,p.z);
    const tier=Math.ceil(Math.sqrt(p.zone||1)/2)-1;
    c.fillStyle=p.building?'#666':people.has(p.id)?colors[Math.min(2,tier)]:'#c37b19';
    if(!people.has(p.id))c.rotate(Math.PI/4);
    c.fillRect(-5,-5,10,10);c.restore();
  }
  c.save();
  for(const car of tram.cars)car.stops.forEach(([x,z],i)=>{
    const d=districts.find(d=>x>=d.x&&x<d.x+H&&z>=d.z&&z<d.z+H);
    if(!d||d.zone>limit)return;
    c.fillStyle=['#aa2144','#244b80','#89354a','#316759','#644477'][car.id-1];c.strokeStyle='white';c.lineWidth=2;
    c.beginPath();c.arc(x,z,6,0,Math.PI*2);c.fill();c.stroke();
    const labelX=T.MathUtils.clamp(x,47-r*H,r*H-47);
    c.fillRect(labelX-47,z-30,94,23);
    c.fillStyle='white';c.font='bold 15px system-ui';
    c.fillText(car.id+'号 '+(i+1)+'站 '+d.zone+'区',labelX,z-18,90);
  });
  c.restore();
  if(all){
    c.font='bold 16px system-ui';
    for(const {zone,outer,mesh} of updateCats.collection){
      if(!outer)continue;
      const {x,z}=mesh.position;
      c.fillStyle='#883c19';
      c.fillRect(x-44,z-11,88,22);
      c.fillStyle='white';
      c.fillText(mesh.name,x,z,84);
    }
  }
  c.translate(pos.x,pos.z);c.rotate(yaw);
  c.fillStyle='#d64239';c.strokeStyle='white';c.lineWidth=2;
  c.beginPath();c.moveTo(0,-14);c.lineTo(9,9);c.lineTo(0,5);c.lineTo(-9,9);c.closePath();c.fill();c.stroke();
  // Keep the original square under the single portrait as a load-error fallback.
  const own=myHouse(),url=people.get(own.id)?.avatar_url;
  const holder=$('ownMarker');
  holder.replaceChildren();
  if(url&&!(own.zone>limit)){
    const image=document.createElement('img');
    image.alt='我的房屋 @'+own.id;image.title=image.alt;
    image.referrerPolicy='no-referrer';
    image.hidden=true;
    image.onload=()=>{image.hidden=false};
    image.onerror=()=>image.remove();
    // A slight inset along the facade normal keeps the position arrow visible.
    const angle=own.turn*Math.PI/2;
    image.style.left=(50+(own.x-6*Math.sin(angle))*scale/12)+'%';
    image.style.top=(50+(own.z-6*Math.cos(angle))*scale/12)+'%';
    image.style.width=(32*scale/12)+'%';
    image.avatarUrl=url;
    image.portraitHost=holder;
    holder.append(image);
    showPortrait(image);
  }
  $('ownLabel').textContent='我的房屋 · @'+own.id;
  $('districtCount').textContent=all?districts.length+' 个区 · '+people.size+' 位居民':'1–'+limit+' 区 · 左右滑动查看';
  if(visit&&!visit.sent)visit=null;
  keys.clear();touches.clear();
  if(!overview.open)overview.showModal();
  if(!all)scrollMap.scrollTo(...(mapOffset||[(scrollMap.scrollWidth-scrollMap.clientWidth)/2,(scrollMap.scrollHeight-scrollMap.clientHeight)/2]));
}
$('map').onclick=()=>showOverview();
$('map').onkeydown=e=>{
  if(e.key==='Enter'||e.key===' '){e.preventDefault();showOverview()}
};
$('closeOverview').onclick=()=>$('overview').close();

const keys=new Set(), touches=new Map();
const arrows={ArrowUp:'w',ArrowDown:'s',ArrowLeft:'a',ArrowRight:'d'};
const key=e=>arrows[e.key]||e.key.toLowerCase();
window.onkeydown=e=>{
  if(document.querySelector('.streetSheet[open]')||$('catBook')?.open||$('debugPanel').open||$('overview').open||$('addResident').open||e.target?.tagName==='INPUT'||e.isComposing)return;
  if(e.key==='Escape')stopTrip();
  keys.add(key(e));
};
window.onkeyup=e=>keys.delete(key(e));
window.onblur=()=>{keys.clear();touches.clear();viewPointers.clear()};
const pad=$('pad'), runToggle=$('runToggle');
let touchRun=false,runPointer=null;
function setRunPointer(id){
  runPointer=id;
  touchRun=id!==null;
  runToggle.setAttribute('aria-pressed',String(touchRun));
}
runToggle.onpointerdown=e=>{
  e.preventDefault();
  if(e.button!==0||runPointer!==null)return;
  runToggle.setPointerCapture(e.pointerId);
  setRunPointer(e.pointerId);
};
runToggle.onpointerup=runToggle.onpointercancel=runToggle.onlostpointercapture=e=>{
  if(e.pointerId===runPointer)setRunPointer(null);
};
runToggle.oncontextmenu=e=>e.preventDefault();
window.addEventListener('blur',()=>setRunPointer(null));
document.addEventListener('visibilitychange',()=>setRunPointer(null));
function steer(e){
  const r=pad.getBoundingClientRect();
  const x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;
  const radius=Math.hypot(x,y)/r.width;
  const direction=Math.abs(x)>Math.abs(y)?(x<0?'a':'d'):(y<0?'w':'s');
  touches.set(e.pointerId,radius<.10||radius>.62?'':direction);
}
pad.onpointerdown=e=>{pad.setPointerCapture(e.pointerId);steer(e)};
pad.onpointermove=e=>{if(touches.has(e.pointerId))steer(e)};
pad.onpointerup=pad.onpointercancel=pad.onlostpointercapture=e=>touches.delete(e.pointerId);
let yaw=0,pitch=0,facing;
const viewPointers=new Map();
const inspect={active:false,distance:3,targetDistance:3,focusHeight:1.58,blend:0};
let moveBasis,walking=false;
const ownerPlot=plots.find(p=>p.owner);
const residents=new Map(plots.filter(p=>people.has(p.id)).map(p=>[p.id.toLowerCase(),p]));

const notice=$('notice');
const travelButton=$('travel');
let trip=null;
const guideKey='xstreet2_start_guide_v1';
const findGuide=$('guideFind'),saveGuide=$('guideSave');
let guiding=true;
try{guiding=!['done','skipped'].includes(window.localStorage.getItem(guideKey))}catch{}
function highlightSearch(){
  if(!findGuide.hidden)$('guideAction').hidden=false;
}
function finishGuide(result){
  guiding=false;
  findGuide.hidden=saveGuide.hidden=true;
  try{window.localStorage.setItem(guideKey,result)}catch{}
}
if(guiding){
  findGuide.hidden=false;
  // Start the reading interval only once the loading screen fades out.
  window.addEventListener('street-ready',()=>setTimeout(highlightSearch,4400),{once:true});
  $('username').addEventListener('focus',highlightSearch);
  $('skipFind').onclick=$('skipSave').onclick=()=>finishGuide('skipped');
}

function setTrip(next){
  if(!!trip!==!!next)travelButton.textContent=next?'瞬移':'直达';
  trip=next;
}
function stopTrip(message=''){
  setTrip(null);
  notice.textContent=message;
}
function home(){
  stopTrip();
  pos.set(0,2.35,0);
  yaw=Math.atan2(ownerPlot.x,-ownerPlot.z-3);
  pitch=-.035;
}
$('home').onclick=home;
// The saved camera is independent of the "back to center" action.
const startKey='xstreet2_start_v1';
const offline=window.location?.protocol==='file:';
function readStart(){
  try{
    const raw=offline?window.localStorage.getItem(startKey):
      (document.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(startKey+'='))?.slice(startKey.length+1);
    if(!raw)return null;
    const p=JSON.parse(decodeURIComponent(raw));
    if(!p||![p.x,p.z,p.yaw,p.pitch].every(Number.isFinite)||
       Math.abs(p.pitch)>1||!lanes(p).length)return null;
    return p;
  }catch{return null}
}
let defaultStart=null;
function myHouse(){
  if(!defaultStart)return ownerPlot;
  let best=ownerPlot;
  for(const p of residents.values()){
    if(distance(p,defaultStart)<distance(best,defaultStart))best=p;
  }
  return best;
}
function restoreStart(){
  defaultStart=readStart();
  if(!defaultStart){home();return}
  pos.set(defaultStart.x,2.35,defaultStart.z);
  yaw=defaultStart.yaw;pitch=defaultStart.pitch;
}
function startLabel(point){
  let closest=null,range=6;
  for(const p of residents.values()){
    const d=distance(doorstep(p),point);
    if(d<=range){closest=p;range=d}
  }
  if(closest)return address(closest)+'（@'+closest.id+'）';
  if(distance(point,{x:0,z:0})<1)return '中心十字路口';
  const offset=(n,a,b)=>Math.abs(n)<.05?'':(n>0?a:b)+Math.abs(n).toFixed(1);
  return '道路（距中心 '+[offset(point.x,'向东','向西'),offset(point.z,'向南','向北')].filter(Boolean).join('、')+'）';
}
function atHouseDoor(){
  for(const p of residents.values()){
    if(!p.building&&!p.facility&&inVisitZone(p,pos,true))return true;
  }
  return false;
}
$('saveStart').onclick=()=>{
  if(!atHouseDoor()||!lanes(pos).length)return;
  stopTrip();
  keys.clear();touches.clear();
  const point={x:pos.x,z:pos.z,yaw,pitch};
  const raw=encodeURIComponent(JSON.stringify(point));
  try{
    // Local file pages do not support cookies. Only the standalone file uses this fallback.
    if(offline)window.localStorage.setItem(startKey,raw);
    else document.cookie=startKey+'='+raw+'; Max-Age=31536000; Path=/; SameSite=Lax'+
      (window.location.protocol==='https:'?'; Secure':'');
    const saved=readStart();
    if(!saved||Object.keys(point).some(k=>point[k]!==saved[k]))throw new Error('storage');
    defaultStart=saved;
    if(guiding&&!saveGuide.hidden)finishGuide('done');
    if(online&&browserId())bindHome(saved);
    notice.textContent='已设定 '+startLabel(saved)+' 为起始点';
  }catch{notice.textContent='未能保存起点，请允许浏览器本地存储'}
};


// Stand five units from the road axis, on the pavement facing the front door.
function doorstep(plot){
  const a=plot.turn*Math.PI/2;
  return {x:plot.x+12*Math.round(Math.sin(a)),z:plot.z+12*Math.round(Math.cos(a))};
}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const walkHalfWidth=5.8;
// Test only actual segments, including the 12-unit junction squares.
// Missing outer districts never create a traversable strip of grass.
function lanes({x,z}){
  const result=[];
  for(const horizontal of [true,false]){
    const along=horizontal?x:z,across=horizontal?z:x;
    const axis=Math.round(across/H)*H;
    if(Math.abs(across-axis)>walkHalfWidth+1e-9)continue;
    const from=Math.floor((along+walkHalfWidth)/H)*H;
    for(const start of [from,from-H]){
      if(along>start+H+walkHalfWidth)continue;
      const s=streets.get(horizontal?'h'+pointKey(start,axis):'v'+pointKey(axis,start));
      if(s)result.push(s);
    }
  }
  return result;
}
function roadRoute(start,end){
  const origin=lanes(start),target=lanes(end);
  if(!origin.length||!target.length)return null;
  if(origin.some(s=>target.includes(s)))return [end];
  const pending=new Set(),cost=new Map(),via=new Map();
  const relax=(node,length,prev)=>{
    if(length>=(cost.get(node)??Infinity))return;
    cost.set(node,length);via.set(node,prev);pending.add(node);
  };
  for(const s of origin)for(const n of [s.a,s.b])relax(n,distance(start,n),null);
  while(pending.size){
    let n;
    for(const item of pending)if(!n||cost.get(item)<cost.get(n))n=item;
    pending.delete(n);
    for(const next of n.links)relax(next,cost.get(n)+H,n);
  }
  let tail,best=Infinity;
  for(const s of target)for(const n of [s.a,s.b]){
    const d=cost.get(n)+distance(n,end);
    if(d<best){best=d;tail=n}
  }
  if(!tail)return null;
  const route=[end];
  for(let n=tail;n;n=via.get(n))route.unshift(n);
  return route;
}
function arrive(plot,end,flew,instant=false){
  pos.set(end.x,2.35,end.z);
  const target=Math.atan2(plot.x-end.x,end.z-plot.z);
  const delta=Math.atan2(Math.sin(target-yaw),Math.cos(target-yaw));
  const duration=.32+.96*Math.abs(delta)/Math.PI;
  const message=(flew?'已飞抵':'已到达')+' @'+plot.id+'　'+address(plot);
  if(instant){
    yaw=target;
    pitch=-.085;
    stopTrip(message);
    return;
  }
  setTrip({plot,end,turn:{yaw,pitch,delta,duration,elapsed:0,message}});
  notice.textContent=Math.abs(delta)<.001?message:(delta<0?'向左转':'向右转')+' · @'+plot.id;
}
function advanceTurn(turn,dt){
  turn.elapsed+=dt;
  const t=Math.min(1,turn.elapsed/turn.duration);
  const ease=t*t*(3-2*t);
  yaw=turn.yaw+turn.delta*ease;
  pitch=turn.pitch+(-.085-turn.pitch)*ease;
  if(t===1)stopTrip(turn.message);
}
function goToUser(value){
  const id=value.trim().replace(/^@/,'').trim().toLowerCase();
  const plot=residents.get(id);
  keys.clear();touches.clear();
  if(!plot){
    stopTrip(id?'未找到该用户，请核对用户名':'请输入用户名');
    return;
  }
  if(guiding){
    findGuide.hidden=true;
    saveGuide.hidden=false;
    if($('foldMap').getAttribute?.('aria-expanded')==='false')$('foldMap').click();
  }
  const end=doorstep(plot),route=roadRoute(pos,end);
  if(!route){arrive(plot,end,true);return}
  setTrip({plot,end,route});
  notice.textContent='步行前往 @'+plot.id;
}
const field=$('username'),list=$('matches'),dialog=$('addResident');
const clean=s=>s.trim().replace(/^@/,'').trim();
const norm=s=>clean(s).normalize('NFKC').toLowerCase();
function matches(value){
  const q=norm(value);
  if(!q)return [];
  const score=p=>[norm(p.id),norm(people.get(p.id).name||'')].reduce((best,s)=>
    Math.min(best,s===q?0:s.startsWith(q)?1:s.includes(q)?2:3),3);
  return [...residents.values()].map(p=>[p,score(p)]).filter(([,n])=>n<3)
    .sort((a,b)=>a[1]-b[1]).map(([p])=>p);
}
function closeList(){
  list.hidden=true;
  field.setAttribute('aria-expanded','false');
}
function choose(p){
  field.value='@'+p.id;
  closeList();
  document.activeElement?.blur();
  goToUser(p.id);
}
function suggest(){
  list.replaceChildren();
  for(const p of matches(field.value)){
    const button=document.createElement('button');
    button.type='button';
    button.textContent=(people.get(p.id).name||p.id)+'  @'+p.id;
    button.onclick=()=>choose(p);
    list.append(button);
  }
  list.hidden=!list.childElementCount;
  field.setAttribute('aria-expanded',String(!list.hidden));
  list.scrollTop=0;
}
field.oninput=suggest;
field.onfocus=()=>{keys.clear();stopTrip();suggest()};
$('goto').onkeydown=e=>{
  if(e.isComposing)return;
  if(e.key==='Escape'){closeList();field.focus();closeList();return}
  if(list.hidden||!['ArrowDown','ArrowUp'].includes(e.key))return;
  e.preventDefault();e.stopPropagation();
  const buttons=[...list.children],i=buttons.indexOf(e.target);
  (buttons[i+(e.key==='ArrowDown'?1:-1)]||field).focus();
};
document.addEventListener('pointerdown',e=>{if(!$('goto').contains(e.target))closeList()});
$('goto').onfocusout=e=>{if(e.relatedTarget&&!$('goto').contains(e.relatedTarget))closeList()};
$('goto').onsubmit=e=>{
  e.preventDefault();
  // The active trip owns its destination, even if the input text changes.
  if(trip){
    arrive(trip.plot,trip.end,false,true);
    return;
  }
  const id=clean(field.value);
  if(!id){stopTrip('请输入昵称或用户名');return}
  const found=matches(id),exact=residents.get(norm(id));
  if(exact||found.length===1){choose(exact||found[0]);return}
  if(found.length){suggest();return}
  closeList();field.blur();stopTrip();
  $('missing').textContent='街区里没有找到「'+id+'」。要添加这位用户吗？';
  $('handle').value=/^[\w]{1,15}$/.test(id)?id:'';
  $('error').textContent='';
  dialog.showModal();
};
$('cancelAdd').onclick=()=>dialog.close();

const taken=c=>plots.some(p=>p.x===c.x&&p.z===c.z);
const nextSlot=()=>freeSlot(plots,people);
// Only a new model may be fitted to the interior of its 22-unit cell.
// The west neighbor at (83,17) reaches x=94.188. Leave at least 0.3 units.
function fitNew(p,u){
  const root=model(p,u),b=new T.Box3().setFromObject(root);
  release(root);
  const extent=Math.max(p.x-b.min.x,b.max.x-p.x,p.z-b.min.z,b.max.z-p.z);
  if(!Number.isFinite(extent))throw new Error('房屋尺寸异常');
  p.fit=Math.min(1,10.5/extent);
}
const sessionKey='street2.additions.v2', additions=[];
function register(p,u){
  people.set(p.id,u);residents.set(norm(p.id),p);
  plots.push(p);additions.push(u);
  ensureDistrictFacilities(plots);
}
try{
  const saved=online?[]:JSON.parse(window.sessionStorage?.getItem(sessionKey)||'[]');
  for(const u of saved){
    if(!u||!validProfile(u,u.handle)||residents.has(norm(u.handle)))continue;
    if(excluded(u.handle))continue;
    const slot=u.slot;
    const original=Number.isInteger(slot?.zone)&&slot.zone>0&&slot.zone<=districts.length+saved.length
      &&districtLots(slot.zone).find(c=>c.x===slot.x&&c.z===slot.z&&!taken(c));
    const p={...(original||nextSlot()),id:u.handle};
    fitNew(p,u);extend(p.zone);register(p,u);
  }
}catch{ /* Local storage is optional. */ }
// Restore the matching values too, so a reload cannot lock in stale data.
for(const p of residents.values()){
  if(online){
    const user=people.get(p.id);
    // 进页时不为每栋 autoFit 房屋重建模型。附近房屋真正生成时再量尺寸。
    if(user.updated)profileCache.set(profileKey(p.id),{at:user.updated,user});
    continue;
  }
  try{
    const flag=localStorage.getItem('street2.question.'+norm(p.id));
    if(flag!==null)people.get(p.id).question=flag==='1';
  }catch{}
  const saved=lastSuccess(p.id);
  if(!saved||Date.now()>saved.at+refreshInterval)continue;
  const person=people.get(p.id);
  const {name,followers,avatar_url}=saved.user;
  if(classifyByFollowers(person.followers)!==classifyByFollowers(followers))fitNew(p,saved.user);
  Object.assign(person,{name,followers,avatar_url});
}
restoreStart();
const followGray=['localhost','127.0.0.1'].includes(location.hostname)&&
  new URLSearchParams(location.search).get('cod72')==='gray';
if(followGray)pos.set(-33,2.35,-3);
function removePlot(p){
  const it=active.get(p);
  if(it){scene.remove(it.root);release(it.root);it.tag?.remove();active.delete(p)}
  plots.splice(plots.indexOf(p),1);
  previous='';renderer.shadowMap.needsUpdate=true;
}
function saveAdditions(){
  if(online)return;
  try{window.sessionStorage.setItem(sessionKey,JSON.stringify(additions.map(u=>{
    const {zone,x,z}=residents.get(norm(u.handle));
    return {...u,slot:{zone,x,z}};
  })));return true}catch{return false}
}
const saveUnconfirmed='未能确认住户已保存，请刷新后搜索该用户再重试。';
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function logProfile(log,source){
  const bio=source.bioHan==null?'未知':source.bioHan?'是':'否';
  log({'返回账号':source.screen_name??'未返回','昵称':source.name??'未返回','简介含汉字':bio});
}
async function requestProfile(id,action,log){
  const visible=action==='refresh'?delay(1000):null;
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),online?30000:12000);
  try{
    if(online){
      const path='/api/'+action+'/'+encodeURIComponent(id);
      log({街区请求:'POST '+path});
      const r=await fetch(path,{method:'POST',headers:{'X-Street':'1'},signal:controller.signal});
      log({街区响应:'HTTP '+r.status});
      if(r.status===429)throw new RateLimited();
      const result=await r.json();
      const source=result.source;
      delete result.source;
      if(source?.path){
        for(const step of [source,source.homepage].filter(Boolean)){
          const prefix=step===source.homepage?'主页':'资料接口';
          const response=[step.status?'HTTP '+step.status:'',step.failure].filter(Boolean).join(' · ');
          log({[prefix+'请求']:'GET '+step.path,[prefix+'响应']:response||'未记录'});
          const bio=step.bioHan==null?'未知':step.bioHan?'是':'否';
          log({[prefix+'返回账号']:step.screen_name??'未返回',[prefix+'昵称']:step.name??'未返回',[prefix+'简介含汉字']:bio});
        }
      }else if(result.existing){
        log({资料请求:'已有住户，直接读取 D1'});
        logProfile(log,{screen_name:result.handle,name:result.name});
      }
      if(source?.homepage ? result.failed&&(source.status===429||source.homepage.status===429) : source?.status===429)
        throw new RateLimited(result.question);
      if(!r.ok)throw new Error(saveUnconfirmed);
      if(action==='add'&&!result.failed&&!result.ineligible){
        const lot=result.lot;
        if(result.saved!==true||!validProfile(result,id)||lot?.id!==result.handle||
           ![lot.x,lot.z,lot.turn].every(Number.isInteger)||lot.building||
           (!result.existing&&(!Number.isSafeInteger(result.updated)||result.updated<=0))){
          throw new Error(saveUnconfirmed);
        }
      }
      if(result.failed)throw Object.assign(new Error(result.reason),{question:result.question});
      if(result.image)avatars[result.avatar_url]=result.image;
      delete result.image;
      return result;
    }
    const path='https://api.fxtwitter.com/2/profile/'+encodeURIComponent(id);
    log({资料请求:'GET '+path});
    const response=await fetch(path,{signal:controller.signal,cache:'no-store'});
    log({资料响应:'HTTP '+response.status});
    if(response.status===429)throw new RateLimited();
    const body=await response.json();
    logProfile(log,profileSummary(body.user));
    if(body.reason==='suspended')throw new Error('账号已停用');
    if(response.status===404)throw new Error('账号不存在或不可用');
    if(!response.ok||!body.user)throw new Error('资料接口暂不可用');
    const {screen_name:handle,name,followers,avatar_url}=body.user;
    if(typeof handle!=='string'||handle.toLowerCase()!==id.toLowerCase())throw new Error('账号不匹配');
    const eligible=profileEligible(body.user,id,data.me.handle);
    if(eligible===null)throw new Error('资料不完整，无法核实昵称或简介');
    if(!eligible)return {ineligible:true,reason:'昵称和简介均无汉字'};
    const u={handle,name,followers,avatar_url};
    if(!validProfile(u,id))throw new Error('账号或资料字段不完整');
    return u;
  }catch(err){
    log({失败原因:err.name==='AbortError'?'请求超时':err instanceof SyntaxError?'响应无法解析':err.message});
    throw err;
  }finally{
    clearTimeout(timer);
    await visible;
  }
}
function setReading(reading){
  $('handle').disabled=$('cancelAdd').disabled=$('confirmAdd').disabled=reading;
  $('confirmAdd').textContent=reading?'正在读取资料…':'添加';
}
dialog.oncancel=e=>{if($('confirmAdd').disabled)e.preventDefault()};
async function addResident(id,log){
  stopTrip();
  keys.clear();touches.clear();viewPointers.clear();
  $('error').textContent='';
  setReading(true);
  let u;
  try{
    u=await requestProfile(id,'add',log);
    if(u.ineligible){
      $('error').textContent='未能添加 @'+id+'，'+u.reason+'。';
      log({保存:'未保存',页面提示:$('error').textContent});
      return;
    }
    if(!validProfile(u,id)||(online&&!u.lot))throw new Error('资料不完整');
  }catch(err){
    $('error').textContent=err instanceof RateLimited?rateMessage:
      err.message===saveUnconfirmed?saveUnconfirmed:'接口问题读不到用户数据，稍后再试。';
    log({保存:err.message===saveUnconfirmed?'未确认':'未保存',页面提示:$('error').textContent});
    return;
  }finally{
    setReading(false);
  }

  // The Worker assigns the actual lot only after checking the profile.
  dialog.close();closeList();
  const {lot:assigned,existing,saved,...user}=u;
  const lot={...(online?assigned:nextSlot()),id:user.handle};
  log({保存:online?(existing?'D1 已有住户':'D1 回读确认成功'):'等待本地建成',地块:address(lot)});
  if(online&&taken(lot)){log({结果:'地块状态变化，刷新页面'});location.reload();return}
  try{
    if(!existing||lot.autoFit)fitNew(lot,user);
  }catch{
    notice.textContent=online?'住户已保存，房屋加载失败，请刷新后重试。':'房屋加载失败，请重试。';
    log({页面提示:notice.textContent});
    return;
  }
  extend(lot.zone||4);
  if(existing){
    // Another visitor added this resident since this page loaded.
    register(lot,user);
    previous='';
    choose(lot);
    log({导航:'前往已有房屋',页面提示:notice.textContent});
    return;
  }

  const sign={...lot,building:true};
  delete sign.fit;
  plots.push(sign);
  const end=doorstep(lot);
  pos.set(end.x,2.35,end.z);yaw=-lot.turn*Math.PI/2;pitch=-.08;
  notice.textContent='正在建造 @'+lot.id+' · '+address(lot);
  previous='';
  renderStreet();
  log({导航:'已跳转至门口',建造牌:active.has(sign)?'已出现':'未加载',建造提示:notice.textContent});
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  await delay(1200);
  // Replace the sign and draw the registered house before reporting success.
  register(lot,user);
  removePlot(sign);
  log({建造牌:'已出现 → 已撤下'});
  if(!online)try{
    window.localStorage.removeItem(exclusionKey(lot.id));
    localStorage.setItem('street2.question.'+norm(lot.id),'0');
  }catch{}
  rememberProfile(user);
  const stored=saveAdditions();
  if(!online)log({保存:stored?'本标签页保存成功':'本标签页保存失败'});
  renderStreet();
  notice.textContent='已添加 @'+lot.id+' · '+address(lot);
  log({结果:active.has(lot)?'住宅已加载':'住宅已登记，当前未加载',页面提示:notice.textContent});
}
$('addForm').onsubmit=e=>{
  e.preventDefault();
  if($('confirmAdd').disabled)return;
  const raw=$('handle').value,id=clean(raw);
  const log=record('添加住户',raw,{搜索原文:JSON.stringify(field.value),导航:'未跳转',建造牌:'未出现'});
  const reject=message=>{ $('error').textContent=message;log({保存:'未保存',页面提示:message}) };
  if(!/^\w{1,15}$/.test(id)){reject('请填入 1–15 位英文字母、数字或下划线组成的 X 用户名。');return}
  if(residents.has(norm(id))){dialog.close();choose(residents.get(norm(id)));log({导航:'前往已有房屋',保存:'已存在',页面提示:notice.textContent});return}
  if(plots.some(p=>p.building)){reject('请等待当前房屋建造完成。');return}
  addResident(id,log);
};
function advanceTrip(dt){
  if(trip.turn){advanceTurn(trip.turn,dt);return}
  const {plot,end,route}=trip;
  const next=route[0],remaining=distance(pos,next);
  if(remaining<.001){
    route.shift();
    if(!route.length)arrive(plot,end,false);
    return;
  }
  const dx=next.x-pos.x,dz=next.z-pos.z;
  const step=Math.min(1,dt*16/remaining);
  
  move(dx*step,dz*step);
  if(dt>0&&distance(pos,next)>=remaining){arrive(plot,end,true);return}
  const angle=Math.atan2(dx,-dz);
  const blend=1-Math.exp(-dt*7);
  yaw+=Math.atan2(Math.sin(angle-yaw),Math.cos(angle-yaw))*blend;
  pitch+=(-.045-pitch)*blend;
}
function streetOrbit(){
  return kaya&&!battle.active&&!battle.airborne&&!battle.altitude&&!tram.busy&&
    !updateCats.pet&&!kaya.crouch&&!followGray;
}
function fullDistance(){
  // Allow for the model's depth as well as its projected half-width.
  const halfTan=Math.tan(T.MathUtils.degToRad(camera.fov/2));
  return Math.max(camera.aspect<1?3.36:2.95,.98+Math.max(1.12,.58/camera.aspect)/halfTan);
}
function beginInspect(){
  if(inspect.active||walking||!streetOrbit())return;
  if(!inspect.blend)inspect.distance=camera.aspect<1?3.36:2.95;
  inspect.targetDistance=fullDistance();
  inspect.active=true;
}
function zoomInspect(scale){
  inspect.targetDistance=T.MathUtils.clamp(inspect.targetDistance*scale,.64,fullDistance());
}
function updateInspect(dt,moving){
  walking=!!moving;
  const available=streetOrbit();
  if(!available||moving||trip)inspect.active=false;
  if(!moving||!available)moveBasis=undefined;
  const normal=camera.aspect<1?3.36:2.95;
  if(!available){
    Object.assign(inspect,{distance:normal,targetDistance:normal,focusHeight:1.58,blend:0});
    return;
  }
  if(moveBasis!==undefined||(!inspect.active&&inspect.blend&&!trip)){
    const delta=facing-yaw;
    yaw+=Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-12*dt));
  }
  if(!inspect.active&&!inspect.blend){
    inspect.distance=inspect.targetDistance=normal;
    return;
  }
  const ease=(from,to)=>{
    const value=T.MathUtils.damp(from,to,10,dt);
    return Math.abs(value-to)<.0005?to:value;
  };
  if(inspect.active)zoomInspect(1);
  else{
    inspect.targetDistance=normal;
    if(!trip)pitch=ease(pitch,0);
  }
  inspect.distance=ease(inspect.distance,inspect.targetDistance);
  const close=1-T.MathUtils.smoothstep(inspect.distance,.64,2.45);
  const detail=T.MathUtils.clamp(1.62+pitch*1.65,.14,1.68);
  inspect.focusHeight=ease(inspect.focusHeight,inspect.active?T.MathUtils.lerp(.9,detail,close):1.58);
  inspect.blend=ease(inspect.blend,inspect.active?1:0);
  if(!inspect.active&&!inspect.blend){
    inspect.distance=normal;
    inspect.focusHeight=1.58;
  }
}
const span=(a,b)=>Math.max(4,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY));
view.onpointerdown=e=>{
  if(document.querySelector('dialog[open]')||viewPointers.size>=2||e.button!==0)return;
  stopTrip();
  view.setPointerCapture(e.pointerId);
  viewPointers.set(e.pointerId,e);
};
view.onpointermove=e=>{
  const last=viewPointers.get(e.pointerId);
  if(!last)return;
  if(document.querySelector('dialog[open]')){viewPointers.clear();return}
  viewPointers.set(e.pointerId,e);
  if(viewPointers.size===2){
    const other=[...viewPointers.values()].find(p=>p.pointerId!==e.pointerId);
    if(e.pointerType==='touch'&&other.pointerType==='touch'&&streetOrbit()){
      beginInspect();
      if(inspect.active)zoomInspect(span(last,other)/span(e,other));
    }
    return;
  }
  const delta=(e.clientX-last.clientX)*.005,dy=(last.clientY-e.clientY)*.004;
  if(tram.look(delta,dy)){previous='';return}
  if(delta)beginInspect();
  if(moveBasis!==undefined)moveBasis+=delta;
  yaw+=delta;
  pitch=T.MathUtils.clamp(pitch+dy,-1,1);
};
// The remaining pointer already holds its latest pinch position.
view.onpointerup=view.onpointercancel=view.onlostpointercapture=e=>viewPointers.delete(e.pointerId);
view.addEventListener('wheel',e=>{
  if(!inspect.active||!streetOrbit()||document.querySelector('dialog[open]'))return;
  e.preventDefault();
  const unit=e.deltaMode===1?16:e.deltaMode===2?innerHeight:1;
  zoomInspect(Math.exp(T.MathUtils.clamp(e.deltaY*unit*.0016,-3,3)));
},{passive:false});

function move(dx,dz){
  const x=battle.active?pos.x+dx:tram.limitMove(pos,'x',pos.x+dx);
  if(lanes({x,z:pos.z}).length)pos.x=x;
  const z=battle.active?pos.z+dz:tram.limitMove(pos,'z',pos.z+dz);
  if(lanes({x:pos.x,z}).length)pos.z=z;
}
let last=performance.now(),firstPaint=true;
const screenButton=$('fullscreen');
const page=document.documentElement;
const nativeScreen=()=>document.fullscreenElement||document.webkitFullscreenElement;
let menuSnapshot;
function syncScreen(){
  if(nativeScreen())page.classList.remove('compact');
  const compact=page.classList.contains('compact');
  const expanded=!!nativeScreen()||compact;
  if(expanded!==!!menuSnapshot){
    // Logo fullscreen should start with the radar visible. Only restore panels we managed.
    const menus=menuSnapshot?.menus??[$('foldSearch'),$('foldMap'),$('fxOpen')].filter(
      button=>button.id!=='foldMap'||!$('streetIntro')
    );
    const states=menus.map(b=>b.getAttribute('aria-expanded')==='true');
    const dialogs=[...document.querySelectorAll('dialog[open]')];
    if(expanded)menuSnapshot={menus,states,dialogs};
    menus.forEach((b,i)=>{
      if(states[i]!==(!expanded&&menuSnapshot.states[i]))b.click();
    });
    for(const d of dialogs)d.close();
    if(!expanded){
      for(const d of menuSnapshot.dialogs)d.showModal();
      menuSnapshot=null;
    }
  }
  screenButton.textContent=expanded?'恢复':'全屏';
  screenButton.setAttribute('aria-pressed',String(expanded));
  $('battleFullscreen').textContent=expanded?'退全屏':'全屏';
  $('battleFullscreen').setAttribute('aria-pressed',String(expanded));
  $('screenHint').hidden=!compact;
  previous='';
}
screenButton.onclick=$('battleFullscreen').onclick=async()=>{
  if(nativeScreen()){
    try{await (document.exitFullscreen||document.webkitExitFullscreen).call(document)}
    catch{notice.textContent='请用系统返回手势或 Esc 退出全屏'}
  }else if(page.classList.contains('compact')){
    page.classList.remove('compact');
  }else{
    const enter=page.requestFullscreen||page.webkitRequestFullscreen;
    if(!enter)page.classList.add('compact');
    else{
      try{await enter.call(page)}
      catch{page.classList.add('compact')}
    }
  }
  syncScreen();
};
syncScreen();
for(const event of ['fullscreenchange','webkitfullscreenchange']){
  document.addEventListener(event,syncScreen);
}
window.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&page.classList.contains('compact')){
    page.classList.remove('compact');syncScreen();
  }
});
const classic=createBattle({testing:battleTest,onWin:()=>award('win'),submitBattle:online?submitBattle:null,scene,camera,view,pos,nodes,streets,districts,people,plots,me:data.me,showPortrait,lanes,distance,H,
  strongCamo:()=>fx.battleModel!==false,
  getKaya:()=>kaya,getYaw:()=>yaw,
  face(angle){yaw=angle},
  onDrop(angle){yaw=angle;pitch=0;previous=''},
  resetControls(){
    renderFx.revision++;
    stopTrip();keys.clear();touches.clear();setRunPointer(null);
    viewPointers.clear();visit=null;previous='';
  }
});
$('battleStart').onclick=classic.startBattle;
const wanted=createWanted({showPortrait,submitRogue:online?submitRogue:null,fetchRogue:online?fetchRogue:null,scene,pos,camera,view,distance,lanes,roadRoute,move,
  doors:()=>Array.from(residents.values(),doorstep),hero:()=>kaya,
  heading:()=>yaw,
  enter(){
    const saved=[pos.clone(),yaw,pitch,facing];
    function reset(){
      stopTrip();keys.clear();touches.clear();viewPointers.clear();setRunPointer(null);
      previous='';visit=null;renderFx.revision++;
    }
    reset();pos.set(0,2.35,0);yaw=pitch=0;
    return ()=>{reset();pos.copy(saved[0]);[,yaw,pitch,facing]=saved};
  }
});
const battle={
  get active(){return wanted.active||classic.active},
  get finished(){return wanted.paused||classic.finished},
  get airborne(){return classic.airborne},
  get altitude(){return classic.altitude},
  updateBattle(dt){if(wanted.active)wanted.step(dt);else classic.updateBattle(dt)},
  drawMap:classic.drawMap,
  syncCombat(){if(wanted.active)wanted.pose();else classic.syncCombat()}
};
const [genderCache,npcLines]=await Promise.all([
  loadStreet('./npc-gender.json').catch(() => ({})),
  loadStreet('./npc-lines.json').catch(() => ({}))
]);
const crowd=neighbors(scene,residents,active,genderCache,npcLines,people,npcPortrait);
let afterTram=0;
function streetContext(minute,playerAction){
  const time=minute<360||minute>=1140?'夜晚':minute>=1020?'黄昏':'白天';
  return {time,playerAction};
}
window.neighborStats=crowd.stats;
const updateCats=createStreetCats(T,scene,streets,active,plots,()=>stepContext);
const book=document.createElement('dialog');
book.id='catBook';
book.innerHTML='<div><strong>街猫图鉴</strong><span></span><button>关闭</button></div><section></section>';
document.body.append(book);
book.querySelector('button').onclick=()=>book.close();
const menu=$('streetMenu'),wall=$('wall');
$('menuOpen').onclick=()=>{
  $('fxClose').click();
  menu.showModal();
};
document.querySelectorAll('[data-dismiss]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
menu.addEventListener('click',e=>{
  if(e.target.closest('button') && e.target!==$('clockReset')&&!e.target.closest('#skinOptions'))menu.close();
},true);

function selectMinute(minute){
  debugMinute=minute;
  lastMinute=-1;
  try{
    if(minute===null)localStorage.removeItem(clockKey);
    else localStorage.setItem(clockKey,String(minute));
  }catch{}
}
slider.oninput=()=>selectMinute(slider.valueAsNumber);
$('clockReset').onclick=()=>selectMinute(null);

const honors={
  cats:['撸猫达人','在街区靠近猫，点击「撸猫」并等动作完成。点亮猫图鉴中的全部图片后，在图鉴里点击「获得荣誉」。'],
  win:['今晚吃鸡','从菜单进入吃鸡，在一局中存活到最后，结算排名第 1 即可自动获得。']
};
const dates=new Map();
function earnedAt(id){
  try{
    const saved=Number(localStorage.getItem('street.honor.'+id));
    if(saved>0)return saved;
  }catch{}
  return dates.get(id);
}
function award(id){
  if(earnedAt(id))return false;
  const now=Date.now();
  dates.set(id,now);
  try{localStorage.setItem('street.honor.'+id,String(now))}catch{}
  return true;
}
function medal(id,earned){
  const cat=id==='cats';
  const shape=cat?'M15 55Q8 39 14 12L36 23Q50 19 64 23L86 12Q92 39 85 55Q82 81 50 84Q18 81 15 55Z':
    'M50 5L90 21V48Q88 79 50 95Q12 79 10 48V21Z';
  const ribbon='M28 67L19 106L37 99L46 111L54 76Z M72 67L81 106L63 99L54 111L46 76Z';
  const icon=cat?
    '<path fill="#ffc05a" d="M25 49L23 29L39 37Q50 34 61 37L77 29L75 49C85 82 15 82 25 49"/><path stroke="#813817" stroke-width="4" d="M45 38L47 43M55 38L53 43M37 51V54M63 51V54"/><path fill="#fff2cf" d="M50 58Q30 53 36 65Q50 76 64 65Q70 53 50 58"/><path fill="#813817" d="M44 57H56L50 63Z"/>':
    '<path fill="#fff4cf" stroke="#70311f" stroke-width="2" d="M46 47L31 61C21 56 18 71 28 70C29 80 43 76 39 67L54 53Z"/><path fill="#ed7025" stroke="#782919" stroke-width="3" d="M37 51C42 42 40 24 60 23C84 22 85 55 62 57L47 62Z"/><path stroke="#ffd98c" stroke-width="5" fill="none" d="M50 40Q53 30 62 31"/>';
  return '<svg viewBox="0 0 100 114" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round">'+
    (earned?'<path fill="#ba3940" d="'+ribbon+'"/><path fill="#ffda75" stroke="#b76a20" stroke-width="4" d="'+shape+'"/><path transform="translate(7 7) scale(.86)" fill="'+(cat?'#185c56':'#872b36')+'" d="'+shape+'"/>'+icon:
      '<g fill="#888" stroke="#888" stroke-width="4"><path d="'+ribbon+'"/><path d="'+shape+'"/></g>')+'</svg>';
}
$('openWall').onclick=()=>{
  const medals=$('medals'),info=$('honorInfo');
  medals.replaceChildren();
  info.textContent='点击勋章查看获得条件';
  for(const [id,[name,rule]] of Object.entries(honors)){
    const time=earnedAt(id),button=document.createElement('button');
    button.id='badge-'+id;
    button.classList.toggle('earned',!!time);
    button.innerHTML=medal(id,time)+name+'<small>'+(time?'已获得':'未获得')+'</small>';
    button.onclick=()=>{
      for(const b of medals.children)b.setAttribute('aria-pressed',String(b===button));
      info.textContent=rule+(time?'\n获得时间 '+new Date(time).toLocaleString('zh-CN',{dateStyle:'long',timeStyle:'medium',hour12:false}):'');
    };
    medals.append(button);
  }
  wall.showModal();
};
const openBook=$('openBook'),claim=document.createElement('button');
claim.id='claim';
claim.textContent='获得荣誉';
const collectionFull=()=>updateCats.collection.length>0&&updateCats.collection.every(({mesh})=>hasPetted(mesh.name));
claim.onclick=()=>{
  claim.remove();
  if(collectionFull()&&award('cats'))$('congrats').showModal();
};
const portraits=new Map();
function makePortraits(){
  const studio=new T.Scene(),cam=new T.OrthographicCamera(-.69,.69,.49,-.49,.1,10);
  const light=new T.DirectionalLight(0xfff6e8,2);
  light.position.set(3,5,4);
  studio.add(light,new T.HemisphereLight(0xffffff,0xffe1cb,2));
  cam.position.set(1.65,1.12,1.78);
  cam.lookAt(0,.36,0);
  const preview=new T.WebGLRenderer({alpha:true,antialias:true});
  preview.setSize(320,228);
  const mask=document.createElement('canvas');
  mask.width=320;
  mask.height=228;
  const ctx=mask.getContext('2d');
  for(const {mesh} of updateCats.collection){
    const model=mesh.clone();
    model.geometry=updateCats.previewGeometry;
    model.visible=true;
    model.position.set(0,0,0);
    model.rotation.set(0,0,0);
    model.children.filter(o=>o.isSprite).forEach(o=>o.visible=false);
    studio.add(model);
    preview.render(studio,cam);
    // Keep only the thumbnail's alpha channel for undiscovered cats.
    ctx.globalCompositeOperation='copy';
    ctx.drawImage(preview.domElement,0,0);
    ctx.globalCompositeOperation='source-in';
    ctx.fillStyle='#888e91';
    ctx.fillRect(0,0,mask.width,mask.height);
    portraits.set(mesh.name,{color:preview.domElement.toDataURL(),silhouette:mask.toDataURL()});
    studio.remove(model);
    model.dispose();
  }
  preview.dispose();
  preview.forceContextLoss();
}
openBook.onclick=()=>{
  if(!portraits.size)makePortraits();
  const entries=updateCats.collection;
  book.querySelector('span').textContent='已撸 '+entries.filter(c=>hasPetted(c.mesh.name)).length+' / '+entries.length;
  book.querySelector('section').innerHTML=entries.map(({mesh,zone})=>{
    const portrait=portraits.get(mesh.name);
    if(!hasPetted(mesh.name))return '<article><img alt="" src="'+portrait.silhouette+'">未解锁</article>';
    return '<article><img alt="" src="'+portrait.color+'"><b>'+mesh.name+'</b> · '+zone+'区<em>♥ 已撸</em></article>';
  }).join('');
  claim.remove();
  if(collectionFull()&&!earnedAt('cats'))book.querySelector('span').after(claim);
  book.showModal();
};
const petButton=document.createElement('button');
petButton.id='petCat';
petButton.type='button';
petButton.textContent='撸猫';
petButton.hidden=true;
petButton.onclick=()=>{
  if(battle.active||tram.busy||trip||!kaya||!updateCats.requestPet())return;
  petButton.hidden=true;
  quietSteps();
};
document.body.append(petButton);
function departureBell(){
  const ctx=stepContext;
  if(ctx?.state!=='running'||document.hidden)return;
  const now=ctx.currentTime;
  for(const [delay,hz] of [[0,1175],[.15,1568]]){
    const tone=ctx.createOscillator(),gain=ctx.createGain(),t=now+delay;
    tone.frequency.value=hz;
    gain.gain.setValueAtTime(0,t);
    gain.gain.linearRampToValueAtTime(.095,t+.006);
    gain.gain.exponentialRampToValueAtTime(.0001,t+.38);
    tone.connect(gain).connect(ctx.destination);
    tone.start(t);
    tone.stop(t+.39);
  }
}
const tram=sightseeing(scene,departureBell,updateCats.blocksTram,renderFx.vehicleFinish);
window.streetTrams=()=>tram.cars.map(({id,state,station,direction,position:{x,z},stops})=>
  ({id,state,station,direction,x,z,stops:stops.map(stop=>stop.slice())}));
const tramMenu=$('tramSeats'),tramAction=$('tramAction');
tramAction.onclick=()=>tram.interact();
let lastIdlePaint=0;
function frame(now){
  // A 2D context can recover later than WebGL.
  if(restoreFrames>0 && --restoreFrames===0 && restoreCanvasTextures()){
    renderFx.revision++;previous='';resumeDraw=true;
  }
  const clockChanged=updateClock();
  if(clockChanged)kaya?.lighting(darkness);
  if(clockChanged && menu.open || resumeDraw){
    resumeDraw=false;
    skyline?.userData?.renderRoadMirror?.(renderer,scene,camera);
    crowd.layout(camera,hudBounds());renderer.render(scene,camera);
  }
  const dt=Math.min((now-last)/1000,.1); last=now;
  if(document.querySelector('.streetSheet[open]')||$('catBook')?.open||$('debugPanel').open||$('overview').open){quietSteps();requestAnimationFrame(frame);return}
  const down=k=>Number(!battle.finished&&((k==='shift'&&touchRun)||keys.has(k)||[...touches.values()].includes(k)));
  // A click takes priority over a held pad or keyboard direction.
  const petting=updateCats.pet&&!battle.active&&!trip;
  const f=petting?0:down('w')-down('s'),s=petting?0:down('d')-down('a');
  const x0=pos.x,z0=pos.z;
  if(f||s)stopTrip();
  const riding=tram.busy;
  if(riding)stopTrip();
  else if(trip)advanceTrip(dt);
  else if(f||s){
    const fast=down('shift');
    const speed=wanted.active?wanted.speed:battle.airborne?2.4:kaya?(fast?5.4:1.68):(fast?19:8);
    const stride=dt*speed/Math.hypot(f,s);
    // Keep the input axes stable while the camera swings behind a sideways step.
    if(inspect.active&&streetOrbit())moveBasis=yaw;
    const axis=moveBasis??yaw;
    move(stride*(f*Math.sin(axis)+s*Math.cos(axis)),stride*(-f*Math.cos(axis)+s*Math.sin(axis)));
  }
  tram.update(dt,pos,yaw,!!(kaya&&(f||s)),battle.active,s,f);
  if(riding||tram.busy){
    previous='';
    const label=tram.action;
    tramMenu.hidden=!label;
    if(tramAction.textContent!==label)tramAction.textContent=label;
  }
  let playerAction="站着";
  if(kaya){
    if(riding&&!tram.busy)kaya.tramPose(0,null,false);
    const dist=riding||tram.busy?tram.stride:battle.airborne?0:Math.hypot(pos.x-x0,pos.z-z0);
    if(facing===undefined||battle.active||tram.busy)facing=tram.state==='ride'?tram.facing:yaw;
    else if(dist>.00001&&!riding){
      const target=Math.atan2(pos.x-x0,z0-pos.z);
      const delta=target-facing;
      facing+=Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-16*dt));
    }
    const run=!riding&&((f||s)?!!down('shift'):dist>dt*3);
    if(riding&&!tram.busy)afterTram=4;
    else afterTram=Math.max(0,afterTram-dt);
    if(tram.busy)playerAction='坐观光车';
    else if(afterTram)playerAction='刚下观光车';
    else if(dist>.00001)playerAction=run?'跑步':'走路';
    if(dist<=.00001)quietSteps();
    if(kaya.step(Math.min(dist,dt*5.4),dt,run,footfall))previous='';
  }
  if(battle.active){
    if(!battle.finished){battle.updateBattle(dt);previous=''}
  }
  else tickVisit(now);
  const catsMoved=updateCats(dt,pos,battle.active,!!kaya&&!tram.busy&&!trip&&!followGray,tram.cars,camera);
  const nearby=updateCats.nearby;
  petButton.hidden=!nearby;
  if(nearby)petButton.title=nearby.name+' · 友好度 '+nearby.userData.friendship;
  if(kaya?.pet(updateCats.pet,pos,facing,dt,battle.active||tram.busy))previous='';
  if(followGray&&!battle.active)previous='';
  updateInspect(dt,f||s||riding);
  kaya?.animate(dt,tram.state==='ride',battle.active,tram.busy);
  // Idle breathing and blinks only need a redraw, not a new street pass.
  const idlePaint=kaya&&now-lastIdlePaint>=1000/30;
  if(idlePaint)lastIdlePaint=now;
  const changed=crowd.update(pos,dt,!!kaya&&!battle.active&&!tram.busy,streetContext(lastMinute,playerAction));
  renderStreet(catsMoved||idlePaint||changed);
  requestAnimationFrame(frame);
}
// One depth-tested batch, restricted to known flat road surfaces.
const contactPaint=new T.MeshBasicMaterial({color:0x141922,transparent:true,opacity:.42,depthWrite:false});
contactPaint.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec2 contactUV;\n'+shader.vertexShader.replace('#include <begin_vertex>','contactUV=uv;\n#include <begin_vertex>');
  shader.fragmentShader='varying vec2 contactUV;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
    diffuseColor.a*=1.-smoothstep(.07,.49,length(contactUV-.5));
    #include <opaque_fragment>
  `);
};
const contacts=new T.InstancedMesh(new T.PlaneGeometry().rotateX(-Math.PI/2),contactPaint,14);
contacts.frustumCulled=false;contacts.visible=false;scene.add(contacts);
const shadowTransform=new T.Matrix4(),shadowSize=new T.Vector3();
function groundSpot(p,angle,cat=false){
  const dx=Math.abs(p.x-H*Math.round(p.x/H)),dz=Math.abs(p.z-H*Math.round(p.z/H));
  if(Math.min(dx,dz)>3.65||p.y<-.02||p.y>.105||!lanes(p).length)return;
  const weight=1-T.MathUtils.smoothstep(p.y,.022,.105);
  shadowSize.set(cat?.38:.23,1,cat?.61:.34).multiplyScalar(weight);
  shadowTransform.makeRotationY(angle).scale(shadowSize).setPosition(p.x,.021,p.z);
  contacts.setMatrixAt(contacts.count++,shadowTransform);
}
function placeContacts(){
  contacts.count=0;
  if(!battle.altitude&&!tram.busy)kaya?.visitSoles(groundSpot);
  for(const {mesh} of updateCats.collection){
    if(mesh.visible&&!mesh.userData.mode&&mesh.position.distanceToSquared(camera.position)<81)
      groundSpot(mesh.position,mesh.rotation.y,true);
  }
  contacts.visible=contacts.count>0;
  contacts.instanceMatrix.needsUpdate=true;
}
function renderStreet(redraw=false){
  const state=[pos.x,pos.z,yaw,pitch,inspect.distance,inspect.focusHeight,inspect.blend,innerWidth,innerHeight].join(',');
  if(state===previous&&redraw){placeContacts();crowd.layout(camera,hudBounds());renderer.render(scene,camera)}
  if(state!==previous){
    const lift=battle.altitude;
    if(kaya){
      const lateral=Math.min(Math.abs(pos.x-H*Math.round(pos.x/H)),Math.abs(pos.z-H*Math.round(pos.z/H)));
      const orbit=!battle.active&&!tram.busy&&!lift;
      const angle=tram.state==='ride'?tram.facing:yaw;
      kaya.follow(camera,pos,angle,pitch,lift+tram.height+.16*T.MathUtils.smoothstep(lateral,3.8,4.22),
        orbit?facing:angle,orbit,inspect);
    }else{
      camera.position.copy(pos);
      camera.rotation.set(pitch,-yaw,0,'YXZ');
    }
    // Loopback-only observation camera. Follow the live mesh, never move it.
    const gray=updateCats.gray;
    if(followGray&&!battle.active&&gray?.visible){
      const p=gray.position;
      const aboveRail=gray.userData.mode==='二楼';
      camera.position.set(p.x-(aboveRail ? .55 : 1.15),p.y+(aboveRail?2.45:1.22),p.z+(aboveRail?1.45:2.25));
      camera.lookAt(p.x,p.y+.31,p.z);
    }
    if(lift>0){
      // Keep the canopy above Kaya in frame, then ease into the ground camera.
      const blend=T.MathUtils.smoothstep(lift,0,14);
      const back=(innerWidth<innerHeight?10:8)+lift*.16;
      if(!kaya)camera.position.y+=lift;
      camera.position.lerp(new T.Vector3(pos.x-back*Math.sin(yaw),lift+2.9+back*.85,pos.z+back*Math.cos(yaw)),blend);
      camera.quaternion.slerp(new T.Quaternion().setFromEuler(new T.Euler(-.72,-yaw,0,'YXZ')),blend);
      kaya?.parachute();
    }
    battle.syncCombat();
    if(kaya)tram.pose(kaya,camera,yaw);
    lawn.position.set(Math.round(pos.x/8)*8,-.03,Math.round(pos.z/8)*8);
    skyline.position.set(pos.x-T.MathUtils.clamp(pos.x*.05,-6,6),0,pos.z-T.MathUtils.clamp(pos.z*.05,-6,6));
    stream();updateSun();
    if(kaya){
      let nearest=36;
      if(darkness&&!lift)for(const {lamps} of active.values()){
        if(lamps)for(const lamp of lamps)nearest=Math.min(nearest,(lamp.x-pos.x)**2+(lamp.z-pos.z)**2);
      }
      kaya.lighting(darkness,1-T.MathUtils.smoothstep(nearest,1,36));
    }
    selectDetail(camera,view.height,lift>0);placeContacts();
    // Keep the street visible from above even on the shortest view preset.
    if(lift){scene.fog.near=range.near+lift;scene.fog.far=range.far+lift}
    skyline.userData.renderRoadMirror(renderer,scene,camera);crowd.layout(camera,hudBounds());renderer.render(scene,camera);
    if(lift){scene.fog.near=range.near;scene.fog.far=range.far}
    hud();previous=state;
    if(firstPaint){
      firstPaint=false;
      $('status').textContent='';
      requestAnimationFrame(()=>setTimeout(()=>window.dispatchEvent(new Event('street-ready')),900));
    }
  }
}
window.streetStats=()=>({inspect:{...inspect},cameraDistance:kaya?.cameraDistance(camera),tram:tram.state,kaya:!!kaya,skin:kaya?.skin,loadedSkins:kaya?.loadedSkins,facing:kaya?.facing,petSeconds:updateCats.elapsed||0,crouch:kaya?.crouch||0,x:pos.x,z:pos.z,yaw,pitch,unloaded,roads:[...active.keys()].filter(p=>!p.id).length,
  ids:[...active.keys()].map(p=>p.id).filter(Boolean),geometries:renderer.info.memory.geometries});
let introBuilt=0;
let introNeed=0;
for(const p of [...roads,...plots]){
  const d=Math.hypot(pos.x-p.x,pos.z-p.z);
  if(!active.get(p) && d<range.load) introNeed++;
}
setIntroDetail('正在加载附近的道路和房屋 0 / '+introNeed);
await yieldPaint();
while(document.getElementById('streetIntro')){
  const built=stream(2);
  introBuilt+=built;
  setIntroDetail('正在加载附近的道路和房屋 '+Math.min(introBuilt,introNeed)+' / '+introNeed);
  await yieldPaint();
  if(built<2) break;
}
setIntroDetail('正在绘制街区画面');
await yieldPaint();

// Don't hide the intro before Kaya is in the first frame. On a slow network
// let the street open after a bounded wait and switch when the model arrives.
if(kayaTask){
  let started=false;
  function startStreet(){
    if(started)return;
    started=true;
    clearTimeout(deadline);
    requestAnimationFrame(frame);
  }
  const deadline=setTimeout(startStreet,12000);
  kayaTask.then(startStreet);
}else requestAnimationFrame(frame);
