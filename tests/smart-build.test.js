const test=require('node:test');
const assert=require('node:assert/strict');
const smart=require('../smart-build.js');
const core=require('../core.js');
const {draftFromParsed}=require('../schem.js');
const block=(x,y,z,type,properties={})=>({x,y,z,type,blockId:'minecraft:'+type,properties,blockState:'minecraft:'+type});
const locate=(steps,b)=>steps.findIndex(s=>s.blocks.includes(b));
test('Smart Build preserves every original block, unique coordinate and material count',()=>{
 const blocks=[block(1,1,1,'oak_planks'),block(1,0,1,'stone'),block(0,0,0,'stone'),block(0,1,0,'glass'),block(1,2,1,'torch')];
 const {steps,warnings}=smart.generate(blocks,{mode:'smart',maxPerStep:2});
 assert.equal(steps.flatMap(s=>s.blocks).length,blocks.length);
 assert.equal(new Set(steps.flatMap(s=>s.blocks).map(b=>[b.x,b.y,b.z].join('|'))).size,blocks.length);
 assert.deepEqual(core.countMaterials(steps.flatMap(s=>s.blocks)),core.countMaterials(blocks));
 assert.ok(locate(steps,blocks[1])<=locate(steps,blocks[0]),'lower blocks support upper blocks');
 assert.ok(Array.isArray(warnings));
});
test('doors and beds stay atomic in a single step despite one-block step limit',()=>{
 const doorBottom=block(0,1,0,'oak_door',{facing:'east',half:'lower'});
 const doorTop=block(0,2,0,'oak_door',{facing:'east',half:'upper'});
 const foot=block(2,1,1,'red_bed',{facing:'north',part:'foot'});
 const head=block(2,1,0,'red_bed',{facing:'north',part:'head'});
 const {steps}=smart.generate([doorTop,head,doorBottom,foot],{mode:'block',maxPerStep:1});
 assert.equal(locate(steps,doorTop),locate(steps,doorBottom));
 assert.equal(locate(steps,foot),locate(steps,head));
 assert.equal(steps.flatMap(s=>s.blocks).length,4);
});
test('wall torches and ladders appear after attachment surfaces',()=>{
 const torch=block(1,1,1,'wall_torch',{facing:'east'});
 const wall=block(0,1,1,'stone_bricks');
 const ladder=block(1,1,2,'ladder',{facing:'east'});
 const wall2=block(0,1,2,'stone_bricks');
 const {steps}=smart.generate([torch,ladder,wall2,wall],{mode:'block',maxPerStep:1});
 assert.ok(locate(steps,wall)<locate(steps,torch));
 assert.ok(locate(steps,wall2)<locate(steps,ladder));
});
test('seven selectable modes and explicit safety limits are supported',()=>{
 for(const mode of Object.keys(smart.modes)){
  const blocks=Array.from({length:20},(_,i)=>block(i%5,Math.floor(i/5),0,'stone'));
  const r=smart.generate(blocks,{mode,maxPerStep:mode==='block'?1:8});
  assert.equal(r.steps.flatMap(s=>s.blocks).length,20,mode);
  assert.ok(r.steps.every(s=>s.section&&s.index>=1),mode);
 }
 assert.throws(()=>smart.generate([block(0,0,0,'stone'),block(0,0,0,'dirt')]),/derselben Position/);
 assert.throws(()=>smart.generate([block(0,0,0,'stone')],{mode:'invalid'}),/Unbekannter/);
});
test('Smart Build imported drafts preserve original block material quantities and states',()=>{
 const s={format:'Sponge .schem',version:3,dataVersion:3953,width:2,length:1,height:2,warnings:[],
  blocks:[block(1,1,0,'oak_planks'),block(1,0,0,'stone'),block(0,0,0,'stone')]};
 const prev=globalThis.CraftStepsSmartBuild;
 globalThis.CraftStepsSmartBuild=smart;
 try{
  const draft=draftFromParsed(s,'Dependency House',{mode:'smart',maxPerStep:1});
  assert.equal(draft.guideMode,'smart');
  assert.equal(draft.steps.flatMap(x=>x.blocks).length,3);
  assert.ok(core.validateBuild(draft).valid);
  assert.deepEqual(core.countMaterials(draft.blocks),core.countMaterials(draft.steps.flatMap(x=>x.blocks)));
 }finally{globalThis.CraftStepsSmartBuild=prev;}
});
