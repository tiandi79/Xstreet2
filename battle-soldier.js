import * as T from './three.module.js';
import {mergeGeometries} from './assets/three/BufferGeometryUtils.js';

const palettes=[
  ['#609442','#25492e','#a6bc69','#393e21'],
  ['#e3b468','#946337','#ffe5a0','#af844d'],
  ['#94a2ad','#535f70','#d1d8db','#3a424e'],
  ['#305997','#14273e','#668ac9','#1c395e'],
  ['#f6fbff','#a9c0cc','#dae7ec','#7f909e'],
  ['#a32e39','#511e28','#e2604a','#712b2c'],
  ['#1a988a','#174841','#75d1b0','#236961'],
  ['#976ab5','#462f61','#d4a5df','#704373'],
  ['#d86b26','#7e3923','#ffad55','#994526']
];
function fabric(palette,identity,strong){
  const tile=document.createElement('canvas');
  tile.width=tile.height=128;
  const c=tile.getContext('2d');
  c.fillStyle=palette[0];c.fillRect(0,0,128,128);
  // Offset the print by handle, keeping the battle RNG sequence unchanged.
  let offset=0;
  for(const c of identity)offset=(Math.imul(offset,31)+c.charCodeAt(0))>>>0;
  c.globalAlpha=strong?1:.65;
  for(let i=0;i<84;i++){
    let x=(Math.floor(Math.random()*32)+offset)%32,y=(Math.floor(Math.random()*28)+(offset>>>5))%28;
    c.fillStyle=palette[1+i%3];
    for(let j=0;j<5;j++){
      c.fillRect(x*4,y*4,12,8);
      x+=Math.floor(Math.random()*5)-2;y+=Math.floor(Math.random()*3)-1;
    }
  }
  // A solid white UV region allows vertex-tinted kit and fabric in one draw.
  c.globalAlpha=1;
  c.fillStyle='#fff';c.fillRect(0,112,128,16);
  const map=new T.CanvasTexture(tile);
  map.colorSpace=T.SRGBColorSpace;
  return map;
}

// One shared mesh per moving segment. Coordinates are metres, facing +Z.
export function soldierFactory(own,strong=true){
  const sphere=new T.SphereGeometry(.5,12,8);
  const capsule=new T.CapsuleGeometry(.5,.9,3,10).scale(1,1/1.9,1);
  const taper=new T.CylinderGeometry(.5,.42,1,12);
  const block=new T.BoxGeometry();
  const black='#18242b',rubber='#303c40',strap='#4c5648',skin='#bc8056';
  function part(build){
    const pieces=[];
    function add(shape,tint,x,y,z,w,h,d,angle=0){
      const g=shape.clone().scale(w,h,d).rotateZ(angle).translate(x,y,z);
      const uv=g.attributes.uv,color=new T.Color(tint||'#ffffff');
      const rgb=new T.BufferAttribute(new Float32Array(uv.count*3),3);
      for(let i=0;i<uv.count;i++){
        if(tint)uv.setXY(i,.5,.06);
        else uv.setY(i,.15+.85*uv.getY(i));
        const up=g.attributes.normal.getY(i);
        const light=tint===skin?1:tint===black||tint===rubber?.95+.21*up:.96+.11*up;
        rgb.setXYZ(i,color.r*light,color.g*light,color.b*light);
      }
      g.setAttribute('color',rgb);pieces.push(g);
    }
    build(add);
    const merged=own(mergeGeometries(pieces));
    pieces.forEach(g=>g.dispose());
    return merged;
  }
  const torso=part(add=>{
    add(sphere,null,0,.872,0,.38,.27,.29);
    add(taper,null,0,1.117,0,.449,.444,.28);
    add(sphere,null,0,1.313,0,.49,.159,.286);
    add(taper,black,0,.95,0,.409,.075,.316);
    add(block,strap,0,.948,.163,.083,.055,.023);
    add(capsule,rubber,0,1.165,.075,.382,.456,.218);
    add(capsule,strap,0,1.169,-.12,.338,.445,.175);
    add(capsule,black,0,1.392,0,.185,.19,.184);
    for(const side of [-1,1]){
      add(capsule,black,side*.128,1.267,.119,.066,.24,.084,side*-.19);
      add(capsule,strap,side*.145,1.35,.015,.069,.08,.251);
      add(capsule,rubber,side*.2,.953,0,.082,.127,.141);
    }
    for(let i=-1;i<=1;i++){
      add(capsule,strap,i*.104,1.093,.181,.095,.161,.067);
      add(block,black,i*.104,1.112,.214,.084,.022,.01);
    }
    add(block,'#deb66a',0,1.253,.185,.135,.035,.012);
    add(sphere,skin,0,1.532,.01,.263,.323,.266);
    add(capsule,skin,0,1.478,.049,.219,.188,.195);
    add(sphere,null,0,1.633,-.018,.344,.232,.352);
    add(sphere,black,0,1.596,.054,.347,.047,.324);
    add(sphere,black,0,1.546,.105,.301,.113,.143);
    for(const side of [-1,1]){
      add(sphere,'#296276',side*.065,1.55,.161,.126,.071,.047,side*.11);
      add(sphere,'#89d7d9',side*.066,1.565,.182,.072,.009,.008,side*.11);
      add(capsule,rubber,side*.144,1.533,-.01,.056,.143,.109);
    }
    add(sphere,skin,0,1.496,.151,.051,.058,.05);
    add(sphere,'#5c3930',0,1.456,.144,.079,.012,.009);
  });
  const arm=part(add=>{
    add(capsule,null,0,-.121,0,.16,.384,.173);
    add(capsule,rubber,0,-.257,0,.137,.13,.14);
  });
  const forearm=part(add=>{
    add(capsule,null,0,-.118,0,.139,.325,.145);
    add(taper,black,0,-.217,0,.133,.068,.134);
    add(capsule,rubber,0,-.298,.005,.115,.178,.138);
    add(sphere,black,0,-.295,.052,.106,.095,.07);
  });
  const thigh=part(add=>{
    add(capsule,null,0,-.169,0,.206,.496,.219);
    add(taper,strap,0,-.134,0,.212,.05,.224);
    add(capsule,null,0,-.215,.072,.157,.183,.108);
  });
  const shin=part(add=>{
    add(capsule,null,0,-.129,0,.164,.393,.183);
    add(capsule,rubber,0,-.003,.074,.151,.18,.089);
    add(taper,black,0,-.264,0,.169,.194,.18);
    add(sphere,rubber,0,-.352,.053,.175,.145,.286);
    add(sphere,black,0,-.4,.051,.181,.063,.3);
  });
  for(const g of [sphere,capsule,taper,block])g.dispose();
  return function createCamoSoldier(i,user){
    // Identity belongs to the actor. Geometry stays shared across uniforms.
    const identity=user?.handle??String(i);
    const coat=own(new T.MeshLambertMaterial({map:own(fabric(palettes[i%palettes.length],identity,strong)),vertexColors:true}));
    const body=new T.Group(),upper=new T.Group(),limbs=[];
    body.userData.appearanceId=identity;
    body.add(upper);upper.add(new T.Mesh(torso,coat));
    for(const side of [-1,1])for(const isArm of [false,true]){
      const pivot=new T.Mesh(isArm?arm:thigh,coat);
      const joint=new T.Mesh(isArm?forearm:shin,coat);
      pivot.position.set(side*(isArm ? .244 : .105),isArm?1.295:.824,0);
      joint.position.y=isArm?-.271:-.395;
      (isArm?upper:body).add(pivot);pivot.add(joint);
      limbs.push({pivot,joint,arm:isArm,sign:isArm?side:-side});
    }
    return {body,upper,limbs,coat,soldier:true,phase:i};
  };
}

// Both rigs use +Z forward. Rotate the upper body about the hips without
// tipping the feet, nameplate or health bar forward.
export function march(a,pace,dt){
  const run=T.MathUtils.smoothstep(pace,1.9,4.3);
  a.phase+=dt*(4.6+pace*1.05+run*2.4);
  const swing=Math.sin(a.phase),drive=Math.cos(a.phase);
  const hip=a.soldier ? .824:.76,lean=.045+.32*run;
  a.upper.rotation.x=lean;
  a.upper.position.set(0,hip*(1-Math.cos(lean)),-hip*Math.sin(lean));
  let lowest=Infinity;
  for(const {pivot,joint,arm,sign} of a.limbs){
    const stride=sign*swing;
    if(arm){
      pivot.rotation.set(stride*(.49+.48*run)+.12+.22*run,0,sign*.11);
      joint.rotation.x=-.36-.8*run+.13*stride;
      continue;
    }
    const lift=Math.max(0,-sign*drive);
    const knee=.14+(.78+.91*run)*lift*lift;
    const thigh=stride*(.49+.4*run)-.07-knee*.46;
    pivot.rotation.x=thigh;
    joint.rotation.x=knee;
    const shin=thigh+knee;
    const foot=a.soldier?
      hip-.395*Math.cos(thigh)-.4*Math.cos(shin)-.051*Math.sin(shin)-Math.hypot(.032*Math.cos(shin),.15*Math.sin(shin)):
      hip-.34*Math.cos(thigh)-.33*Math.cos(shin)-.06*Math.sin(shin)-.12;
    lowest=Math.min(lowest,foot);
  }
  a.body.position.y=.006-lowest+(.014+.083*run)*drive*drive;
}

const down=new T.Vector3(0,-1,0);
const dir=new T.Vector3(),bend=new T.Vector3(),first=new T.Vector3();
const inverse=new T.Quaternion();
function reach({pivot,joint,sign},target,lower){
  const upper=-joint.position.y;
  dir.subVectors(target,pivot.position);
  const d=T.MathUtils.clamp(dir.length(),.08,upper+lower-.001);
  dir.normalize();
  const along=(upper*upper-lower*lower+d*d)/(2*d);
  bend.set(sign*.52,-1,0);
  bend.addScaledVector(dir,-bend.dot(dir)).setLength(Math.sqrt(Math.max(0,upper*upper-along*along)));
  first.copy(dir).multiplyScalar(along).add(bend);
  dir.multiplyScalar(d).sub(first);
  pivot.quaternion.setFromUnitVectors(down,first.normalize());
  joint.quaternion.setFromUnitVectors(down,dir.normalize()).premultiply(inverse.copy(pivot.quaternion).invert());
}

const grip=new T.Vector3(),support=new T.Vector3(),fist=new T.Vector3();
export function aimEnemy(a,kick,punch,age){
  const lean=a.upper.rotation.x,scale=a.soldier?1:1.18;
  const shoulder=a.soldier?1.295:1.38;
  if(a.gun){
    const aim=1-T.MathUtils.smoothstep(age,.18,.47);
    const pistol=a.gun===1;
    const pitch=-lean+.34*(1-aim)-kick;
    const reachZ=(pistol ? .39:.265)+aim*(pistol ? .12:.045)-kick*.31;
    const x=pistol?(a.soldier?-.14:-.26):(a.soldier?-.105:-.155);
    grip.set(x,shoulder-.265+.21*aim-.16*lean,reachZ*scale);
    // Compensate the torso lean and point the local -Z barrel forward.
    a.weapon.position.copy(grip);
    a.weapon.rotation.set(pitch,Math.PI,0);
    support.set(-.051,-.016,-.141).multiplyScalar(a.weapon.scale.x).applyQuaternion(a.weapon.quaternion).add(grip);
  }
  for(const limb of a.limbs){
    if(!limb.arm)continue;
    const right=limb.sign===-1;
    // Swing the supporting shoulder forward to cradle a long gun.
    if(!right){
      const brace=a.gun>1;
      limb.pivot.position.x=a.soldier?(brace ? .21 : .244):(brace ? .38 : .49);
      limb.pivot.position.z=brace?(a.soldier ? .075 : .175):0;
    }
    if(a.gun){
      if(a.gun===1&&!right)continue;
      reach(limb,right?grip:support,a.soldier ? .298:.33);
    }else if(age<.42){
      const power=limb.sign===a.side?punch:0;
      fist.set(limb.sign*(a.soldier ? .17:.31)*(1-.52*power),shoulder-.095+.19*power,(.18+.39*power)*scale);
      reach(limb,fist,a.soldier ? .298:.33);
    }
  }
}
