const test=require('node:test');
const assert=require('node:assert/strict');
const projects=require('../project-format.js');
const core=require('../core.js');
function sample(){
 const blocks=[
  {x:-3,y:0,z:7,type:'oak_stairs',blockId:'minecraft:oak_stairs',properties:{facing:'east',half:'top',shape:'outer_left'},blockState:'minecraft:oak_stairs[facing=east,half=top,shape=outer_left]'},
  {x:-2,y:0,z:7,type:'stone',blockId:'minecraft:stone',properties:{},blockState:'minecraft:stone'}
 ];
 return {id:'local-original-12345',name:'Treppen-Projekt',draft:true,description:'Test',category:'Häuser',width:2,depth:1,height:1,blocks,
  steps:[{index:1,phase:0,blocks:[blocks[1]]},{index:2,phase:0,blocks:[blocks[0]]}],
  author:'CraftSteps Test',license:'CC0',warnings:[]};
}
test('lossless portable CraftSteps JSON preserves exact coordinates, Blockstates and steps',()=>{
 const orig=sample();const json=projects.exportProject(orig);
 const parsed=projects.parseProject(json);
 assert.notEqual(parsed.id,orig.id,'import must never overwrite original user project');
 assert.equal(parsed.sourceProjectId,orig.id);
 assert.deepEqual(parsed.blocks,orig.blocks);
 assert.deepEqual(parsed.steps,orig.steps);
 assert.equal(parsed.license,'CC0');
 assert.equal(parsed.author,'CraftSteps Test');
 assert.equal(parsed.draft,true);
 assert.equal(projects.VERSION,1);
 assert.ok(core.validateBuild(parsed).valid);
});
test('material CSV reports real block totals and Minecraft stack quantities',()=>{
 const b=sample();b.blocks=Array.from({length:65},(_,i)=>({x:i,y:0,z:0,type:'stone',blockId:'minecraft:stone',properties:{}}));
 b.steps=[{index:1,phase:0,blocks:b.blocks}];
 const csv=projects.materialCSV(b);
 assert.ok(csv.startsWith('\uFEFF'));
 assert.match(csv,/stone,Stein,65,1,1,64/);
});
test('project import rejects untrusted, inconsistent and unsupported data',()=>{
 assert.throws(()=>projects.parseProject('not valid'),/JSON/);
 assert.throws(()=>projects.parseProject(JSON.stringify({format:'craftsteps-project',schemaVersion:999,build:sample()})),/nicht unterstütztes/);
 const dup=sample();dup.blocks[1]={...dup.blocks[0]};
 assert.throws(()=>projects.exportProject(dup),/Doppelte Koordinate/);
 const miss=sample();miss.steps=[{index:1,phase:0,blocks:[]}];
 assert.throws(()=>projects.exportProject(miss),/weichen voneinander ab/);
 assert.throws(()=>projects.parseProject(JSON.stringify({format:'craftsteps-project',schemaVersion:1,build:{...sample(),blocks:[]}})),/abweichen|weichen/);
});
test('importing portable JSON checks type, size and rejects arbitrary files',async()=>{
 const good=new File([projects.exportProject(sample())],'castle.craftsteps.json');
 const imported=await projects.parseProjectFile(good);
 assert.equal(imported.name,'Treppen-Projekt');
 await assert.rejects(projects.parseProjectFile(new File(['x'],'castle.exe')),/Datei/);
});
