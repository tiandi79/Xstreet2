// Kaya by Fox Jump, CC BY (VRM metadata). Source GLB unchanged.
import * as T from './three.module.js';
import {GLTFLoader} from './assets/three/GLTFLoader.js';

// CLEAN exports each lock of hair separately, but shares the underlying
// attributes. Concatenate only indices of identical opaque draw batches.
function prepareKaya(body,head){
  const batches=new Map(),parts=[];
  body.updateMatrixWorld(true);
  body.traverse(mesh=>{if(mesh.isSkinnedMesh)parts.push(mesh)});
  for(const mesh of parts){
    const {geometry:g,material:m}=mesh;
    const first=batches.get(m);
    if(!m.transparent&&first&&first.mesh.parent===mesh.parent&&
        first.mesh.skeleton===mesh.skeleton&&first.mesh.geometry.attributes.position===g.attributes.position){
      first.indices.push(g.index);
      mesh.removeFromParent();
    }else{
      batches.set(m,{mesh,indices:[g.index]});
    }
  }
  for(const {mesh,indices} of batches.values()){
    const g=mesh.geometry;
    if(indices.length>1){
      const joined=[];
      for(const index of indices)for(const i of index.array)joined.push(i);
      g.setIndex(joined);
    }
  }
  // The exported locks have only head weights. Anchor the roots and
  // distribute a second bone's influence down the length of each lock.
  const tip=new T.Bone();
  tip.name='KayaHairTip';
  head.add(tip);
  tip.position.y=1.49-head.matrixWorld.elements[13];
  tip.updateWorldMatrix(true,false);
  const skeleton=new T.Skeleton([head,tip]);
  const hair=body.getObjectByName('Hair001');
  const {position,skinIndex,skinWeight}=hair.children[0].geometry.attributes;
  for(let i=0;i<position.count;i++){
    const w=1-T.MathUtils.smoothstep(position.getY(i),1.29,1.49);
    skinIndex.setXYZW(i,0,1,0,0);
    skinWeight.setXYZW(i,1-w,w,0,0);
  }
  for(const lock of hair.children)lock.bind(skeleton,new T.Matrix4());
  return tip;
}

// All nine primitives share vertices and morph accessors. Groups preserve
// their materials while sharing one GPU morph texture and influence array.
function prepareFace(body,parser){
  const face=body.getObjectByName('Face');
  const parts=face.children.slice(),mesh=parts[0],g=mesh.geometry;
  const names=parser.json.meshes.find(m=>m.name==='Face.baked').primitives[0].extras.targetNames;
  mesh.morphTargetDictionary=Object.fromEntries(names.map((name,i)=>[name,i]));
  const indices=[];
  mesh.material=parts.map((part,i)=>{
    const index=part.geometry.index;
    g.addGroup(indices.length,index.count,i);
    for(const v of index.array)indices.push(v);
    if(i)part.removeFromParent();
    return part.material;
  });
  g.setIndex(indices);
  return mesh;
}

const skinUrls={daily:'./assets/models/Kaya_clean.glb',purple:'./assets/models/Kaya_purple.glb'};
async function prepareSkin(variant){
  if(!Object.hasOwn(skinUrls,variant))throw new Error('Unknown Kaya skin');
  const {scene:body,parser}=await new GLTFLoader().loadAsync(skinUrls[variant]);
  const head=body.getObjectByName('J_Bip_C_Head');
  const tip=prepareKaya(body,head);
  // KHR_materials_unlit skips these embedded data textures in GLTFLoader.
  const maps=new Map();
  await Promise.all(parser.json.textures.map(async({source},i)=>{
    const name=parser.json.images[source].name;
    if(/_(nml|spe)$/.test(name))maps.set(name,await parser.getDependency('texture',i));
  }));
  const lit=new Map();
  body.traverse(mesh=>{
    if(!mesh.isMesh)return;
    mesh.receiveShadow=true;
    const source=mesh.material;
    if(!lit.has(source)){
      const {name,map,opacity,transparent,alphaTest,side,depthWrite,vertexColors}=source;
      const hair=name.includes('HAIR'),locks=name.includes('_HAIR_');
      const skin=name.includes('SKIN'),face=mesh.parent.name==='Face';
      const normalMap=maps.get(name.split(/_SKIN|_HAIR/)[0]+'_nml')||null;
      const scale=hair?.52:.32;
      const material=new T.MeshStandardMaterial({
        name,map,opacity,transparent,alphaTest,side,depthWrite,vertexColors,
        color:source.color.clone().multiplyScalar(face?.74:.8),
        normalMap,normalScale:new T.Vector2(scale,scale),
        roughness:hair?.66:skin?.78:.88,metalness:0,
        emissiveMap:map,emissive:source.color,emissiveIntensity:face?.17:.09
      });
      if(variant==='purple'&&name==='F00_008_01_Tops_01_CLOTH')material.visible=false;
      if(locks)material.roughnessMap=maps.get('F00_000_Hair_00_spe');
      if(hair)material.onBeforeCompile=shader=>{
          shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>', `
            float rim = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
            outgoingLight += vec3(0.048,0.041,0.037)*rim*rim*rim;
            #include <opaque_fragment>`);
          if(!locks)return;
          shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',
            T.ShaderChunk.roughnessmap_fragment.replace('texelRoughness.g;', '(1.0 - 0.48 * texelRoughness.g);'));
      };
      lit.set(source,{material,face,skin,tint:source.color});
    }
    mesh.material=lit.get(source).material;
  });
  function lighting(dark,warmth=0){
    for(const {material,face,skin,tint} of lit.values()){
      material.emissive.copy(tint);
      material.emissive.r*=1+.55*warmth*dark;
      material.emissive.g*=1+.2*warmth*dark;
      material.emissiveIntensity=face?.17+.26*dark:skin?.14+.19*dark:.09+.09*dark;
    }
  }
  const faceMesh=prepareFace(body,parser);
  const meshes=[];
  body.traverse(m=>{if(m.isSkinnedMesh)meshes.push(m)});
  const parts=meshes.map(m=>({
    material:m.material,
    hair:m.parent.name==='Hair001'?m.geometry:null
  }));
  return {body,tip,faceMesh,meshes,look:{parts,lighting}};
}

export async function loadKaya(scene,initial='daily'){
  const {body,tip,faceMesh,meshes,look}=await prepareSkin(initial);
  const bone=name=>body.getObjectByName('J_Bip_'+name);
  const hips=bone('C_Hips'), chest=bone('C_Chest'), spine=bone('C_Spine');
  const head=bone('C_Head');
  const cache=new Map([[initial,look]]);
  let current=initial,darkness=0,warm=0;
  function lighting(dark,warmth=0){
    darkness=dark;
    warm=warmth;
    cache.get(current).lighting(dark,warmth);
  }
  // Both exports have identical rigs and primitive order. Keep the live
  // skeleton, hand attachments, face influences and spring integrators.
  async function switchSkin(name){
    if(name===current)return;
    if(!cache.has(name)){
      const {look:next}=await prepareSkin(name);
      if(next.parts.length!==meshes.length||next.parts.some((part,i)=>
        !!part.hair!==!!look.parts[i].hair||part.material.name!==look.parts[i].material.name))
        throw new Error('Incompatible Kaya skin');
      cache.set(name,next);
    }
    cache.get(name).parts.forEach(({material,hair},i)=>{
      const mesh=meshes[i];
      mesh.material=material;
      if(hair){
        mesh.geometry=hair;
        mesh.boundingSphere=mesh.boundingBox=null;
      }
    });
    current=name;
    lighting(darkness,warm);
  }
  const setFace=(key,value)=>{
    const index=faceMesh.morphTargetDictionary['Face.M_F00_000_00_Fcl_'+key];
    faceMesh.morphTargetInfluences[index]=value;
  };
  const springs=[];
  body.traverse(joint=>{
    if(joint!==tip&&!/^J_Sec_[LR]_(Coat)?Skirt(?!.*_end)/.test(joint.name))return;
    springs.push({joint,rest:joint.quaternion.clone(),side:joint.name.includes('_L_')?1:-1,
      x:0,z:0,vx:0,vz:0});
  });
  const delta=new T.Quaternion(),angles=new T.Euler();
  const interval=()=>2.5+Math.random()*3;
  let time=0,blink=-interval(),double=false,joy=0,lastAngle,breath=0;
  function animate(dt,ride,battle,boarding){
    dt=T.MathUtils.clamp(dt,0,.05);
    time+=dt;
    blink+=dt;
    if(blink>.225){
      double=!double&&Math.random()<.14;
      blink=double?-.105:-interval();
    }
    const close=blink<.075?T.MathUtils.smoothstep(blink,0,.075):1-T.MathUtils.smoothstep(blink,.075,.225);
    joy+=((battle?0:Math.max(crouch,ride?.58:0))-joy)*(1-Math.exp(-4*dt));
    setFace('EYE_Close',close);
    setFace('EYE_Joy',joy*.19*(1-close));
    setFace('MTH_Fun',.14+.04*Math.sin(time*1.24)+joy*.29);
    setFace('MTH_Joy',joy*.13);
    setFace('BRW_Fun',.06+.035*Math.sin(time*.97)+joy*.13);
    breath=.012*Math.sin(time*1.83)*(1-weight)*(1-crouch);
    if(!battle&&!boarding&&!ride&&!weight&&!crouch){
      chest.rotation.x=-.025+breath;
      head.rotation.x=-.006-.6*breath;
    }

    const diff=actor.rotation.y-(lastAngle??actor.rotation.y);
    lastAngle=actor.rotation.y;
    const turnRate=T.MathUtils.clamp(Math.atan2(Math.sin(diff),Math.cos(diff))/Math.max(.012,dt),-6,6);
    for(const p of springs){
      const hair=p.joint===tip;
      const gain=hair?1:(ride?.08:1-.8*crouch)*.62;
      const gait=weight*(.045+.055*running);
      const x=gain*(.009*Math.sin(time*1.7+p.side)+gait*(hair?-.65+.34*Math.sin(2*phase):p.side*Math.sin(phase-.4)));
      const z=gain*(.016*Math.sin(time*1.23)+gait*.45*Math.cos(phase)-.019*turnRate);
      const steps=Math.ceil(dt*90),h=dt/(steps||1);
      for(let i=0;i<steps;i++){
        p.vx+=((x-p.x)*210-20*p.vx)*h;
        p.vz+=((z-p.z)*210-20*p.vz)*h;
        p.x=T.MathUtils.clamp(p.x+p.vx*h,-.12,.12);
        p.z=T.MathUtils.clamp(p.z+p.vz*h,-.15,.15);
      }
      p.joint.quaternion.copy(p.rest).multiply(delta.setFromEuler(angles.set(p.x,0,p.z)));
    }
  }
  const sides=['L','R'].map((side,i)=>{
    const joint=name=>bone(side+'_'+name);
    return {sign:i?-1:1,arm:joint('UpperArm'),elbow:joint('LowerArm'),hand:joint('Hand'),
      thigh:joint('UpperLeg'),knee:joint('LowerLeg'),ankle:joint('Foot')};
  });
  // The hem is rigged to the upper legs. Allow the front pleats to
  // unfold over the knees as the thighs approach horizontal.
  const pleats=[];
  for(const side of ['L','R']){
    for(const [name,dy,dz] of [['Front',-.112,-.048],['Side',-.067,.005],['Back',0,-.053]]){
      const joint=body.getObjectByName('J_Sec_'+side+'_Skirt'+name);
      pleats.push({joint,rest:joint.position.clone(),offset:new T.Vector3(0,dy,dz)});
    }
  }
  const rest=hips.position.clone();
  const actor=new T.Group();
  body.scale.setScalar(1.17);
  actor.add(body);
  // Shoes follow rigid feet. Reduce the sole to low heel/toe contact
  // points once in ankle space; only the two leg chains need updating.
  actor.updateMatrixWorld(true);
  const point=new T.Vector3(),low=new T.Vector3();
  for(const side of sides){
    const inv=side.ankle.matrixWorld.clone().invert(),patches=new Map();
    body.traverse(mesh=>{
      if(!mesh.isSkinnedMesh||!mesh.material.name?.includes('Shoes'))return;
      const {index,attributes:{position}}=mesh.geometry;
      for(const i of index.array){
        point.fromBufferAttribute(position,i);
        if(point.y>.055||point.x*side.sign>=0)continue;
        const key=Math.floor(point.x*25)+','+Math.floor(point.z*25);
        if(!patches.has(key)||point.y<patches.get(key).y)patches.set(key,point.clone());
      }
    });
    side.contacts=[...patches.values()].map(p=>p.applyMatrix4(inv));
    side.arm.rotation.order='XZY';
  }
  function plantFeet(){
    body.position.y=0;
    let bottom=Infinity;
    for(const {ankle,contacts} of sides){
      ankle.updateWorldMatrix(true,false);
      const e=ankle.matrixWorld.elements;
      for(const v of contacts)bottom=Math.min(bottom,e[1]*v.x+e[5]*v.y+e[9]*v.z+e[13]);
    }
    if(Number.isFinite(bottom))body.position.y=actor.position.y-bottom;
  }
  // One running cycle, beginning at foot strike. In order: thigh angle,
  // knee flexion and pitch of the sole, radians. The other leg is half a cycle ahead.
  const runKeys=[
    [.62,.46,.09], [.36,.79,-.03], [-.21,.48,-.37], [-.55,.42,-.94],
    [-.36,1.09,-1.19], [.24,1.88,-1.05], [.91,1.83,-.49], [1.05,1.02,.03]
  ];
  function track(t,axis){
    const i=Math.floor(t),f=t-i;
    const a=runKeys[(i+7)%8][axis],b=runKeys[i%8][axis];
    const c=runKeys[(i+1)%8][axis],d=runKeys[(i+2)%8][axis];
    return b+.5*f*(c-a+f*(2*a-5*b+4*c-d+f*(3*(b-c)+d-a)));
  }
  let phase=0,weight=0,running=0;
  function pose(run){
    for(const {joint,rest} of pleats)joint.position.copy(rest);
    const swing=Math.sin(phase)*weight;
    const transfer=Math.cos(phase-.16)*weight;
    const shoulders=Math.sin(phase-.22)*weight;
    const pump=Math.sin(phase+.19);
    const lean=.275*run;
    hips.position.x=rest.x+(.032-.017*run)*transfer;
    hips.rotation.set(0,-.083*swing,.039*transfer);
    spine.rotation.set(.018+.026*weight-lean,.056*swing,-.057*transfer);
    chest.rotation.set(-.025-.035*run+breath,.108*shoulders+.11*pump*run,.009*transfer);
    head.rotation.set(-.006-.6*breath-.022*weight+.195*run,-.063*shoulders-.11*pump*run,.01*transfer);
    for(const {sign,arm,elbow,hand,thigh,knee,ankle} of sides){
      const stride=sign*swing;
      const lift=Math.max(0,sign*Math.cos(phase+.38))*weight;
      const loading=Math.max(0,sign*Math.sin(phase-.54))*weight;
      const bend=.075+lift*lift*.85+.115*loading*loading;
      const t=phase*4/Math.PI+(sign===1?6:2);
      const hipX=track(t,0),flex=track(t,1);
      thigh.rotation.x=T.MathUtils.lerp(stride*.362+bend*.45,hipX,run);
      thigh.rotation.z=sign*(-.055+.073*weight-.024*run);
      knee.rotation.x=-T.MathUtils.lerp(bend,flex,run);
      ankle.rotation.x=T.MathUtils.lerp(bend*.32-stride*.245,track(t,2)-hipX+flex,run);
      // The elbows stay flexed throughout the drive and trail the shoulder swing.
      const reach=-sign*shoulders,drive=-sign*pump;
      arm.rotation.z=sign*(T.MathUtils.lerp(1.085+.28*weight,1.235-.10*weight,run)+.012*reach);
      arm.rotation.x=T.MathUtils.lerp(-.135+reach*.245,-.20+drive*.75,run);
      elbow.rotation.y=-sign*T.MathUtils.lerp(.245+.09*weight+.128*reach,1.39+.07*drive,run);
      elbow.rotation.z=sign*(.055-(.08*weight+.19)*run);
      hand.rotation.y=-sign*(.072+.04*reach-.10*run);
      hand.rotation.z=sign*(.05-.10*weight*run);
    }
    plantFeet();
    // Let both feet leave the ground during the two flight phases.
    const flight=.5+.5*Math.sin(2*phase);
    body.position.y+=run*Math.max(0,-.096+.106*flight-body.position.y);
  }
  // Solve in actor space so running and torso sway do not steer the barrel.
  const arms=sides.flatMap(s=>[s.arm,s.elbow,s.hand]);
  const base=arms.map(()=>new T.Quaternion());
  let posed=false,loadingChest;
  function clearCombat(){
    if(!posed)return;
    if(loadingChest){chest.quaternion.copy(loadingChest);loadingChest=null}
    arms.forEach((joint,i)=>joint.quaternion.copy(base[i]));
    posed=false;
  }
  function reach(side,target,kick){
    const {arm,elbow,hand,sign}=side;
    const origin=actor.worldToLocal(arm.getWorldPosition(new T.Vector3()));
    const line=target.sub(origin),dir=line.clone().normalize();
    const upper=elbow.position.length()*body.scale.x,lower=hand.position.length()*body.scale.x;
    const d=T.MathUtils.clamp(line.length(),.08,upper+lower-.001);
    const along=(upper*upper-lower*lower+d*d)/(2*d);
    const bend=new T.Vector3(-sign*.62,-1,0);
    bend.addScaledVector(dir,-dir.dot(bend)).setLength(Math.sqrt(Math.max(0,upper*upper-along*along)));
    const first=dir.clone().multiplyScalar(along).add(bend);
    const second=dir.multiplyScalar(d).sub(first);
    function orient(joint,q){
      const parent=joint.parent.getWorldQuaternion(new T.Quaternion());
      joint.quaternion.copy(parent.invert()).multiply(actor.quaternion).multiply(q);
    }
    orient(arm,new T.Quaternion().setFromUnitVectors(elbow.position.clone().normalize(),first.normalize()));
    orient(elbow,new T.Quaternion().setFromUnitVectors(hand.position.clone().normalize(),second.normalize()));
    orient(hand,new T.Quaternion().setFromEuler(new T.Euler(kick,-sign*Math.PI/2,0)));
  }
  function combat(gun,kick,punch,side,loading){
    clearCombat();
    if(!gun&&!punch)return;
    arms.forEach((joint,i)=>base[i].copy(joint.quaternion));
    posed=true;
    const height=actor.worldToLocal(sides[1].arm.getWorldPosition(new T.Vector3())).y;
    if(!gun){
      for(const s of sides){
        const power=s.sign===side?punch:0;
        reach(s,new T.Vector3(-s.sign*(.16-.08*power),height-.12+.16*power,-.19-.32*power),0);
      }
      return;
    }
    if(loading){
      loadingChest=chest.quaternion.clone();
      chest.rotation.y=loading.twist;
      chest.rotation.z=-loading.twist*.38;
      reach(sides[1],loading.right,loading.pitch);
      reach(sides[0],loading.left,loading.pitch*.5);
      return;
    }
    const pistol=gun===1;
    const z=(pistol?-.425:-.235)+kick*.31;
    reach(sides[1],new T.Vector3(pistol ? .125 : .075,height-.045,z),kick);
    if(!pistol)reach(sides[0],new T.Vector3(.045,height-.055+kick*.19,z-.21),0);
  }
  // Keep the camera heading independent while turning to stroke a nearby cat.
  let crouch=0,turn=0,stroke=0;
  const contact=new T.Vector3();
  function pet(cat,pos,yaw,dt,inBattle){
    if(!cat&&!crouch)return false;
    clearCombat();
    crouch=inBattle?0:T.MathUtils.clamp(crouch+(cat?1:-1)*dt*2.6,0,1);
    pose(weight*running);
    if(!crouch){turn=stroke=0;return true}
    const blend=T.MathUtils.smoothstep(crouch,0,1);
    if(cat){
      stroke+=dt*7;
      contact.set(0,.45,.105*Math.sin(stroke)).multiplyScalar(cat.scale.x)
        .applyQuaternion(cat.quaternion).add(cat.position);
      const angle=Math.atan2(pos.x-cat.position.x,pos.z-cat.position.z)+yaw;
      turn+=Math.atan2(Math.sin(angle-turn),Math.cos(angle-turn))*(1-Math.exp(-dt*14));
    }
    actor.rotation.y=-yaw+turn*blend;
    spine.rotation.x-=.48*blend;
    chest.rotation.x-=.27*blend;
    head.rotation.x-=.16*blend;
    for(const s of sides){
      s.thigh.rotation.x+=1.42*blend;
      s.knee.rotation.x-=2.47*blend;
      s.ankle.rotation.x+=1.05*blend;
    }
    plantFeet();
    const right=sides[1];
    const target=contact.clone().sub(new T.Vector3(pos.x,actor.position.y,pos.z));
    target.applyAxisAngle(new T.Vector3(0,1,0),-actor.rotation.y);
    target.y+=.016+.018*Math.cos(stroke);
    target.z+=.085;
    const joints=[right.arm,right.elbow,right.hand];
    // Restore all axes before the next pose, including those the gait leaves alone.
    arms.forEach((joint,i)=>base[i].copy(joint.quaternion));
    posed=true;
    reach(right,target,-.14);
    joints.forEach((j,i)=>j.quaternion.slerp(base[3+i],1-blend));
    return true;
  }
  pose(0);
  const idleArms=arms.map(joint=>joint.quaternion.clone());
  scene.add(actor);
  return {
    // Read the existing sole samples without modifying pose or render state.
    visitSoles(visit){
      if(!actor.visible||!body.visible)return;
      for(const {ankle,contacts} of sides){
        ankle.updateWorldMatrix(true,false);
        low.y=Infinity;
        for(const v of contacts){
          point.copy(v).applyMatrix4(ankle.matrixWorld);
          if(point.y<low.y)low.copy(point);
        }
        if(Number.isFinite(low.y))visit(low,actor.rotation.y);
      }
    },
    setStreetPose(hidden,roll){
      actor.visible=!hidden;
      actor.rotation.x=roll;
      actor.position.y+=.82*(1-Math.cos(roll));
    },
    get crouch(){return crouch},
    get skin(){return current},get loadedSkins(){return [...cache.keys()]},switchSkin,
    pet,combat,faceMesh,animate,lighting,
    get facing(){return -actor.rotation.y},
    clearCombat(){
      clearCombat();
      weight=running=phase=0;
      pose(0);
      arms.forEach((joint,i)=>joint.quaternion.copy(idleArms[i]));
    },
    rightHand:sides[1].hand,
    seatPose(angle,walk,bend){
      clearCombat();
      actor.rotation.y=-angle;
      phase=walk*Math.PI*2;
      weight=Math.sin(Math.PI*walk);
      running=0;
      pose(0);
      if(!bend)return;
      // Flex the knees under the hips. Ground the shoes after every change
      // so the pelvis follows the leg chain down to the cushion.
      for(const {joint,offset} of pleats)joint.position.addScaledVector(offset,bend);
      const lean=Math.sin(Math.PI*bend);
      spine.rotation.x-=.44*lean+.05*bend;
      chest.rotation.x-=.12*lean;
      head.rotation.x+=.23*lean;
      for(const {thigh,knee,ankle} of sides){
        thigh.rotation.x+=1.54*bend;
        knee.rotation.x-=1.51*bend+.18*lean;
        ankle.rotation.x+=.18*lean-.03*bend;
      }
      plantFeet();
      arms.forEach((joint,i)=>base[i].copy(joint.quaternion));
      posed=true;
      for(const side of sides){
        const hand=actor.worldToLocal(side.hand.getWorldPosition(new T.Vector3()));
        const knee=actor.worldToLocal(side.knee.getWorldPosition(new T.Vector3()));
        knee.y+=.135+.155*lean;
        knee.z+=.095-.11*lean;
        reach(side,hand.lerp(knee,Math.min(1,bend*1.6)),0);
      }
    },
    tramPose(angle,t,up){
      clearCombat();
      actor.rotation.y=-angle;
      weight=running=phase=0;
      pose(0);
      if(t===null)return;
      const pulse=Math.sin(Math.PI*t);
      spine.rotation.x-=pulse*(up?.19:.10);
      for(const side of sides){
        const lift=Math.max(0,side.sign*Math.sin(2*Math.PI*t));
        side.thigh.rotation.x+=lift*(up?1.12:.78);
        side.knee.rotation.x-=lift*1.25;
        side.ankle.rotation.x+=lift*(up?.13:.47);
      }
      plantFeet();
      arms.forEach((joint,i)=>base[i].copy(joint.quaternion));
      posed=true;
      reach(sides[1],new T.Vector3(.29+.12*pulse,.82+.48*pulse,-.06-.24*pulse),0);
    },
    parachute(){
      clearCombat();
      arms.forEach((joint,i)=>base[i].copy(joint.quaternion));
      posed=true;
      for(const side of sides)reach(side,new T.Vector3(-side.sign*.34,1.77,-.07),0);
    },
    step(distance,dt,fast,onFootfall){
      const moving=distance>.00001;
      if(!moving&&!weight)return false;
      clearCombat();
      weight=T.MathUtils.clamp(weight+(moving?1:-1)*dt*(moving?5.5:4.5),0,1);
      running=T.MathUtils.clamp(running+(moving&&fast?1:-1)*dt*5,0,1);
      // Foot contacts at π/2 and 3π/2, before wrapping the stride.
      const next=phase+distance*2*Math.PI/(fast?3.25:1.55);
      const beat=Math.floor(phase/Math.PI+.5);
      if(moving&&Math.floor(next/Math.PI+.5)>beat)onFootfall?.(fast,beat%2);
      phase=next%(2*Math.PI);
      pose(running*weight);
      if(!weight){phase=0;running=0}
      return true;
    },
    cameraDistance(camera){return camera.position.distanceTo(actor.position)},
    follow(camera,pos,yaw,pitch,height,facing=yaw,orbit=false,inspect){
      actor.position.set(pos.x,height+.009,pos.z);
      actor.rotation.y= -facing+turn*T.MathUtils.smoothstep(crouch,0,1);
      const blend=orbit&&!crouch?inspect?.blend||0:0;
      const radius=blend?inspect.distance:(innerWidth<innerHeight?3.36:2.95);
      const focus=blend?inspect.focusHeight:1.58;
      const normalTilt=T.MathUtils.clamp(.23-pitch*.58,-.12,.78);
      // Keep the near plane (.08 m) above the pavement and outside the arms.
      const minTilt=Math.asin(Math.max(-1,(.21-focus)/radius));
      const maxTilt=Math.acos(Math.min(1,.56/radius));
      const tilt=T.MathUtils.clamp(T.MathUtils.lerp(normalTilt,.09-pitch*.55,blend),minTilt,maxTilt);
      const back=radius*Math.cos(tilt);
      camera.position.set(pos.x-back*Math.sin(yaw),height+focus+radius*Math.sin(tilt),pos.z+back*Math.cos(yaw));
      camera.rotation.set(-tilt,-yaw,0,'YXZ');
      if(crouch){
        // Swing around to the right arm, with the cat and knees in profile.
        const blend=T.MathUtils.smoothstep(crouch,0,1);
        const offset=yaw-facing+turn+1.72;
        const angle=-yaw+blend*Math.atan2(Math.sin(offset),Math.cos(offset));
        const radius=T.MathUtils.lerp(back,innerWidth<innerHeight?2.96:1.72,blend);
        const center=new T.Vector3(0,0,-.32*blend).applyQuaternion(actor.quaternion);
        center.x+=pos.x;center.z+=pos.z;
        center.y=height+T.MathUtils.lerp(1.58,.53,blend);
        camera.position.set(center.x+radius*Math.sin(angle),
          center.y+T.MathUtils.lerp(back*Math.tan(tilt),.53,blend),
          center.z+radius*Math.cos(angle));
        camera.lookAt(center);
      }
    }
  };
}
