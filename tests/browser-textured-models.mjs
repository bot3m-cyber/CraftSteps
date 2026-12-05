/* End-to-end WebGL2 textured block rendering with test-owned pixel textures.
 * NO proprietary Minecraft assets are distributed.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {deflateRawSync,deflateSync} from 'node:zlib';
import {chromium} from 'playwright';
function crc32(data){let crc=-1;for(const byte of data){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^(-1))>>>0;}
function png(r,g,b,a=255,frames=1){
 const width=16,height=16*frames;const raw=Buffer.alloc(height*(1+width*4));
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=y*(1+width*4)+1+x*4;raw[i]=y>=16?39:r;raw[i+1]=y>=16?180:g;raw[i+2]=y>=16?210:b;raw[i+3]=a;}
 function chunk(name,data){const header=Buffer.alloc(8);header.writeUInt32BE(data.length,0);header.write(name,4,'ascii');const crc=Buffer.alloc(4);crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(name),data])));return Buffer.concat([header,data,crc]);}
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(width,0);ihdr.writeUInt32BE(height,4);ihdr[8]=8;ihdr[9]=6;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
function jar(files){
 const output=[],center=[];let offset=0;
 for(const [name,value] of Object.entries(files)){
  const content=Buffer.isBuffer(value)?value:Buffer.from(JSON.stringify(value));
  const compressed=deflateRawSync(content),path=Buffer.from(name,'utf8');
  const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(8,8);
  h.writeUInt32LE(crc32(content),14);h.writeUInt32LE(compressed.length,18);h.writeUInt32LE(content.length,22);h.writeUInt16LE(path.length,26);
  const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(8,10);
  c.writeUInt32LE(crc32(content),16);c.writeUInt32LE(compressed.length,20);c.writeUInt32LE(content.length,24);c.writeUInt16LE(path.length,28);c.writeUInt32LE(offset,42);
  output.push(h,path,compressed);center.push(c,path);offset+=h.length+path.length+compressed.length;
 }
 const directory=Buffer.concat(center),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(Object.keys(files).length,8);
 end.writeUInt16LE(Object.keys(files).length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...output,directory,end]);
}
const cube={elements:[{from:[0,0,0],to:[16,16,16],faces:Object.fromEntries(['north','south','east','west','up','down'].map(f=>[f,{texture:'#all'}]))}]};
const stair={elements:[
 {from:[0,0,0],to:[16,8,16],faces:Object.fromEntries(['north','south','east','west','up','down'].map(f=>[f,{texture:'#all'}]))},
 {from:[0,8,8],to:[16,16,16],faces:Object.fromEntries(['north','south','east','west','up','down'].map(f=>[f,{texture:'#all'}]))}
]};
const base='assets/minecraft/';
const synthetic=jar({
 [base+'blockstates/stone.json']:{variants:{'':{model:'minecraft:block/stone'}}},
 [base+'models/block/stone.json']:{parent:'minecraft:block/cube_all',textures:{all:'minecraft:block/stone'}},
 [base+'models/block/cube_all.json']:cube,
 [base+'textures/block/stone.png']:png(212,82,41),
 [base+'blockstates/oak_stairs.json']:{variants:{'facing=north,half=bottom':{model:'minecraft:block/oak_stairs'}}},
 [base+'models/block/oak_stairs.json']:{parent:'minecraft:block/stairs_stub',textures:{all:'minecraft:block/oak_planks'}},
 [base+'models/block/stairs_stub.json']:stair,
 [base+'textures/block/oak_planks.png']:png(220,172,80),
 [base+'blockstates/glass.json']:{variants:{'':{model:'minecraft:block/glass'}}},
 [base+'models/block/glass.json']:{parent:'minecraft:block/cube_all',textures:{all:'minecraft:block/glass'}},
 [base+'textures/block/glass.png']:png(81,172,228,124),
 [base+'blockstates/animated_test.json']:{variants:{'':{model:'minecraft:block/animated_test'}}},
 [base+'models/block/animated_test.json']:{parent:'minecraft:block/cube_all',textures:{all:'minecraft:block/animated_test'}},
 [base+'textures/block/animated_test.png']:png(245,40,40,255,2),
 [base+'textures/block/animated_test.png.mcmeta']:{animation:{frametime:1,frames:[0,1]}},
 'version.json':{id:'1.21.1'}
});
const browser=await chromium.launch({headless:true,args:['--enable-webgl','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-gpu-sandbox']});
await fs.mkdir('browser-artifacts',{recursive:true});
try{
 const page=await browser.newPage({viewport:{width:900,height:700}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:8765/cinematic.html',{waitUntil:'domcontentloaded'});
 const result=await page.evaluate(async ({buffer})=>{
  const manager=window.CraftStepsAssets?.manager,gpu=window.CraftStepsGPU;
  if(!manager||!gpu)throw Error('Asset/GPU modules unavailable.');
  const file=new File([new Uint8Array(buffer)],'minecraft-1.21.1.jar',{type:'application/java-archive'});
  await manager.load(file,{persist:true});
  const blocks=[
   {x:0,y:0,z:0,type:'stone',blockId:'minecraft:stone',properties:{}},
   {x:2,y:0,z:0,type:'oak_stairs',blockId:'minecraft:oak_stairs',properties:{facing:'north',half:'bottom'}},
   {x:4,y:0,z:0,type:'glass',blockId:'minecraft:glass',properties:{}},
   {x:6,y:0,z:0,type:'animated_test',blockId:'minecraft:animated_test',properties:{}}
  ];
  await manager.ensure(blocks);
  const pre=blocks.map(b=>manager.get(b));
  const canvas=document.createElement('canvas');canvas.id='test-owned-texture-proof';
  canvas.style.cssText='width:740px;height:420px;display:block;margin:10px auto';
  document.body.appendChild(canvas);
  const gl=canvas.getContext('webgl2');
  const build={id:'owned-pixel-test',blocks,width:7,height:1,depth:1};
  window.__testBuild=build;window.__testCanvas=canvas;
  const stats=gpu.draw(canvas,build,{manager,blocks,profile:'Balanced',yaw:Math.PI/4,pitch:.6,zoom:1,sceneKey:'owned-textures-1'});
  gl.finish();
  const pixels=new Uint8Array(canvas.width*canvas.height*4);gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
  let yellow=0,orange=0,blue=0,visible=0;
  for(let i=0;i<pixels.length;i+=4){
   const [r,g,b,a]=pixels.slice(i,i+4);
   if(a>35)visible++;
   if(r>g*1.5&&g>b*1.4&&r>80)orange++;
   if(r>120&&g>80&&g>b*1.4&&r/g<1.6)yellow++;
   if(b>r*1.4&&b>g*1.12&&a>35)blue++;
  }
  return {stats,ready:manager.info().ready,models:pre.map(m=>m?.[0]?.elements?.length||0),orange,yellow,blue,visible};
 },{buffer:[...synthetic]});
 await fs.writeFile('browser-artifacts/owned-textures-test.json',JSON.stringify(result,null,2));
 await page.locator('#test-owned-texture-proof').screenshot({path:'browser-artifacts/owned-test-textures-stone-stairs-glass.png'});
 assert.equal(result.ready,true);
 assert.deepEqual(result.models,[1,2,1,1],'all original JSON models, including parent inheritance, must be loaded');
 assert.ok(result.stats.loadedTextures>=4,'3 decoded PNG textures must reach GPU atlas');
 assert.equal(result.stats.missingModels,0,'no fallback geometry should be drawn with locally available assets');
 assert.ok(result.orange>200&&result.yellow>150,'test-owned PNG colors must actually appear in the rendered WebGL2 pixels');
 assert.equal(result.stats.blocks,4);
 assert.equal(result.stats.animatedTextures,1,'animated PNG strip is rendered as live GPU texture, not squeezed');
 assert.deepEqual(errors,[]);
 // Regression: the first frame after a cache reset may still have neutral
 // placeholders. WebGL must hydrate models/PNGs and repaint automatically.
 const before=await page.evaluate(()=>{
  const m=window.CraftStepsAssets.manager,g=window.CraftStepsGPU;
  m.invalidate();
  return g.draw(window.__testCanvas,window.__testBuild,{
   manager:m,blocks:window.__testBuild.blocks,
   profile:'Balanced',yaw:Math.PI/4,pitch:.6,zoom:1,
   sceneKey:'owned-textures-1'
  });
 });
 assert.ok(before.missingModels>=3,'regression starts with unloaded blocks');
 await page.waitForFunction(()=>{
  const g=window.CraftStepsGPU,canvas=window.__testCanvas;
  const stats=g.diagnostics(canvas);
  return stats?.missingModels===0&&stats?.loadedTextures>=4;
 },null,{timeout:12000});
 const after=await page.evaluate(()=>window.CraftStepsGPU.diagnostics(window.__testCanvas));
 assert.equal(after.missingModels,0);
 await page.locator('#test-owned-texture-proof').screenshot({path:'browser-artifacts/auto-recovered-textures-after-cache-reset.png'});
 // Ensure users never need to choose the same original client again if the
 // device allows IndexedDB storage (no redistribution in the web bundle).
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.CraftStepsAssets?.manager?.info?.().ready,null,{timeout:12000});
 const restored=await page.evaluate(()=>window.CraftStepsAssets.manager.info());
 assert.equal(restored.source,'minecraft-1.21.1.jar');
 assert.equal(restored.persisted,true);
 await fs.writeFile('browser-artifacts/texture-recovery.json',JSON.stringify({before,after,restored:{ready:restored.ready,persisted:restored.persisted,source:restored.source,version:restored.version}},null,2));
 console.log('GPU ORIGINAL-ASSET PIPELINE (licensed synthetic textures):',JSON.stringify(result));
 console.log('GPU TEXTURE AUTO RECOVERY + OFFLINE RESTORE:',JSON.stringify({before:before.missingModels,after:after.loadedTextures,persisted:restored.persisted}));
}finally{await browser.close();}
