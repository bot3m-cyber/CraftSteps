const test=require('node:test');
const assert=require('node:assert/strict');
const zlib=require('node:zlib');
const {ZipArchive,AssetManager,stateId,resolveTexture}=require('../vanilla-assets.js');
const j=value=>JSON.stringify(value);
function zip(files,name='pack.zip'){
 const body=[],directory=[];let offset=0;
 for(const [key,raw] of Object.entries(files)){
  const content=Buffer.from(raw),deflated=zlib.deflateRawSync(content),path=Buffer.from(key,'utf8');
  const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(8,8);
  h.writeUInt32LE(deflated.length,18);h.writeUInt32LE(content.length,22);h.writeUInt16LE(path.length,26);
  const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(8,10);
  c.writeUInt32LE(deflated.length,20);c.writeUInt32LE(content.length,24);c.writeUInt16LE(path.length,28);c.writeUInt32LE(offset,42);
  body.push(h,path,deflated);directory.push(c,path);offset+=h.length+path.length+deflated.length;
 }
 const dir=Buffer.concat(directory),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(Object.keys(files).length,8);
 end.writeUInt16LE(Object.keys(files).length,10);end.writeUInt32LE(dir.length,12);end.writeUInt32LE(offset,16);
 return new File([Buffer.concat([...body,dir,end])],name);
}
const BASE='assets/minecraft/';
const cube=()=>({elements:[{from:[0,0,0],to:[16,16,16],faces:Object.fromEntries(['north','south','east','west','up','down'].map(f=>[f,{texture:'#all'}]))}]});
const base=()=>zip({
 [BASE+'blockstates/stone.json']:j({variants:{'':{model:'minecraft:block/stone'}}}),
 [BASE+'models/block/stone.json']:j({parent:'minecraft:block/cube_all',textures:{all:'minecraft:block/stone'}}),
 [BASE+'models/block/cube_all.json']:j(cube()),
 [BASE+'textures/block/stone.png']:'base-original'
},'1.21.1.jar');
const block={type:'stone',x:0,y:0,z:0};
test('resource-pack ZIPs can contain only PNGs and are securely prioritized over base Java textures',async()=>{
 const original=globalThis.createImageBitmap;
 globalThis.createImageBitmap=async blob=>({width:16,height:16,testText:Buffer.from(await blob.arrayBuffer()).toString()});
 try{
  const manager=new AssetManager();
  await manager.load(base(),{persist:false});await manager.ensure([block]);
  assert.equal(manager.get(block)[0].elements[0].faces.up.image.testText,'base-original');
  const pack1=zip({[BASE+'textures/block/stone.png']:'first-pack'},'first.zip');
  const pack2=zip({[BASE+'textures/block/stone.png']:'second-pack'},'second.zip');
  await manager.addPack(pack1,{persist:false});
  assert.equal(manager.info().packs.length,1);
  assert.equal(manager.get(block),null,'texture cache is invalidated on resource-pack addition');
  await manager.ensure([block]);
  assert.equal(manager.get(block)[0].elements[0].faces.up.image.testText,'first-pack');
  await manager.addPack(pack2,{persist:false});
  await manager.ensure([block]);
  assert.equal(manager.get(block)[0].elements[0].faces.up.image.testText,'second-pack','latest active ZIP has the highest priority');
  const [first,second]=manager.info().packs;
  await manager.setPackEnabled(second.id,false);await manager.ensure([block]);
  assert.equal(manager.get(block)[0].elements[0].faces.up.image.testText,'first-pack');
  await manager.setPackEnabled(second.id,true);
  await manager.movePack(first.id,1);
  await manager.ensure([block]);
  assert.equal(manager.get(block)[0].elements[0].faces.up.image.testText,'first-pack','pack order controls real texture lookup');
  await manager.removePack(first.id);await manager.ensure([block]);
  assert.equal(manager.get(block)[0].elements[0].faces.up.image.testText,'second-pack');
  await manager.removePack(second.id);await manager.ensure([block]);
  assert.equal(manager.get(block)[0].elements[0].faces.up.image.testText,'base-original','original textures remain available');
 }finally{globalThis.createImageBitmap=original;}
});
test('mod .jar imports declarative namespaced blockstates, models and textures without evaluating Java code',async()=>{
 const original=globalThis.createImageBitmap;
 globalThis.createImageBitmap=async blob=>({width:16,height:16,testText:Buffer.from(await blob.arrayBuffer()).toString()});
 try{
  const m=new AssetManager();await m.load(base(),{persist:false});
  const mod=zip({
   'assets/create/blockstates/metal_casing.json':j({variants:{'':{model:'create:block/metal_casing'}}}),
   'assets/create/models/block/metal_casing.json':j({parent:'minecraft:block/cube_all',textures:{all:'create:block/casing'}}),
   'assets/create/textures/block/casing.png':'fake-mod-pixel-bytes',
   'com/example/Executable.class':Buffer.from('Java bytecode not allowed by parser')
  },'create.jar');
  await m.addPack(mod,{persist:false});
  const b={blockId:'create:metal_casing',type:'create:metal_casing',x:1,y:3,z:-2};
  assert.equal(stateId(b),'create:metal_casing');
  await m.ensure([b]);
  assert.equal(m.get(b)[0].elements[0].faces.up.image.testText,'fake-mod-pixel-bytes');
  assert.equal(m.info().packs[0].kind,'mod-jar');
  assert.equal(resolveTexture('create:block/casing',{}),'assets/create/textures/block/casing.png');
 }finally{globalThis.createImageBitmap=original;}
});
test('invalid resource packs and unsafe ZIP paths are rejected rather than executed',async()=>{
 const malicious=zip({'../../etc/passwd':'stolen','my.class':Buffer.from('run')},'unsafe.jar');
 await assert.rejects(ZipArchive.open(malicious,{partial:true}),/kein gültiges|Kein gültiges/);
 const m=new AssetManager();const ref=m.revision;
 await assert.rejects(m.addPack(malicious,{persist:false}),/Kein gültiges/);
 assert.equal(m.info().packs.length,0);
 assert.equal(m.revision,ref);
});
