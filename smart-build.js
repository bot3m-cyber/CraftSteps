/* CraftSteps Smart Build – deterministic dependency-aware guide order.
 * Only uses actual block coordinates/blockstate properties; does not claim
 * camera image semantics or invent missing supporting blocks.
 */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.CraftStepsSmartBuild=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const k=b=>b.x+'|'+b.y+'|'+b.z;
 const DIR={north:[0,0,-1],south:[0,0,1],west:[-1,0,0],east:[1,0,0],up:[0,1,0],down:[0,-1,0]};
 const modes=Object.freeze({
  smart:{size:12,label:'Smart Build (Beta)'},
  beginner:{size:3,label:'Anfänger'},
  normal:{size:9,label:'Normal'},
  expert:{size:64,label:'Experte'},
  block:{size:1,label:'Block für Block'},
  layer:{size:32,label:'Ebene für Ebene'},
  custom:{size:9,label:'Benutzerdefiniert'}
 });
 function typeOf(b){return String(b.blockId||b.type||'').replace(/^minecraft:/,'').split('[')[0];}
 function phase(b,minY,maxY){
  const t=typeOf(b);
  if(b.y===minY)return {category:'Fundament',level:0};
  if(/_door$|_trapdoor$|_bed$/.test(t))return {category:'Türen und Einrichtungen',level:4};
  if(/_glass$|_glass_pane$|_bars$|_pane$/.test(t))return {category:'Fenster und Öffnungen',level:3};
  if(/_stairs$|_slab$|_wall$/.test(t)&&b.y>=maxY-2)return {category:'Dach',level:6};
  if(/redstone|repeater|comparator|observer|piston|lever|button|pressure_plate|tripwire|hopper/.test(t))return {category:'Redstone',level:8};
  if(/torch|lantern|painting|flower|pot|sign|banner|carpet|rail|vine|ladder|chain|fence|flower_pot|bell|chest/.test(t))return {category:'Dekoration',level:9};
  if(/_log$|_stem$|_hyphae$|pillar|column|support/.test(t))return {category:'Stützen',level:2};
  if(b.y>=maxY-1)return {category:'Dach',level:6};
  return {category:'Wände und Böden',level:3};
 }
 function atomicKey(b){
  if(b.atomicId)return String(b.atomicId);
  const t=typeOf(b),p=b.properties||{};
  if(/_door$|_tall_grass$|_large_fern$|sunflower$|lilac$|rose_bush$|peony$/.test(t)){
   const oy=p.half==='upper'||p.half==='top'?1:0;
   return 'tall:'+t+':'+b.x+':'+(b.y-oy)+':'+b.z;
  }
  if(/_bed$/.test(t)){
   const dir=DIR[p.facing]||DIR.north;
   const foot=p.part==='head'?[b.x-dir[0],b.y,b.z-dir[2]]:[b.x,b.y,b.z];
   return 'bed:'+t+':'+foot.join(':');
  }
  return 'one:'+k(b);
 }
 function dependencies(b){
  const t=typeOf(b),p=b.properties||{};
  const deps=[],add=(dx,dy,dz)=>deps.push([b.x+dx,b.y+dy,b.z+dz].join('|'));
  // An existing supporting block directly beneath usually needs to be placed first.
  add(0,-1,0);
  // Wall mounted blocks attach to the face opposite their outward direction.
  if(/wall_torch|wall_sign|ladder|wall_banner|wall_hanging_sign|wall_fan/.test(t)){
   const d=DIR[p.facing]||DIR.north;add(-d[0],0,-d[2]);
  }
  if(/lantern|hanging|chain/.test(t)&&String(p.hanging)==='true')add(0,1,0);
  if(/_button$|_lever$/.test(t)){
   if(p.face==='ceiling')add(0,1,0);
   else if(p.face==='wall'){const d=DIR[p.facing]||DIR.north;add(-d[0],0,-d[2]);}
  }
  if(/_wall$|_fence$|_pane$/.test(t))return deps;
  return deps;
 }
 function heap(compare){
  const a=[];
  function up(i){while(i){const p=(i-1)>>1;if(compare(a[p],a[i])<=0)break;[a[p],a[i]]=[a[i],a[p]];i=p;}}
  function down(i){for(;;){let j=i,l=i*2+1,r=l+1;if(l<a.length&&compare(a[l],a[j])<0)j=l;if(r<a.length&&compare(a[r],a[j])<0)j=r;if(j===i)break;[a[i],a[j]]=[a[j],a[i]];i=j;}}
  return {push(x){a.push(x);up(a.length-1);},pop(){const root=a[0];if(a.length===1){a.pop();return root;}a[0]=a.pop();down(0);return root;},get size(){return a.length;}};
 }
 function generate(blocks,{mode='smart',maxPerStep=null}={}){
  if(!Array.isArray(blocks))throw Error('Blockkoordinaten fehlen.');
  if(!modes[mode])throw Error('Unbekannter Bauanleitungsmodus: '+mode);
  const limit=maxPerStep??modes[mode].size;
  if(!Number.isInteger(limit)||limit<1||limit>256)throw Error('Die Schrittgröße muss zwischen 1 und 256 liegen.');
  if(!blocks.length)return {steps:[],warnings:[],mode};
  const cells=new Map(),groups=new Map(),warnings=[];
  let low=Infinity,high=-Infinity;for(const b of blocks){low=Math.min(low,b.y);high=Math.max(high,b.y);}
  for(const [index,b] of blocks.entries()){
   if(!Number.isSafeInteger(b.x)||!Number.isSafeInteger(b.y)||!Number.isSafeInteger(b.z))throw Error('Ungültige Koordinate in der Bauanleitung.');
   const cell=k(b);if(cells.has(cell))throw Error('Mehrere Blöcke auf derselben Position: '+cell);
   cells.set(cell,b);
   const id=atomicKey(b);let g=groups.get(id);
   if(!g){g={id,blocks:[],position:index,minY:b.y,minX:b.x,minZ:b.z,category:null,level:Infinity,parents:new Set(),children:new Set(),indegree:0};groups.set(id,g);}
   g.blocks.push(b);g.minY=Math.min(g.minY,b.y);g.minX=Math.min(g.minX,b.x);g.minZ=Math.min(g.minZ,b.z);
   const p=phase(b,low,high);
   if(p.level<g.level){g.level=p.level;g.category=p.category;}
  }
  const lookup=new Map();
  for(const g of groups.values())for(const b of g.blocks)lookup.set(k(b),g);
  for(const g of groups.values())for(const b of g.blocks)for(const dep of dependencies(b)){
   const parent=lookup.get(dep);
   if(parent&&parent!==g)g.parents.add(parent.id);
  }
  for(const g of groups.values()){g.indegree=g.parents.size;for(const id of g.parents)groups.get(id).children.add(g.id);}
  // Geometry coordinates determine the order; heuristics are only tie breakers.
  const compare=(a,b)=>a.minY-b.minY||(mode==='layer'?0:a.level-b.level)||a.minZ-b.minZ||a.minX-b.minX||a.position-b.position;
  const q=heap(compare);
  for(const g of groups.values())if(g.indegree===0)q.push(g);
  const order=[];let resolved=new Set();
  while(q.size){
   const g=q.pop();if(resolved.has(g.id))continue;
   resolved.add(g.id);order.push(g);
   for(const id of g.children){const next=groups.get(id);next.indegree--;if(next.indegree===0)q.push(next);}
  }
  if(order.length!==groups.size){
   warnings.push('Einige Platzierungsabhängigkeiten bilden einen Zyklus. Die betroffenen Gruppen wurden in ihrer ursprünglichen Höhe sortiert; bitte vor dem Bauen prüfen.');
   const pending=[...groups.values()].filter(g=>!resolved.has(g.id)).sort(compare);
   order.push(...pending);
  }
  const steps=[];let step=null;
  function flush(){if(step?.blocks?.length){step.index=steps.length+1;steps.push(step);}step=null;}
  for(const group of order){
   const category=mode==='layer'?'Ebene Y '+group.minY:group.category;
   const key=mode==='layer'?String(group.minY):mode==='smart'?category:'';
   const previousKey=step?step.sortKey:null;
   if(step&&(step.blocks.length+group.blocks.length>limit||key!==previousKey))flush();
   if(!step)step={index:steps.length+1,phase:group.minY,section:category,sortKey:key,blocks:[]};
   step.blocks.push(...group.blocks);
   if(group.blocks.length>limit)warnings.push('Zusammengehörige Blockgruppe mit '+group.blocks.length+' Blöcken überschreitet die gewählte Schrittgröße; sie wurde aus Sicherheitsgründen nicht aufgetrennt.');
  }
  flush();
  for(const s of steps)delete s.sortKey;
  if(steps.reduce((n,s)=>n+s.blocks.length,0)!==blocks.length)throw Error('Smart Build: Es wurden Blöcke verloren.');
  return {steps,warnings,mode};
 }
 return {modes,generate,phase,atomicKey,dependencies};
});
