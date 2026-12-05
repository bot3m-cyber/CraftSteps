/* Actual WebGL2 frame benchmarks on the GitHub Actions Chromium runner.
 * SwiftShader (software WebGL) numbers are NOT FPS claims for Android or physical GPUs.
 */
import fs from 'node:fs/promises';
import { chromium } from 'playwright';
const browser=await chromium.launch({headless:true,args:[
 '--enable-webgl','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader',
 '--disable-gpu-sandbox','--disable-dev-shm-usage'
]});
const page=await browser.newPage({viewport:{width:980,height:600},deviceScaleFactor:1});
page.setDefaultTimeout(180000);
const report={method:'WebGL2 first-render main-thread time plus gl.finish; subsequent measurements are CPU submission timings ONLY, not actual GPU frame times or device FPS',
 environment:'GitHub Actions Ubuntu Chromium headless SwiftShader software WebGL2 (not phone GPU)',
 runAt:new Date().toISOString(),results:[]};
try{
 await page.goto('http://127.0.0.1:8765/cinematic.html',{waitUntil:'domcontentloaded'});
 for(const n of [500,5000,25000,100000,200000]){
  const result=await page.evaluate(async size=>{
   const gpu=window.CraftStepsGPU,blocks=[];
   if(!gpu?.supported?.())return {blocks:size,error:'WebGL2 unsupported'};
   const startCreate=performance.now(),width=100,depth=100;
   for(let i=0;i<size;i++){
    const layer=Math.floor(i/(width*depth)),floor=i%(width*depth);
    blocks.push({x:floor%width,y:layer,z:Math.floor(floor/width),type:'stone',blockId:'minecraft:stone',properties:{}});
   }
   const createMs=performance.now()-startCreate;
   const canvas=document.createElement('canvas');canvas.dataset.benchmark=String(size);
   canvas.style.cssText='display:block;width:700px;height:420px;touch-action:none';
   document.body.appendChild(canvas);
   const build={id:'gpu-benchmark-'+size,name:'Generated GPU Test',blocks,width,depth,height:Math.ceil(size/(width*depth))};
   let initialMs=null,frameMs=[],metrics=null,error=null;
   try{
    const gl=canvas.getContext('webgl2');
    const start=performance.now();
    metrics=gpu.draw(canvas,build,{profile:'Performance',yaw:.75,pitch:.6,zoom:1,
     sceneKey:'bench-'+size});
    gl.finish();
    initialMs=performance.now()-start;
    for(let i=0;i<5;i++){
     const now=performance.now();
     metrics=gpu.draw(canvas,build,{profile:'Performance',yaw:.75+i*.075,pitch:.6,
      zoom:1,sceneKey:'bench-'+size});
     gl.finish();
     frameMs.push(performance.now()-now);
    }
    const sorted=frameMs.slice().sort((a,b)=>a-b);
    const medianMs=sorted[Math.floor(sorted.length/2)];
    return {blocks:size,generatedMs:+createMs.toFixed(2),firstRenderMs:+initialMs.toFixed(2),
     sampleFrameMs:frameMs.map(x=>+x.toFixed(2)),medianFrameMs:+medianMs.toFixed(2),
     cpuSampleOnly:true,drawCalls:metrics.drawCalls,
     shownBlocks:metrics.blocks,culledFaces:metrics.culledFaces,chunks:metrics.chunks,
     gpuBuffersBytes:metrics.gpuBuffersBytes,atlasBytes:metrics.atlasBytes,
     textureCount:metrics.loadedTextures};
   }catch(e){error=e.message;return {blocks:size,generatedMs:+createMs.toFixed(2),error};}
   finally{if(size!==500&&size!==25000){gpu.dispose(canvas);canvas.remove();}}
  },n);
  report.results.push(result);
  console.log('CraftSteps GPU size:',JSON.stringify(result));
  if(n===500||n===25000){
   await page.locator('canvas[data-benchmark]').screenshot({path:'browser-artifacts/gpu-'+n+'-actual-scene.png'});
   await page.evaluate(()=>{const canvas=document.querySelector('canvas[data-benchmark]');window.CraftStepsGPU.dispose(canvas);canvas.remove();});
  }
 }
 const invalid=report.results.filter(x=>x.error);
 if(invalid.length)console.warn('Documented GPU test limitations:',JSON.stringify(invalid));
 const small=report.results.slice(0,2);
 if(small.some(x=>x.error||x.shownBlocks!==x.blocks))throw Error('GPU benchmark baseline lost blocks or failed.');
}finally{
 await fs.mkdir('browser-artifacts',{recursive:true});
 await fs.writeFile('browser-artifacts/webgl-performance-runs.json',JSON.stringify(report,null,2));
 await browser.close();
}
