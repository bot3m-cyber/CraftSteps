/* CraftSteps — vanilla resource loader. No Minecraft graphics or game files are bundled.
   The user picks a local Java client .jar (ZIP) or a resource-pack .zip. ZIP entries,
   blockstate/model JSON and PNGs are decoded in that browser only. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.CraftStepsAssets=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const MAX_ARCHIVE=140*1024*1024, MAX_ENTRIES=35000, MAX_ENTRY=6*1024*1024, MAX_JSON=512*1024;
const BASE='assets/minecraft/';
const pathOK=p=>(/^assets\/[a-z0-9_.-]+\/(blockstates|models|textures)\/[a-z0-9_./-]+\.(json|png|png\.mcmeta)$/.test(p)&&!p.includes('..')&&!p.includes('//'))||p==='version.json'||p==='pack.mcmeta';
const LEGACY_DEMO_IDS=Object.freeze({leaves:'oak_leaves',hay:'hay_block',moss:'moss_block',stone_slab:'stone_brick_slab'});
function stateId(b){const id=String(b?.blockId||b?.type||'minecraft:unknown').replace(/^minecraft:/,'').split('[')[0].replace(/[^a-z0-9_:]/g,'');return LEGACY_DEMO_IDS[id]||id;}
function properties(b){
 const p=b?.properties&&typeof b.properties==='object'?{...b.properties}:{};
 const m=/\[([^\]]+)\]/.exec(b?.blockState||'');
 if(m)for(const piece of m[1].split(',')){const [k,v]=piece.split('=');if(k&&v&&!(k in p))p[k]=v;}
 const type=stateId(b);
 // The original demo blocks predate blockstate import. Give their missing states
 // valid vanilla defaults; never overwrite states supplied by a .schem/.litematic.
 if(/_door$/.test(type)&&!/_trapdoor$/.test(type)){
   p.facing??='north';p.half??=b?.part==='upper'?'upper':'lower';
   p.hinge??='left';p.open??='false';p.powered??='false';
 } else if(/_trapdoor$/.test(type)){p.facing??='north';p.half??='bottom';p.open??='false';p.powered??='false';p.waterlogged??='false';}
 else if(/_stairs$/.test(type)){p.facing??='north';p.half??='bottom';p.shape??='straight';p.waterlogged??='false';}
 else if(/_slab$/.test(type)){p.type??='bottom';p.waterlogged??='false';}
 else if(/_fence$|_pane$/.test(type)||type==='iron_bars'){p.waterlogged??='false';}
 else if(/_log$|_stem$|_hyphae$/.test(type)){p.axis??='y';}
 else if(type==='lantern'||type==='soul_lantern'){p.hanging??='false';p.waterlogged??='false';}
 return p;
}
function withContext(blocks){
 if(!Array.isArray(blocks))return [];
 const occupied=new Map(blocks.map(b=>[b.x+'|'+b.y+'|'+b.z,b]));
 const dirs={north:[0,0,-1],east:[1,0,0],south:[0,0,1],west:[-1,0,0]};
 return blocks.map(b=>{
   const id=stateId(b),base=properties(b);
   if(!(/_fence$|_pane$/.test(id)||id==='iron_bars'))return b;
   if(Object.keys(dirs).some(dir=>dir in base))return b;
   const derived={...base};
   for(const [dir,[dx,dy,dz]] of Object.entries(dirs)){
     const neighbor=occupied.get((b.x+dx)+'|'+(b.y+dy)+'|'+(b.z+dz));
     // Infer only same-family connections. Other block attachments need real
     // schematic states and should not be fabricated as correct vanilla behavior.
     const other=neighbor?stateId(neighbor):'';
     derived[dir]=other===id?'true':'false';
   }
   return {...b,properties:derived};
 });
}
function uint32(v,p){return v.getUint32(p,true);}function uint16(v,p){return v.getUint16(p,true);}
function detectVersion(fileName,metadata){
 const id=metadata&&typeof metadata.id==='string'?metadata.id:'';
 if(/^[a-z0-9._-]{1,40}$/i.test(id))return id;
 const name=String(fileName||'');
 const version=/(?:^|[-_])(\d{1,2}\.\d{1,2}(?:\.\d{1,2})?(?:-(?:pre|rc)\d+)?)\.(?:jar|zip)$/i.exec(name);
 return version?version[1]:null;
}
function classifyArchive(file){
 return /\.jar$/i.test(String(file?.name||''))?'java-client':'complete-assets-zip';
}
function sanitizeName(value,kind){
 const raw=String(value||''),split=raw.includes(':')?raw.split(':'):['minecraft',raw];
 const [namespace,clean]=split;
 if(split.length!==2||!/^[a-z0-9_.-]+$/.test(namespace)||!/^[a-z0-9_./-]+$/.test(clean)||clean.includes('..')||clean.includes('//')||clean.startsWith('/'))
  throw Error('Ungültiger Asset-Pfad');
 if(!['blockstates','models','textures'].includes(kind))throw Error('Ungültiger Ressourcentyp');
 return 'assets/'+namespace+'/'+kind+'/'+clean;
}
async function inflateRaw(data,expected){
  if(typeof DecompressionStream==='undefined')throw Error('Dein Browser unterstützt das ZIP-Entpacken nicht (DecompressionStream).');
  const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const chunks=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;
    if(size>MAX_ENTRY||size>expected){await reader.cancel();throw Error('Defekte oder zu große ZIP-Datei');}chunks.push(value);}}
  finally{reader.releaseLock();}
  if(size!==expected)throw Error('ZIP-Entpackgröße ist ungültig');const result=new Uint8Array(size);let offset=0;
  for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.length;}return result;
}
class ZipArchive {
 constructor(file,entries){
  this.file=file;this.entries=entries;
  this.inventory={models:0,textures:0};
  for(const path of entries.keys()){
    if(/\/models\//.test(path))this.inventory.models++;
    else if(/\/textures\//.test(path)&&path.endsWith('.png'))this.inventory.textures++;
  }
}
 static async open(file,{partial=false}={}){
  if(!file||typeof file.size!=='number'||file.size<100||file.size>MAX_ARCHIVE)throw Error('Ungültige Datei oder größer als 140 MiB');
  const tailStart=Math.max(0,file.size-(65535+22));const tail=new DataView(await file.slice(tailStart).arrayBuffer());let end=-1;
  for(let i=tail.byteLength-22;i>=0;i--)if(uint32(tail,i)===0x06054b50&&i+22+uint16(tail,i+20)===tail.byteLength){end=i;break;}
  if(end<0)throw Error('Kein gültiges ZIP-Archiv');
  const total=uint16(tail,end+10),len=uint32(tail,end+12),off=uint32(tail,end+16);
  if(total===0xffff||len===0xffffffff||off===0xffffffff)throw Error('ZIP64 wird nicht unterstützt');
  if(total>MAX_ENTRIES||len>16*1024*1024||off+len>file.size)throw Error('ZIP-Verzeichnis außerhalb der erlaubten Grenzen');
  const data=new DataView(await file.slice(off,off+len).arrayBuffer()),entries=new Map();let i=0;
  const utf8=new TextDecoder('utf-8',{fatal:false});
  for(let n=0;n<total;n++){
    if(i+46>data.byteLength||uint32(data,i)!==0x02014b50)throw Error('Defektes ZIP-Verzeichnis');
    const flags=uint16(data,i+8),method=uint16(data,i+10),compressed=uint32(data,i+20),raw=uint32(data,i+24),nameLen=uint16(data,i+28),extraLen=uint16(data,i+30),commentLen=uint16(data,i+32),local=uint32(data,i+42);
    if(i+46+nameLen+extraLen+commentLen>data.byteLength)throw Error('Defekter ZIP-Dateiname');
    const path=utf8.decode(new Uint8Array(data.buffer,data.byteOffset+i+46,nameLen));
    if(pathOK(path)&&!(flags&1)&&(method===0||method===8)&&compressed<=MAX_ENTRY&&raw<=MAX_ENTRY&&local<file.size){entries.set(path,{local,compressed,raw,method,crc:uint32(data,i+16)});}
    i+=46+nameLen+extraLen+commentLen;
  }
  if(!partial&&(!entries.size||!entries.has(BASE+'textures/block/stone.png')||!entries.has(BASE+'blockstates/stone.json')||!entries.has(BASE+'models/block/stone.json')))throw Error('Keine vollständigen Vanilla-Java-Assets gefunden. Du benötigst eine Minecraft-Java-Client-JAR mit Blockstates, Modellen und Texturen; reine Texture-Only-ZIPs reichen nicht.');
   if(partial&&![...entries.keys()].some(path=>path.startsWith('assets/')&&/\.(png|json)$/.test(path)))throw Error('Kein gültiges Minecraft-Ressourcenpaket: Es fehlen erlaubte Assets.');
  return new ZipArchive(file,entries);
 }
 has(path){return this.entries.has(path);}
 async bytes(path){const e=this.entries.get(path);if(!e)return null;const hd=new DataView(await this.file.slice(e.local,e.local+30).arrayBuffer());if(hd.byteLength<30||uint32(hd,0)!==0x04034b50)throw Error('Ungültiger ZIP-Dateieintrag');const start=e.local+30+uint16(hd,26)+uint16(hd,28);if(start+e.compressed>this.file.size)throw Error('ZIP-Datei abgeschnitten');const compressed=new Uint8Array(await this.file.slice(start,start+e.compressed).arrayBuffer());return e.method===0?compressed:inflateRaw(compressed,e.raw);}
 async json(path){const e=this.entries.get(path);if(!e)return null;if(e.raw>MAX_JSON)throw Error('Modelldatei zu groß');const bytes=await this.bytes(path);return JSON.parse(new TextDecoder().decode(bytes));}
}
function testWhen(when,props){if(!when)return true;if(Array.isArray(when.OR))return when.OR.some(w=>testWhen(w,props));if(Array.isArray(when.AND))return when.AND.every(w=>testWhen(w,props));return Object.entries(when).every(([key,value])=>String(value).split('|').includes(String(props[key]??'')));}
function hashSeed(value){let h=2166136261;for(const c of String(value))h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0;}
function weighted(value,seed){const values=Array.isArray(value)?value:[value];if(values.length<2)return values[0];const total=values.reduce((n,v)=>n+Math.max(1,Number(v?.weight)||1),0);let pick=hashSeed(seed)%total;for(const v of values){pick-=Math.max(1,Number(v?.weight)||1);if(pick<0)return v;}return values[0];}
function chooseVariants(spec,props,seed='0'){if(!spec||typeof spec!=='object')return [];const arr=[];if(spec.variants){const keys=Object.keys(spec.variants);const match=keys.filter(k=>k===''||testWhen(Object.fromEntries(k.split(',').map(s=>s.split('='))),props)).sort((a,b)=>b.length-a.length)[0];if(match!==undefined)arr.push(weighted(spec.variants[match],seed+'|variant'));else if(!Object.keys(props).length&&keys.length)arr.push(weighted(spec.variants[keys[0]],seed+'|default'));}
 if(spec.multipart)for(let i=0;i<spec.multipart.length;i++){const entry=spec.multipart[i];if(testWhen(entry.when,props))arr.push(weighted(entry.apply,seed+'|multipart|'+i));}return arr.filter(x=>x&&typeof x.model==='string').slice(0,24);}
function resolveTexture(tag,textureMap){let t=tag;const seen=new Set();while(typeof t==='string'&&t.startsWith('#')){const key=t.slice(1);if(seen.has(key))return null;seen.add(key);t=textureMap[key];}if(!t||typeof t!=='string')return null;try{return sanitizeName(t,'textures')+'.png';}catch{return null;}}
function defaultUV(face,from,to){switch(face){
 case 'down':return [from[0],16-to[2],to[0],16-from[2]];
 case 'up':return [from[0],from[2],to[0],to[2]];
 case 'north':return [16-to[0],16-to[1],16-from[0],16-from[1]];
 case 'south':return [from[0],16-to[1],to[0],16-from[1]];
 case 'west':return [from[2],16-to[1],to[2],16-from[1]];
 case 'east':return [16-to[2],16-to[1],16-from[2],16-from[1]];
 default:return [0,0,16,16];}}
const OFFICIAL_CLIENT='https://piston-data.mojang.com/v1/objects/30c73b1c5da787909b2f73340419fdf13b9def88/client.jar';
async function fetchDefaultClient(signal){
 const response=await fetch(OFFICIAL_CLIENT,{signal,credentials:'omit',redirect:'error'});
 if(!response.ok)throw Error('Mojang-Download fehlgeschlagen');
 const data=await response.arrayBuffer();
 if(data.byteLength!==26836906)throw Error('Mojang-Download unvollständig');
 const digest=await crypto.subtle.digest('SHA-256',data);
 const hex=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
 if(hex!=='499f6897d1837516680f3114072d8106e11c9adcd933fe5cf051b551089b0c99')throw Error('Ungültige Prüfsumme');
 return new File([data],'minecraft-1.21.1.jar',{type:'application/java-archive'});
}
class AssetManager {
 contextualize(blocks){return withContext(blocks);}
  constructor(){this.zip=null;this.status='none';this.source='';this.errors=[];this.jsonCache=new Map();this.dataCache=new Map();this.imageCache=new Map();this.callbacks=new Set();this.pending=new Set();this.processing=null;this.restoring=null;this.version=null;this.kind=null;this.persisted=false;this.missingTypes=new Set();this.packs=[];this.revision=0;}
 subscribe(fn){this.callbacks.add(fn);return ()=>this.callbacks.delete(fn);}
 notify(){for(const fn of this.callbacks){try{fn(this.info());}catch{}}}
 info(){
  const counts=this.zip?.inventory||{models:0,textures:0};
  return {ready:!!this.zip,source:this.source,kind:this.kind,version:this.version,persisted:this.persisted,
    archiveModels:counts.models,
    archiveTextures:counts.textures,
    revision:this.revision,packs:this.packs.map(p=>({id:p.id,name:p.name,enabled:p.enabled,kind:p.kind,models:p.archive.inventory.models,textures:p.archive.inventory.textures,bytes:p.file.size,persisted:p.persisted})),
    models:[...this.dataCache.values()].filter(models=>models?.length).length,
    images:[...this.imageCache.values()].filter(i=>i&&i.width).length,
    missing:this.missingTypes.size,missingTypes:[...this.missingTypes].slice(0,12),
    diagnostics:this.errors.slice(0,12),status:this.status};
 }
 reportError(message){
   if(this.errors.length<30&&!this.errors.includes(message))this.errors.push(message);
 }
 async load(file,{persist=true,restored=false}={}){
  this.status='loading';this.notify();
  try{
   const zip=await ZipArchive.open(file);
   let versionMeta=null;
   try{versionMeta=await zip.json('version.json');}catch{/* metadata is optional */}
   this.zip=zip;
   this.source=file.name||'Minecraft Java';
   this.kind=classifyArchive(file);
   this.version=detectVersion(file.name,versionMeta);
   this.persisted=!!restored;
   this.invalidate();this.errors=[];
   this.status='ready';this.notify();
   if(persist){
     try{await persistFile(file);this.persisted=true;try{await globalThis.navigator?.storage?.persist?.();}catch{}}
     catch(e){this.reportError('Originaltexturen sind aktiv, aber nach dem Neuladen eventuell weg: '+e.message);this.persisted=false;}
     this.notify();
   }
   return this.info();
  }catch(e){this.status=this.zip?'ready':'none';this.notify();throw e;}
 }
 async restore(){
   if(this.restoring)return this.restoring;
   this.restoring=(async()=>{try{
     const file=await savedFile();if(file)await this.load(file,{persist:false,restored:true});await this.restorePacks();
   }catch(e){this.reportError('Gespeicherte Minecraft-Datei konnte nicht wiederhergestellt werden: '+e.message);this.notify();}})();
   return this.restoring;
 }
 async clear(){
   this.zip=null;this.source='';this.kind=null;this.version=null;this.persisted=false;this.status='none';
   this.invalidate();this.errors=[];
   try{await deleteFile();}finally{this.notify();}
 }
 invalidate(){this.revision++;this.dataCache.clear();this.jsonCache.clear();this.imageCache.clear();this.missingTypes.clear();this.pending.clear();this.notify();}
 archiveFor(path){for(let i=this.packs.length-1;i>=0;i--){const p=this.packs[i];if(p.enabled&&p.archive.has(path))return p.archive;}return this.zip?.has(path)?this.zip:null;}
 async json(path){if(this.jsonCache.has(path))return this.jsonCache.get(path);const epoch=this.revision,archive=this.archiveFor(path);const result=archive?await archive.json(path):null;if(epoch===this.revision)this.jsonCache.set(path,result);return result;}
 async addPack(file,{persist=true,restored=false,id=null,enabled=true}={}){
  const archive=await ZipArchive.open(file,{partial:true});
  const kind=/\.jar$/i.test(file.name||'')?'mod-jar':'resource-pack';
  const uid=id||('pack-'+Math.random().toString(36).slice(2)+'-'+Date.now().toString(36));
  const entry={id:uid,name:file.name||'Ressourcenpaket',enabled:!!enabled,kind,archive,file,persisted:!!restored};
  if(this.packs.some(p=>p.id===uid))throw Error('Paket-ID bereits vorhanden.');
  this.packs.push(entry);
  this.invalidate();
  if(persist){try{await withDB('readwrite',s=>s.put(file,'pack:'+uid));entry.persisted=true;}catch(e){this.reportError('Ressourcenpaket nicht dauerhaft gespeichert: '+e.message);}}
  await this.savePackOrder();return this.info();
 }
 async savePackOrder(){try{await withDB('readwrite',s=>s.put(this.packs.filter(p=>p.persisted).map(p=>({id:p.id,name:p.name,enabled:p.enabled,kind:p.kind})), 'packs:index'));}catch(e){this.reportError('Paket-Reihenfolge nicht gespeichert: '+e.message);}}
 async setPackEnabled(id,enabled){const pack=this.packs.find(p=>p.id===id);if(!pack)throw Error('Paket nicht gefunden.');pack.enabled=!!enabled;this.invalidate();await this.savePackOrder();return this.info();}
 async movePack(id,direction){const i=this.packs.findIndex(p=>p.id===id);if(i<0)throw Error('Paket nicht gefunden.');const j=i+Math.sign(direction);if(j<0||j>=this.packs.length)return this.info();[this.packs[i],this.packs[j]]=[this.packs[j],this.packs[i]];this.invalidate();await this.savePackOrder();return this.info();}
 async removePack(id){const i=this.packs.findIndex(p=>p.id===id);if(i<0)return this.info();this.packs.splice(i,1);this.invalidate();try{await withDB('readwrite',s=>s.delete('pack:'+id));}catch(e){this.reportError('Paketdatei konnte lokal nicht gelöscht werden: '+e.message);}await this.savePackOrder();return this.info();}
 async restorePacks(){
  let records=[];try{records=await withDB('readonly',s=>s.get('packs:index'))||[];}catch{return;}
  for(const record of records.slice(0,40)){
   if(!record?.id||this.packs.some(p=>p.id===record.id))continue;
   try{const file=await withDB('readonly',s=>s.get('pack:'+record.id));if(file)await this.addPack(file,{persist:false,restored:true,id:record.id,enabled:record.enabled});}
   catch(e){this.reportError('Ressourcenpaket '+String(record.name||record.id)+' konnte nicht geladen werden: '+e.message);}
  }
 }

 async model(path,seen=new Set()){
  const filename=sanitizeName(path,'models')+'.json';if(seen.has(filename)||seen.size>16)throw Error('Ungültige Model-Vererbung');seen.add(filename);const json=await this.json(filename);if(!json)return null;
  const base=json.parent?await this.model(json.parent,new Set(seen)):null;
  return {textures:{...(base?.textures||{}),...(json.textures||{})},elements:json.elements??base?.elements??[],ambientocclusion:json.ambientocclusion??base?.ambientocclusion??true};
 }
 async image(path){
  if(!path||!this.archiveFor(path))return null;
  if(this.imageCache.has(path))return this.imageCache.get(path);
  const epoch=this.revision,bytes=await this.archiveFor(path).bytes(path),blob=new Blob([bytes],{type:'image/png'});
  let bitmap=null;
  if(typeof createImageBitmap==='function'){
    try{bitmap=await createImageBitmap(blob);}catch(error){
      // Mobile browsers sometimes reject createImageBitmap for particular PNGs:
      // try the standard HTML image decoder before declaring the model missing.
      if(typeof Image==='undefined')throw error;
    }
  }
  if(!bitmap){
    if(typeof Image==='undefined')throw Error('Dieser Browser kann PNG-Texturen nicht dekodieren.');
    bitmap=await new Promise((resolve,reject)=>{
      const url=URL.createObjectURL(blob),img=new Image();
      img.onload=()=>{URL.revokeObjectURL(url);resolve(img);};
      img.onerror=()=>{URL.revokeObjectURL(url);reject(Error('PNG kann nicht gelesen werden'));};
      img.src=url;
    });
  }
  // Vanilla animated spritesheets stack their square frames vertically.
  // Never stretch the entire sheet to one block face or exhaust the GPU atlas.
  if(bitmap.height>bitmap.width && bitmap.height%bitmap.width===0){
   const side=bitmap.width,frames=Math.min(256,bitmap.height/side);
   if(typeof document!=='undefined'){
    const square=document.createElement('canvas');square.width=side;square.height=side;
    const context=square.getContext('2d');if(!context)throw Error('Animierte Textur konnte nicht gelesen werden.');
    context.imageSmoothingEnabled=false;
    context.drawImage(bitmap,0,0,side,side,0,0,side,side);
    square.craftstepsAnimation={sheet:bitmap,frames,frameMs:100,indices:Array.from({length:frames},(_,i)=>i)};
    try{
     const mcmeta=await this.json(path+'.mcmeta');
     if(mcmeta?.animation){
      const a=mcmeta.animation;
      square.craftstepsAnimation.frameMs=Math.max(50,Math.min(5000,50*(Number(a.frametime)||2)));
      if(Array.isArray(a.frames)&&a.frames.length<1000){
       square.craftstepsAnimation.indices=a.frames.map(frame=>Number(typeof frame==='number'?frame:frame?.index)).filter(n=>Number.isInteger(n)&&n>=0&&n<frames);
      }
     }
    }catch(error){this.reportError('Ungültige Animation-Metadaten '+path+': '+error.message);}
    bitmap=square;
   }else if(typeof createImageBitmap==='function'){
    bitmap=await createImageBitmap(bitmap,0,0,side,side);
   }
  }
  if(epoch===this.revision)this.imageCache.set(path,bitmap);return bitmap;
 }
 async fluidModel(type,block){
   // Vanilla fluids are rendered by Minecraft's special fluid renderer, not standard JSON blockstates.
   // Use the *real locally provided* water/lava PNG in a labeled approximate preview instead of a gray cube.
   const source=sanitizeName('minecraft:block/'+type+'_still','textures')+'.png';
   const image=await this.image(source);if(!image)return null;
   const level=Math.max(0,Math.min(15,Number(block?.properties?.level)||0));
   const top=level===0?15:Math.max(3,15-level);
   const from=[0,0,0],to=[16,top,16];
   const faces=Object.fromEntries(['up','down','north','south','east','west'].map(side=>[side,{
    image,uv:defaultUV(side,from,to),rotation:0,tintindex:type==='water'?0:-1,cullface:null
   }]));
   this.reportError('minecraft:'+type+': Die Flüssigkeit wird mit echter '+type+'_still-Textur dargestellt, aber ohne vollständige Minecraft-Flüssigkeitsgeometrie.');
   return [{elements:[{from,to,faces,rotation:null,shade:true}],rotation:{x:0,y:0},specialRenderer:'approximate-fluid',uvlock:false}];
  }
 async build(block){const type=stateId(block),props=properties(block);const spec=await this.json(sanitizeName(type,'blockstates')+'.json');if(!spec){
   if(type==='water'||type==='lava'){
    const fluid=await this.fluidModel(type,block);if(fluid)return fluid;
   }
   this.missingTypes.add(type);return null;
  }const seed=[type,block?.x||0,block?.y||0,block?.z||0].join('|'),selectors=chooseVariants(spec,props,seed);const output=[];
  for(const selected of selectors){const m=await this.model(selected.model);if(!m)continue;const elements=[];
   for(const e of m.elements.slice(0,64)){
     if(!Array.isArray(e.from)||!Array.isArray(e.to)||e.from.length!==3||e.to.length!==3)continue;
     const faces={};for(const [face,cfg] of Object.entries(e.faces||{})){
       const path=resolveTexture(cfg.texture,m.textures);if(!path)continue;const image=await this.image(path);
       if(!image)this.reportError(type+': Originaltextur fehlt: '+path);
       faces[face]={image,uv:Array.isArray(cfg.uv)?cfg.uv:defaultUV(face,e.from,e.to),rotation:cfg.rotation||0,tintindex:cfg.tintindex??-1,cullface:cfg.cullface||null};
     }
     if(Object.keys(faces).length)elements.push({from:e.from,to:e.to,faces,rotation:e.rotation||null,shade:e.shade!==false});
   }
   if(elements.length)output.push({elements,rotation:{x:selected.x||0,y:selected.y||0},uvlock:!!selected.uvlock});
  }if(!output.length)this.missingTypes.add(type);return output.length?output:null;
 }
 key(block){const p=properties(block),type=stateId(block),variant=hashSeed([type,block?.x||0,block?.y||0,block?.z||0].join('|'))%16;return type+'['+Object.entries(p).sort(([a],[b])=>a.localeCompare(b)).map(([a,b])=>a+'='+b).join(',')+']@'+variant;}
 get(block){return this.dataCache.get(this.key(block))||null;}
 async ensure(blocks){if((!this.zip&&!this.packs.some(p=>p.enabled))||!Array.isArray(blocks))return;const epoch=this.revision,unique=new Map();for(const b of blocks){const key=this.key(b);if(!unique.has(key))unique.set(key,b);}const keys=[...unique.keys()];
  const queue=keys.filter(k=>!this.dataCache.has(k)&&!this.pending.has(k)).slice(0,1200);if(!queue.length)return;
  const workers=Array.from({length:Math.min(5,queue.length)},async()=>{while(queue.length){const key=queue.shift(),block=unique.get(key);this.pending.add(key);try{const result=await this.build(block)||[];if(epoch===this.revision)this.dataCache.set(key,result);}catch(e){if(epoch===this.revision){this.dataCache.set(key,[]);this.missingTypes.add(stateId(block));this.reportError(key+': '+e.message);}}finally{this.pending.delete(key);}}});await Promise.all(workers);if(epoch===this.revision)this.notify();
 }
}
function indexedDBAvailable(){return typeof indexedDB!=='undefined';}
function openDB(){return new Promise((resolve,reject)=>{if(!indexedDBAvailable())return reject(Error('IndexedDB ist nicht verfügbar'));const q=indexedDB.open('craftsteps_minecraft_vanilla_assets',1);q.onupgradeneeded=()=>q.result.createObjectStore('files');q.onerror=()=>reject(q.error||Error('Datenbankfehler'));q.onsuccess=()=>resolve(q.result);});}
async function withDB(mode,operation){
 const db=await openDB();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction('files',mode),req=operation(tx.objectStore('files'));
  let value;
  req.onsuccess=()=>{value=req.result;};
  req.onerror=()=>reject(req.error||Error('Speicherzugriff fehlgeschlagen'));
  tx.oncomplete=()=>resolve(value);
  tx.onerror=()=>reject(tx.error||Error('Speichertransaktion fehlgeschlagen'));
  tx.onabort=()=>reject(tx.error||Error('Speichern wurde abgebrochen'));
 });}finally{db.close();}
}
function savedFile(){if(!indexedDBAvailable())return null;return withDB('readonly',s=>s.get('vanilla'));}
function persistFile(file){return withDB('readwrite',s=>s.put(file,'vanilla'));}
function deleteFile(){if(!indexedDBAvailable())return Promise.resolve();return withDB('readwrite',s=>s.delete('vanilla'));}
const manager=new AssetManager();return {ZipArchive,AssetManager,manager,fetchDefaultClient,chooseVariants,testWhen,resolveTexture,defaultUV,stateId,properties,withContext,detectVersion,classifyArchive};
});
