const test=require('node:test');
const assert=require('node:assert/strict');
const geometry=require('../gpu-geometry.js');
const gpu=require('../gpu-engine.js');
const visuals=require('../block-visuals.js');
function block(x,y,z,type='stone_bricks'){return {x,y,z,type,properties:{}};}
test('GPU geometry uses every block with no downsampling or missing block positions',()=>{
 const b=[block(0,0,0),block(1,0,0),block(0,1,0)];
 const scene=geometry.buildScene(b,[b[2]],{fallback:visuals});
 assert.equal(scene.blocks,3);
 assert.equal(scene.chunks.reduce((n,c)=>n+c.blocks,0),3);
 assert.equal(scene.chunks.reduce((n,c)=>n+c.instances.length/11,0),3);
 assert.equal(scene.faces,14,'two cube contacts hide exactly four internal faces');
 assert.equal(scene.culledFaces,4);
 assert.equal(scene.outlines.length/6,24);
});
test('meshing uses spatial chunk grouping including negative coordinates',()=>{
 const b=[block(-1,0,0),block(0,0,0),block(16,0,0),block(32,0,-1)];
 const s=geometry.buildScene(b,[],{fallback:visuals});
 assert.equal(s.blocks,4);
 assert.equal(s.chunks.length,4);
 assert.equal(s.chunks.reduce((n,c)=>n+c.blocks,0),4);
 assert.ok(s.bytes>0);
});
test('loaded vanilla cube models map different original textures to their actual faces',()=>{
 const images=Array.from({length:6},(_,i)=>({width:16,height:16,id:i}));
 const faceNames=geometry.faces.map(f=>f.id);
 const cube={
   elements:[{from:[0,0,0],to:[16,16,16],
    faces:Object.fromEntries(faceNames.map((id,i)=>[id,{image:images[i],uv:[0,0,16,16],rotation:0}]))}],
   rotation:{x:0,y:0}
 };
 assert.equal(geometry.isFullModel([cube]),true);
 const manager={get:()=>[cube]};
 const s=geometry.buildScene([block(0,0,0)],[],{manager,fallback:visuals});
 assert.equal(s.images.length,7);
 assert.deepEqual(Array.from(s.chunks[0].instances.slice(4,10)),[1,2,3,4,5,6]);
});
test('stairs and slabs are real non-cube meshes and not replaced by ordinary boxes',()=>{
 const step=block(0,0,0,'oak_stairs');
 const slab=block(2,0,0,'stone_slab');
 const s=geometry.buildScene([step,slab],[],{fallback:visuals});
 assert.equal(s.blocks,2);
 assert.equal(s.chunks.reduce((n,c)=>n+c.instances.length/11,0),0);
 assert.ok(s.chunks.reduce((n,c)=>n+c.meshes.length/8,0)>36);
});
test('GPU geometry refuses invalid coordinates or excessive input instead of omitting blocks',()=>{
 assert.throws(()=>geometry.buildScene([block(Infinity,0,0)]),/Koordinate|Bauplan/);
 assert.throws(()=>geometry.buildScene(Array(geometry.MAX_BLOCKS+1).fill(block(0,0,0))),/keine Blöcke ausgelassen/);
});
test('WebGL camera mathematically supports perspective, orthographic and underside',()=>{
 const bounds=geometry.boundsOf([block(-3,-2,0),block(3,10,7)]);
 const a=gpu.cameraMatrices(bounds,{yaw:Math.PI/4,pitch:.6},640,420);
 const b=gpu.cameraMatrices(bounds,{yaw:Math.PI/4,pitch:-.95,projection:'orthographic'},640,420);
 assert.ok(a.projection[11]===-1,'perspective matrix');
 assert.ok(b.projection[15]===1,'orthographic matrix');
 assert.ok(b.position[1]<b.target[1],'the camera is beneath the scene');
 assert.equal(a.frustum.length,6);
 assert.ok(gpu.visibleBounds({min:[0,0,0],max:[1,1,1]},a.frustum));
});
test('a 5,000-block build is processed without silently reducing the scene',()=>{
 const b=[];for(let x=0;x<100;x++)for(let z=0;z<50;z++)b.push(block(x,0,z));
 const s=geometry.buildScene(b,[],{fallback:visuals});
 assert.equal(s.blocks,5000);
 assert.equal(s.chunks.reduce((n,c)=>n+c.blocks,0),5000);
 assert.ok(s.culledFaces>10000);
});
test('the first 100,000-block CPU geometry scene preserves all positions without an artificial 10k limit',()=>{
 const b=[];for(let x=0;x<320;x++)for(let z=0;z<313;z++)b.push(block(x,0,z));
 const s=geometry.buildScene(b,[],{fallback:visuals});
 assert.equal(s.blocks,100160);
 assert.equal(s.chunks.reduce((n,c)=>n+c.blocks,0),100160);
 assert.ok(s.chunks.length>1);
 assert.ok(s.bytes>0);
});
