/* CraftSteps GPU browser regression.
 * Runs on GitHub Actions with an actual headless Chromium WebGL2 context.
 * Screenshots and console diagnostics are archived as CI artifacts.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { chromium } from 'playwright';
const URL='http://127.0.0.1:8765/cinematic.html';
await fs.mkdir('browser-artifacts',{recursive:true});
const browser=await chromium.launch({headless:true,args:[
 '--enable-webgl','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader',
 '--disable-gpu-sandbox','--disable-dev-shm-usage'
]});
const page=await browser.newPage({viewport:{width:430,height:930},deviceScaleFactor:1});
const errors=[];
page.on('pageerror',e=>errors.push(String(e.message)));
page.on('console',e=>{if(e.type()==='error')errors.push('console: '+e.text());});
try{
 await page.goto(URL,{waitUntil:'networkidle',timeout:45000});
 await page.screenshot({path:'browser-artifacts/01-gallery.png',fullPage:true});
 const cards=page.locator('[data-action="detail"]');
 assert.ok(await cards.count()>0,'gallery has builds');
 await cards.first().click();
 assert.ok(await page.locator('.cs-detail').count()>0,'build detail page opens');
 await page.locator('[data-action="guide"]').click();
 assert.ok(await page.locator('#cs-stage').count()>0,'guide has a build scene');
 const toggle=page.locator('[data-action="switch-mode"]');
 // v0.12 opens directly in 3D when WebGL2 exists. Only switch if the
 // current build guide actually starts in the image/2D fallback mode.
 if(await page.locator('#cs-stage').getAttribute('data-gpu')!=='true')await toggle.first().click();
 await page.waitForTimeout(500);
 const state=await page.evaluate(()=>{
  const canvas=document.querySelector('#cs-stage');
  return {
   exists:!!canvas,
   WebGL2:!!canvas?.getContext('webgl2'),
   rendering:window.CraftStepsGPU?.diagnostics(canvas)||null,
   error:document.querySelector('.cs-gpu-error')?.textContent||null,
   guide:document.querySelector('.cs-step-pill')?.textContent||null,
   shader:window.CraftStepsGPU?.supported?.()
  };
 });
 await fs.writeFile('browser-artifacts/webgl-metrics.json',JSON.stringify(state,null,2));
 assert.equal(state.exists,true);
 assert.equal(state.WebGL2,true,'WebGL2 must be available on CI Chromium');
 assert.ok(state.rendering?.gpu===true,'real WebGL2 scene must render: '+state.error);
 assert.ok(state.rendering.blocks>0,'nonempty original block positions are drawn');
 assert.ok(state.rendering.drawCalls>0,'GPU draw calls executed');
 assert.equal(await page.locator('.cs-viewcube button').count(),7,'accessible ViewCube with 7 camera presets');
 await page.locator('.cs-viewcube [data-action="view-preset"][data-id="bottom"]').click();
 await page.waitForTimeout(470);
 const below=await page.evaluate(()=>window.CraftStepsGPU?.diagnostics(document.querySelector('#cs-stage')));
 assert.ok(below.cameraPitch < -1.2,'ViewCube must show the underside, not just toggle a label');
 await page.locator('#cs-gpu-daylight').selectOption('night');
 await page.waitForTimeout(100);
 const night=await page.evaluate(()=>window.CraftStepsGPU?.diagnostics(document.querySelector('#cs-stage')));
 assert.equal(night.daylight,'night','night lighting must reach the GPU shader');

 await page.screenshot({path:'browser-artifacts/02-webgl-guide.png',fullPage:true});
 await page.locator('[data-action="next"]').click();
 await page.waitForTimeout(120);
 const next=await page.evaluate(()=>({
  guide:document.querySelector('.cs-step-pill')?.textContent||'',
  stats:window.CraftStepsGPU?.diagnostics(document.querySelector('#cs-stage'))||null,
  error:document.querySelector('.cs-gpu-error')?.textContent||null
 }));
 assert.match(next.guide,/Schritt 2/);
 assert.equal(next.stats?.gpu,true,'GPU rendering survives step changes: '+next.error);
 await page.screenshot({path:'browser-artifacts/03-next-step.png',fullPage:true});
 assert.equal(errors.length,0,'Browser errors:\n'+errors.join('\n'));
 console.log('CraftSteps GPU browser smoke passed',JSON.stringify({initial:state.rendering,next:next.stats}));
}finally{await browser.close();}
