/* CraftSteps GPU geometry v0.12 (Phase 1).
 * Converts REAL block coordinates and locally loaded Minecraft JSON elements
 * into chunk batches; no copyrighted textures are packaged with this module.
 */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.CraftStepsGPUGeometry=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const CHUNK=16,MAX_BLOCKS=250000;
 const tri=[0,1,2,0,2,3];
 const faces=[
  {id:'up',n:[0,1,0],quad:[[0,1,0],[1,1,0],[1,1,1],[0,1,1]],shade:1},
  {id:'down',n:[0,-1,0],quad:[[0,0,0],[0,0,1],[1,0,1],[1,0,0]],shade:.58},
  {id:'east',n:[1,0,0],quad:[[1,0,0],[1,0,1],[1,1,1],[1,1,0]],shade:.82},
  {id:'west',n:[-1,0,0],quad:[[0,0,1],[0,0,0],[0,1,0],[0,1,1]],shade:.78},
  {id:'south',n:[0,0,1],quad:[[1,0,1],[0,0,1],[0,1,1],[1,1,1]],shade:.75},
  {id:'north',n:[0,0,-1],quad:[[0,0,0],[1,0,0],[1,1,0],[0,1,0]],shade:.72}
 ];
 const directions=[[0,1,0],[0,-1,0],[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]];
 const key=b=>b.x+'|'+b.y+'|'+b.z;
 const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
 const isWhole=(from,to)=>from.every((v,i)=>v===0)&&to.every(v=>v===16);
 const clearGlass=id=>/glass|pane|leaves|water|lava|ice|slime|honey|barrier/i.test(id);
 function validPosition(b){
  return b&&Number.isSafeInteger(b.x)&&Number.isSafeInteger(b.y)&&Number.isSafeInteger(b.z)
   &&Math.abs(b.x)<1000000&&Math.abs(b.y)<1000000&&Math.abs(b.z)<1000000;
 }
 function isFullModel(group){
  if(!Array.isArray(group)||group.length!==1)return false;
  const m=group[0];if(!m||m.rotation?.x||m.rotation?.y||m.elements?.length!==1)return false;
  const e=m.elements[0];if(e.rotation||!isWhole(e.from||[],e.to||[]))return false;
  return faces.every(f=>{
   const t=e.faces?.[f.id];if(!t||t.rotation)return false;
   if(!Array.isArray(t.uv)||t.uv.length!==4)return false;
   return t.uv.every((v,i)=>Math.abs(v-[0,0,16,16][i])<.001);
  });
 }
 function rotate(v,axis,degrees,origin){
  if(!degrees)return v.slice();
  const a=degrees*Math.PI/180,s=Math.sin(a),c=Math.cos(a),q=v.slice();
  if(axis==='x'){const y=v[1]-origin[1],z=v[2]-origin[2];q[1]=origin[1]+y*c-z*s;q[2]=origin[2]+y*s+z*c;}
  if(axis==='y'){const x=v[0]-origin[0],z=v[2]-origin[2];q[0]=origin[0]+x*c+z*s;q[2]=origin[2]-x*s+z*c;}
  if(axis==='z'){const x=v[0]-origin[0],y=v[1]-origin[1];q[0]=origin[0]+x*c-y*s;q[1]=origin[1]+x*s+y*c;}
  return q;
 }
 function unitBoxes(b,fallback){
  const boxes=fallback?.modelFor?.(b);
  if(!Array.isArray(boxes)||!boxes.length)return [{x0:0,y0:0,z0:0,x1:1,y1:1,z1:1}];
  return boxes;
 }
 function boundsOf(blocks){
  if(!blocks?.length)return null;
  let min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(const b of blocks){if(!validPosition(b))throw Error('Ungültige Blockkoordinate im Bauplan.');
   min[0]=Math.min(min[0],b.x);min[1]=Math.min(min[1],b.y);min[2]=Math.min(min[2],b.z);
   max[0]=Math.max(max[0],b.x+1);max[1]=Math.max(max[1],b.y+1);max[2]=Math.max(max[2],b.z+1);
  }
  return {min,max,center:min.map((n,i)=>(n+max[i])/2),extent:min.map((n,i)=>max[i]-n)};
 }
 function outlineColor(value){
  const m=/^#?([a-f0-9]{6})$/i.exec(String(value||''));
  if(!m)return [1,.23,.27];
  return [0,2,4].map(i=>parseInt(m[1].slice(i,i+2),16)/255);
 }
 function pushOutlinedBlock(target,b,rgb){
  const x=b.x,y=b.y,z=b.z;
  const corners=[[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]];
  for(const [a,c] of [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]]){
   for(const i of [a,c])target.push(x+corners[i][0],y+corners[i][1],z+corners[i][2],...rgb);
  }
 }
 function atlasKey(images,image,lookup){
  if(!image)return 0;
  let tile=lookup.get(image);
  if(tile===undefined){tile=images.length;images.push(image);lookup.set(image,tile);}
  return tile;
 }
 function section(chunks,b){
  const id=[Math.floor(b.x/CHUNK),Math.floor(b.y/CHUNK),Math.floor(b.z/CHUNK)].join('|');
  let c=chunks.get(id);
  if(!c){
   c={id,instances:[],meshes:[],blocks:0,bounds:{min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]}};
   chunks.set(id,c);
  }
  c.blocks++;
  for(let i=0;i<3;i++){c.bounds.min[i]=Math.min(c.bounds.min[i],[b.x,b.y,b.z][i]-1);c.bounds.max[i]=Math.max(c.bounds.max[i],[b.x+1,b.y+1,b.z+1][i]+1);}
  return c;
 }
 function pushQuad(arr,vertex,uv,tile,shade,arrival){
  for(const i of tri){
   arr.push(vertex[i][0],vertex[i][1],vertex[i][2],uv[i][0],uv[i][1],tile,shade,arrival);
  }
 }
 function addModelMeshes(chunk,b,group,full,images,lookup,opaque,arrival){
  let count=0;
  for(const model of group){
   const mx=Number(model.rotation?.x)||0,my=Number(model.rotation?.y)||0;
   for(const e of model.elements||[]){
    if(!Array.isArray(e.from)||!Array.isArray(e.to))continue;
    const min=e.from.map(x=>x/16),max=e.to.map(x=>x/16);
    for(const f of faces){
     const tex=e.faces?.[f.id];if(!tex)continue;
     // Original model cullface is applied ONLY against known opaque unit cubes.
     let d=directions[faces.indexOf(f)].slice();
     if(mx)d=rotate(d,'x',mx,[0,0,0]);if(my)d=rotate(d,'y',my,[0,0,0]);
     d=d.map(Math.round);
     if(tex.cullface&&opaque.has([b.x+d[0],b.y+d[1],b.z+d[2]].join('|')))continue;
     const span=f.quad.map(p=>p.map((v,i)=>v?max[i]:min[i]));
     let vertices=span.slice(2).concat(span.slice(0,2));
     if(f.id==='up')vertices=span.slice();
     if(f.id==='down')vertices=span.slice(1).concat(span.slice(0,1));
     if(e.rotation){
      const o=(e.rotation.origin||[8,8,8]).map(x=>x/16);
      vertices=vertices.map(v=>rotate(v,e.rotation.axis,e.rotation.angle||0,o));
     }
     if(mx)vertices=vertices.map(v=>rotate(v,'x',mx,[.5,.5,.5]));
     if(my)vertices=vertices.map(v=>rotate(v,'y',my,[.5,.5,.5]));
     const world=vertices.map(v=>[v[0]+b.x,v[1]+b.y,v[2]+b.z]);
     const bounds=Array.isArray(tex.uv)&&tex.uv.length===4?tex.uv:[0,0,16,16];
     let uv=[[bounds[0],bounds[1]],[bounds[2],bounds[1]],[bounds[2],bounds[3]],[bounds[0],bounds[3]]];
     const turns=((Number(tex.rotation)||0)%360+360)%360/90;
     if(Number.isInteger(turns)&&turns)uv=uv.map((_,i)=>uv[(i+turns)%4]);
     if(model.uvlock&&my&&Number.isInteger(my/90))uv=uv.map((_,i)=>uv[(i+(4-my/90)%4)%4]);
     uv=uv.map(point=>point.map(x=>x/16));
     pushQuad(chunk.meshes,world,uv,atlasKey(images,tex.image,lookup),f.shade,arrival);
     count++;
    }
   }
  }
  return count;
 }
 function addFallbackBoxes(chunk,b,boxes,opaque,arrival){
  let count=0;
  for(const part of boxes){
   const min=[part.x0,part.y0,part.z0],max=[part.x1,part.y1,part.z1];
   for(let fi=0;fi<faces.length;fi++){
    const f=faces[fi],d=directions[fi];
    if(boxes.length===1&&isWhole(min,max)&&opaque.has([b.x+d[0],b.y+d[1],b.z+d[2]].join('|')))continue;
    let verts=f.quad.map(p=>p.map((v,i)=>(v?max[i]:min[i])+[b.x,b.y,b.z][i]));
    if(f.id!=='up'&&f.id!=='down')verts=verts.slice(2).concat(verts.slice(0,2));
    else if(f.id==='down')verts=verts.slice(1).concat(verts.slice(0,1));
    pushQuad(chunk.meshes,verts,[[0,0],[1,0],[1,1],[0,1]],0,f.shade,arrival);count++;
   }
  }return count;
 }
 function buildScene(blocks,highlight=[],options={}){
  if(!Array.isArray(blocks))throw Error('Bauplandaten fehlen.');
  if(blocks.length>MAX_BLOCKS)throw Error('Dieser Bauplan enthält '+blocks.length+' Blöcke. Der aktuelle GPU-Grenzwert beträgt '+MAX_BLOCKS+'; es wurden keine Blöcke ausgelassen.');
  const manager=options.manager||null,fallback=options.fallback||null;
  const current=new Map((highlight||[]).map((b,i)=>[key(b),i]));
  const images=[null],lookup=new Map(),classified=[],opaque=new Set();
  for(const b of blocks){
   if(!validPosition(b))throw Error('Beschädigte Bauplandatei: ungültige Blockkoordinate.');
   const model=manager?.get?.(b)||null;
   const box=model?.length&&isFullModel(model);
   const forms=!model?.length?unitBoxes(b,fallback):null;
   const full=!!box||!!(forms?.length===1&&forms[0].x0===0&&forms[0].y0===0&&forms[0].z0===0&&forms[0].x1===1&&forms[0].y1===1&&forms[0].z1===1);
   const type=String(b.blockId||b.type||'');
   const solid=full&&!clearGlass(type);
   classified.push({b,model,forms,full,solid});
   if(solid)opaque.add(key(b));
  }
  const chunks=new Map(),outlines=[],colors=options.outlineColors||new Map();
  let facesDrawn=0,hiddenFaces=0,missing=0;
  for(const entry of classified){
   const {b,model,forms,full,solid}=entry,ch=section(chunks,b);
   const index=current.get(key(b)),arrival=index===undefined?-1:index/Math.max(1,highlight.length);
   if(full){
    let mask=0;const tiles=new Array(6).fill(0);
    for(let i=0;i<6;i++){
     const d=directions[i],face=faces[i];
     const occluded=solid&&opaque.has([b.x+d[0],b.y+d[1],b.z+d[2]].join('|'));
     if(occluded){hiddenFaces++;continue;}
     mask|=(1<<i);facesDrawn++;
     if(model?.length)tiles[i]=atlasKey(images,model[0].elements[0].faces?.[face.id]?.image,lookup);
    }
    if(!model?.length)missing++;
    ch.instances.push(b.x,b.y,b.z,mask,tiles[0],tiles[1],tiles[2],tiles[3],tiles[4],tiles[5],arrival);
   }else if(model?.length){facesDrawn+=addModelMeshes(ch,b,model,full,images,lookup,opaque,arrival);}
   else{missing++;facesDrawn+=addFallbackBoxes(ch,b,forms||unitBoxes(b,fallback),opaque,arrival);}
  }
  for(const b of highlight||[]){
   if(!validPosition(b))throw Error('Ungültige Hervorhebungskoordinate.');
   const rgb=outlineColor(colors.get?.(b.type||b.blockId));
   pushOutlinedBlock(outlines,b,rgb);
  }
  const result=[...chunks.values()].map(ch=>({
   id:ch.id,blocks:ch.blocks,bounds:ch.bounds,
   instances:new Float32Array(ch.instances),meshes:new Float32Array(ch.meshes)
  }));
  return {chunks:result,images,outlines:new Float32Array(outlines),blocks:blocks.length,faces:facesDrawn,culledFaces:hiddenFaces,missing,chunkSize:CHUNK,
   bytes:result.reduce((s,c)=>s+c.instances.byteLength+c.meshes.byteLength,0)+outlines.length*4};
 }
 function cubeVertices(){
  const output=[];
  for(let fi=0;fi<faces.length;fi++){
   const f=faces[fi];
   let corners=f.quad;
   if(f.id!=='up'&&f.id!=='down')corners=f.quad.slice(2).concat(f.quad.slice(0,2));
   else if(f.id==='down')corners=f.quad.slice(1).concat(f.quad.slice(0,1));
   const uvs=[[0,0],[1,0],[1,1],[0,1]];
   for(const i of tri)output.push(...corners[i],...uvs[i],f.shade,fi);
  }
  return new Float32Array(output);
 }
 return {CHUNK,MAX_BLOCKS,faces,directions,key,validPosition,isFullModel,rotate,buildScene,boundsOf,cubeVertices};
});
