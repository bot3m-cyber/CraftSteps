const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const workerCode=fs.readFileSync(path.join(__dirname,'..','schem-worker.js'),'utf8');
test('schematic worker imports only the trusted local parser and returns real parsed blocks',async()=>{
 const events=[],dependencies=[],parsed={format:'Sponge .schem',blocks:[{x:0,y:0,z:0,type:'stone'}]};
 const context={
  self:{CraftStepsSchem:{parseBlueprintFile:async file=>{
   assert.equal(file.name,'house.schem');return parsed;
  }}},
  postMessage:value=>events.push(value),
  importScripts:location=>dependencies.push(location),
  Error
 };
 vm.runInNewContext(workerCode,context,{filename:'schem-worker.js'});
 await context.self.onmessage({data:{id:'job-1',file:{name:'house.schem',size:1024}}});
 assert.deepEqual(dependencies,['schem.js']);
 assert.equal(events[0].type,'progress');
 assert.equal(events[1].type,'result');
 assert.equal(events[1].id,'job-1');
 assert.equal(events[1].data.blocks.length,1);
});
test('malformed schematics produce a visible worker error rather than a false result',async()=>{
 const events=[];
 const context={self:{CraftStepsSchem:{parseBlueprintFile:async()=>{throw Error('NBT beschädigt');}}},
  postMessage:v=>events.push(v),importScripts:()=>{},Error};
 vm.runInNewContext(workerCode,context,{filename:'schem-worker.js'});
 await context.self.onmessage({data:{id:'bad',file:{name:'malformed.litematic',size:40}}});
 assert.equal(events[0].type,'progress');
 assert.equal(events[1].type,'error');
 assert.match(events[1].message,/NBT beschädigt/);
 assert.equal(events.some(e=>e.type==='result'),false);
});
test('large import guardrails are explicit and a Web Worker is used by the Studio',()=>{
 const parser=require('../schem.js');
 const studio=fs.readFileSync(path.join(__dirname,'..','studio.js'),'utf8');
 assert.equal(parser.MAX_BLOCKS,200000);
 assert.equal(parser.MAX_VOLUME,1000000);
 assert.equal(parser.MAX_COMPRESSED,64*1024*1024);
 assert.match(studio,/new Worker\('schem-worker\.js'\)/);
 assert.match(studio,/worker\.terminate\(\)/);
 assert.match(studio,/workerUnavailable/);
});
