import assert from 'node:assert/strict'
import {arsenal} from '../rogue-models.js'
import {march} from '../battle-soldier.js'
import {Box3} from '../three.module.js'

const assets=new Set()
const factory=arsenal(a=>{assets.add(a);return a})
for(const type of ['patrol','heavy','rifle','captain']){
 const unit=factory.soldier(type)
 for(let i=0;i<120;i++){
  march(unit,i<60?0:3.65,1/60)
  unit.grip()
  const bounds=new Box3().setFromObject(unit.body)
  assert.ok(bounds.min.y>-.11&&bounds.max.y<2.9,type)
 }
}
const models=()=>[factory.vehicle(true),factory.vehicle(false),factory.drone(),factory.cat(),factory.crate(),factory.boss(),factory.rocket(),...[0,1,2,3].map(factory.weapon)]
const first=models(),size=assets.size
const second=models()
assert.equal(size,assets.size)
for(const [i,m] of first.entries()){
 const parts=[]
 m.traverse(n=>{if(n.isMesh)parts.push(n)})
 assert.ok(parts.length<=7)
 let count=0
 second[i].traverse(n=>{
  if(!n.isMesh)return
  const original=parts[count++]
  assert.notEqual(original,n)
  assert.equal(original.geometry,n.geometry)
  assert.equal(original.material,n.material)
  assert.ok(assets.has(n.geometry)&&assets.has(n.material))
  assert.ok(n.geometry.attributes.position.array.every(Number.isFinite))
 })
}
for(const a of assets)a.dispose()
console.log('OK',size,'shared resources')
