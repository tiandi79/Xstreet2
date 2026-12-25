const H=122;
// Each ring closes at its NE corner. Each side has 2r-1 new cells.
// q rotates the west-facing entrance edge clockwise towards the inner ring.
// At a corner, the preceding district provides the first shared street.
function district(zone){
  if(zone<=4)return {zone,x:((zone-1)%2-1)*H,z:(Math.floor((zone-1)/2)-1)*H,q:0};
  const r=Math.ceil(Math.sqrt(zone)/2),n=2*r-1;
  const i=zone-1-4*(r-1)**2,k=i%n;
  const [x,z,q]=[
    [r-1,1-r+k,k===n-1?1:0],
    [r-2-k,r-1,k===n-1?2:1],
    [-r,r-2-k,k===n-1?3:2],
    [1-r+k,-r,k===n-1?0:3]
  ][Math.floor(i/n)];
  return {zone,x:x*H,z:z*H,q};
}
function districtLots(zone){
  const {x,z,q}=district(zone),cells=[];
  for(let depth=0;depth<5;depth++)for(let along=0;along<5;along++){
    if(depth!==0&&depth!==4&&along!==0&&along!==4)continue;
    let u=17+22*depth,v=105-22*along;
    let turn=depth===0?-1:along===0?0:along===4?2:1;
    for(let j=0;j<q;j++)[u,v]=[H-v,u];
    turn=(turn-q+4)%4;
    cells.push({x:x+u,z:z+v,turn:turn===3?-1:turn,zone,owner:false});
  }
  return cells;
}
const hasHan=text=>/[\p{Unified_Ideograph}\u3007\uf900-\ufaff\u{2f800}-\u{2fa1f}]/u.test(text);
function profileSummary(user){
  const bios=[user?.description,user?.raw_description?.text].filter(v=>typeof v==='string');
  return {screen_name:user?.screen_name,name:user?.name,bioHan:bios.length?bios.some(hasHan):null};
}
function profileEligible(user,id,owner){
  if(id.toLowerCase()===owner.toLowerCase())return true;
  if(typeof user.name!=='string'||!user.name.trim())return null;
  if(hasHan(user.name))return true;
  return profileSummary(user).bioHan;
}
function validProfile(u,id){
  return u && typeof u.handle==='string' && /^\w{1,15}$/.test(u.handle) &&
    u.handle.toLowerCase()===id.toLowerCase() && typeof u.name==='string' && u.name.trim() &&
    Number.isSafeInteger(u.followers) && u.followers>=0 &&
    typeof u.avatar_url==='string' && /^https:\/\/pbs\.twimg\.com\//.test(u.avatar_url);
}
const baseSlots=[1,2,3,4].flatMap(districtLots);
function zoneOf(plot){
  if(Number.isInteger(plot.zone)&&plot.zone>0)return plot.zone;
  for(let zone=1;zone<=4;zone++){
    const d=district(zone);
    if(plot.x>d.x&&plot.x<d.x+H&&plot.z>d.z&&plot.z<d.z+H)return zone;
  }
  return 0;
}
const facilityKinds=['公园','学校','运动场','商场','消防局','杂货店','书店','超市','医院','邮局','剧院','博物馆','咖啡馆','天文台','游泳馆','花店'];
// Stable random permutation per 16 groups. The seed and order are shared by
// the client and Worker. Stored facilities always take precedence.
function groupKind(start){
  const index=(start-35)/4,deck=facilityKinds.slice();
  let seed=(0x63d151b7^Math.floor(index/deck.length))>>>0;
  for(let i=deck.length-1;i>0;i--){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const j=Math.floor(seed/4294967296*(i+1));
    [deck[i],deck[j]]=[deck[j],deck[i]];
  }
  return deck[index%deck.length];
}
function ensureDistrictFacilities(plots){
  const occupied=new Set(),served=new Set(),opened=new Set(),added=[],full=[];
  let last=0;
  for(const p of plots){
    occupied.add(p.x+','+p.z);
    if(!Number.isInteger(p.zone)||p.zone<35)continue;
    opened.add(p.zone);
    last=Math.max(last,p.zone);
    if(p.facility)served.add(p.zone-(p.zone-35)%4);
  }
  for(let start=35;start+3<=last;start+=4){
    if(served.has(start)||![0,1,2,3].every(i=>opened.has(start+i)))continue;
    // Prefer the newest district's inner-facing edge, then the other three.
    let spot;
    for(let zone=start+3;zone>=start&&!spot;zone--){
      spot=districtLots(zone).find(p=>!occupied.has(p.x+','+p.z));
    }
    if(!spot){full.push(start);continue}
    const facility=groupKind(start);
    const lot={...spot,id:spot.zone+'区'+facility,facility};
    plots.push(lot);added.push(lot);
  }
  return {added,full};
}
const nearHome=c=>Math.hypot(c.x,c.z);
function freeSlot(plots,people){
  const occupied=new Set(plots.map(p=>p.x+","+p.z));
  const taken=c=>occupied.has(c.x+","+c.z);
  const open=baseSlots.filter(c=>!taken(c));
  if(open.length){
    const neighbors=c=>plots.filter(p=>people.has(p.id)&&Math.hypot(p.x-c.x,p.z-c.z)<=22.01).length;
    return open.sort((a,b)=>nearHome(a)-nearHome(b)||neighbors(b)-neighbors(a)||a.z-b.z||a.x-b.x)[0];
  }
  for(let zone=5;;zone++){
    const next=districtLots(zone).find(c=>!taken(c));
    if(next)return next;
  }
}
export {profileSummary,H,district,districtLots,baseSlots,freeSlot,validProfile,profileEligible,facilityKinds,ensureDistrictFacilities};
