import {mergeGeometries} from './assets/three/BufferGeometryUtils.js';
import * as T from './three.module.js';

// Bake the whole deck once. A fixed seed keeps the boards identical on reload.
function walnutDeck(){
  const width=1536,rowHeight=62,height=rowHeight*10;
  const pixels=new Uint8Array(width*height*4);
  const tones=[0x805036,0x75462f,0x885437,0x794934,0x905d40];
  let seed=82;
  function random(){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  for(let row=0;row<10;row++){
    let left=-((row*217+83)%510);
    while(left<width){
      const length=470+Math.floor(random()*160);
      const tone=tones[Math.floor(random()*tones.length)];
      const phase=random()*6.28;
      const knotX=random()<.34?length*(.25+.5*random()):-1000;
      const knotY=16+random()*30;
      const grain=Array.from({length:128},()=>random()-.5);
      for(let x=Math.max(0,left);x<Math.min(width,left+length);x++){
        const u=x-left,dx=(u-knotX)/32;
        const wave=3*Math.sin(u*.019+phase)+1.2*Math.sin(u*.043+phase);
        for(let v=0;v<rowHeight;v++){
          const y=row*rowHeight+v,dy=(v-knotY)/8;
          const radius=dx*dx+dy*dy;
          // Bend the long grain around knots and vary the spacing of growth rings.
          const line=v+24+wave+5*dy/(.4+radius)+1.6*Math.sin(v*.16+u*.012);
          const n=Math.floor(line);
          const fibre=grain[n]+(grain[n+1]-grain[n])*(line-n);
          const ring=Math.sin(line*.65+phase+.7*Math.sin(line*.27));
          let light=1+.065*Math.sin(line*.24)+.19*fibre-.12*ring**8+.08*(random()-.5);
          if(radius<3)light-=.44*Math.exp(-radius*3)+.08*Math.cos(10*radius)/(1+radius);
          if(u<2||v<2)light=.36;
          else if(u===2||v===2)light=1.22;
          // A darker continuous walnut lip wraps over the exposed threshold.
          const edge=Math.min(x,width-1-x,y,height-1-y);
          if(edge<16)light=edge===15?.3:.61+.05*Math.sin(edge*2+wave);
          const k=4*(y*width+x);
          pixels[k]=(tone>>16)*light;
          pixels[k+1]=((tone>>8)&255)*light;
          pixels[k+2]=(tone&255)*light;
          pixels[k+3]=255;
        }
      }
      left+=length;
    }
  }
  const map=new T.DataTexture(pixels,width,height);
  map.colorSpace=T.SRGBColorSpace;
  map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.magFilter=T.LinearFilter;
  map.anisotropy=4;
  // The shell uses unscaled local X/Z coordinates for its UVs.
  map.repeat.set(1/4.56,1/1.84);
  map.offset.set(.5,.5);
  map.needsUpdate=true;
  return new T.MeshStandardMaterial({map,roughness:.76,metalness:0});
}

// x grows east, z grows south. Stop on the departure side after turning
// around at each terminus. Keep the first platform clear of the junction and cats.
const laneOffset=1.75,axes=[[12,0],[179,-122],[301,-244]];
function platforms(direction,axes){
  return axes.map(([x,z],i)=>[x,z-laneOffset*(i===0?1:i===2?-1:direction)]);
}
export const tramStops=platforms(1,axes);


// Both directions make a left turn followed by a right turn. Concentric
// arcs about the road bends keep the same signed offset through each corner.
function route(station,dir){
  const [x,z]=axes[station],[end,endZ]=axes[station+dir];
  const cross=122*(1+Math.min(station,station+dir));
  const radius=6,inner=radius-laneOffset,outer=radius+laneOffset;
  const first=dir*(cross-x)-radius,vertical=dir*(z-endZ)-2*radius;
  const last=dir*(end-cross)-radius,quarter=Math.PI/2;
  const turnBack=station+dir!==1;
  const length=first+vertical+last+(inner+outer)*quarter+(turnBack?Math.PI*laneOffset:0);
  // Local coordinates point along the initial heading and to its left.
  function sample(distance){
    function pose(along,left,angle){
      return {x:x+dir*along,z:z-dir*left,rotation:(dir===1?Math.PI:0)+angle};
    }
    if(distance<=first)return pose(distance,laneOffset,0);
    distance-=first;
    if(distance<inner*quarter){
      const a=distance/inner;
      return pose(first+inner*Math.sin(a),radius-inner*Math.cos(a),a);
    }
    distance-=inner*quarter;
    if(distance<=vertical)return pose(first+inner,radius+distance,quarter);
    distance-=vertical;
    const across=first+2*radius,up=radius+vertical;
    if(distance<outer*quarter){
      const a=distance/outer;
      return pose(across-outer*Math.cos(a),up+outer*Math.sin(a),quarter-a);
    }
    distance-=outer*quarter;
    if(!turnBack||distance<=last)return pose(across+distance,up+outer,0);
    // A continuous semicircle joins the two platforms before passengers exit.
    const a=(distance-last)/laneOffset;
    return pose(across+last+laneOffset*Math.sin(a),up+radius+laneOffset*Math.cos(a),-a);
  }
  return {length,sample};
}

// Straight east-west lines use the same left lane and terminal U-turn as line 1.
function straightRoute(axes,station,dir){
  const [x,z]=axes[station],next=station+dir;
  const run=Math.abs(axes[next][0]-x);
  const length=run+(next===1?0:Math.PI*laneOffset);
  return {length,sample(distance){
    const angle=Math.max(0,distance-run)/laneOffset;
    return {
      x:x+dir*(Math.min(run,distance)+laneOffset*Math.sin(angle)),
      z:z-dir*laneOffset*Math.cos(angle),
      rotation:(dir===1?Math.PI:0)-angle
    };
  }};
}

const lines=[
  [axes,0x00665c,0xe6a64a],
  [[[-330,-244],[-155,-244],[85,-244]],0x244b80,0xdab677],
  [[[-325,-122],[-155,-122],[-35,-122]],0x89354a,0xe9aa78],
  [[[-330,122],[-205,122],[35,122]],0x316759,0xced6c6],
  [[[85,244],[205,244],[330,244]],0x644477,0xe9c569]
];

// Parked cars face 0 or PI. Include the end trim and .20 clearance for the walker.
const bodyX=2.43+.20, bodyZ=1.01+.20;
const stepZ=1.19, stepDepth=.66, stepWidth=1.46;

// Transform the walker's axis sweep into the car's local X/Z plane.
// Clip its time interval against both slabs. Tangential motion stays free.
function limitAxis(car,pos,axis,target){
  const c=Math.cos(car.rotation), s=Math.sin(car.rotation);
  const dx=pos.x-car.position.x, dz=pos.z-car.position.z;
  const delta=target-pos[axis];
  let enter=0, leave=1;
  function clip(origin,velocity,half){
    if(Math.abs(velocity)<1e-10)return Math.abs(origin)<half-1e-8;
    const a=(-half-origin)/velocity, b=(half-origin)/velocity;
    enter=Math.max(enter,Math.min(a,b));
    leave=Math.min(leave,Math.max(a,b));
    return enter<leave-1e-10;
  }
  if(clip(c*dx-s*dz,delta*(axis==='x'?c:-s),bodyX)&&
     clip(s*dx+c*dz,delta*(axis==='x'?s:c),bodyZ)){
    return pos[axis]+delta*enter;
  }
  return target;
}

// After the car moves or rotates, push a covered walker to the closest face.
function separate(car,pos){
  const c=Math.cos(car.rotation), s=Math.sin(car.rotation);
  const dx=pos.x-car.position.x, dz=pos.z-car.position.z;
  const x=c*dx-s*dz, z=s*dx+c*dz;
  const gapX=bodyX-Math.abs(x), gapZ=bodyZ-Math.abs(z);
  if(gapX<=0||gapZ<=0)return;
  const pushX=gapX<gapZ?Math.sign(x||1)*gapX:0;
  const pushZ=gapX<gapZ?0:Math.sign(z||1)*gapZ;
  pos.x+=c*pushX+s*pushZ;
  pos.z+=-s*pushX+c*pushZ;
}

export function sightseeing(scene,ring,blocked,finish=m=>m){
  const template=buildTemplate(walnutDeck(),finish);
  const cars=lines.map((line,i)=>createCar(scene,ring,blocked,i+1,line,template,finish));
  let current=cars[0];
  return {
    cars,
    // Sweep each axis separately, matching street movement and allowing sliding.
    limitMove(pos,axis,target){
      for(const car of cars){
        if(car.passenger!==pos)target=limitAxis(car,pos,axis,target);
      }
      return target;
    },
    get busy(){return current.busy},
    get state(){return current.state},
    get action(){return current.action},
    get height(){return current.height},
    get stride(){return current.stride},
    get facing(){return current.facing},
    look:(...args)=>current.look(...args),
    interact:()=>current.interact(),
    pose:(...args)=>current.pose(...args),
    update(dt,pos,yaw,walking,battle,right,forward){
      // Lock boarding for the entire frame, including the last frame of exit.
      let canBoard=walking&&!current.busy;
      for(const car of cars){
        car.update(dt,pos,yaw,canBoard,battle,right,forward);
        if(!battle&&car.passenger!==pos)separate(car,pos);
        if(car.busy){current=car;canBoard=false}
      }
    }
  };
}

// Merge once in local space. Instances share immutable buffers, never car state.
function buildTemplate(deck,finish){
  const car=new T.Group(),[,green,gold]=lines[0];
  const cream=0xffedc8, dark=0x132d32;
  const paints=new Map(), wheels=[];
  const glass=new T.MeshStandardMaterial({color:0x97d8db,roughness:.16,transparent:true,opacity:.22,depthWrite:false});
  function part(color,geometry,x,y,z){
    if(!paints.has(color))paints.set(color,color.isMaterial?color:new T.MeshStandardMaterial({
      color,roughness:color===gold?.24:color===green?.34:[0x161c20,0x202428].includes(color)?.87:.55,
      metalness:color===gold?.81:.025
    }));
    const mesh=new T.Mesh(geometry,paints.get(color));
    mesh.position.set(x,y,z);
    mesh.receiveShadow=true;
    car.add(mesh);
    return mesh;
  }
  // Project the edge subdivisions onto a rounded shell, keeping the panels flat.
  function box(color,x,y,z,w,h,d,r=0){
    const n=r?7:1;
    const g=new T.BoxGeometry(w,h,d,n,n,n);
    if(r){
      const {position,normal}=g.attributes;
      const p=new T.Vector3(),core=new T.Vector3(),half=new T.Vector3(w,h,d).multiplyScalar(.5);
      const inner=half.clone().addScalar(-Math.min(r,w*.49,h*.49,d*.49));
      for(let k=0;k<position.count;k++){
        p.fromBufferAttribute(position,k);
        for(const axis of ['x','y','z']){
          const t=p[axis]/half[axis];
          core[axis]=Math.sign(t)*inner[axis];
          p[axis]=Math.sign(t)*Math.max(0,(Math.abs(t)*n-1)/6);
        }
        p.normalize();
        normal.setXYZ(k,p.x,p.y,p.z);
        p.multiplyScalar(half.x-inner.x).add(core);
        position.setXYZ(k,p.x,p.y,p.z);
      }
    }
    return part(color,g,x,y,z);
  }
  function disc(color,x,y,z,r,len,axis='z'){
    const g=new T.CylinderGeometry(r,r,len,32);
    if(axis==='z')g.rotateX(Math.PI/2);
    if(axis==='x')g.rotateZ(Math.PI/2);
    return part(color,g,x,y,z);
  }
  // Keep the contact shadow on the moving car, outside the cached sun map.
  const shade=new T.Mesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({
    color:0x15252a,transparent:true,opacity:.32,depthWrite:false
  }));
  shade.rotation.x=-Math.PI/2;
  shade.scale.set(2.58,1.24,1);
  shade.position.y=.045;
  shade.material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 p=abs(shadeUv-.5)*vec2(5.16,2.48);
      float tire=1.-smoothstep(.06,.29,length(p-vec2(1.48,.92)));
      diffuseColor.a=.32*(1.-smoothstep(.33,.5,length(shadeUv-.5)))+.43*tire;
      #include <opaque_fragment>
    `);
    shader.vertexShader='varying vec2 shadeUv;\n'+shader.vertexShader.replace('#include <begin_vertex>','shadeUv=uv;\n#include <begin_vertex>');
    shader.fragmentShader='varying vec2 shadeUv;\n'+shader.fragmentShader;
  };
  car.add(shade);
  // Rounded rectangular cross sections. Vary width, depth and corner radius
  // independently along the vertical profile, even on very thin trim.
  function shell(color,x,y,z,sections){
    const positions=[],indices=[],uv=[],count=48;
    for(const [dy,w,d,r] of sections){
      for(let k=0;k<count;k++){
        const corner=Math.floor(k/12),a=(corner+k%12/11)*Math.PI/2;
        const px=(corner===0||corner===3?1:-1)*(w/2-r)+r*Math.cos(a);
        const pz=(corner<2?1:-1)*(d/2-r)+r*Math.sin(a);
        positions.push(px,dy,pz);
        uv.push(px,pz);
      }
    }
    const last=(sections.length-1)*count;
    for(let k=0;k<count;k++){
      const next=(k+1)%count;
      for(let j=0;j<last;j+=count){
        const a=j+k,b=j+next;
        indices.push(a,a+count,b,b,a+count,b+count);
      }
      if(k>0&&k<count-1)indices.push(0,k,next,last,last+next,last+k);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setIndex(indices);
    g.computeVertexNormals();
    return part(color,g,x,y,z);
  }
  function band(color,x,y,z,w,h,d,r){
    const e=Math.min(.022,h*.26);
    return shell(color,x,y,z,[
      [-h/2,w-2*e,d-2*e,r-e],[-h/2+e,w,d,r],
      [h/2-e,w,d,r],[h/2,w-2*e,d-2*e,r-e]
    ]);
  }
  band(dark,0,.36,0,4.48,.24,1.73,.39);
  band(deck,0,.51,0,4.56,.1,1.84,.39);
  for(const x of [-.51,.51])box(dark,x,.192,1.065,.09,.08,.81,.025);
  band(gold,0,.25,stepZ,stepWidth,.09,stepDepth,.16);
  for(let k=-1;k<=1;k++)box(dark,0,.297,1.19+k*.16,1.26,.012,.036);
  const roofStart=car.children.length;
  shell(green,0,0,0,[
    [2.68,4.42,1.89,.32],[2.69,4.65,2.05,.42],[2.73,4.82,2.18,.49],
    [2.79,4.89,2.23,.51],[2.84,4.88,2.22,.5]
  ]);
  band(gold,0,2.826,0,4.92,.046,2.25,.51);
  shell(cream,0,0,0,[
    [2.842,4.88,2.21,.5],[2.884,4.88,2.21,.5],[2.94,4.81,2.15,.51],
    [2.997,4.64,2.02,.53],[3.044,4.35,1.79,.56],[3.08,3.86,1.4,.59],[3.1,3.2,.74,.36]
  ]);
  // Keep the canopy separate so tall buildings remain visible when looking up.
  const roof=car.children.slice(roofStart);
  for(const panel of roof){
    panel.material=panel.material.clone();
    panel.material.transparent=true;
  }
  for(const [color,depth,width,height] of [[gold,1.123,2.48,.394],[green,1.151,2.43,.35]]){
    band(color,0,2.83,depth,width,.068,height,height*.48).rotation.x=Math.PI/2;
  }
  for(const i of [-1,1]){
    const end=i*1.99;
    shell(green,end,0,0,[
      [.42,.52,1.61,.25],[.52,.68,1.84,.33],[.7,.76,1.92,.37],
      [.94,.76,1.92,.37],[1.1,.7,1.9,.34],[1.21,.56,1.83,.27]
    ]);
    band(gold,end,1.18,0,.644,.041,1.89,.31);
    shell(cream,end,0,0,[[1.19,.64,1.88,.31],[1.23,.63,1.87,.31],[1.29,.54,1.79,.26],[1.32,.35,1.62,.17]]);
    band(dark,end,.48,0,.86,.145,1.99,.42);
    band(gold,end,.5,0,.878,.033,2.005,.43);
    box(glass,i*2.06,1.99,0,.018,1.38,1.71);
    band(dark,i*2.366,.845,0,.39,.035,.82,.19).rotation.z=Math.PI/2;
    for(let k=-2;k<=2;k++)disc(gold,i*2.39,.845+k*.063,0,.012,.71-.045*k*k);
    // Upholstery has a crowned cushion, contrast welt and swept backrest.
    band(0x673526,i*1.48,.7,0,.64,.31,1.6,.23);
    const saddle=0xa74322;
    shell(saddle,i*1.46,0,0,[[.81,.53,1.43,.24],[.86,.69,1.61,.27],[.94,.72,1.64,.28],
      [.994,.68,1.59,.28],[1.036,.53,1.48,.23],[1.047,.32,1.27,.15]]);
    band(0xffbc72,i*1.46,.925,0,.727,.018,1.65,.28);
    for(const j of [-1,1]){
      const back=shell(saddle,0,0,0,[
        [-.34,.16,.65,.079],[-.29,.22,.79,.109],[.06,.24,.81,.119],
        [.25,.22,.78,.109],[.33,.18,.68,.089],[.365,.12,.5,.059],[.38,.08,.31,.039]
      ]);
      back.rotation.z=-i*.15;
      back.position.set(i*1.777,1.318,j*.409);
      disc(gold,i*2.316,.938,j*.599,.172,.098,'x');
      disc(dark,i*2.37,.938,j*.599,.146,.034,'x');
      const lens=part(0xfff1bc,new T.SphereGeometry(.122,32,16),i*2.389,.938,j*.599);
      lens.geometry.scale(.54,1,1);
      disc(0xff8829,i*2.352,.695,j*.558,.048,.031,'x');
      band(green,i*1.45,.741,j*.87,1.48,.51,.195,.096);
      band(gold,i*1.45,.972,j*.87,1.49,.045,.205,.1);
      band(cream,i*1.45,1.022,j*.87,1.49,.087,.209,.102);
      disc(green,i*2.06,1.99,j*.84,.044,1.43,'y');
      for(const y of [1.34,2.625])disc(gold,i*2.06,y,j*.84,.061,.115,'y');
      if(j===1){
        const handle=new T.CatmullRomCurve3([[.82,.81,.95],[.755,.92,1.015],[.755,1.42,1.015],
          [.8,1.49,1.015],[.87,1.46,1.015],[.93,1.05,.91]].map(([x,y,z])=>new T.Vector3(i*x,y,z)));
        part(gold,new T.TubeGeometry(handle,32,.026,10,false),0,0,0);
      }
      const x=i*1.48;
      const tire=disc(0x161c20,x,.36,j*.905,.315,.221);
      wheels.push(tire);
      part(0x202428,new T.TorusGeometry(.291,.069,16,64),x,.36,j*.966);
      disc(cream,x,.36,j*1.024,.257,.022);
      disc(dark,x,.36,j*1.04,.218,.024);
      part(gold,new T.TorusGeometry(.196,.012,10,48),x,.36,j*1.054);
      disc(green,x,.36,j*1.054,.148,.033);
      const hub=part(gold,new T.SphereGeometry(.093,32,16),x,.36,j*1.068);
      hub.geometry.scale(1,1,.55);
      for(let a=0;a<8;a++){
        const angle=a*Math.PI/4;
        tire.attach(disc(cream,x+.168*Math.cos(angle),.36+.168*Math.sin(angle),j*1.056,.014,.012));
      }
      const bolts=tire.children.slice();
      const discs=mergeGeometries(bolts.map(o=>{o.updateMatrix();return o.geometry.applyMatrix4(o.matrix)}));
      tire.remove(...bolts);
      const studs=new T.Mesh(discs,bolts[0].material);
      studs.receiveShadow=true;tire.add(studs);
      part(green,new T.TorusGeometry(.456,.083,16,64,Math.PI),x,.36,j*.994);
      part(cream,new T.TorusGeometry(.433,.036,12,64,Math.PI),x,.36,j*1.059);
      part(gold,new T.TorusGeometry(.479,.012,10,64,Math.PI),x,.36,j*1.076);
    }
  }
  box(green,0,.83,-.88,1.5,.52,.09,.04);
  disc(gold,0,1.1,-.88,.03,1.5,'x');
  // Batch stationary trim by finish. The wheels rotate independently.
  for(const material of paints.values()){
    const parts=car.children.filter(m=>m.material===material&&!wheels.includes(m));
    if(parts.length<2)continue;
    parts.forEach(m=>m.updateMatrix());
    const merged=mergeGeometries(parts.map(m=>m.geometry.applyMatrix4(m.matrix)));
    car.remove(...parts);
    const batch=new T.Mesh(merged,material);
    batch.receiveShadow=true;
    car.add(batch);
  }
  for(const panel of roof)panel.userData.canopy=true;
  for(const wheel of wheels)wheel.userData.axle=true;
  car.traverse(o=>{
    if(!o.isMesh)return;
    const m=o.material;
    if(m.color.getHex()===green)o.userData.paint='body';
    if(m.color.getHex()===gold)o.userData.paint='trim';
    if(m===glass)finish(m);
  });
  return car;
}

function createCar(scene,ring,blocked,id,[axes,green,gold],template,finish){
  const tramStops=platforms(1,axes),returnStops=platforms(-1,axes);
  let passenger=null,path,state='wait',station=0,direction=1,time=0,start,heading;
  const stops=()=>direction===1?tramStops:returnStops;
  let rideTime=0,pan=0,tilt=0;
  const car=template.clone();
  scene.add(car);
  // The double-ended car has a single step on local +Z. Face it toward the curb.
  function park(){
    const [x,z]=stops()[station];
    car.position.set(x,0,z);
    car.rotation.y=direction===1?Math.PI:0;
  }
  park();
  const wheels=[],roof=[],paints=new Map();
  car.traverse(o=>{
    if(o.userData.axle)wheels.push(o);
    if(o.userData.canopy)roof.push(o);
    const role=o.userData.paint;
    if(!role&&!o.userData.canopy)return;
    if(!paints.has(o.material)){
      const m=o.material.clone();
      if(role)m.color.set(role==='body'?green:gold);
      paints.set(o.material,finish(m));
    }
    o.material=paints.get(o.material);
  });
  const canvas=document.createElement('canvas');
  canvas.width=640;canvas.height=96;
  const ctx=canvas.getContext('2d');

  ctx.fillStyle='#fff3c9';ctx.font='bold 68px sans-serif';ctx.textAlign='center';
  ctx.fillText('0'+id+'   ·   街区观光车',320,73);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  const sign=new T.Mesh(new T.PlaneGeometry(2.08,.295),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
  sign.position.set(0,2.83,1.187);car.add(sign);

  const smooth=t=>t*t*(3-2*t);
  const turnTo=(a,b,t)=>a+t*Math.atan2(Math.sin(b-a),Math.cos(b-a));
  let seat=0,goal=0,progress=0;
  const duration=2.65;
  const fraction=(a,b)=>smooth(T.MathUtils.clamp((progress-a)/(b-a),0,1));
  // Coordinates relative to the moving floor. Keep the standing footprint
  // clear of the benches, handrails and open edge of the step.
  let localX=0,localZ=0,facing=0;
  const pace=1.15;
  function resetSeat(){
    pan=tilt=seat=goal=progress=localX=localZ=facing=0;
  }
  function nearSeat(){
    // Distance to the nearest point on either bench's centre line.
    return 1.46-Math.abs(localX)<=.91?Math.sign(localX):0;
  }
  function action(){
    if(state!=='ride'||time>=rideTime)return '';
    if(seat)return goal&&progress===duration?'站起':'';
    return time+duration<rideTime&&nearSeat()?'坐':'';
  }
  function walkFloor(dt,right,forward,returning){
    const length=Math.hypot(right,forward);
    if(!length)return 0;
    const step=Math.min(dt*pace,returning?length:Infinity);
    const x=T.MathUtils.clamp(localX+step*right/length,-.78,.78);
    const z=T.MathUtils.clamp(localZ-step*forward/length,-.55,.55);
    const distance=Math.hypot(x-localX,z-localZ);
    if(distance>1e-7)facing=Math.atan2(x-localX,localZ-z);
    localX=x;
    localZ=z;
    return distance;
  }
  const api={id,get station(){return station+1},get direction(){return direction},height:0,stride:0,get busy(){return state!=='wait'},get state(){return state},
    get action(){return action()},
    get stops(){return stops()},
    get position(){return car.position},
    get rotation(){return car.rotation.y},
    get passenger(){return passenger},
    get facing(){return facing-car.rotation.y},
    look(dx,dy){
      if(!seat)return false;
      pan=T.MathUtils.clamp(pan+dx,-Math.PI/2,Math.PI/2);
      tilt=T.MathUtils.clamp(tilt+dy,-.55,Math.PI/2);
      return true;
    },
    interact(){
      const label=action();
      if(label==='坐'){pan=tilt=0;seat=goal=nearSeat()}
      else if(label==='站起')goal=0;
    },
    update(dt,pos,yaw,walking,active,right=0,forward=0){
      // A separate walker cannot take over the passenger's pose or controls.
      if(passenger&&passenger!==pos){
        pos=passenger;
        right=forward=0;
      }
      api.stride=0;
      car.visible=!active;
      const fade=active?0:fraction(.89,duration)*T.MathUtils.smoothstep(tilt,.08,.65);
      for(const panel of roof){
        panel.material.opacity=1-.92*fade;
        panel.material.depthWrite=!fade;
      }
      const p=car.position;
      if(active||api.busy&&Math.hypot(pos.x-p.x,pos.z-p.z)>3){
        passenger=null;state='wait';api.height=0;
        park();resetSeat();return;
      }
      if(state==='wait'){
        const dx=pos.x-p.x, dz=pos.z-p.z, outward=-direction*dz;
        // Cover the whole step through the former outer limit, before resolving overlap.
        if(!walking||Math.abs(dx)>stepWidth/2+.06||outward<stepZ-stepDepth/2-1e-8||outward>2.69+1e-8)return;
        path=id===1?route(station,direction):straightRoute(axes,station,direction);
        rideTime=path.length/4.8;
        passenger=pos;resetSeat();start=pos.clone();heading=yaw;state='board';time=0;
      }
      time+=dt;
      if(state==='ride'){
        const t=Math.min(time/rideTime,1);
        const next=station+direction;
        const target=path.sample(path.length*smooth(t));
        if(blocked?.(target.x,target.z)){time=Math.max(0,time-dt);return}
        if(time===dt&&dt>0)ring?.();
        const travel=Math.hypot(target.x-p.x,target.z-p.z);
        for(const wheel of wheels)wheel.rotation.z+=travel/.36;
        p.set(target.x,0,target.z);
        car.rotation.y=target.rotation;
        if(t===1)goal=0;
        if(seat){
          progress=T.MathUtils.clamp(progress+(goal?dt:-dt),0,duration);
          if(!progress)seat=0;
        }else{
          api.stride=t===1?walkFloor(dt,-localX,localZ,true):walkFloor(dt,right,forward,false);
        }
        const walk=fraction(0,1.05),bend=fraction(1.55,duration);
        const dx=T.MathUtils.lerp(localX,seat*.99,walk)
          +seat*(.402*Math.sin(bend*1.54)-.08*Math.sin(Math.PI*bend));
        const dz=T.MathUtils.lerp(localZ,.29,walk);
        const offset=new T.Vector3(dx,0,dz).applyQuaternion(car.quaternion);
        pos.x=p.x+offset.x;
        pos.z=p.z+offset.z;
        if(t===1&&!seat&&Math.hypot(localX,localZ)<1e-6){
          station=next;
          if(station===0||station===axes.length-1)direction*=-1;
          park();
          time=0;state='exit';
        }
      }else{
        const up=state==='board',t=Math.min(1,time/1.65);
        // Centre in the doorway before crossing the step and deck lips.
        const phase=up?t:1-t;
        const ramp=(a,b)=>T.MathUtils.smoothstep(phase,a,b);
        pos.x=T.MathUtils.lerp(up?start.x:p.x,p.x,ramp(0,.23));
        const outside=up?Math.abs(start.z-p.z):2.95;
        pos.z=p.z-direction*(T.MathUtils.lerp(outside,1.30,ramp(.23,.51))
          -1.30*ramp(.56,1));
        api.height=.304*ramp(.12,.28)+.256*ramp(.44,.56);
        if(t===1){
          state=up?'ride':'wait';time=0;
          if(!up)passenger=null;
        }
      }
    },
    pose(kaya,camera,yaw){
      if(!api.busy)return;
      const up=state==='board',ride=state==='ride';
      const t=Math.min(1,time/1.65);
      const turn=smooth(Math.min(1,t*4));
      const settle=smooth(Math.max(0,(t-.76)/.24));
      const inward=direction===1?Math.PI:0,outward=Math.PI-inward;
      const angle=ride?0:up?turnTo(heading,inward,turn):
        turnTo(turnTo(facing+inward,outward,turn),yaw,settle);
      const walk=fraction(0,1.05);
      if(ride&&seat){
        const delta=seat*Math.PI/2-facing;
        const approach=facing+Math.atan2(Math.sin(delta),Math.cos(delta))*fraction(0,.32);
        kaya.seatPose(-car.rotation.y+approach-seat*Math.PI*fraction(.89,1.55),walk,fraction(1.55,duration));
      }else if(!ride)kaya.tramPose(angle,t,up);
      const a=yaw-heading;
      const blend=ride?1:up?turn:1-settle;
      const original=camera.position.clone(),rotation=camera.quaternion.clone();
      const radius=innerWidth<innerHeight?5.1-2.6*walk:3.78-1.91*walk;
      const viewAngle=a-car.rotation.y;
      camera.position.set(car.position.x-radius*Math.sin(viewAngle),2.15-.16*walk,car.position.z+radius*Math.cos(viewAngle));
      camera.lookAt(car.position.x+.24*Math.sin(car.rotation.y),1.49,car.position.z+.24*Math.cos(car.rotation.y));
      if(ride&&seat){
        const seated=fraction(.89,duration);
        const angle=-car.rotation.y-seat*Math.PI/2+pan;
        // Move from the exterior view to the passenger's eye line.
        const eye=new T.Vector3(1.39*seat,1.84,.29).applyQuaternion(car.quaternion).add(car.position);
        eye.x+=.25*Math.sin(angle);
        eye.z-=.25*Math.cos(angle);
        camera.position.lerp(eye,seated);
        camera.quaternion.slerp(new T.Quaternion().setFromEuler(new T.Euler(tilt,-angle,0,'YXZ')),seated);
      }
      camera.position.lerp(original,1-blend);
      camera.quaternion.slerp(rotation,1-blend);
    }
  };
  return api;
}
