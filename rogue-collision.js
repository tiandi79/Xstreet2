// Horizontal minimum translation vectors point away from the first car.
import {Vector3} from './three.module.js';
const width=1.15,length=2.35;
export function axes(c){
 const a=c.g.rotation.y,s=Math.sin(a),k=Math.cos(a);
 return [new Vector3(k,0,-s),new Vector3(s,0,k)];
}
export function contact(c,p,r){
 const [right,back]=axes(c),delta=p.clone().sub(c.p);
 const x=delta.dot(right),z=delta.dot(back);
 const dx=x-Math.max(-width,Math.min(width,x)),dz=z-Math.max(-length,Math.min(length,z));
 const d=Math.hypot(dx,dz);
 if(d>=r-1e-6)return;
 if(d)return right.multiplyScalar(dx).addScaledVector(back,dz).multiplyScalar((r-d)/d);
 // Inside the box, choose the closest face, including on its centre line.
 return width-Math.abs(x)<length-Math.abs(z)
  ?right.multiplyScalar((Math.sign(x)||1)*(width+r)-x)
  :back.multiplyScalar((Math.sign(z)||1)*(length+r)-z);
}
export function overlap(a,b){
 if(a.p.distanceToSquared(b.p)>28)return;
 const A=axes(a),B=axes(b),delta=b.p.clone().sub(a.p);
 const extent=([x,z],n)=>width*Math.abs(x.dot(n))+length*Math.abs(z.dot(n));
 let depth=Infinity,push;
 for(const n of [...A,...B]){
  const d=delta.dot(n),penetration=extent(A,n)+extent(B,n)-Math.abs(d);
  if(penetration<=1e-6)return;
  if(penetration<depth){depth=penetration;push=n.clone().multiplyScalar((Math.sign(d)||1)*depth)}
 }
 return push;
}
