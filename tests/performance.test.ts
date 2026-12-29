import {test} from 'node:test'
import assert from 'node:assert/strict'
import {FrameBudget,resolution} from '../src/game/rendering/performance'
import {readFileSync} from 'node:fs'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {sportsCar} from '../src/game/rendering/sportsCar'
import {Drive} from '../src/game/simulation/drive'

test('frame budget counts sustained stalls and bounds resolution on large screens',()=>{
 const budget=new FrameBudget(2)
 for(let i=0;i<24;i++)budget.sample(.28)
 assert.equal(budget.quality,0)
 assert.equal(budget.scale,.7)
 const ratio=resolution(1,3840,2160,2)
 assert.ok(3840*2160*ratio**2<=780001)
})
test('the lightweight asset drives independently without the showroom meshes',async()=>{
 const bytes=readFileSync('public/cars/vela-drive.glb')
 assert.ok(bytes.length<800000)
 const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
 const gt=sportsCar(scene,'#ff0000')
 gt.update(new Drive(0,0,1,null),.1,.2,0,1,7)
 assert.equal(gt.car.getObjectByName('Detail'),undefined)
 assert.ok(gt.car.getObjectByName('Distance')!.visible)
 assert.ok(gt.car.getObjectByName('Wiper'))
 gt.dispose()
})

test('repeated frame spikes reduce rendering load even when the average is fast',()=>{
 const budget=new FrameBudget(1)
 for(let i=0;i<45;i++)budget.sample(i%6===0?.035:.012)
 assert.ok(budget.scale<1)
})
