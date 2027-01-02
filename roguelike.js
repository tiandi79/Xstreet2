import {axes,contact,overlap} from './rogue-collision.js';
import * as T from './three.module.js';
import {arsenal} from './rogue-models.js';
import {march} from './battle-soldier.js';

const $=id=>document.getElementById(id);
const cards=[
 ['霰弹枪','五弹扇射，贴脸重创','✹'],
 ['冲锋枪','每秒十发，持续压制','»'],
 ['追踪火箭筒','锁定追兵，爆破半径 6 米','➤'],
 ['激光脉冲枪','光束贯穿整条火线','ϟ'],
 ['射速狂飙','射击间隔缩短 32%','⌁'],
 ['弹匣扩容','强力武器弹量上限 +50%，补满并穿透 +1','▥'],
 ['疾风翻滚','移速 +35%，翻滚冷却减半','⟳'],
 ['急救装甲','生命回满，护盾 +80','✚'],
 ['街头战猫','召唤夜光战猫自动扑咬','🐾'],
 ['邻居补给空投','前往金色光柱，回血并清场','◆'],
 ['重装撞角','撞伤翻倍，装甲强化，撞飞爆破','✸'],
 ['血色扳机','5 米内命中吸取 4 生命','✚',0,1],
 ['破阵扇面','近距扇面击退敌兵 3 米','≋',0,1],
 ['蜂群弹壳','每发增至九弹，扩大射角','✹',0,2],
 ['雷霆弹匣','换弹完成释放 8 米冲击波','◎',1,1],
 ['跳弹风暴','35% 双倍暴击并弹射','↯',1,2],
 ['热机','持续连射逐步缩短间隔至 70%','»',1,0],
 ['子母雷','爆点分裂三枚延时小雷','✣',2,2],
 ['震央','爆炸半径扩大至 11 米','◎',2,1],
 ['双联装填','双联齐射，装填时间减 35%','➤',2,2],
 ['折射电弧','命中连锁附近两名追兵','ϟ',3,1],
 ['聚焦贯穿','加宽光束，贯穿后伤害翻倍','⟫',3,1],
 ['过载','命中灼烧，持续 2 秒','♨',3,2],
 ['拾荒专家','步兵弹药箱掉率提升至 85%','▥',4,0],
 ['命运筹码','额外获得 2 次重随','⟳',4,1],
 ['再生护甲','每次击倒回复 5 护盾，上限 100','✚',4,2],
 ['急救包','恢复 45 生命','✚',4,0],
 ['防弹插板','护盾 +35','◇',4,0],
 ['弹药补给','已解锁强力武器补足备弹','▥',4,0],
 ['悬赏令','立即获得 800 基础赏金','★',4,1],
 ['战术储备','护盾 +20，重随 +1','⟳',4,1],
 ['破甲弹','所有武器基础伤害加成 +10%','✦',4,2]
];
const badgeArt={
 '▥':'M5 36V17L10 9L15 17V36ZM19 36V12L24 4L29 12V36ZM33 36V17L38 9L43 17V36ZM5 30H15M19 30H29M33 30H43M5 42H15M19 42H29M33 42H43',
 '✹':'M4 36L16 24L18 20L36 2L41 7L23 25L20 25L12 41ZM27 23L42 8M23 28L26 31L21 36L17 33M16 24L22 30M31 28L39 36M35 24L45 27M27 33L30 43',
 '➤':'M14 26Q24 5 43 5Q43 24 22 34ZM16 22L7 23L3 31L14 29M26 32L25 41L17 45L19 34M12 34L5 41M14 39L11 42M34 17A3 3 0 1 1 28 17A3 3 0 1 1 34 17Z',
 'ϟ':'M27 3L8 27H22L18 45L41 18H26Z',
 '↯':'M4 38L17 15L24 29L42 7M30 7H42V19M6 10L8 4M12 12L16 8',
 '🐾':'M12 33Q24 12 36 33Q42 46 24 40Q6 46 12 33ZM11 21A4 5 0 1 1 3 21A4 5 0 1 1 11 21M21 12A4 6 0 1 1 13 12A4 6 0 1 1 21 12M35 12A4 6 0 1 1 27 12A4 6 0 1 1 35 12M45 21A4 5 0 1 1 37 21A4 5 0 1 1 45 21'
};
function perkIcon(icon){
 return badgeArt[icon]?`<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="${badgeArt[icon]}"/></svg>`:icon;
}
const paths=['散弹','弹幕','爆破','连锁','战术'];
const supers=['血月','金属风暴','天火','雷暴','双星手枪'];
const pathOf=i=>cards[i][3]??(i<4?i:4);
const rarity=i=>cards[i][4]??[1,1,2,2,0,0,0,0,2,1,2][i];
const highest=row=>row.wave??(row.won?5:row.stars??1);
const scores={
 read(){return JSON.parse(localStorage.getItem('street.wanted.v1')||'[]')},
 write(rows){localStorage.setItem('street.wanted.v1',JSON.stringify(rows))}
};
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const gold=0xffc341,red=0xff304e,blue=0x26dcff;
const timeLabel=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');

export function createWanted(ctx,storage=scores){
 const {scene,pos,camera,view,distance,lanes,roadRoute,move,doors,hero,heading,enter}=ctx;
 let run;
 Object.defineProperty(window,'__rogueDebug',{configurable:true,get:()=>run?.snapshot()??null});
 const ui=document.createElement('div');
 ui.id='rogue';ui.hidden=true;document.body.append(ui);
 ui.innerHTML=`
 <div id="rStats"><div id="rVitals"></div><button id="rWeapon" title="切换武器 · 1–5"></button><button id="rReload">↻ 换弹</button></div><div id="rTop"><button id="rFull">全屏</button> <button id="rExit">退出</button></div>
 <div id="rAlert"></div><div id="rHint"></div>
 <div id="rSight"></div><div id="rEvolve" hidden></div><div id="rKeys"><button id="rRoll">翻滚</button> <button id="rCar">上车</button> <button id="rFire">攻击</button></div>
 <section id="rModal" hidden></section>`;
 const modal=$('rModal');
 $('rFull').onclick=()=>$('fullscreen').click();
 $('wantedMenu').onclick=()=>{if(!run)run=start()};
 function start(){
  const restore=enter(),events=new AbortController(),assets=new Set(),root=new T.Group();
  scene.add(root);ui.hidden=false;modal.hidden=true;
  document.body.classList.add('battling','wanted');$('map').inert=true;
  const own=a=>{assets.add(a);return a},models=arsenal(own);
  const cube=own(new T.BoxGeometry()),materials=new Map();
  const group=(parent=root)=>{const g=new T.Group();parent.add(g);return g};
  function box(parent,c,x,y,z,w,h,d,lit=false,geometry=cube){
   const key=c+'-'+lit;
   if(!materials.has(key))materials.set(key,own(lit?new T.MeshBasicMaterial({color:c}):new T.MeshLambertMaterial({color:c})));
   const m=new T.Mesh(geometry,materials.get(key));
   m.position.set(x,y,z);m.scale.set(w,h,d);parent.add(m);return m;
  }
  const round=own(new T.SphereGeometry(.5,8,6));
  const column=own(new T.CylinderGeometry(.5,.5,1,12));
  const cars=[],enemies=[],effects=[],chosen=[];
  for(const [x,z] of [[2.45,-3.5],[-2,-51],[2,45],[45,2],[-45,-2]]){
   const g=models.vehicle(false);root.add(g);g.position.set(x,0,z);cars.push({g,p:g.position,hp:100});
  }
  let t=0,wave=0,hp=100,shield=40,kills=0,rams=0,car,cat,drop,boss,weapon=-1,
   rate=1,pierce=0,agility=1,armor=1,roll=0,ready=0,
   fire=false,next=0,shake=0,spawnAt=0,left=0,paused=false,alertUntil=0,ended=false;
  let rerolls=2,offered=[],choosing=false,power=1,streak=0,evolvedUntil=0;
  const counts=paths.map(()=>0),has=id=>chosen.includes(id),superGun=i=>counts[i]>=3;
  const progress=()=>paths.map((name,i)=>name+(superGun(i)?'★':counts[i]+'/3')).join(' ');
  const multiplier=()=>1+Math.max(0,wave-5)*.25;
  const feedback=['pistol','shotgun','smg','rocket','laser'].map(name=>({name,shots:0,vibrate:0,camera:0,button:0,sight:0,explosions:0}));
  let lastVibrate=null,blastReady=0,hapticReady=0,kickAt=-1,kickSlot=0;
  function vibrate(slot,ms){
   const now=performance.now();
   if(typeof navigator.vibrate!=='function'||now<hapticReady&&ms!==65)return;
   if(ms===65&&now<blastReady)return;
   if(ms===65)blastReady=now+100;
   try{
    navigator.vibrate(ms);feedback[slot].vibrate++;lastVibrate=ms;
    hapticReady=now+ms+31;
   }catch{}
  }
  function pulse(slot){
   const f=feedback[slot];f.shots++;f.camera++;
   kickAt=t;kickSlot=slot;
   vibrate(slot,[13,37,8,48,19][slot]);
   for(const [id,key,transform] of [['rFire','button','translateY(2px) scale(.89)'],['rSight','sight','scale(1.65)']]){
    const node=$(id);
    node.getAnimations?.().forEach(a=>a.cancel());
    node.animate?.([{transform},{transform:'none'}],{duration:[115,185,70,210,105][slot],easing:'ease-out'});
    f[key]++;
   }
  }
  function snapshot(){
   const byPath=fn=>Object.freeze(Object.fromEntries(paths.map((name,i)=>[name,fn(i)])));
   return Object.freeze({wave,choosing,rerolls,multiplier:multiplier(),counts:byPath(i=>counts[i]),
    evolved:byPath(superGun),lastVibrate,weapon:feedback[weapon+1].name,bossHP:boss?.hp??0,
    feedback:Object.freeze(Object.fromEntries(feedback.map(f=>[f.name,Object.freeze({...f})])))});
  }
  const last=pos.clone(),gun=group();
  let playerFlash,shot=-Infinity;
  function recoil(){
   return ([.42,.13,.48,.36][weapon]??.23)*Math.max(0,1-(t-shot)/(weapon===1?.095:.21))**2;
  }
  function aimGun(){
   const kick=recoil(),m=gun.children[0];
   gun.position.set(pos.x,0,pos.z);gun.rotation.y=-heading();
   m.position.set(.24,1.23+kick*.18,-.52+kick*.52);m.rotation.set(kick*.6,Math.PI,0,'YXZ');
   if(weapon===2)m.position.set(.32,1.49,-.32+kick*.32);
   flash(playerFlash,t-shot);
   playerFlash.scale.multiplyScalar([.64,1.55,.47,1.44,.9][weapon+1]);
   if(m.magazine)m.magazine.visible=!loading;
   if(loading)return reloadPose(m);
   if(weapon===2)return {left:V(.23,1.39,-.51),right:V(.32,1.37,-.32),twist:-.09,pitch:kick};
  }
  function equip(){
   cancelReload();shot=-Infinity;
   const m=models.weapon(weapon);m.position.set(.34,1.23,-.65);m.rotation.y=Math.PI;
   if(weapon===1||weapon===3){
    m.magazine=models.cartridge(weapon);
    m.magazine.position.set(0,-.19,.16);m.add(m.magazine);
   }
   gun.clear();gun.add(m);playerFlash=muzzle(m,weapon<0?.31:weapon===3?.74:.6,weapon===3?blue:gold);
  }

  const audio=window.AudioContext?new AudioContext():null;
  function tone(freq,end,duration,level){
   if(!audio)return;
   const o=audio.createOscillator(),v=audio.createGain(),now=audio.currentTime;
   o.type='triangle';o.frequency.value=freq;o.frequency.linearRampToValueAtTime(end,now+duration);
   v.gain.value=level;v.gain.exponentialRampToValueAtTime(.001,now+duration);
   o.connect(v).connect(audio.destination);o.start();o.stop(now+duration);
   return o;
  }
  let engine;
  function announce(msg){$('rAlert').textContent=msg;alertUntil=t+1.7}
  function listen(el,name,fn){el.addEventListener(name,fn,{signal:events.signal})}
  function pause(){
   paused=true;fire=false;
   $('rEvolve').hidden=true;
   numbers.forEach(n=>n.label.remove());numbers.clear();
   for(const id of ['rAlert','rHint'])$(id).textContent='';
   ui.classList.add('paused');
  }
  function exit(){
   pause();
   events.abort();audio?.close();root.removeFromParent();assets.forEach(a=>a.dispose());
   hero()?.setStreetPose(false,0);hero()?.clearCombat();restore();
   ui.hidden=true;modal.replaceChildren();$('map').inert=false;
   document.body.classList.remove('battling','wanted');run=null;
  }
  function nearby(){return cars.find(c=>c.hp>0&&distance(c.p,pos)<5)}
  const vehicles=()=>cars.concat(enemies.filter(e=>e.type==='car')).filter(c=>c.hp>0);
  const radius=e=>e===boss?1.8:e?.type==='captain'?.66:.52;
  const grounded=e=>e.hp>0&&e.type!=='car'&&!e.flight;
  function safeSide(c,side=1){
   const [right,back]=axes(c);
   for(const offset of [3.15,3.5,4,5])for(const sign of [side,-side])for(const z of [0,1,-1,2,-2,3,-3]){
    const p=c.p.clone().addScaledVector(right,sign*offset).addScaledVector(back,z);
    if(!lanes(p).length||vehicles().some(v=>contact(v,p,.56)))continue;
    if(c!==car&&distance(p,pos)<1.2)continue;
    if(!enemies.some(e=>grounded(e)&&distance(e.p,p)<radius(e)+.55))return p;
   }
  }
  let boarding,impulse=V();
  function board(){
   if(paused)return;
   if(car){
    const p=safeSide(car);
    if(!p&&car.hp>0)return announce('车侧受阻，请驶至空旷处');
    engine?.stop();engine=null;
    if(p){pos.x=p.x;pos.z=p.z}
    car=null;boarding=null;if(!weapons[weapon+1].mag)reload();last.copy(pos);
   }else if((car=nearby())){
    cancelReload();boarding={from:pos.clone(),time:t};roll=0;impulse.setScalar(0);
    engine=tone(65,65,600,.09);
   }else announce('靠近橙色改装车');
  }
  function separate(p,r,list){
   for(let i=0;i<6;i++){
    let clear=true;
    for(const c of list){
     const push=contact(c,p,r);
     if(!push)continue;
     clear=false;
     const q=p.clone().add(push);
     if(!lanes(q).length)return false;
     p.copy(q);
    }
    if(clear)return true;
   }
   return !list.some(c=>contact(c,p,r));
  }
  // Move in short steps. Roll back a blocked substep if it would pin a pedestrian.
  function drive(c,goal,yaw,dt){
   const others=vehicles().filter(v=>v!==c);
   const walkers=enemies.filter(grounded).map(e=>({p:e.p,r:radius(e),e}));
   if(!car)walkers.push({p:pos,r:.52});
   const turn=T.MathUtils.clamp(Math.atan2(Math.sin(yaw-c.g.rotation.y),Math.cos(yaw-c.g.rotation.y)),-dt*5,dt*5);
   const delta=goal.clone().sub(c.p);delta.y=0;
   const steps=Math.max(1,Math.ceil((delta.length()+3*Math.abs(turn))/.32));
   delta.divideScalar(steps);
   for(let i=0;i<steps;i++){
    const old=c.p.clone(),angle=c.g.rotation.y;
    let rebound=false;
    c.p.add(delta);c.g.rotation.y+=turn/steps;
    for(const v of others){
     const push=overlap(c,v);
     if(!push)continue;
     if(c===car&&v.type==='car'&&speed>9&&t>=(v.hit||0)){
      v.hit=t+.85;hurt(v,165*armor);shake=.24;tone(145,30,.22,.24);
      rebound=true;push.setLength(push.length()+.48);damage(5);
      if(!car)return;
     }
     if(v===car||v.hp>0)c.p.sub(push);
     if(c.type==='car'&&v===car)strike(c);
    }
    const moved=[];
    let blocked=!lanes(c.p).length||others.some(v=>v.hp>0&&overlap(c,v));
    for(const {p,r,e} of walkers){
     if(blocked||e&&!grounded(e)||!contact(c,p,r))continue;
     if(e&&c===car&&speed>9&&t>=(e.hit||0)){
      e.hit=t+1.1;hurt(e,165*armor,true);if(armor>1)blast(p,5,100);damage(5);
      if(!car)return;
      continue;
     }
     if(!e)strike(c);
     moved.push([p,p.clone()]);
     blocked=!separate(p,r,[c,...others]);
    }
    if(blocked){
     c.p.copy(old);c.g.rotation.y=angle;
     for(const [p,start] of moved)p.copy(start);
     break;
    }
    if(rebound)break;
   }
  }
  function dodge(){if(!paused&&!car&&t>=ready){roll=.42;ready=t+(agility>1?1:2)}}
  listen($('rCar'),'click',board);listen($('rRoll'),'click',dodge);
  listen($('rExit'),'click',exit);
  listen(window,'keydown',e=>{
   if(e.repeat||paused)return;
   if(e.code==='KeyF')board();
   if(e.code==='KeyQ')dodge();
   if(e.code==='KeyR')reload();
   if(/^Digit[1-5]$/.test(e.code))select(Number(e.code.slice(-1))-1);
   if(e.code==='Space'){e.preventDefault();fire=true;shoot()}
  });
  listen(window,'keyup',e=>{if(e.code==='Space')fire=false});
  let pointer;
  for(const el of [view,$('rFire')])listen(el,'pointerdown',e=>{
   if(paused||el===view&&e.pointerType==='touch')return;
   pointer=e.pointerId;fire=true;shoot();
  });
  for(const name of ['pointerup','pointercancel'])listen(window,name,e=>{if(pointer===e.pointerId)fire=false});
  listen(window,'blur',()=>fire=false);

  function effect(g,duration,animate){
   effects.push({g,duration,age:0,animate});
  }
  function updateEffects(dt){
   for(let i=effects.length-1;i>=0;i--){
    const f=effects[i];f.age+=dt;
    if(f.age>=f.duration)f.g.removeFromParent();
    const done=f.animate(Math.min(1,f.age/f.duration));
    if(done===true||f.age>=f.duration)effects.splice(i,1);
   }
  }
  function sparks(p,n=10){
   for(let i=0;i<n;i++){
    const m=box(root,i%2?gold:red,p.x,.9,p.z,.08,.08,.28,true,round);
    const v=V(Math.random()-.5,Math.random(),Math.random()-.5).multiplyScalar(5);
    effect(m,.4,u=>{m.position.copy(p).addScaledVector(v,u);m.position.y=1+v.y*u-4*u*u});
   }
  }
  function beam(a,b,c,width=.045){
   const m=box(root,c,0,0,0,width,width,a.distanceTo(b),true);
   m.position.lerpVectors(a,b,.5);m.lookAt(b);
   effect(m,.24,u=>m.scale.x=m.scale.y=width*(1-u*.8));
  }
  const ring=own(new T.RingGeometry(.94,1,64).rotateX(-Math.PI/2));
  function circle(p,r,c){
   return box(root,c,p.x,.23,p.z,r,1,r,true,ring);
  }
  function blast(p,r,damage){
   waveRing(V(p.x,.23,p.z),r,gold);sparks(p,20);
   for(const e of enemies)if(distance(e.p,p)<=r)hurt(e,damage);
  }
  // Shared additive halo for the light bar, tracers and muzzle flashes.
  const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
  const paint=canvas.getContext('2d'),gradient=paint.createRadialGradient(32,32,0,32,32,32);
  gradient.addColorStop(0,'white');gradient.addColorStop(1,'transparent');
  paint.fillStyle=gradient;paint.fillRect(0,0,64,64);
  const glowMap=own(new T.CanvasTexture(canvas)),glows=new Map();
  function glow(parent,color,size){
   if(!glows.has(color))glows.set(color,own(new T.SpriteMaterial({map:glowMap,color,blending:T.AdditiveBlending,depthWrite:false})));
   const s=new T.Sprite(glows.get(color));s.scale.setScalar(size);parent.add(s);return s;
  }
  function muzzle(parent,z,color){
   const m=group(parent);m.position.z=z;m.visible=false;
   box(m,color,0,0,.1,.26,.26,.53,true,round);
   box(m,0xffffdb,0,0,.14,.58,.045,.07,true);
   box(m,0xffffdb,0,0,.14,.045,.58,.07,true);
   glow(m,color,1.1);return m;
  }
  function flash(m,age){
   m.visible=age<.105;
   m.scale.setScalar(Math.max(.01,1.45-11*age));
  }
  function tracer(a,b,hostile=0){
   const g=group(),color=hostile?0xff4017:weapon===1?0xff961f:gold;
   const width=hostile?.077:weapon<0?.033:weapon===1?.054:.046;
   const streak=hostile?2:weapon===1?1.85:weapon===0?5:3.8;
   g.position.copy(a);g.lookAt(b);
   box(g,0xfff8bc,0,0,0,.135,.135,.32,true,round);
   glow(g,color,.62);
   const tail=box(g,color,0,0,0,width,width,1,true);
   const originWave=wave,length=a.distanceTo(b),duration=Math.max(.08,length/(hostile?19:88));
   effect(g,duration,u=>{
    const old=g.position.clone();g.position.lerpVectors(a,b,u);
    tail.scale.z=Math.min(streak,u*length);tail.position.z=-tail.scale.z/2;
    if(!hostile||wave!==originWave)return;
    const segment=g.position.clone().sub(old);
    const aim=V(pos.x,1,pos.z).sub(old);
    const fraction=T.MathUtils.clamp(aim.dot(segment)/(segment.lengthSq()||1),0,1);
    if(aim.addScaledVector(segment,-fraction).length()<(car?1.55:.62)){
     damage(hostile);g.removeFromParent();return true;
    }
   });
  }
  const white=own(new T.MeshBasicMaterial({color:0xffffff}));
  function tint(e,on){
   for(const [m,original] of e.surfaces)m.material=on?white:original;
  }
  const numbers=new Set();
  function number(p,d,shielded){
   if(paused)return;
   const label=document.createElement('strong');
   label.textContent='−'+d;label.style.cssText='position:absolute;pointer-events:none;font:bold 23px sans-serif;text-shadow:0 2px 4px black;color:'+(shielded?'#62edff':d>50?'#ffbe38':'white');
   ui.append(label);numbers.add({label,p:p.clone(),start:t,x:Math.random()*40-20});
  }
  function smokeAt(p,y=1.35){
   const m=box(root,0x28252b,p.x,y,p.z,.4,.4,.4,false,round);
   effect(m,1,u=>{m.position.y=y+u*3;m.position.x=p.x+u*.7;m.scale.setScalar(.4+Math.sin(u*Math.PI))});
  }
  let bounty=0;
  const earn=n=>bounty+=Math.round(n*multiplier());
  function destroy(e){
   earn(350);shake=.48;tone(115,22,.65,.34);announce('装甲警车击毁 +'+Math.round(350*multiplier()));
   const ring=circle(e.p,1,0xff6423);
   effect(ring,.55,u=>ring.scale.setScalar(1+6*u));sparks(e.p,34);
   for(let i=0;i<8;i++){
    const m=box(root,i%2?gold:0xff4815,e.p.x+Math.sin(i),1,e.p.z+Math.cos(i),1,1,1,true,round);
    effect(m,.45+i*.035,u=>{m.position.y=1+u*2;m.scale.setScalar(.1+2.5*Math.sin(u*Math.PI))});
   }
  }
  function fall(e){
   e.bar.visible=false;e.g.contact.visible=false;
   const fade=new Map();
   effect(e.g,.65,u=>{
    e.g.rotation.x=-1.53*Math.min(1,(u*1.55)**2);
    e.p.y=.22*u;
    if(u<.16)return;
    for(const [m,original] of e.surfaces){
     if(!fade.has(original)){
      const mat=own(original.clone());mat.transparent=true;fade.set(original,mat);
     }
     m.material=fade.get(original);m.material.opacity=Math.min(1,(1-u)*3);
    }
    if(u===1)fade.forEach(m=>{m.dispose();assets.delete(m)});
   });
  }
  function hurt(e,d,ram=false){
   if(e.hp<=0)return;
   const absorbed=Math.min(d,e.armor||0);
   e.armor-=absorbed;e.hp-=d-absorbed;
   tint(e,true);e.flash=t+.11;
   number(e.p,d,absorbed>0);sparks(e.p,e.type==='car'?16:6);tone(absorbed?1920:1330,680,.07,.09);
   if(ram){
    rams++;earn(75);shake=.34;sparks(e.p);tone(160,32,.25,.24);
    const start=e.p.clone(),dir=car.p.clone().sub(last).setY(0).normalize();
    if(!dir.lengthSq())dir.copy(axes(car)[1]).negate();
    e.flight=.74;
    if(e.g.contact)e.g.contact.visible=false;
    effect(e.g,.74,u=>{
     e.p.copy(start).addScaledVector(dir,8*u);e.p.y=16*u*(1-u);e.g.rotation.x=u*6.28;
     if(u>=1&&e.g.contact)e.g.contact.visible=true;
     if(u>=1&&e.hp>0){
      e.flight=0;e.g.rotation.x=0;
      if(!lanes(e.p).length||!separate(e.p,radius(e),vehicles())){
       e.p.copy(start);separate(e.p,radius(e),vehicles());
      }
      root.add(e.g);
     }
    });
   }
   if(e.hp<=0){kills++;earn(100);
    if(has(25)&&shield<100)shield=Math.min(100,shield+5);
    if(e.type==='car'||e.unit&&Math.random()<(has(23)?.85:.5))dropAmmo(e.p,e.type==='car');
    if(e.type==='car')destroy(e);
    if(!e.flight){if(e.unit)fall(e);else e.g.removeFromParent()}
    e.warn?.removeFromParent();sparks(e.p,5)}
  }
  function targets(p=pos){return enemies.filter(e=>e.hp>0).sort((a,b)=>distance(a.p,p)-distance(b.p,p))}
  // Slot order follows the original card and number-key bindings.
  const weapons=[
   ['手枪',12,Infinity,12,.9,[.18,.66,.81,.89]],
   [cards[0][0],24,30,6,1.8,[.34,.51,.69,.79,.9]],
   [cards[1][0],90,120,30,1.2,[.29,.65,.82]],
   [cards[2][0],6,10,1,2.3,[.11,.64,.74]],
   [cards[3][0],24,40,16,1.5,[.07,.37,.71,.78]]
  ].map(([name,total,max,cap,time,cues],i)=>({name,max,cap,time,cues,open:!i,
   mag:cap,reserve:i?total-cap:Infinity}));
  const packs=new Set();
  let loading=null;
  function cancelReload(){
   if(!loading)return;
   loading.parts.removeFromParent();
   loading=null;
   const m=gun.children[0];
   if(m.action)m.action.position.z=0;
  }
  function reload(){
   const w=weapons[weapon+1];
   if(paused||car||loading||w.mag>=w.cap||!w.reserve)return;
   const parts=group(gun),fresh=models.cartridge(weapon),old=fresh.clone();
   parts.add(fresh,old);
   old.visible=fresh.visible=false;
   const motes=[];
   for(let i=0;i<(weapon===3?22:6);i++){
    const m=box(parts,weapon===3?blue:gold,0,0,0,.032,.032,.09,true,round);
    m.visible=false;motes.push(m);
   }
   loading={w,start:t,u:0,cue:0,parts,fresh,old,motes};
  }
  function advanceReload(){
   const r=loading,w=r.w;
   r.u=Math.min(1,(t-r.start)/w.time);
   while(w.cues[r.cue]<=r.u){
    const i=r.cue++;
    const [a,b,d,level]=[
     [[980,300,.06],[640,170,.085],[1650,360,.09],[520,120,.065]],
     [[970,380,.07],[1100,410,.07],[1250,430,.07],[410,90,.13],[760,140,.12]],
     [[1150,320,.065],[900,210,.055],[310,65,.1]],
     [[185,48,.28,.24],[120,39,.22,.29],[510,85,.14]],
     [[3200,690,.34],[710,310,.08],[420,950,.1],[240,1810,.29]]
    ][weapon+1][i];
    tone(a,b,d,level??.126);noise(a*2,d,weapon===3&&i===0?.19:.09);
   }
   if(r.u===1){
    const n=Math.min(w.cap-w.mag,w.reserve);
    w.mag+=n;w.reserve-=n;cancelReload();
    if(weapon===1&&has(14))blast(pos,8,Math.round(125*power));
   }
  }
  function reloadPose(m){
   const {u,fresh,old,motes}=loading;
   const ramp=(a,b)=>T.MathUtils.smoothstep(u,a,b);
   const slot=weapon+1,pump=weapon===0,tube=weapon===2,laser=weapon===3;
   const lift=ramp(0,[.28,.2,.25,.3,.35][slot])*(1-ramp(.86,1));
   const pull=ramp(.72,.8)-ramp(.81,.91);
   const pitch=lift*[.55,.64,.36,.48,.93][slot]+(weapon<0?.24*pull:0);
   m.position.lerp(V(tube?.43:.39,tube?1.56:1.48,-.29),lift);
   m.rotation.set(-pitch,Math.PI-lift*(tube?1.12:.38),lift*[.86,.91,1.26,.12,.7][slot],'YXZ');
   if(m.action)m.action.position.z=-pull*(pump?.155:.094);
   const local=(x,y,z)=>V(x,y,z).applyQuaternion(m.quaternion).add(m.position);
   const start=[.28,.2,.32,.3,.38][slot],end=[.68,.72,.68,.75,.73][slot];
   const eject=[.18,0,.29,0,.37][slot];
   const socket=local(0,tube?0:weapon<0?-.18:-.155,tube?-.35:weapon<0?0:.16);
   const cycle=(u-start)/(end-start)*3;
   const insert=pump?T.MathUtils.smoothstep(cycle%1,.05,.83):ramp(start,end);
   const waist=V(-.38,.84,.04);
   fresh.position.copy(waist).lerp(socket,insert);
   fresh.position.y+=.19*Math.sin(insert*Math.PI);
   fresh.quaternion.copy(m.quaternion);
   if(tube)fresh.position.copy(local(0,0,-1.03+insert*.85));
   fresh.visible=u>=start&&u<end;
   old.visible=!pump&&!tube&&u<eject+.39;
   const fall=Math.max(0,(u-eject)/.39);
   old.position.copy(socket).add(V(.51*fall,-1.66*fall*fall,.36*fall));
   old.quaternion.copy(m.quaternion);old.rotateX(fall*5);
   const left=local(0,-.09,.28);
   if(u<start)left.lerp(socket,ramp(0,eject||start)).lerp(waist,ramp(eject||.1,start));
   else if(u<end)left.copy(fresh.position);
   else if(pump)left.copy(local(0,-.09,.32-.155*pull));
   else if(weapon<0)left.copy(local(0,.08,-pull*.1));
   else if(weapon===1)left.add(V(-.38*(1-pull),.12,-.17));
   else left.lerp(socket,1-ramp(end,.92));
   const burst=laser&&u<.35?u/.35:(u-(pump?.69:end-.02))/.2;
   motes.forEach((p,i)=>{
    const f=burst-i/motes.length*.32;
    p.visible=f>0&&f<.68;
    if(p.visible)p.position.copy(laser?local(0,0,.68):socket).add(V(Math.sin(i*7),Math.cos(i*7)+.55,Math.sin(i*3)).multiplyScalar(f*.64));
   });
   if(laser){
    playerFlash.visible=true;
    playerFlash.scale.setScalar(.12+.86*(ramp(0,.09)-ramp(.1,.32)+ramp(.74,.8)-ramp(.81,.97)));
   }
   const right=local(0,-.1,0);
   left.lerp(tube?V(.23,1.39,-.51):V(.045,1.2,-.445),1-lift);
   return {left,right,pitch,twist:-lift*(tube?.43:.32)-(tube?.09:0)};
  }
  listen($('rReload'),'click',reload);
  function select(slot){
   const item=weapons[slot];
   if(paused||!item?.open||weapon===slot-1)return;
   if(slot&&!item.mag&&!item.reserve)return announce('弹药不足 · 击倒敌兵拾取弹药包');
   weapon=slot-1;shot=-Infinity;equip();
   if(!item.mag)reload();
   hud();
  }
  listen($('rWeapon'),'click',()=>{
   for(let i=1;i<weapons.length;i++){
    const slot=(weapon+1+i)%weapons.length;
    if(weapons[slot].open&&(weapons[slot].mag||weapons[slot].reserve))return select(slot);
   }
   announce('暂无其他可用武器');
  });
  function dropAmmo(p,large){
   const base=circle(p,large?1.35:1,0x4affac),box=models.ammoBox();
   root.add(box);box.position.copy(p);box.position.y=.85;
   if(large)box.scale.setScalar(1.4);
   glow(box,0x36ff99,2.2);
   packs.add({base,box,large});
   if(packs.size>40){
    const oldest=packs.values().next().value;
    oldest.base.removeFromParent();oldest.box.removeFromParent();packs.delete(oldest);
   }
  }
  function supplies(dt){
   if(loading)advanceReload();
   for(const pack of packs){
    const {base,box,large}=pack;
    box.rotation.y+=dt*2;box.position.y=.89+.14*Math.sin(t*4);
    if(distance(base.position,pos)>(car?3.6:2.2))continue;
    let used=false;
    for(const item of weapons.slice(1)){
     if(!item.open||item.mag+item.reserve>=item.max)continue;
     item.reserve=Math.min(item.max-item.mag,item.reserve+Math.ceil(item.max*(large?.5:.2)));used=true;
    }
    if(!used)continue;
    if(!weapons[weapon+1].mag)reload();
    base.removeFromParent();box.removeFromParent();packs.delete(pack);
    announce(large?'+弹药 · 大型子弹箱':'+弹药');tone(650,1550,.26,.14);
   }
  }
  function shoot(){
   if(paused||car||t<next||loading)return;
   const item=weapons[weapon+1];
   if(!item.mag)return reload();
   item.mag--;
   fireRound();
   if(!item.mag){
    if(item.reserve)reload();
    else{
     next=Math.min(next,t+.24*rate);select(0);
     announce('弹药耗尽，已切回手枪 · 击倒敌兵拾取弹药包');
    }
   }
  }
  const hiss=audio?.createBuffer(1,audio.sampleRate,audio.sampleRate);
  if(hiss){
   const data=hiss.getChannelData(0);
   for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
  }
  function noise(freq,duration,level){
   if(!audio)return;
   const source=audio.createBufferSource(),filter=audio.createBiquadFilter(),gain=audio.createGain(),now=audio.currentTime;
   source.buffer=hiss;filter.type='bandpass';filter.frequency.value=freq;
   gain.gain.value=level;gain.gain.exponentialRampToValueAtTime(.001,now+duration);
   source.connect(filter).connect(gain).connect(audio.destination);
   source.start();source.stop(now+duration);
  }
  // Each fading mesh needs independent opacity. Reuse materials across volleys.
  const faded=[];
  function fadeMesh(p,geometry,color,duration,animate){
   const mat=faded.pop()||own(new T.MeshBasicMaterial({transparent:true,depthWrite:false,side:T.DoubleSide}));
   mat.color.setHex(color);mat.opacity=1;
   const m=new T.Mesh(geometry,mat);m.position.copy(p);root.add(m);
   const frame=u=>{
    mat.opacity=1-u;
    animate(m,u);
    if(u===1)faded.push(mat);
   };
   frame(0);effect(m,duration,frame);
   return m;
  }
  function waveRing(p,r,color){
   fadeMesh(p,ring,color,.49,(m,u)=>m.scale.setScalar(.1+r*(1-(1-u)**3)));
  }
  function flame(p,size,duration){
   const m=fadeMesh(p,round,0xff5614,duration,(m,u)=>{
    m.scale.setScalar(size*(.32+Math.sin(Math.PI*u)**.6));
    m.material.color.setRGB(1,.59*(1-u)**5,.008);
    m.position.y=p.y+u*size*.42;
   });
   glow(m,0xff6618,1.9);
  }
  function detonate(p){
   shake=Math.max(.31,shake);feedback[3].explosions++;vibrate(3,65);
   tone(103,23,.88,.44);noise(154,.83,.94);noise(1600,.28,.32);
   waveRing(V(p.x,.26,p.z),7,0xff8b32);
   for(let i=0;i<26;i++){
    const v=V(Math.sin(i*2.4),.1+Math.random()*.86,Math.cos(i*2.4)).multiplyScalar(4+Math.random()*4);
    const spark=box(root,i%2?gold:0xff5412,p.x,p.y,p.z,.055,.055,.51,true,round);
    spark.lookAt(p.clone().add(v));
    effect(spark,.52+Math.random()*.32,u=>{
     spark.position.copy(p).addScaledVector(v,1-(1-u)**3);
     spark.position.y-=5*u*u;spark.scale.z=.64*(1-u);
    });
   }
   flame(p,4.6,.57);
   for(let i=0;i<8;i++){
    flame(p.clone().add(V(1.44*Math.sin(i*2.4),Math.random(),1.44*Math.cos(i*2.4))),2+Math.random(),.45+.33*Math.random());
   }
   blast(p,has(18)?11:6,Math.round((superGun(2)?195:115)*power));
   if(has(17))for(let i=0;i<3;i++){
    const originWave=wave,mine=models.cartridge(0),angle=i*2*Math.PI/3;
    root.add(mine);mine.scale.setScalar(2);glow(mine,gold,.65);
    effect(mine,.4,u=>{
     mine.position.copy(p).add(V(Math.sin(angle)*5*u,6*u*(1-u)-.7*u,Math.cos(angle)*5*u));
     if(u===1&&originWave===wave)blast(mine.position,4,Math.round(65*power));
    });
   }
  }
  const exhaust=own(new T.ConeGeometry(.155,.91,16).rotateX(-Math.PI/2));
  function launch(a,b,target){
   const rocket=models.rocket();root.add(rocket);rocket.position.copy(a);rocket.lookAt(b);
   rocket.scale.setScalar(1.39);
   const jet=box(rocket,0xff4711,0,0,-.91,1,1,1,true,exhaust);
   box(rocket,0xffed92,0,0,-.74,.74,.74,.65,true,exhaust);
   glow(jet,0xff6011,1.4);
   flame(a,1,.21);flame(gun.children[0].localToWorld(V(0,0,-.62)),1.24,.25);
   const launchWave=wave,from=a.clone(),range=a.distanceTo(b),height=Math.min(4,range*.19);
   effect(rocket,.44+range*.009,u=>{
    const end=target?target.p.clone().add(V(0,1,0)):b;
    const p=rocket.position;
    p.lerpVectors(a,end,u);p.y+=4*height*u*(1-u);
    const tangent=p.clone().sub(from);
    rocket.lookAt(p.clone().add(tangent));
    jet.scale.z=.97+.19*Math.sin(u*79);
    // Sample distance instead of frames, including on slow mobile devices.
    const count=Math.ceil(tangent.length()/.31);
    for(let i=0;i<count;i++){
     const q=from.clone().lerp(p,i/count);
     q.x+=.15*(Math.random()-.5);
     fadeMesh(q,round,0xf4f4f0,.72,(m,f)=>{
      m.position.y=q.y+f*.68;m.scale.setScalar(.44+f*1.18);m.material.opacity*=.72;
     });
    }
    from.copy(p);
    if(u===1&&launchWave===wave)detonate(p);
   });
  }
  function impact(p){
   if(weapon===3){
    waveRing(p,1.48,blue);
    for(let i=0;i<6;i++){
     const mid=p.clone().add(V(.46*Math.cos(i),.46*Math.sin(i),.24));
     beam(p,mid,blue,.048);
     beam(mid,mid.clone().add(V(.57*Math.cos(i+.7),.57*Math.sin(i+.7),-.28)),0xdfffff,.033);
    }
   }else sparks(p,weapon<0?5:weapon===0?7:3);
  }
  function knockback(dir){
   for(const e of enemies){
    const delta=e.p.clone().sub(pos).setY(0);
    if(!e.unit||!grounded(e)||delta.length()>10||delta.normalize().dot(dir)<.72)continue;
    for(let i=0;i<10;i++){
     const q=e.p.clone().addScaledVector(delta,.3);
     if(!lanes(q).length||vehicles().some(v=>contact(v,q,radius(e))))break;
     e.p.copy(q);
    }
   }
  }
  function hit(e,through){
   const crit=weapon===1&&has(15)&&Math.random()<.35;
   let d=[38,37,23,0,82][weapon+1];
   if(crit||weapon===3&&through&&has(21))d*=2;
   if(weapon===0&&has(11)&&distance(pos,e.p)<=5)hp=Math.min(100,hp+4);
   if(weapon===3&&has(22)){e.burn=t+2;e.tick||=t+.5}
   if(superGun(weapon<0?4:weapon))d*=weapon<0?2:1.65;
   hurt(e,Math.round(d*power));
   const jumps=crit?1:weapon===3&&has(20)?2:0;
   if(!jumps)return;
   const seen=new Set([e]);
   for(let i=0;i<jumps;i++){
    const other=targets(e.p).find(v=>!seen.has(v)&&distance(v.p,e.p)<10);
    if(!other)break;
    beam(e.p.clone().add(V(0,1,0)),other.p.clone().add(V(0,1,0)),crit?gold:blue,.09);
    hurt(other,Math.round(d*.65*power));seen.add(other);e=other;
   }
  }
  function fireRound(){
   streak=weapon===1&&t-shot<.18?Math.min(10,streak+1):0;
   shot=t;pulse(weapon+1);aimGun();
   const a=playerFlash.getWorldPosition(V()),target=targets().find(e=>distance(e.p,pos)<42);
   const b=target?target.p.clone().add(V(0,1,0)):a.clone().add(V(Math.sin(heading()),0,-Math.cos(heading())).multiplyScalar(30));
   const dir=b.clone().sub(a).normalize();

   next=t+([.56,.1,.72,.35][weapon]??.24)*rate*(weapon===1&&has(16)?1-.03*streak:1);
   switch(weapon){
    case -1:tone(680,108,.106,.16);noise(4100,.11,.33);break;
    case 0:tone(156,33,.38,.34);noise(640,.4,.75);flame(a,.92,.18);break;
    case 1:tone(335,71,.062,.14);noise(2200,.072,.28);break;
    case 2:tone(232,41,.57,.27);noise(440,.54,.52);launch(a,b,target);
     if(has(19))launch(a.clone().add(V(.55,0,0)),b,targets().find(e=>e!==target&&distance(e.p,pos)<42)||target);
     return;
    case 3:tone(2600,104,.28,.15);tone(1240,69,.34,.09);break;
   }
   const spread=weapon===0?(has(13)?4:2):0;
   for(let i=-spread;i<=spread;i++){
    let through=false;
    const ray=dir.clone().applyAxisAngle(V(0,1,0),i*.105);
    let remaining=weapon===3?Infinity:1+pierce,length=42;
    for(const e of targets()){
     const delta=e.p.clone().add(V(0,1,0)).sub(a),along=delta.dot(ray);
     if(along<0||along>42||delta.addScaledVector(ray,-along).length()>(e===boss?2:e.type==='car'?1.4:weapon===3&&has(21)?1.7:.82))continue;
     hit(e,through);through=true;impact(a.clone().addScaledVector(ray,along));
     if(--remaining===0){length=along;break}
    }
    const end=a.clone().addScaledVector(ray,length);
    if(weapon===3){
     const halo=fadeMesh(a.clone().lerp(end,.5),cube,blue,.25,(m,u)=>{
      m.scale.set(.31-u*.2,.31-u*.2,length);m.material.opacity*=.37;
     });
     halo.lookAt(end);beam(a,end,blue,.136);beam(a,end,0xf3ffff,.078);
    }else tracer(a,end);
   }
   if(weapon===0&&has(12))knockback(dir);
  }
  function spawn(type,point){
   const unit=['drone','car','boss'].includes(type)?null:models.soldier(type);
   const g=unit?.body||(type==='car'?models.vehicle(true):models[type]());
   root.add(g);
   const p=g.position;
   const index=enemies.length;
   for(let i=0;i<24;i++){
    const a=heading()+(i?i*Math.PI/4:0),r=index<4?10+index*4:22+Math.random()*9;
    const side=[-.8,2.4,-2,0][index%4];
    p.set(pos.x+r*Math.sin(a)+side*Math.cos(a),0,pos.z-r*Math.cos(a)+side*Math.sin(a));
    if(lanes(p).length)break;
   }
   const max=Math.ceil((1+.12*Math.max(0,wave-5))*{patrol:76,rifle:110,heavy:240,drone:65,car:420,captain:190,boss:2400}[type]);
   const e={g,p,type,unit,hp:max,max,next:t+2,flight:0};
   if(point)p.copy(point);
   if(type==='car'){
    g.rotation.y=Math.atan2(p.x-pos.x,p.z-pos.z);
    for(let i=0;i<16&& (vehicles().some(v=>overlap(v,e))||enemies.some(v=>grounded(v)&&contact(e,v.p,radius(v))));i++){
     p.addScaledVector(axes(e)[1],3);
    }
    if(!lanes(p).length||vehicles().some(v=>overlap(v,e))||enemies.some(v=>grounded(v)&&contact(e,v.p,radius(v)))){
     g.removeFromParent();return spawn('rifle');
    }
   }else separate(p,type==='boss'?1.8:radius(e),vehicles());
   e.surfaces=[];e.shot=-Infinity;e.flash=0;e.armor=0;
   g.traverse(m=>{if(m.isMesh&&m!==g.contact)e.surfaces.push([m,m.material])});
   if(unit)e.muzzle=muzzle(unit.gun,type==='captain'?.74:.6,0xff4917);
   enemies.push(e);
   if(type==='boss')boss=e;
   if(type==="car")return police(e);
   e.bar=box(g,red,0,type==='boss'?5:2.13,0,1,.075,.075,true);
  }
  const waves=[[],['patrol'],['rifle','patrol'],['heavy','drone'],['heavy','captain','rifle'],['captain','drone','heavy','rifle']];
  function summon(){
   const types=waves[Math.min(5,wave)],index=10+wave*3-left;
   const convoy=wave<2?0:wave<=5?1:2+Math.floor((wave-6)/3);
   const elite=wave>5&&Math.random()<Math.min(.8,(wave-5)*.06);
   spawn(index>=1&&index<=convoy?'car':elite?'captain':types[left%types.length]);
   left--;
  }
  function advance(){
   ui.classList.remove('paused');wave++;audio?.resume();paused=false;modal.hidden=true;left=10+wave*3;spawnAt=t+2;
   earn(250);
   announce(wave>5?'无尽通缉 · Wave '+wave+' ×'+multiplier():'通缉升级 '+'★'.repeat(wave));tone(450,1100,.65,.16);tone(1050,430,.88,.09);
   if(wave%5===0){spawn('boss');announce('⚠ Wave '+wave+' · 高危机甲出动')}
   for(let i=0;i<4;i++)summon();
  }
  function damage(d){
   if(roll>0)return;
   if(car){car.hp-=d/armor;if(car.hp<=0){
     const wreck=car.p;
     car.g.visible=false;board();blast(wreck,6,130);shake=.5;
     tone(125,26,.6,.32);announce('车辆爆炸 · 已弹出');
    }return}
   hp-=Math.max(0,d-shield);shield=Math.max(0,shield-d);
  }
  function police(e){
   const {g}=e;
   e.armor=120;e.charge=t+1;e.deploy=t+2;e.smoke=0;e.burst=0;
   e.bar=group(g);e.bar.position.y=2.7;
   box(e.bar,0x101626,0,0,0,3.3,.45,.06,true);
   e.health=box(e.bar,red,0,-.09,.05,3.1,.125,.04,true);
   e.shield=box(e.bar,blue,0,.09,.05,3.1,.125,.04,true);
   for(let i=-2;i<=2;i++)box(e.bar,0x101626,i*.52,.09,.085,.04,.15,.02,true);
   e.lights=[-1,1].map(side=>{
    const lamp=group(g),color=side<0?red:0x167aff;
    lamp.position.set(side*.34,1.76,.14);
    box(lamp,color,0,0,0,.68,.22,.4,true,round);glow(lamp,color,2.2);
    return lamp;
   });
   e.window=group(g);e.window.position.set(.94,1.27,-.46);
   e.muzzle=muzzle(e.window,0,0xff531b);
  }
  function strike(e){
   if(!(e.rush>t))return;
   e.rush=0;e.rest=t+2;shake=.26;
   if(!roll){damage(22);impulse.copy(e.dir).multiplyScalar(15);sparks(pos)}
  }
  function chase(e,d,dt){
   const {p,g}=e;
   e.lights.forEach((m,i)=>m.visible=(Math.floor(t*13)%2===i));
   if(e.hp<210&&t>=e.smoke){
    smokeAt(p);e.smoke=t+(e.hp<105?.09:.22);if(e.hp<105)sparks(p,3);
   }
   if(t>=e.deploy&&d<21){
    const point=safeSide(e,e.recruits?-1:1);
    if(point){
     spawn(e.recruits?'rifle':'patrol',point);e.deploy=e.recruits?Infinity:t+.35;
     e.recruits=true;announce('⚠ 警车放下增援！');tone(670,980,.24,.1);
    }
   }
   if(e.warn){
    if(t<e.go)return;
    e.warn.removeFromParent();e.warn=null;e.rush=t+.62;e.rest=t+2.5;
   }
   const rushing=e.rush>t;
   if(!rushing&&t>=e.charge&&d<=15&&d>3){
    e.dir=V(pos.x-p.x,0,pos.z-p.z).normalize();
    e.warn=group();e.warn.position.copy(p);e.warn.lookAt(p.clone().add(e.dir));
    for(const x of [-1,0,1])box(e.warn,red,x,.19,8,.12,.04,16,true);
    e.go=t+.95;e.charge=t+5;tone(480,1250,.42,.2);tone(960,450,.76,.12);
    announce('⚠ 警车冲撞 · 横向闪避');return;
   }
   if(rushing||d>8&&!(t<e.rest)){
    const goal=roadRoute(p,pos)?.[0]||pos;
    const dir=rushing?e.dir:V(goal.x-p.x,0,goal.z-p.z).normalize();
    drive(e,p.clone().addScaledVector(dir,dt*(rushing?26:15)),Math.atan2(-dir.x,-dir.z),dt);
   }else if(t>=e.next&&d<24){
    e.window.lookAt(pos.x,1,pos.z);
    enemyShot(e,3);e.next=t+(++e.burst%3?.17:1.9);
   }
  }
  function enemyShot(e,d){
   e.shot=t;flash(e.muzzle,0);tone(205,60,.07,.055);
   tracer(e.muzzle.getWorldPosition(V()),V(pos.x,1,pos.z),d);
  }
  function pursue(e,dt){
   const {type,p,g,unit}=e;
   if(e.flash&&t>=e.flash){tint(e,false);e.flash=0}
   if(e.tick&&t>=e.tick){
    e.tick+=.5;hurt(e,Math.round(20*power));
    if(e.tick>e.burn)e.tick=0;
    if(e.hp<=0)return;
   }
   if(e.flight)return;
   const d=distance(p,pos);
   if(e.muzzle)flash(e.muzzle,t-e.shot);
   if(d>52&&!e.warn){
    for(const a of [0,Math.PI/2,Math.PI,-Math.PI/2]){
     const q=V(pos.x+24*Math.sin(a),0,pos.z-24*Math.cos(a));
     if(!lanes(q).length)continue;
     if(type==='car'){
      const candidate={p:q,g};
      if(vehicles().some(v=>v!==e&&overlap(candidate,v))||enemies.some(v=>grounded(v)&&contact(candidate,v.p,radius(v))))continue;
     }else if(!separate(q,radius(e),vehicles()))continue;
     p.copy(q);return;
    }
   }
   if(type==='car')return chase(e,d,dt);
   const melee=type==='drone',pace=melee?9:type==='heavy'?2.6:3.65;
   const walking=!e.flash&&d>(melee?1.4:type==='patrol'?3:type==='heavy'?5:10);
   const aim=walking&&!melee?(roadRoute(p,pos)?.[0]||pos):pos;
   const angle=Math.atan2(aim.x-p.x,aim.z-p.z);
   g.rotation.y=d<19?Math.atan2(pos.x-p.x,pos.z-p.z):angle;
   if(walking){
    const stride=Math.min(distance(p,aim),dt*pace),old=p.clone();
    p.x+=Math.sin(angle)*stride;p.z+=Math.cos(angle)*stride;
    if(!lanes(p).length||!separate(p,radius(e),vehicles()))p.copy(old);
   }
   if(melee)for(const part of g.children)if(part.name==='rotor')part.rotation.y+=dt*62;
   if(unit){
    const speed=walking?pace:0;
    if(walking)march(unit,speed,dt);
    else{
     p.y=0;
     for(const l of unit.limbs){l.pivot.rotation.set(0,0,0);l.joint.rotation.set(l.arm?-.42:0,0,0)}
    }
    const aimWeight=T.MathUtils.clamp((21-d)/3,0,1);
    unit.grip(aimWeight,Math.max(0,1-(t-e.shot)/.18)**2,Math.max(0,(e.flash-t)/.11),speed);
   }
   if(e===boss&&e.warn&&t>e.strike){
    if(distance(pos,e.warn.position)<7)damage(wave>5?60:40);
    sparks(e.warn.position,35);e.warn.removeFromParent();e.warn=null;
   }
   if(e.flash||t<e.next||d>(melee?2.4:18))return;
   if(e===boss){
    e.warn=circle(pos,7,red);e.strike=t+(wave>5?1.25:1.65);e.next=t+(wave>5?3:4);announce('⚠ 机甲轰击 · 撤离红圈');
   }else{
    const burst=type==='rifle'||type==='captain';
    e.burst=(e.burst||0)+1;e.next=t+(burst&&e.burst%3 ? .21 : 2.25);
    if(melee)damage(9);else enemyShot(e,type==='heavy'?6:burst?2:4);
   }
  }
  function choose(id){
   choosing=false;
   if(id<26)chosen.push(id);
   const path=pathOf(id);
   counts[path]++;
   if(id<4){weapons[id+1].open=true;weapon=id;equip()}
   if(id===4)rate*=.68;
   if(id===5){
    if(weapon>=0)cancelReload();
    for(const w of weapons.slice(1)){
     w.max=Math.ceil(w.max*1.5);w.cap=Math.ceil(w.cap*1.5);
     w.mag=w.cap;w.reserve=w.max-w.cap;
    }
    pierce++;
   }
   if(id===6)agility=1.35;
   if(id===7){hp=100;shield+=80}
   if(id===8){
    cat=models.cat();root.add(cat);cat.position.copy(pos);cat.position.y=0;
   }
   if(id===9){
    const p=doors().sort((a,b)=>distance(a,pos)-distance(b,pos))[0];
    drop=box(root,gold,p.x,11,p.z,.48,22,.48,true,column);
    const crate=models.crate();crate.position.set(p.x,0,p.z);crate.name='crate';root.add(crate);
   }
   if(id===10)armor=2;
   if(id===19)weapons[3].time*=.65;
   if(id===24)rerolls+=2;
   if(id===26)hp=Math.min(100,hp+45);
   if(id===27)shield+=35;
   if(id===28){
    for(const w of weapons.slice(1))if(w.open)w.reserve=w.max-w.mag;
   }
   if(id===29)earn(800);
   if(id===30){shield+=20;rerolls++}
   if(id===31)power+=.1;
   advance();
   if(counts[path]===3){
    evolvedUntil=t+3;
    $('rEvolve').textContent='武器进化 · '+paths[path]+'超武「'+supers[path]+'」'+(path===4?' 手枪伤害翻倍':path===2?' 爆伤 195':' 伤害 +65%');
    waveRing(pos,12,gold);tone(350,1600,.8,.23);
   }
   hud();
  }
  function pips(path){
   return '<span class="rPips" aria-hidden="true">'+[1,2,3].map(n=>'<i class="'+(counts[path]>=n?'on':'')+'"></i>').join('')+'</span>';
  }
  function upgrade(){
   pause();audio?.suspend();modal.hidden=false;choosing=true;offered=[];
   modal.innerHTML=`<div id="rDraft">
    <div><div class="rWave">WAVE ${String(wave).padStart(2,'0')}　 /　 街区突围</div><h2>波次击退 · 三选一强化</h2></div>
    <div id="rPaths">${paths.map((name,i)=>`<span class="${superGun(i)?'ready':''}">${name}${superGun(i)?'★':counts[i]+'/3'}${pips(i)}</span>`).join('')}</div>
    <div id="rCards"></div><button id="rReroll"></button></div>`;
   $('rReroll').onclick=()=>{if(choosing&&rerolls){rerolls--;deal()}};
   deal();
  }
  function deal(){
   const pool=cards.map((_,i)=>i).filter(i=>!chosen.includes(i)&&!offered.includes(i)&&
    (i<11||pathOf(i)===4||weapons[pathOf(i)+1].open)&&(i!==28||weapons.slice(1).some(w=>w.open)));
   offered=[];$('rCards').replaceChildren();
   $('rReroll').innerHTML='⟳ 重随 <b>剩余 '+rerolls+'</b>';
   $('rReroll').disabled=!rerolls;
   const hasWeaponCard=pool.some(i=>pathOf(i)<4);
   for(let n=0;n<3;n++){
    const weights=pool.map(i=>{
     const path=pathOf(i);
     if(n===0&&hasWeaponCard&&path===4)return 0;
     return Math.pow(Math.min(1.5,.44+wave*.26),rarity(i))*(path<4&&counts[path]>0&&!superGun(path)?3:i>=26?.45:1);
    });
    let roll=Math.random()*weights.reduce((a,b)=>a+b);
    const [id]=pool.splice(weights.findIndex(w=>(roll-=w)<0),1);
    offered.push(id);
    const [name,desc,icon]=cards[id],r=rarity(id),btn=document.createElement('button');
    btn.style.setProperty('--tone',['#59caff','#c18aff','#ffce57'][r]);
    const path=pathOf(id),status=superGun(path)?'已进化★':counts[path]===2?'可进化超武':counts[path]+'/3';
    if(r===2)btn.className='legend';
    btn.innerHTML=`<span class="rTags"><small>${'◆'.repeat(r+1)} ${['普通','稀有','传说'][r]}</small>${paths[path]}流</span>
     <b aria-hidden="true">${perkIcon(icon)}</b><strong>${name}</strong><span class="rDesc">${desc}</span>
     <span class="rMeter">${pips(path)}${status}</span><em>选择强化　↗</em>`;
    btn.onclick=()=>{if(!events.signal.aborted&&choosing&&btn.isConnected)choose(id)};$('rCards').append(btn);
   }
  }
  const score=()=>bounty+Math.floor(t)*2;
  function victory(){
   pause();modal.hidden=false;tone(420,1380,.85,.2);
   modal.innerHTML=`<div class="rResult passed"><h2>MISSION PASSED</h2>
    <div class="rSubtitle">五星突围成功 · 总赏金 ¥${score().toLocaleString()}</div>
    <p>继续挑战保留通关奖励，落网时按最高波次结算</p>
    <div class="rActions"><button id="rCash">见好就收（结算上榜）</button>
    <button id="rEndless">继续无尽通缉（Wave 6+）</button></div></div>`;
   $('rCash').onclick=()=>finish(true);
   $('rEndless').onclick=()=>{advance();hud()};
  }
  function clearBossWave(){
   for(const e of enemies){e.g.removeFromParent();e.warn?.removeFromParent()}
   enemies.length=0;boss=null;left=0;
   if(wave===5){bounty+=5000;victory()}else upgrade();
  }
  function finish(win){
   ended=true;pause();engine?.stop();
   if(win)for(const f of [261.63,329.63,392,523.25])tone(f,f,1.45,.12);
   else tone(130,31,1.65,.32);
   const total=score();
   const grade=win?(total>=14500&&t<=300&&hp>=40?'S':'A'):wave>5||total>=9000&&wave===5?'A':'B';
   const result={won:win||wave>5,score:total,wave,stars:Math.min(5,wave),kills,rams,elapsedMs:Math.max(1,Math.round(t*1000)),grade};
   const local={...result,name:'本机玩家',guest:true};
   let rows=[local],saved=false;
   try{
    const old=storage.read().map(v=>typeof v==='number'?{score:v,name:'历史记录',guest:true}:v)
     .filter(v=>Number.isFinite(v?.score));
    rows=rows.concat(old).sort((a,b)=>Number(!!b.won)-Number(!!a.won)||highest(b)-highest(a)||b.score-a.score||
     (a.elapsedMs??Infinity)-(b.elapsedMs??Infinity)).slice(0,10);
    storage.write(rows);saved=true;
   }catch{}
   modal.hidden=false;
   modal.innerHTML=`<div class="rResult ${win?'passed':'wasted'}">
    <h2>${win?'MISSION PASSED':'WASTED'}</h2>
    <div class="rSubtitle">${win?'街头传说 · 通关胜利':wave>5?'五星已通关 · 无尽通缉结束':'通缉落网 · 战败结算'}</div>
    <div class="rPanel" id="rSummary">
     <div class="rValues">
      <div>最高波次 · Wave ${wave}<strong>${'★'.repeat(Math.min(wave,5))}</strong></div>
      <div>击倒数<strong>${kills}</strong></div>
      <div>撞飞数<strong>${rams}</strong></div>
      <div>${win?'通关用时':'生存用时'}<strong>${timeLabel(t)}</strong></div>
      <div>总赏金<strong>¥${total.toLocaleString('zh-CN')}</strong></div>
     </div>
     <div class="rGrade"><strong>${grade}</strong>综合评级</div>
    </div>
    <div class="rPanel" id="rRanking" hidden>
     <div id="rSource" role="status"></div>
     <div class="battleBoard" id="rBoard"></div>
    </div>
    <div class="rActions"><button id="rAgain">再来一局</button><button id="rRank">查看排行榜</button><button id="rBack">返回街区漫游</button></div>
   </div>`;
   $('rAgain').onclick=()=>{exit();run=start()};$('rBack').onclick=exit;
   const board=$('rBoard'),source=$('rSource'),rank=$('rRank');
   function render(list,title){
    if(events.signal.aborted)return;
    source.textContent=title+' · 最高波次 / 总赏金';
    board.replaceChildren();
    for(const [i,u] of list.entries()){
     const line=document.createElement('div');
     line.innerHTML='<b></b><span class="fighter"><span class="face"></span><span></span></span><span class="placement"></span><time></time><strong></strong>';
     const [badge,fighter,label,clock,points]=line.children;
     badge.textContent=i+1;
     const [icon,name]=fighter.children;
     name.textContent=u.name||u.handle||'游客';
     icon.textContent=u.guest?'客':Array.from(name.textContent)[0];
     if(!u.guest&&u.avatar_url){
      const img=new Image();img.alt='';img.onerror=()=>img.remove();
      img.avatarUrl=u.avatar_url;img.portraitHost=icon;ctx.showPortrait(img);
     }
     label.textContent='Wave '+highest(u);label.title=u.grade||'—';
     clock.textContent=u.elapsedMs?timeLabel(u.elapsedMs/1000):'—';
     points.textContent='¥'+u.score.toLocaleString('zh-CN');
     board.append(line);
    }
   }
   const fallback=()=>render(rows,saved?'本地排行榜 · TOP 10':'本地排行榜 · 无法保存');
   async function online(request){
    try{
     const {leaders}=await request;
     if(!Array.isArray(leaders)||!leaders.length||!leaders.every(u=>Number.isFinite(u?.score)&&
       u.elapsedMs>0&&typeof u.name==='string'&&['S','A','B'].includes(u.grade)))throw Error();
     render(leaders.slice(0,10),'街区排行榜 · TOP 10');
    }catch{fallback()}
   }
   if(ctx.submitRogue){
    source.textContent='正在读取排行榜…';
    const timer=setTimeout(fallback,4500);
    online(ctx.submitRogue(result)).finally(()=>clearTimeout(timer));
   }else fallback();
   rank.onclick=()=>{
    const open=$('rRanking').hidden;
    $('rRanking').hidden=!open;$('rSummary').hidden=open;
    rank.textContent=open?'返回战绩':'查看排行榜';
    if(open&&ctx.fetchRogue&&board.childElementCount)online(ctx.fetchRogue());
   };
  }
  let speed=0,smoke=0;
  function step(dt){
   if(paused)return;
   t+=dt;shake=Math.max(0,shake-dt);
   if(roll>0){move(Math.sin(heading())*dt*12,-Math.cos(heading())*dt*12);roll=Math.max(0,roll-dt)}
   if(boarding){
    const u=Math.min(1,(t-boarding.time)/.24);
    pos.x=T.MathUtils.lerp(boarding.from.x,car.p.x,u*u*(3-2*u));
    pos.z=T.MathUtils.lerp(boarding.from.z,car.p.z,u*u*(3-2*u));
    if(u===1)boarding=null;
    speed=0;
   }else if(car){
    speed=distance(pos,last)/(dt||1);
    if(speed>.1)drive(car,pos,Math.atan2(last.x-pos.x,last.z-pos.z),dt);
    if(car){pos.x=car.p.x;pos.z=car.p.z}
    if(engine)engine.frequency.value=60+speed*4;
   }else{
    move(impulse.x*dt,impulse.z*dt);impulse.multiplyScalar(Math.exp(-6*dt));
    const delta=pos.clone().sub(last),steps=Math.max(1,Math.ceil(delta.length()/.32));
    const list=vehicles();
    pos.copy(last);
    for(let i=0;i<steps;i++){
     const p=pos.clone().addScaledVector(delta,1/steps);
     if(!lanes(p).length||!separate(p,.52,list))break;
     pos.copy(p);
    }
   }
   if(car&&car.hp<30&&t>smoke){smoke=t+.14;smokeAt(car.p.clone())}
   if(t>=spawnAt&&(left>0||boss)&&targets().length<9){
    if(left<=0)left=4;
    summon();spawnAt=t+Math.max(.85,2.9-.13*Math.max(0,wave-5));
   }
   supplies(dt);
   if(fire)shoot();
   for(const e of targets())if(e.hp>0)pursue(e,dt);
   if(cat){
    const p=cat.position,e=targets()[0],goal=e?.p||pos;
    cat.getObjectByName("tail").rotation.y=Math.sin(t*5)*.55;
    cat.lookAt(goal.x,p.y,goal.z);p.lerp(V(goal.x,0,goal.z),Math.min(1,dt*13/(distance(p,goal)||1)));
    p.y=.48*Math.abs(Math.sin(t*7));
    cat.contact.position.y=.018-p.y;
    if(e&&distance(p,goal)<1&&t>=(cat.next||0)){hurt(e,52);sparks(p);cat.next=t+.6}
   }
   if(drop&&distance(drop.position,pos)<3){
    blast(drop.position,1000,999);hp=100;drop.removeFromParent();root.getObjectByName('crate')?.removeFromParent();drop=null;
   }
   updateEffects(dt);
   for(let i=enemies.length-1;i>=0;i--)if(enemies[i].hp<=0)enemies.splice(i,1);
   last.copy(pos);
   if(hp<=0)finish(false);
   else if(boss?.hp<=0)clearBossWave();
   else if(!left&&!enemies.length&&!effects.some(f=>f.g.contact))upgrade();
   hud();
  }
  let lastStats;
  function hud(){
   if(paused)return;
   const item=weapons[weapon+1];

   const button=$('rWeapon');
   const caption=item.name+' '+item.mag+'/'+(weapon<0?'12 ∞':item.reserve)+(loading?' · 换弹中…':'　⇄');
   if(button.textContent!==caption)button.textContent=caption;
   button.style.setProperty('--loaded',loading?(100*loading.u)+'%':'0%');
   $('rAlert').hidden=t>alertUntil;
   $('rHint').classList.toggle('driving',!!car);
   $('rCar').textContent=car?'下车':'上车';
   $('rHint').textContent=car?(car.hp<30?'⚠ 冒烟！立即下车':'F 下车 · 高速冲撞'):
    (nearby()?'F 上车 · ':'')+'空格 / 长按攻击 · Q 翻滚 · R 换弹 · 1–5 切枪';
   const bar=(v,c)=>'<i style="background:linear-gradient(90deg,'+c+' '+v+'%,#394356 '+v+'%)"></i>';
   $('rEvolve').hidden=t>=evolvedUntil;
   const stars=Math.min(5,wave);
   const stats=`<div><b>${'★'.repeat(stars)}</b><span>${'★'.repeat(5-stars)}</span>　WAVE ${wave<=5?'0'+wave+' / 05':wave+' 无尽 ×'+multiplier()}　 ${timeLabel(t)}</div>
   <div class="rProgress">${progress()}</div>
   击倒 ${kills}　撞飞 ${rams}　赏金 ¥${score()}　${car?'耐久 '+Math.ceil(car.hp):''}
   <div>生命 ${Math.max(0,hp)} ${bar(hp,'#39edb1')} 护盾 ${shield} ${bar(Math.min(100,shield),'#46caff')}${car?bar(car.hp,'orange'):''}</div>
   ${boss?'封锁机甲 '+bar(100*boss.hp/boss.max,'red'):''}${drop?'　◆ 补给 '+Math.round(distance(pos,drop.position))+'m':''}`;
    if(stats!==lastStats)$('rVitals').innerHTML=lastStats=stats;
  }
  function pose(){
   hero()?.setStreetPose(!!car&&!boarding,roll?roll/.42*6.28:0);

   gun.visible=!car;
   hero()?.combat(car?0:weapon<0?1:3,recoil(),0,0,aimGun());
   const back=car?8:5;
   camera.position.set(pos.x-back*Math.sin(heading())+Math.min(.09,shake*.32)*(Math.random()*2-1),(car?4.8:2.9)+recoil()*.08,pos.z+back*Math.cos(heading()));
   camera.lookAt(pos.x+5*Math.sin(heading()),1,pos.z-5*Math.cos(heading()));
   // Reset the camera every frame. Pulses never accumulate across rounds.
   const age=t-kickAt,u=Math.min(1,age/[.13,.23,.075,.26,.12][kickSlot]);
   const kick=[.047,.114,.038,.135,.068][kickSlot]*(1-u)**2;
   camera.translateY(kick*(kickSlot===4?Math.cos(14*u):Math.cos(6*u)));
   camera.translateX(kick*.42*Math.sin(10*u));
   camera.updateMatrixWorld();
   for(const e of enemies){
    e.bar.quaternion.copy(e.g.quaternion).invert().multiply(camera.quaternion);
    if(e.health){
     for(const [m,f] of [[e.health,e.hp/e.max],[e.shield,e.armor/120]]){
      m.scale.x=f*3.1;m.position.x=(f-1)*1.55;
     }
    }else e.bar.scale.x=e.hp/e.max;
   }
   if(paused)return;
   for(const n of numbers){
    const age=t-n.start;
    if(age>.68){n.label.remove();numbers.delete(n);continue}
    const screen=n.p.clone().add(V(0,1.65+age*1.7,0)).project(camera);
    n.label.hidden=Math.abs(screen.z)>1;
    n.label.style.left=((screen.x+1)*ui.clientWidth/2+n.x)+'px';
    n.label.style.top=((1-screen.y)*ui.clientHeight/2)+'px';
    n.label.style.opacity=Math.min(1,(.68-age)*4);
   }
  }
  equip();
  advance();hud();
  return {snapshot,step,pose,get paused(){return paused},get speed(){return boarding?0:car?25:6*agility}};
 }
 return {get active(){return !!run},get paused(){return !!run?.paused},get speed(){return run.speed},
  step:dt=>run.step(dt),pose:()=>run.pose()};
}
