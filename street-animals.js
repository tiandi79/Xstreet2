import {district,H} from './street-rules.js';
const touched=new Set();
export function hasPetted(name){
  try{return touched.has(name)||localStorage.getItem('street.pet.'+name)==='1'}
  catch{return touched.has(name)}
}
// Render a voiced m–ia–ow at a fixed rate. Web Audio resamples on playback.
function makeMeow(audio){
  const rate=24000,buffer=audio.createBuffer(1,Math.round(rate*.52),rate);
  const samples=buffer.getChannelData(0);
  // Seconds, fundamental, amplitude, and three moving vocal tract resonances.
  const keys=[
    [0,   310,0,   390, 1780,3200],
    [.04, 414,.28, 470, 2080,3630],
    [.08, 515,.58, 610, 2630,3820],
    [.13, 587,.95, 965, 2540,3650],
    [.19, 569,1,  1140, 2170,3390],
    [.25, 538,.86,1050, 1790,3110],
    [.32, 455,.55, 850, 1390,2980],
    [.39, 392,.32, 638, 1100,2740],
    [.46, 348,.13, 450,  940,2540],
    [.52, 295,0,   380,  870,2350]
  ];
  const tau=2*Math.PI;
  let phase=0,segment=0,drift=0,peak=0;
  // Parallel resonators driven by a slightly irregular, breathy glottal pulse.
  function resonance(width){
    const r=Math.exp(-Math.PI*width/rate);
    let prev=0,older=0;
    return (input,hz)=>{
      const angle=tau*hz/rate;
      const out=2*r*Math.cos(angle)*prev-r*r*older+(1-r)*Math.sin(angle)*input;
      older=prev;prev=out;
      return out;
    };
  }
  const low=resonance(210),mid=resonance(310),high=resonance(480);
  for(let i=0;i<samples.length;i++){
    const t=i/rate;
    if(t>keys[segment+1][0])segment++;
    const a=keys[segment],b=keys[segment+1],u=(t-a[0])/(b[0]-a[0]);
    const at=k=>a[k]+(b[k]-a[k])*u;
    const noise=Math.random()*2-1;
    drift=.986*drift+.014*noise;
    const hz=at(1)*(1+.13*drift+.009*Math.sin(tau*18*t)+.014*Math.sin(tau*8*t));
    phase+=hz/rate;
    const cycle=phase%1,open=Math.min(1,cycle/.68);
    const pulse=open<.78?Math.sin(Math.PI*open/.78):-2.1*Math.sin(Math.PI*(open-.78)/.22);
    const mouth=Math.min(1,Math.max(0,(t-.04)/.08),Math.max(0,(.47-t)/.16));
    const source=pulse*(1+.075*Math.sin(Math.PI*phase))+.052*noise;
    const vowel=low(source,at(3))*1.35+mouth*(mid(source,at(4))*1.6+high(source,at(5))*1.45);
    samples[i]=at(2)*(.16*source+vowel+.08*Math.sin(tau*phase));
    peak=Math.max(peak,Math.abs(samples[i]));
  }
  for(let i=0;i<samples.length;i++)samples[i]*=.26/peak;
  return buffer;
}

export function createStreetCats(T,scene,streets,active,plots,getAudio=()=>null){
  const oval=new T.SphereGeometry(1,40,28),farOval=new T.SphereGeometry(1,16,12);
  const frustum=new T.Frustum(),clip=new T.Matrix4(),bounds=new T.Sphere(new T.Vector3(),1.85);
  const material=new T.MeshStandardMaterial({roughness:.92,flatShading:false});
  // Only pupil instances have this radius. The glint follows the half-vector.
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying float pupil;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      pupil=1.-step(.0002,abs(length(instanceMatrix[0].xyz)-.021));
    `);
    shader.fragmentShader='varying float pupil;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      #if NUM_DIR_LIGHTS > 0
        if(pupil>.5){
          vec3 h=normalize(directionalLights[0].direction+normalize(vViewPosition));
          outgoingLight+=directionalLights[0].color*.48*pow(max(dot(normal,h),0.),54.);
        }
      #endif
      #include <opaque_fragment>
    `);
  };
  const fur=new T.MeshStandardMaterial({roughness:.92,vertexColors:true,side:T.DoubleSide});
  const cream=0xffefd5, ink=0x201e28;
  // Match the front tree, balcony and canopy in buildVilla. The local
  // coordinates inherit both lot fitting and the orientation of its frontage.
  function villaTrail(root){
    const house=root.children[0];
    if(house?.userData.style!=='villa')return null;
    const tree=house.userData.trees?.find(t=>t.lz>0&&t.s<1);
    if(!tree)return null;
    const sign=Math.sign(tree.lx);
    const point=(x,y,z)=>house.localToWorld(new T.Vector3(sign*x,y,z));
    const alley=z=>root.localToWorld(new T.Vector3(sign*11,.025,z));
    const trunk=Math.abs(tree.lx);
    // Destination, travel mode, extra jump height. Retrace the same
    // surfaces on the way down, including the fence and balcony rails.
    const path=[
      [alley(13.8),'路边'],[alley(9.9),'小道'],[alley(1),'夹缝'],
      [alley(7),'小道'],[point(8.6,.045,7),'跳过围墙',1.16],
      [point(trunk+.35,.045,tree.lz),'树下'],
      [point(trunk+.31,3.1,tree.lz),'爬树'],
      [point(6.22,4.06,5.05),'跃上屋檐',.85],
      [point(4.49,4.06,5.05),'屋檐'],
      [point(2.31,3.645,2.96),'跃上露台',1.44],
      [point(-2.36,3.645,2.96),'二楼'],
      [point(2.31,3.645,2.96),'二楼'],
      [point(3.57,4.41,4.52),'跳上栏杆',1.1],
      [point(3.57,6.5,4.61),'攀柱'],
      [point(4.46,7.12,4.22),'翻上屋顶',.36],
      [point(6.9,7.12,4.22),'低屋顶']
    ];
    // Start on the gallery so the first ascent is visible without a long wait.
    let index=path.findIndex(([,mode])=>mode==='二楼'),direction=1,t=0;
    return (mesh,dt)=>{
      const a=path[index][0],next=index+direction,b=path[next][0];
      const [,mode,arc]=path[Math.max(index,next)];
      const climb=mode==='爬树'||mode==='攀柱';
      t=Math.min(1,t+dt/(arc ? .86 : a.distanceTo(b)/(climb?1.05:.72)));
      mesh.position.lerpVectors(a,b,t);
      if(arc)mesh.position.y+=4*arc*t*(1-t);
      mesh.rotation.set(climb?-direction*1.18:0,Math.atan2(b.x-a.x,b.z-a.z),0,'YXZ');
      mesh.userData.mode=mode;
      if(t===1){
        index=next;t=0;
        if(index===path.length-1||index===0)direction*=-1;
      }
    };
  }
  const villa=plots.find(p=>p.x===-39&&p.z===-17&&p.id);
  function readFriendship(breed){
    const key='xstreet2_cat_friendship_v1_'+breed;
    try{
      const value=window.localStorage.getItem(key);
      if(value!==null&&value.trim()&&Number.isFinite(Number(value)))return Number(value);
      window.localStorage.setItem(key,'100');
    }catch{/* Storage may be disabled for this origin. */}
    return 100;
  }
  function cat(breed,coat,mark,size,dx,dz,offset,angle,speed,excursion=false,zone=0,pattern='stripe'){
    const homeArea=district(zone);
    const outer=zone>4;
    const originX=outer?homeArea.x+H/2-3.75:0;
    const originZ=outer?homeArea.z:0;
    const street=[...streets.values()].find(({a,b})=>outer?a.x===homeArea.x&&a.z===homeArea.z&&b.z===a.z:
      (a.x===0&&a.z===0&&Math.sign(b.x)===dx&&Math.sign(b.z)===dz)||
      (b.x===0&&b.z===0&&Math.sign(a.x)===dx&&Math.sign(a.z)===dz));
    if(!street)return;
    const mesh=new T.InstancedMesh(oval,material,48);
    mesh.name=breed;
    mesh.userData.friendship=readFriendship(breed);
    mesh.scale.setScalar(size);
    mesh.receiveShadow=true;
    mesh.boundingSphere=new T.Sphere(new T.Vector3(),1.2);
    scene.add(mesh);
    const part=new T.Object3D();
    let n=0;
    function shape(color,x,y,z,w,h,d,tilt=0,roll=0,yaw=0){
      part.position.set(x,y,z);
      part.scale.set(w,h,d);
      part.rotation.set(tilt,yaw,roll,'YXZ');
      part.updateMatrix();
      mesh.setMatrixAt(n,part.matrix);
      if(!mesh.userData.colored)mesh.setColorAt(n,new T.Color(color));
      n++;
    }
    let fixed=0;
    const tux=coat===ink,iris=tux?0xe4bf53:coat===0xf29332?0x8dbb72:0x8ed2bc;
    const headHeight=.16;
    shape(cream,0,.315,.206,tux ? .11 : .079,.139,.105,.33);
    const paintedHead=['patch','spot','point'].includes(pattern);
    if(!paintedHead)shape(coat,0,.476,.256,.177,headHeight,.153);
    shape(cream,0,.407,.343,.091,.067,.063);
    if(tux)shape(cream,0,.497,.397,.033,.084,.015,-.16);
    for(const side of [-1,1]){
      shape(cream,side*.043,.437,.387,.056,.045,.043);
      const x=side*.079;
      shape(0x251e24,x,.504,.381,.038,.042,.017,0,0,side*.42);
      shape(iris,x+side*.002,.503,.385,.034,.037,.017,0,0,side*.42);
      shape(0x17141d,x+side*.005,.505,.391,.021,.034,.014,0,0,side*.42);
    }
    shape(0xb75d60,0,.455,.427,.021,.014,.013);
    // Pointed ears, cheek whiskers and markings share one static draw call.
    function surface(){
      // Share normals along each strip, even where the coat changes color.
      // Leave the ear edges and whiskers sharp.
      const vertices=[],indices=[],colors=[],shared=new Map();
      function vertex(p,smooth){
        if(smooth&&shared.has(p))return shared.get(p);
        const index=vertices.length/3;
        vertices.push(...p);
        if(smooth)shared.set(p,index);
        return index;
      }
      function face(color,a,b,c,smooth=false){
        indices.push(vertex(a,smooth),vertex(b,smooth),vertex(c,smooth));
        colors.push(color,color,color);
      }
      function strip(color,rings){
        for(let i=1;i<rings.length;i++){
          const [a,b]=rings[i-1],[c,d]=rings[i];
          face(color,a,b,c,true);face(color,b,d,c,true);
        }
      }
      function finish(){
        const indexed=new T.BufferGeometry();
        indexed.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
        indexed.setIndex(indices);
        indexed.computeVertexNormals();
        // Split only at pigment boundaries, after smoothing the normals.
        const geo=new T.BufferGeometry(),ids=new Map(),p=[],n=[],rgb=[];
        const normal=indexed.attributes.normal.array;
        geo.setIndex(indices.map((v,i)=>{
          const key=v*0x1000000+colors[i];
          if(!ids.has(key)){
            ids.set(key,ids.size);
            p.push(vertices[3*v],vertices[3*v+1],vertices[3*v+2]);
            n.push(normal[3*v],normal[3*v+1],normal[3*v+2]);
            rgb.push(...new T.Color(colors[i]).toArray());
          }
          return ids.get(key);
        }));
        geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
        geo.setAttribute('normal',new T.Float32BufferAttribute(n,3));
        geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
        const detail=new T.Mesh(geo,fur);
        detail.receiveShadow=true;
        mesh.add(detail);
        return detail;
      }
      return {face,strip,finish};
    }
    const detail=surface();
    for(const s of [-1,1]){
      const a=[s*.036,.577,.317],b=[s*.161,.534,.295],c=[s*.105,.547,.176];
      const tip=[s*.155,.722,.23];
      for(let i=0;i<3;i++){
        const y=.203+i*.022;
        detail.face(cream,[s*.04,y,.25],[s*.067,y+.035,.261],[s*.073,y-.009,.28]);
        detail.face(coat,[s*.14,.683,.241],[s*.152,.712,.231],[s*(.16+i*.004),.697+i*.008,.233]);
      }
      detail.face(pattern==="point"?mark:coat,a,b,tip);detail.face(pattern==="point"?mark:coat,b,c,tip);detail.face(pattern==="point"?mark:coat,c,a,tip);
      detail.face(tux?0xbb777c:0xe89287,[s*.065,.585,.317],[s*.144,.563,.295],[s*.146,.688,.253]);
      for(const j of [-1,0,1]){
        const y=.434+j*.011;
        detail.face(0xe6d5c4,[s*.068,y,.419],[s*.068,y+.004,.419],[s*.22,y+j*.025-.013,.414]);
      }
    }
    if(!tux&&pattern==='stripe'){
      // Taper the tabby bands along the curvature of the back and forehead.
      for(const x of [-.051,0,.051]){
        const rings=[];
        for(let i=0;i<=24;i++){
          const a=.52+i*1.26/24;
          rings.push([-1,1].map(s=>{
            const u=x+s*(.004+.0005*i);
            const r=Math.sqrt(1-(u/.177)**2);
            return [u,.476+(headHeight+.0015)*r*Math.sin(a),.256+.1545*r*Math.cos(a)];
          }));
        }
        detail.strip(mark,rings);
      }
    }
    // Smooth elliptical sections through rump, waist, scapula and throat.
    // Append indexed skin to the existing ear batch. No floating paint shells.
    const skin=detail.finish().geometry;
    const xyz=Array.from(skin.attributes.position.array),rgb=Array.from(skin.attributes.color.array);
    const indices=Array.from(skin.index.array);
    if(paintedHead){
      const head=oval.attributes.position,offset=xyz.length/3;
      for(let i=0;i<head.count;i++){
        const x=head.getX(i),y=head.getY(i),z=head.getZ(i);
        xyz.push(x*.177,.476+y*headHeight,.256+z*.153);
        const patch=pattern==='point'?z>.58&&y<.62:
          ((Math.abs(x)-.56)/.46)**2+((y-.56)/.47)**2<1&&z>.05;
        const tint=x>0&&breed==='三花猫'?ink:mark;
        rgb.push(...new T.Color(patch?tint:coat).multiplyScalar(.97+.08*y).toArray());
      }
      for(const id of oval.index.array)indices.push(offset+id);
    }
    const sections=[
      [-.31,.30,.005,.006],[-.269,.301,.099,.117],[-.17,.306,.148,.158],
      [-.04,.312,.129,.133],[.101,.31,.143,.151],[.166,.34,.122,.145],
      [.223,.385,.103,.108],[.265,.414,.059,.057]
    ];
    const profile=new T.CatmullRomCurve3(sections.map(([z,y,w])=>new T.Vector3(z,y,w)));
    const heights=sections.map(row=>row[3]);
    const around=32,base=xyz.length/3;
    for(let i=0;i<=42;i++){
      const {x:z,y,z:width}=profile.getPoint(i/42);
      const k=Math.min(6,Math.floor(i/6)),height=T.MathUtils.lerp(heights[k],heights[k+1],i/6-k);
      for(let j=0;j<around;j++){
        const a=j*2*Math.PI/around,up=Math.cos(a),x=width*Math.sin(a);
        let dye=coat;
        if(pattern==='stripe'&&!tux&&up>.06&&Math.abs(Math.sin((z-.009-.02*up)*Math.PI/.092))<.24+.39*up)dye=mark;
        if(pattern==='patch'||pattern==='spot'){
          const small=pattern==='spot';
          for(let m=0;m<(small?5:2);m++){
            const dz=(z-(small?m*.078-.17:m*.215-.12))/(small?.03:.096);
            const dy=(up-.23-(m%2)*.33)/(small?.24:.66);
            if(dz*dz+dy*dy<1)dye=x>0&&breed==='三花猫'?ink:mark;
          }
        }
        xyz.push(x,y+height*up,z);
        rgb.push(...new T.Color(dye).multiplyScalar(.92+.155*up+.023*Math.sin(a*13+z*38)).toArray());
        if(i){
          const l=base+(i-1)*around+j,n=base+(i-1)*around+(j+1)%around;
          indices.push(l,l+around,n,n,l+around,n+around);
        }
      }
    }
    // Close the rear cap. The opposite end sits inside the head.
    for(let j=1;j<around-1;j++)indices.push(base,base+j,base+j+1);
    skin.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    skin.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    skin.setIndex(indices);
    const smooth=skin.attributes.normal;
    skin.deleteAttribute('normal');skin.computeVertexNormals();
    skin.attributes.normal.array.set(smooth.array);
    if(paintedHead){
      const normal=skin.attributes.normal;
      const v=new T.Vector3(),scale=new T.Vector3(.177,headHeight,.153);
      for(let i=0;i<oval.attributes.normal.count;i++){
        v.fromBufferAttribute(oval.attributes.normal,i).divide(scale).normalize();
        normal.setXYZ(smooth.count+i,v.x,v.y,v.z);
      }
    }
    // A continuous tapered tube curves up from the rump and hooks at the tip.
    const tailSurface=surface();
    const curve=new T.CatmullRomCurve3([
      [0,0,0],[0,.055,-.115],[.01,.19,-.183],[.023,.335,-.195],
      [.042,.435,-.149],[.055,.461,-.072],[.06,.432,-.024]
    ].map(v=>new T.Vector3(...v)));
    let lastRing;
    const axis=new T.Vector3(1,0,0);
    const steps=60,sides=24,capSteps=6;
    for(let i=0;i<=steps+capSteps;i++){
      const t=Math.min(i/steps,1),p=curve.getPointAt(t),tangent=curve.getTangentAt(t);
      const u=axis.clone().cross(tangent).normalize(),v=tangent.clone().cross(u);
      // Roll the end of the tube into a round cap instead of a pointed cone.
      const cap=Math.max(0,i-steps)*Math.PI/(2*capSteps);
      const radius=.041-.015*t;
      p.addScaledVector(tangent,radius*Math.sin(cap));
      const band=Math.ceil(t*20);
      const color=band>16?(tux?cream:mark):band%5<2?mark:coat;
      if(i===steps+capSteps){
        const tip=p.toArray();
        for(let j=0;j<sides;j++)tailSurface.face(color,lastRing[j],lastRing[(j+1)%sides],tip,true);
        break;
      }
      const ring=Array.from({length:sides},(_,j)=>{
        const a=j*Math.PI*2/sides,r=radius*Math.cos(cap)*(1+(i%4===1&&j%5===0?.065:0));
        return p.clone().addScaledVector(u,r*Math.cos(a)).addScaledVector(v,r*Math.sin(a)).toArray();
      });
      if(lastRing)for(let j=0;j<sides;j++){
        const k=(j+1)%sides;
        tailSurface.strip(color,[[lastRing[j],lastRing[k]],[ring[j],ring[k]]]);
      }
      lastRing=ring;
    }
    const tail=tailSurface.finish();
    tail.position.set(0,.328,-.238);
    fixed=n;
    mesh.userData.legStart=fixed;
    // Ellipse with a 4.2 m long axis and 1.12 m wide turns.
    const length=2.1,width=.56;
    let phase=0,avoid=0;
    function place(){
      const along=3.75+length*Math.sin(angle);
      const side=offset+width*Math.cos(angle)+avoid;
      const forward=length*Math.cos(angle),lateral=-width*Math.sin(angle);
      mesh.position.set(originX+dx*along-dz*side,.018,originZ+dz*along+dx*side);
      mesh.rotation.y=Math.atan2(dx*forward-dz*lateral,dz*forward+dx*lateral);
    }
    function pose(){
      n=fixed;
      for(const side of [-1,1])for(const end of [-1,1]){
        const rear=end<0;
        const step=side*end*Math.sin(phase);
        const lift=.047*Math.max(0,side*end*Math.cos(phase));
        // During stance the ground moves back by phase / 17 in local space.
        const hip=end*.161,foot=hip+Math.asin(step)/(17*size);
        const joint=hip+(rear?-.026:.008)+.046*step;
        const x=side*.078;
        shape(coat,x,.214+lift*.5,(hip+joint)/2,rear ? .065 : .046,.114,rear ? .086 : .054,
          Math.atan2(hip-joint,.126-lift));
        shape(pattern==='point'?mark:coat,x,.112+lift,(joint+foot)/2,.032,.088,.035,Math.atan2(joint-foot,.128));
        shape(cream,x,.029+lift,foot+.016,.039,.029,.056);
      }
      tail.rotation.set(.09*Math.sin(phase*.46),.23*Math.sin(phase*.35-.24),.12*Math.cos(phase*.35-.24));
      mesh.userData.colored=true;
      mesh.count=n;
      mesh.instanceMatrix.needsUpdate=true;
    }
    let trail,home;
    place();
    pose();
    return {mesh,outer,zone:zone||({橘猫:2,黑白猫:2,灰猫:1})[breed],step(dt,player,visible){
      if(excursion&&villa){
        const root=active.get(villa)?.root;
        if(root&&root!==home){
          home=root;
          trail=villaTrail(root);
          mesh.rotation.x=0;
          mesh.userData.mode=null;
        }
        if(trail){
          trail(mesh,dt);
          phase+=dt*12;
          if(visible)pose();
          return;
        }
      }
      const x=player.x-mesh.position.x,z=player.z-mesh.position.z;
      const distance=Math.hypot(x,z);
      // Ease sideways away from the player while maintaining forward motion.
      const side=x*dz-z*dx;
      const target=.65*T.MathUtils.smoothstep(2-distance,0,1.2)*Math.sign(side||1);
      avoid+=T.MathUtils.clamp(target-avoid,-.36*dt,.36*dt);
      const stride=dt*speed;
      angle+=stride/Math.hypot(length*Math.cos(angle),width*Math.sin(angle));
      phase+=stride*17;
      place();
      if(visible)pose();
    }};
  }
  const cats=[
    cat('橘猫',0xf29332,0xae4c12,1.08,1,0,-2.04,-.65,.48),
    cat('黑白猫',ink,ink,.96,0,-1,.98,-.47,.39),
    cat('灰猫',0x949eac,0x525869,1,-1,0,.5,2.5,.43,true),
    ...[
      ['三花猫',0xfff7e6,0xec832e,6,'patch'],
      ['暹罗猫',0xe7c9a1,0x49302a,8,'point'],
      ['孟加拉猫',0xcb873b,0x412511,10,'spot'],
      ['银虎斑',0xd6dce1,0x303748,12,'stripe'],
      ['白狮子猫',0xfffafa,0xfffafa,19,'solid'],
      ['玳瑁猫',0x39251f,0xcb6a23,21,'patch'],
      ['蓝重点布偶',0xf4eee2,0x768698,23,'point'],
      ['孟买猫',0x171520,0x171520,27,'solid'],
      ['奶牛猫',0xfffaf0,ink,33,'patch']
    ].map(([name,coat,mark,zone,pattern],i)=>
      cat(name,coat,mark,1+i%3*.05,1,0,2.3,i,.42,false,zone,pattern))
  ].filter(Boolean);
  window.__streetAnimals=()=>cats.map(({mesh})=>({
    breed:mesh.name,friendship:mesh.userData.friendship,petting:!!mesh.userData.petting,mode:mesh.userData.mode||'道路',x:mesh.position.x,y:mesh.position.y,z:mesh.position.z,visible:mesh.visible
  }));
  let friend=null,elapsed=0,candidate=null;
  const offset=new T.Vector3();
  const groundModes=new Set(['小道','夹缝','树下']);
  function nearby(player){
    let closest=1.65,result=null;
    for(const c of cats){
      const {position:p,userData}=c.mesh;
      if(!c.mesh.visible||p.y>.1||(userData.mode&&!groundModes.has(userData.mode)))continue;
      const d=Math.hypot(p.x-player.x,p.z-player.z);
      if(d<closest){result=c;closest=d}
    }
    return result;
  }
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d');
  ctx.moveTo(64,115);
  ctx.bezierCurveTo(-54,35,48,-18,64,37);
  ctx.bezierCurveTo(80,-18,182,35,64,115);
  ctx.lineWidth=8;
  ctx.strokeStyle='white';
  ctx.stroke();
  ctx.fillStyle='#ff235c';
  ctx.fill();
  const heartMap=new T.CanvasTexture(canvas);
  heartMap.colorSpace=T.SRGBColorSpace;
  let meowBuffer;
  function catSound(meow){
    const audio=getAudio();
    if(audio?.state!=='running'||document.hidden)return;
    const now=audio.currentTime;
    if(meow){
      const voice=audio.createBufferSource();
      voice.buffer=meowBuffer??=makeMeow(audio);
      voice.connect(audio.destination);
      voice.start();
      return;
    }
    const pitch=[[0,880],[.045,1320],[.14,1390]];
    const duration=.14;
    for(const [harmonic,level] of [[1,.075],[2,.012]]){
      const osc=audio.createOscillator(),gain=audio.createGain();
      osc.frequency.setValueAtTime(pitch[0][1]*harmonic,now);
      for(const [time,hz] of pitch.slice(1))
        osc.frequency.exponentialRampToValueAtTime(hz*harmonic,now+time);
      gain.gain.setValueAtTime(0,now);
      gain.gain.linearRampToValueAtTime(level,now+.005);
      gain.gain.exponentialRampToValueAtTime(.0001,now+duration);
      osc.connect(gain).connect(audio.destination);
      osc.start(now);
      osc.stop(now+duration);
    }
  }
  function showHeart(c){
    if(!c.heart){
      const sprite=c.heart=new T.Sprite(new T.SpriteMaterial({
        map:heartMap,depthWrite:false,depthTest:false,toneMapped:false
      }));
      sprite.renderOrder=999;
      sprite.position.set(0,.87,.26);
      c.mesh.add(sprite);
    }
    c.life=1.15;
    catSound(false);
  }
  function update(dt,player,battle,canPet=false,cars=[],camera){
    if(camera)frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    if(friend&&elapsed>=3.6&&canPet&&!battle){
      const name=friend.mesh.name;
      touched.add(name);
      try{localStorage.setItem('street.pet.'+name,'1')}catch{}
      catSound(true);
      friend.heartAt=performance.now()+320;
    }
    if(friend&&(!canPet||battle||elapsed>=3.6||
        Math.hypot(friend.mesh.position.x-player.x,friend.mesh.position.z-player.z)>2))friend=null;
    candidate=canPet&&!battle&&!friend?nearby(player):null;
    update.nearby=candidate?.mesh??null;
    if(friend)elapsed+=dt;
    update.pet=null;
    update.elapsed=friend?elapsed:0;
    let dirty=false;
    for(const c of cats){
      const p=c.mesh.position;
      const visible=!battle&&Math.hypot(player.x-p.x,player.z-p.z)<36;
      c.mesh.visible=visible;
      const petting=c===friend;
      const shift=c.mesh.userData.shift??=new T.Vector3();
      c.mesh.userData.petting=petting;
      if(!battle){
        c.step(petting?dt*.29:dt,player,visible);
        offset.set(0,0,0);
        if(petting){
          offset.set(p.x-player.x,0,p.z-player.z);
          offset.setLength(.61-offset.length());
        }
        shift.lerp(offset,1-Math.exp(-dt*7));
        p.add(shift);
        // Keep each approach on its own side of the swept tram body.
        // Start yielding before the nose arrives, including on the return trip.
        for(const {id,position:car} of cars){
          if(id!==1||c.outer){
            // Outer cats patrol east-west. Leave clearance for the next frame.
            const dx=Math.abs(p.x-car.x),dz=p.z-car.z;
            if(dx<9&&Math.abs(dz)<2.3){
              const blend=1-T.MathUtils.smoothstep(dx,4.3,9);
              p.z+=((c.outer||dz>=0?2.3:-2.3)-dz)*blend;
            }
            continue;
          }
          const dx=Math.abs(p.x-car.x),dz=Math.abs(p.z-car.z);
          if(c.mesh.name==='橘猫'){
            const yieldBy=1-T.MathUtils.smoothstep(dx,3.55,9);
            p.z+=Math.max(0,car.z+2.2-p.z)*yieldBy;
          }else{
            const yieldBy=1-T.MathUtils.smoothstep(dz,2.2,3.2);
            // Reserve the next frame too (peak speed 53*1.5/11,
            // capped at 0.1 s). The tram never goes west of x=3.
            const westEdge=Math.max(3,car.x-.75)-3.55;
            p.x-=Math.max(0,p.x-westEdge)*yieldBy;
          }
        }
        if(petting)update.pet=c.mesh;
      }
      if(c.heartAt){
        if(battle||!visible)c.heartAt=0;
        else if(performance.now()>=c.heartAt){
          c.heartAt=0;
          showHeart(c);
        }
      }
      if(c.heart){
        c.life=battle?0:Math.max(0,c.life-dt);
        c.heart.visible=c.life>0;
        c.heart.position.y=.87+(1.15-c.life)*.58;
        c.heart.scale.setScalar(.34);
        c.heart.material.opacity=Math.min(1,c.life*3);
      }
      bounds.center.copy(p);bounds.center.y+=.6;
      const inFrame=visible&&(!camera||frustum.intersectsSphere(bounds));
      if(inFrame||c.inFrame)dirty=true;
      c.inFrame=inFrame;
      if(visible){
        const distance=(camera?.position??player).distanceTo?.(p)??0;
        c.mesh.geometry=petting||distance<(c.mesh.geometry===oval?10:8)?oval:farOval;
      }
    }
    return dirty;
  }
  update.blocksTram=(x,z)=>cats.some(({mesh:{position:p}})=>
    Math.abs(p.x-x)<3.4&&Math.abs(p.z-z)<2.1);
  update.previewGeometry=oval;
  update.collection=cats;
  update.gray=cats.find(c=>c.mesh.name==='灰猫')?.mesh;
  update.requestPet=()=>{
    if(!candidate||friend)return false;
    // Commit to the cat shown on the button, even if two cats cross paths.
    friend=candidate;
    candidate=null;
    elapsed=0;
    update.nearby=null;
    update.pet=friend.mesh;
    return true;
  };
  return update;
}
