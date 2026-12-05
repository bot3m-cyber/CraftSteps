/* CraftSteps GPU Renderer – Phase 1 of v0.12.0
 * Genuine WebGL2 perspective/orthographic 3D, depth testing, instanced cube
 * rendering, chunk culling, batched JSON model elements and local texture atlas.
 * This module contains NO original Minecraft assets or third-party graphics.
 */
(function(root,factory){
 const api=factory(root?.CraftStepsGPUGeometry);
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.CraftStepsGPU=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(geom){
 'use strict';
 const instances=new Map();
 const vertexCube = '#version 300 es\nprecision highp float;\n' +
 'layout(location=0) in vec3 a_pos;layout(location=1) in vec2 a_uv;layout(location=2) in float a_shade;layout(location=3) in float a_face;\n' +
 'layout(location=4) in vec3 i_origin;layout(location=5) in float i_mask;layout(location=6) in vec4 i_tiles0;layout(location=7) in vec2 i_tiles1;layout(location=8) in float i_arrival;\n' +
 'uniform mat4 u_projection;uniform mat4 u_view;uniform float u_reveal;\n' +
 'out vec2 v_uv;flat out float v_tile;out float v_shade;out float v_alpha;\n' +
 'void main(){float visible=mod(floor(i_mask/exp2(a_face)),2.0);if(visible<0.5){gl_Position=vec4(3.0,3.0,3.0,1.0);v_uv=vec2(0);v_tile=0.0;v_shade=0.0;v_alpha=0.0;return;}\n' +
 'float reveal=i_arrival<0.0?1.0:clamp((u_reveal-i_arrival*0.25)/0.75,0.0,1.0);\n' +
 'vec3 location=(a_pos-0.5)*(0.8+0.2*reveal)+0.5+i_origin+vec3(0.0,(1.0-reveal)*0.45,0.0);\n' +
 'gl_Position=u_projection*u_view*vec4(location,1.0);\n' +
 'v_uv=a_uv;v_shade=a_shade;v_alpha=reveal;int face=int(a_face+0.5);\n' +
 'v_tile=face==0?i_tiles0.x:face==1?i_tiles0.y:face==2?i_tiles0.z:face==3?i_tiles0.w:face==4?i_tiles1.x:i_tiles1.y;}\n';
 const vertexMesh = '#version 300 es\nprecision highp float;\n' +
 'layout(location=0) in vec3 a_pos;layout(location=1) in vec2 a_uv;layout(location=2) in float a_tile;\n' +
 'layout(location=3) in float a_shade;layout(location=4) in float a_arrival;\n' +
 'uniform mat4 u_projection;uniform mat4 u_view;uniform float u_reveal;\n' +
 'out vec2 v_uv;flat out float v_tile;out float v_shade;out float v_alpha;\n' +
 'void main(){float reveal=a_arrival<0.0?1.0:clamp((u_reveal-a_arrival*0.25)/0.75,0.0,1.0);\n' +
 'gl_Position=u_projection*u_view*vec4(a_pos+vec3(0.0,(1.0-reveal)*0.45,0.0),1.0);\n' +
 'v_uv=a_uv;v_tile=a_tile;v_shade=a_shade;v_alpha=reveal;}\n';
 const pixelTexture = '#version 300 es\nprecision highp float;\n' +
 'in vec2 v_uv;flat in float v_tile;in float v_shade;in float v_alpha;\n' +
 'uniform sampler2D u_atlas;uniform vec2 u_grid;uniform vec3 u_sunColor;uniform float u_ambient;\n' +
 'out vec4 outColor;\n' +
 'void main(){if(v_alpha<0.025)discard;\n' +
 'float tx=mod(v_tile,u_grid.x),ty=floor(v_tile/u_grid.x);\n' +
 'vec2 v=clamp(v_uv,vec2(0.0003),vec2(0.9997));\n' +
 'vec2 sampleUV=vec2((tx+v.x)/u_grid.x,(u_grid.y-ty-v.y)/u_grid.y);\n' +
 'vec4 t=texture(u_atlas,sampleUV);if(t.a<0.07)discard;\n' +
 'vec3 lit=clamp(t.rgb*(u_ambient+(1.0-u_ambient)*v_shade)*u_sunColor,0.0,1.0);\n' +
 'outColor=vec4(lit,t.a*v_alpha);}\n';
 const lineVS='#version 300 es\nprecision highp float;\nlayout(location=0) in vec3 a_pos;layout(location=1) in vec3 a_color;\n' +
 'uniform mat4 u_projection;uniform mat4 u_view;out vec3 v_color;\nvoid main(){gl_Position=u_projection*u_view*vec4(a_pos,1.0);v_color=a_color;}\n';
 const lineFS='#version 300 es\nprecision highp float;\nin vec3 v_color;out vec4 fragColor;\nvoid main(){fragColor=vec4(v_color,1.0);}\n';
 function normalize(a){const l=Math.hypot(...a)||1;return a.map(v=>v/l);}
 function cross(a,b){return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];}
 function dot(a,b){return a.reduce((s,n,i)=>s+n*b[i],0);}
 function lookAt(eye,target){
  const z=normalize(eye.map((v,i)=>v-target[i]));
  let x=normalize(cross([0,1,0],z));
  if(Math.abs(dot(x,x))<.01)x=[1,0,0];
  const y=cross(z,x);
  return new Float32Array([
   x[0],y[0],z[0],0,
   x[1],y[1],z[1],0,
   x[2],y[2],z[2],0,
   -dot(x,eye),-dot(y,eye),-dot(z,eye),1
  ]);
 }
 function perspective(fov,aspect,near,far){
  const f=1/Math.tan(fov/2),range=1/(near-far);
  return new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(far+near)*range,-1,0,0,2*far*near*range,0]);
 }
 function orthographic(left,right,bottom,top,near,far){
  return new Float32Array([2/(right-left),0,0,0,0,2/(top-bottom),0,0,0,0,-2/(far-near),0,
   -(right+left)/(right-left),-(top+bottom)/(top-bottom),-(far+near)/(far-near),1]);
 }
 function multiply(a,b){
  const r=new Float32Array(16);
  for(let col=0;col<4;col++)for(let row=0;row<4;row++){
   let v=0;for(let i=0;i<4;i++)v+=a[i*4+row]*b[col*4+i];r[col*4+row]=v;
  }return r;
 }
 function frustumPlanes(matrix){
  const result=[];
  for(const [axis,sign] of [[0,1],[0,-1],[1,1],[1,-1],[2,1],[2,-1]]){
   const p=[matrix[3]+sign*matrix[axis],matrix[7]+sign*matrix[4+axis],
     matrix[11]+sign*matrix[8+axis],matrix[15]+sign*matrix[12+axis]];
   const l=Math.hypot(p[0],p[1],p[2])||1;result.push(p.map(x=>x/l));
  }return result;
 }
 function visibleBounds(bounds,planes){
  const min=bounds.min,max=bounds.max,center=min.map((v,i)=>(v+max[i])/2);
  const radius=Math.hypot(...min.map((v,i)=>(max[i]-v)/2));
  for(const [x,y,z,d] of planes)if(x*center[0]+y*center[1]+z*center[2]+d < -radius)return false;
  return true;
 }
 function boundsFromCamera(value){
  if(!value)return null;
  if(Array.isArray(value.min)&&Array.isArray(value.max))return value;
  const keys=['X','Y','Z'];
  const min=keys.map(k=>Number(value['min'+k])),max=keys.map(k=>Number(value['max'+k]));
  if([...min,...max].some(v=>!Number.isFinite(v)))return null;
  return {min,max,center:min.map((v,i)=>(v+max[i])/2),extent:min.map((v,i)=>max[i]-v)};
 }
 function cameraMatrices(sceneBounds,opts={},width=640,height=420){
  const targetBounds=boundsFromCamera(opts.cameraBounds)||boundsFromCamera(opts.focusBounds)||sceneBounds||{min:[0,0,0],max:[1,1,1]};
  const min=targetBounds.min,max=targetBounds.max,center=min.map((n,i)=>(n+max[i])/2);
  const extent=min.map((n,i)=>Math.max(1,max[i]-n)),span=Math.max(...extent);
  const yaw=Number.isFinite(opts.yaw)?opts.yaw:Math.PI/4,pitch=Math.max(-1.48,Math.min(1.48,opts.pitch??.6));
  const zoom=Math.max(.35,Math.min(4,opts.zoom||1));
  const aspect=Math.max(.1,width/Math.max(1,height));
  const dist=Math.max(2,span*1.75/zoom+2),cp=Math.cos(pitch);
  const eye=[center[0]+Math.sin(yaw)*cp*dist,center[1]+Math.sin(pitch)*dist,center[2]+Math.cos(yaw)*cp*dist];
  const view=lookAt(eye,center),far=Math.max(100,dist+span*6+30);
  const vertical=Math.max(2,span*1.55/zoom);
  const projection=opts.projection==='orthographic'
   ?orthographic(-vertical*aspect/2,vertical*aspect/2,-vertical/2,vertical/2,.1,far)
   :perspective(Math.PI*50/180,aspect,.1,far);
  return {view,projection,position:eye,target:center,frustum:frustumPlanes(multiply(projection,view))};
 }
 function compile(gl,type,source){
  const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);
  if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){
   const error=gl.getShaderInfoLog(shader);gl.deleteShader(shader);throw Error('WebGL2-Shaderfehler: '+error);
  }return shader;
 }
 function program(gl,vs,fs){
  const v=compile(gl,gl.VERTEX_SHADER,vs),f=compile(gl,gl.FRAGMENT_SHADER,fs);
  const p=gl.createProgram();gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);
  gl.deleteShader(v);gl.deleteShader(f);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS)){const e=gl.getProgramInfoLog(p);gl.deleteProgram(p);throw Error('WebGL2-Programmfehler: '+e);}
  return {handle:p,projection:gl.getUniformLocation(p,'u_projection'),view:gl.getUniformLocation(p,'u_view'),reveal:gl.getUniformLocation(p,'u_reveal'),
   atlas:gl.getUniformLocation(p,'u_atlas'),grid:gl.getUniformLocation(p,'u_grid'),sun:gl.getUniformLocation(p,'u_sunColor'),ambient:gl.getUniformLocation(p,'u_ambient')};
 }
 function atlasImage(imageList,maxSize){
  if(typeof document==='undefined')throw Error('Texture-Atlas braucht einen Browser.');
  const images=imageList||[null];
  let tile=16;
  for(const image of images){if(!image)continue;
   if(!Number.isFinite(image.width)||!Number.isFinite(image.height))continue;
   tile=Math.max(tile,image.width,image.height);
  }
  tile=Math.pow(2,Math.ceil(Math.log2(tile)));
  if(tile>256)throw Error('Dieses Ressourcenpaket nutzt Texturen über 256 px. Die aktuelle GPU-Atlasversion unterstützt diese Auflösung noch nicht.');
  const capacity=Math.floor(maxSize/tile);if(capacity<1)throw Error('Texturauflösung ist größer als das GPU-Texturlimit.');
  const cols=Math.max(1,Math.min(capacity,Math.ceil(Math.sqrt(images.length))));
  const rows=Math.ceil(images.length/cols);
  if(rows>capacity)throw Error('Die gewählte Minecraft-Datei enthält zu viele unterschiedliche Texturen für den GPU-Atlas dieses Geräts ('+images.length+').');
  const canvas=document.createElement('canvas');canvas.width=cols*tile;canvas.height=rows*tile;
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Texture-Atlas konnte nicht erstellt werden.');
  ctx.imageSmoothingEnabled=false;ctx.fillStyle='#b9c3be';ctx.fillRect(0,0,tile,tile);
  for(let i=1;i<images.length;i++)if(images[i]){
   ctx.drawImage(images[i],(i%cols)*tile,Math.floor(i/cols)*tile,tile,tile);
  }
  return {canvas,cols,rows,bytes:canvas.width*canvas.height*4};
 }
 class Viewer{
  constructor(canvas){
   this.canvas=canvas;this.gl=canvas.getContext('webgl2',{alpha:true,antialias:true,depth:true,premultipliedAlpha:false,powerPreference:'high-performance'});
   if(!this.gl)throw Error('WebGL2 ist auf diesem Gerät nicht verfügbar.');
   this.active=true;this.key=null;this.chunks=[];this.scene=null;this.atlas=null;this.texture=null;this.loading=null;this.renderedAt=0;this.metrics=null;
   const gl=this.gl;
   this.cubeProg=program(gl,vertexCube,pixelTexture);
   this.meshProg=program(gl,vertexMesh,pixelTexture);
   this.lineProg=program(gl,lineVS,lineFS);
   this.cubeVertex=gl.createBuffer();
   gl.bindBuffer(gl.ARRAY_BUFFER,this.cubeVertex);
   gl.bufferData(gl.ARRAY_BUFFER,geom.cubeVertices(),gl.STATIC_DRAW);
   this.lineBuffer=gl.createBuffer();this.lineVAO=gl.createVertexArray();
   gl.bindVertexArray(this.lineVAO);gl.bindBuffer(gl.ARRAY_BUFFER,this.lineBuffer);
   gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,24,0);
   gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,3,gl.FLOAT,false,24,12);
   gl.bindVertexArray(null);
   canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();this.active=false;this.key=null;},{passive:false});
  }
  clearScene(){
   const gl=this.gl;
   for(const chunk of this.chunks){
    for(const k of ['instanceVAO','instanceBuffer','meshVAO','meshBuffer']){
     if(chunk[k]){if(k.endsWith('VAO'))gl.deleteVertexArray(chunk[k]);else gl.deleteBuffer(chunk[k]);}
    }
   }
   this.chunks=[];if(this.timer){clearInterval(this.timer);this.timer=null;}this.animations=[];if(this.texture){gl.deleteTexture(this.texture);this.texture=null;}
   this.scene=null;this.key=null;
  }
  makeChunk(chunk){
   const gl=this.gl,entry={...chunk,instanceCount:chunk.instances.length/11,meshCount:chunk.meshes.length/8};
   if(entry.instanceCount){
    entry.instanceBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,entry.instanceBuffer);
    gl.bufferData(gl.ARRAY_BUFFER,chunk.instances,gl.STATIC_DRAW);
    entry.instanceVAO=gl.createVertexArray();gl.bindVertexArray(entry.instanceVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.cubeVertex);
    for(const [index,length,offset] of [[0,3,0],[1,2,12],[2,1,20],[3,1,24]]){
     gl.enableVertexAttribArray(index);gl.vertexAttribPointer(index,length,gl.FLOAT,false,28,offset);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER,entry.instanceBuffer);
    for(const [index,length,offset] of [[4,3,0],[5,1,12],[6,4,16],[7,2,32],[8,1,40]]){
     gl.enableVertexAttribArray(index);gl.vertexAttribPointer(index,length,gl.FLOAT,false,44,offset);gl.vertexAttribDivisor(index,1);
    }
    gl.bindVertexArray(null);
   }
   if(entry.meshCount){
    entry.meshBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,entry.meshBuffer);
    gl.bufferData(gl.ARRAY_BUFFER,chunk.meshes,gl.STATIC_DRAW);
    entry.meshVAO=gl.createVertexArray();gl.bindVertexArray(entry.meshVAO);
    for(const [index,length,offset] of [[0,3,0],[1,2,12],[2,1,20],[3,1,24],[4,1,28]]){
     gl.enableVertexAttribArray(index);gl.vertexAttribPointer(index,length,gl.FLOAT,false,32,offset);
    }
    gl.bindVertexArray(null);
   }
   return entry;
  }
  setScene(key,blocks,highlight,opts={}){
   if(this.key===key)return;
   this.clearScene();
   const manager=opts.manager||null;
   const contextual=manager?.contextualize?.(blocks)||blocks;
   const data=geom.buildScene(contextual,highlight,{manager,fallback:opts.fallback,outlineColors:opts.outlineColors});
   const gl=this.gl,atlas=atlasImage(data.images,gl.getParameter(gl.MAX_TEXTURE_SIZE));
   this.texture=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.texture);
   gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,atlas.canvas);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
   this.scene=data;this.atlas=atlas;this.bounds=geom.boundsOf(blocks);
   this.animations=data.images.map((image,tile)=>({image,tile,config:image?.craftstepsAnimation,lastFrame:-1,frameCanvas:null})).filter(a=>a.config?.frames>1&&a.config?.indices?.length>1);
   if(this.animations.length){
    this.timer=setInterval(()=>{
     if(!this.active||!this.canvas.isConnected){clearInterval(this.timer);this.timer=null;return;}
     if(typeof document!=='undefined'&&document.hidden)return;
     if(this.lastBuild&&this.lastOptions)this.draw(this.lastBuild,this.lastOptions);
    },50);
   }
   this.chunks=data.chunks.map(c=>this.makeChunk(c));
   gl.bindBuffer(gl.ARRAY_BUFFER,this.lineBuffer);gl.bufferData(gl.ARRAY_BUFFER,data.outlines,gl.STATIC_DRAW);
   this.key=key;
   // Load only user-supplied assets; no network request for copyrighted data.
   if(manager?.info?.().ready&&!this.loading){
    const unprepared=contextual.some(b=>manager.get(b)===null);
    if(unprepared){
     const sceneKey=key;
     this.loading=Promise.resolve().then(()=>manager.ensure(contextual)).catch(error=>{
      console.warn('CraftSteps: Minecraft-Modelle konnten nicht geladen werden:',error);
     }).finally(()=>{
      this.loading=null;
      // BuildScene initially sees missing models. An explicit sceneKey must not
      // retain the gray fallback geometry after async PNG/JSON parsing finishes.
      if(this.active&&this.key===sceneKey&&this.canvas.isConnected&&this.lastBuild&&this.lastOptions){
       requestAnimationFrame(()=>{if(!this.active||!this.canvas.isConnected)return;
        try{this.draw(this.lastBuild,this.lastOptions);}catch(error){console.warn('CraftSteps texture refresh:',error);}
       });
      }
     });
    }
   }
  }
  refreshAnimations(now){
   if(!this.animations?.length)return;
   const gl=this.gl,atlas=this.atlas,ctx=atlas.canvas.getContext('2d'),tile=atlas.canvas.width/atlas.cols;
   for(const a of this.animations){
    const sequence=a.config.indices,frame=sequence[Math.floor(now/a.config.frameMs)%sequence.length];
    if(frame===a.lastFrame)continue;
    a.lastFrame=frame;
    if(!a.frameCanvas){
     a.frameCanvas=document.createElement('canvas');a.frameCanvas.width=tile;a.frameCanvas.height=tile;
    }
    const sub=a.frameCanvas.getContext('2d'),src=a.config.sheet,side=src.width;
    sub.imageSmoothingEnabled=false;sub.clearRect(0,0,tile,tile);
    sub.drawImage(src,0,frame*side,side,side,0,0,tile,tile);
    const x=(a.tile%atlas.cols)*tile,row=Math.floor(a.tile/atlas.cols),y=row*tile;
    ctx.clearRect(x,y,tile,tile);ctx.drawImage(a.frameCanvas,x,y);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
    gl.texSubImage2D(gl.TEXTURE_2D,0,x,(atlas.rows-1-row)*tile,gl.RGBA,gl.UNSIGNED_BYTE,a.frameCanvas);
   }
  }
  uniform(program,view,projection,reveal){
   const gl=this.gl;gl.useProgram(program.handle);
   gl.uniformMatrix4fv(program.projection,false,projection);gl.uniformMatrix4fv(program.view,false,view);
   if(program.reveal!==null)gl.uniform1f(program.reveal,reveal);
   if(program.atlas!==null){gl.uniform1i(program.atlas,0);gl.uniform2f(program.grid,this.atlas.cols,this.atlas.rows);}
   if(program.sun!==null)gl.uniform3fv(program.sun,this.sunColor||[1,1,1]);
   if(program.ambient!==null)gl.uniform1f(program.ambient,this.ambient??.42);
  }
  draw(build,opts={}){
   if(!this.active)throw Error('Der WebGL2-Kontext ging verloren. Bitte die Ansicht erneut öffnen.');
   const gl=this.gl,canvas=this.canvas,blockList=opts.blocks||build.blocks;
   this.lastBuild=build;this.lastOptions=opts;
   const preview=canvas.getBoundingClientRect();
   const width=Math.max(1,preview.width),height=Math.max(1,preview.height);
   const ratio=Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)/Math.max(width,height),
    opts.profile==='Performance'?1:opts.profile==='Ultra'?2.25:1.55,
    (typeof window==='undefined'?1:window.devicePixelRatio)||1);
   const w=Math.max(1,Math.floor(width*Math.max(.5,ratio))),h=Math.max(1,Math.floor(height*Math.max(.5,ratio)));
   if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
   gl.viewport(0,0,w,h);
   const assetInfo=opts.manager?.info?.()||{};
   // Even an explicitly supplied sceneKey must be invalidated when local files
   // load, models resolve, images decode or resource packs are switched.
   const sceneBase=opts.sceneKey||build.id+'|'+blockList.length+'|'+(opts.highlight?.length||0);
   const key=sceneBase+'|assets:'+assetInfo.revision+'|models:'+assetInfo.models+'|images:'+assetInfo.images+'|source:'+assetInfo.source;
   this.setScene(key,blockList,opts.highlight||[],opts);
   const projectionData=cameraMatrices(this.bounds,opts,w,h);
   gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.depthMask(true);
   gl.disable(gl.CULL_FACE);
   gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
   const daylight={
    dawn:[1.06,.86,.68],noon:[1.0,1.0,.95],dusk:[1.08,.72,.56],night:[.55,.65,.91]
   }[opts.daylight]||[1,1,1];
   const ambient={Performance:.72,Balanced:.44,Vanilla:.40,Cinematic:.32,Ultra:.27,Custom:.42}[opts.profile]??.44;
   this.ambient=ambient;
   this.sunColor=daylight;
   gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.texture);
   this.refreshAnimations(typeof performance!=='undefined'?performance.now():Date.now());
   const reveal=Math.max(0,Math.min(1,Number.isFinite(opts.stepReveal)?opts.stepReveal:1));
   const planes=projectionData.frustum;let calls=0,visible=0,visibleBlocks=0;
   this.uniform(this.cubeProg,projectionData.view,projectionData.projection,reveal);
   for(const chunk of this.chunks){
    if(!chunk.instanceCount||!visibleBounds(chunk.bounds,planes))continue;
    gl.bindVertexArray(chunk.instanceVAO);gl.drawArraysInstanced(gl.TRIANGLES,0,36,chunk.instanceCount);
    calls++;visible++;visibleBlocks+=chunk.blocks;
   }
   this.uniform(this.meshProg,projectionData.view,projectionData.projection,reveal);
   for(const chunk of this.chunks){
    if(!chunk.meshCount||!visibleBounds(chunk.bounds,planes))continue;
    gl.bindVertexArray(chunk.meshVAO);gl.drawArrays(gl.TRIANGLES,0,chunk.meshCount);
    calls++;visible++;visibleBlocks+=chunk.blocks;
   }
   if(this.scene.outlines.length){
    gl.disable(gl.DEPTH_TEST);this.uniform(this.lineProg,projectionData.view,projectionData.projection,reveal);
    gl.bindVertexArray(this.lineVAO);gl.drawArrays(gl.LINES,0,this.scene.outlines.length/6);calls++;
   }
   gl.bindVertexArray(null);
   const time=typeof performance==='undefined'?Date.now():performance.now();
   const fps=this.renderedAt&&time>this.renderedAt?1000/(time-this.renderedAt):null;
   this.renderedAt=time;
   const stats={gpu:true,blocks:this.scene.blocks,faces:this.scene.faces,culledFaces:this.scene.culledFaces,
    loadedTextures:this.scene.images.length-1,animatedTextures:this.animations.length,missingModels:this.scene.missing,drawCalls:calls,
    gpuBuffersBytes:this.scene.bytes,atlasBytes:this.atlas.bytes,chunks:this.scene.chunks.length,
    visibleChunks:visible,fps:fps&&Number.isFinite(fps)?Math.round(fps):null,
    profile:opts.profile||'Balanced',daylight:opts.daylight||'noon',projection:opts.projection||'perspective',cameraYaw:opts.yaw??Math.PI/4,cameraPitch:opts.pitch??.6};
   this.metrics=stats;return stats;
  }
  dispose(){
   if(!this.gl)return;
   const gl=this.gl;this.clearScene();
   gl.deleteBuffer(this.cubeVertex);gl.deleteBuffer(this.lineBuffer);gl.deleteVertexArray(this.lineVAO);
   for(const item of [this.cubeProg,this.meshProg,this.lineProg])gl.deleteProgram(item.handle);
   // Detached canvas contexts otherwise remain allocated on mobile WebViews.
   try{gl.getExtension('WEBGL_lose_context')?.loseContext();}catch{}
   this.active=false;
  }
 }
 function supported(){
  if(!geom||typeof document==='undefined')return false;
  try{return !!document.createElement('canvas').getContext('webgl2');}catch{return false;}
 }
 function prune(){
  for(const [canvas,renderer] of instances)if(!canvas.isConnected){renderer.dispose();instances.delete(canvas);}
 }
 function draw(canvas,build,opts={}){
  if(!geom)throw Error('Das 3D-Geometriemodul wurde nicht geladen.');
  prune();
  let renderer=instances.get(canvas);
  if(!renderer){renderer=new Viewer(canvas);instances.set(canvas,renderer);}
  return renderer.draw(build,opts);
 }
 function dispose(canvas){
  const view=instances.get(canvas);if(view){view.dispose();instances.delete(canvas);}
 }
 function diagnostics(canvas){return instances.get(canvas)?.metrics||null;}
 return {supported,draw,prune,dispose,diagnostics,cameraMatrices,lookAt,perspective,orthographic,multiply,visibleBounds,frustumPlanes,atlasImage};
});
