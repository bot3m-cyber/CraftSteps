/* CraftSteps Studio v0.2: browser-local file validation, preview, and private drafts. */
(function(){
'use strict';
const importer=window.CraftStepsSchem,core=window.CraftStepsCore,store=window.CraftStepsDrafts,visuals=window.CraftStepsVisuals,gpu=window.CraftStepsGPU,projects=window.CraftStepsProjects;
const status=document.querySelector('#studio-status'),preview=document.querySelector('#preview');
const gpuReady=!!gpu?.supported?.();
let parsed=null,loading=false,viewYaw=Math.PI/4,viewPitch=.58;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function report(message,cls=''){status.className='studio-status '+cls;status.textContent=message;}
function nameFromFile(filename){return filename.replace(/\.(schem|litematic|schematic)$/i,'').replace(/[_-]/g,' ').slice(0,70)||'Mein Minecraft-Bauwerk';}
function getForm(){const name=document.querySelector('#draft-name'),cat=document.querySelector('#draft-category'),diff=document.querySelector('#draft-difficulty'),size=document.querySelector('#draft-size'),mode=document.querySelector('#draft-mode');return {name:name?.value,category:cat?.value,difficulty:diff?.value,maxPerStep:Number(size?.value),mode:mode?.value||'smart'};}
function svgCellCanvas(){const canvas=document.querySelector('#plan-preview');if(!canvas||!parsed)return;
 const ratio=Math.min(window.devicePixelRatio||1,2),rect=canvas.getBoundingClientRect(),width=Math.max(250,rect.width),height=Math.max(170,rect.height),ctx=canvas.getContext('2d');
 canvas.width=width*ratio;canvas.height=height*ratio;ctx.scale(ratio,ratio);
 ctx.fillStyle='#e9f1e3';ctx.fillRect(0,0,width,height);
 const scale=Math.min((width-20)/parsed.width,(height-20)/parsed.length),px=(width-scale*parsed.width)/2,py=(height-scale*parsed.length)/2;
 const positions=new Map();for(const b of parsed.blocks){const key=b.x+','+b.z;const old=positions.get(key);if(!old||b.y>=old.y)positions.set(key,b);}
 for(let z=0;z<parsed.length;z++)for(let x=0;x<parsed.width;x++){
 const b=positions.get(x+','+z);const p=px+x*scale,q=py+z*scale;ctx.fillStyle=b?(core.MATERIALS[b.type]?.hex||'#a0a0a0'):'#bad6aa';ctx.fillRect(p+.6,q+.6,Math.max(0,scale-1.2),Math.max(0,scale-1.2));
 if(scale>12){ctx.strokeStyle='rgba(30,45,30,.1)';ctx.strokeRect(p+.5,q+.5,Math.max(0,scale-1),Math.max(0,scale-1));}
 }
 ctx.fillStyle='#213622';ctx.font='bold 11px sans-serif';ctx.fillText('DRAUFSICHT · X →, Z ↓',11,15);
}
async function renderDrafts(){
 const list=document.querySelector('#draft-list'),counter=document.querySelector('#draft-count');
 try{
   const items=await store.all();counter.textContent=String(items.length);
   if(!items.length){list.innerHTML='<p class="studio-muted">Noch keine lokalen Entwürfe gespeichert.</p>';return;}
   list.innerHTML=items.slice().reverse().map(b=>`<div class="studio-draft-row"><div><strong>${esc(b.name)}</strong><p>${b.blocks.length} Blockpositionen · ${b.steps.length} Rohschritte · Privat</p></div><div class="studio-draft-buttons"><a class="studio-btn secondary" href="index.html#${encodeURIComponent(b.id)}">Ansehen</a><button class="studio-btn secondary" data-project-export="${esc(b.id)}">Projekt exportieren</button><button class="studio-btn secondary" data-csv-export="${esc(b.id)}">Materialien CSV</button><button class="studio-btn secondary" data-delete="${esc(b.id)}">Löschen</button></div></div>`).join('');
 }catch(error){list.innerHTML=`<p class="studio-muted">Entwürfe konnten nicht geladen werden: ${esc(error.message)}</p>`;}
}
function drawPreviews(){
 svgCellCanvas();
 const canvas=document.querySelector('#import-3d'),draft=window.__craftstepsPreviewDraft;
 if(canvas&&draft){
  if(gpuReady){
   try{
    const manager=window.CraftStepsAssets?.manager,info=manager?.info?.()||{};
    gpu.draw(canvas,draft,{yaw:viewYaw,pitch:viewPitch,zoom:1,context:'preview',manager,
     fallback:visuals,profile:'Balanced',sceneKey:draft.id+'|'+info.source+'|'+info.revision+'|'+info.models+'|'+info.images});
    canvas.closest('.studio-3d-wrap')?.querySelector('.gpu-feedback')?.remove();
   }catch(e){
    const host=canvas.closest('.studio-3d-wrap');
    if(host&&!host.querySelector('.gpu-feedback')){
     const node=document.createElement('p');node.className='gpu-feedback';node.textContent='GPU-Vorschau nicht möglich: '+e.message;
     host.appendChild(node);
    }
   }
  }else visuals?.draw(canvas,draft,{yaw:viewYaw,pitch:viewPitch,zoom:1,limit:4000,context:'preview'});
 }
 visuals?.drawIcons(document);
}
function renderPreview(filename){if(!parsed)return;
 const draft=importer.draftFromParsed(parsed,nameFromFile(filename),{mode:'smart',maxPerStep:parsed.blocks.length>25000?128:parsed.blocks.length>5000?64:9});
 window.__craftstepsPreviewDraft=draft;
 const counts=Object.entries(core.countMaterials(draft.blocks)).sort((a,b)=>b[1]-a[1]);
 const unique=counts.length;
 preview.hidden=false;
 preview.innerHTML=`<div class="studio-section-title"><h2>2. Import überprüfen</h2><span class="studio-pill">${esc(parsed.format)} · Java</span></div>
 <div class="studio-metrics"><div class="studio-metric"><strong>${parsed.blocks.length.toLocaleString('de')}</strong><small>Blockpositionen</small></div><div class="studio-metric"><strong>${parsed.width} × ${parsed.height} × ${parsed.length}</strong><small>Abmessungen</small></div><div class="studio-metric"><strong>${unique}</strong><small>Materialtypen</small></div></div>
 <div class="studio-grid"><div><div class="studio-3d-wrap"><canvas id="import-3d" class="studio-3d-canvas" role="img" aria-label="Dreidimensionale Ansicht deines importierten Bauwerks"></canvas><span class="studio-3d-label">3D · Ziehen zum Drehen</span></div><canvas id="plan-preview" class="studio-canvas" role="img" aria-label="Draufsicht der importierten Blockpositionen"></canvas><p class="studio-muted">Oben: drehbare 3D-Vorschau · unten: Draufsicht. Minecraft-Originaltexturen, sobald du deine Java-Clientdatei geladen hast; komplexe Blockstates sind teilweise vereinfacht.</p></div><div class="studio-summary"><h3>Vorläufige Materialien</h3>${counts.slice(0,14).map(([key,count])=>`<div class="studio-material"><span><canvas class="mat-icon" data-mat-icon="${esc(key)}" width="48" height="48" aria-hidden="true"></canvas>${esc(core.MATERIALS[key]?.de||key)}</span><strong>×${count}</strong></div>`).join('')}${counts.length>14?`<p class="studio-muted">+ ${counts.length-14} weitere Materialtypen</p>`:''}<p class="studio-caution">Mengen sind vorläufig. Inventargegenstände und Sonderfälle müssen noch überprüft werden.</p></div></div>
 <div class="studio-warnings"><h3>Hinweise zum Import</h3><ul>${parsed.warnings.map(w=>`<li>${esc(w)}</li>`).join('')}</ul></div>
 <div class="studio-section-title"><h2>3. Privaten Entwurf anlegen</h2></div>
 <form id="draft-form" class="studio-form"><div class="studio-field wide"><label for="draft-name"><strong>Name</strong></label><input id="draft-name" maxlength="70" required value="${esc(nameFromFile(filename))}"/></div>
 <div class="studio-field"><label for="draft-category"><strong>Kategorie</strong></label><select id="draft-category">${['Häuser','Burgen','Farmen','Portale','Dekoration','Statuen','Redstone','Survival-Basen','Innenräume','Natur','Mittelalter'].map(c=>`<option value="${c}">${c}</option>`).join('')}</select></div>
 <div class="studio-field"><label for="draft-difficulty"><strong>Schwierigkeit</strong></label><select id="draft-difficulty"><option>Leicht</option><option selected>Mittel</option><option>Schwer</option></select></div>
 <div class="studio-field wide"><label for="draft-mode"><strong>Baureihenfolge</strong><small>Smart Build berücksichtigt vorhandene Befestigungsblöcke und hält Türen und Betten zusammen. Die Heuristik muss bei komplexen Bauwerken überprüft werden.</small></label><select id="draft-mode"><option value="smart" selected>Smart Build (Beta)</option><option value="beginner">Anfänger</option><option value="normal">Normal</option><option value="expert">Experte</option><option value="block">Block für Block</option><option value="layer">Ebene für Ebene</option><option value="custom">Benutzerdefiniert</option><option value="legacy">Bisherige Reihenfolge</option></select></div>
 <div class="studio-field wide"><label for="draft-size"><strong>Maximale Blöcke pro Rohschritt</strong><small>1–256 · Die automatische Reihenfolge ist noch nicht bautechnisch geprüft.</small></label><input id="draft-size" type="number" min="1" max="256" step="1" value="${parsed.blocks.length>25000?128:parsed.blocks.length>5000?64:9}" required/></div>
 <div class="wide studio-actions"><button class="studio-btn" type="submit" id="save-draft">Privaten Entwurf speichern</button><span class="studio-muted">Das Bauwerk wird lokal im aktuellen Browser gespeichert, nicht öffentlich hochgeladen.</span></div></form>`;
 requestAnimationFrame(drawPreviews);
}
let activeWorker=null;
function parseInWorker(file){
 if(typeof Worker==='undefined')return Promise.reject(Object.assign(Error('Web Worker wird nicht unterstützt.'),{workerUnavailable:true}));
 return new Promise((resolve,reject)=>{
  let worker;
  try{worker=new Worker('schem-worker.js');activeWorker=worker;}
  catch(error){reject(Object.assign(Error(error.message),{workerUnavailable:true}));return;}
  const id='schem-'+Date.now().toString(36);
  let settled=false;
  function end(error,result){
   if(settled)return;settled=true;worker.terminate();activeWorker=null;
   if(error)reject(error);else resolve(result);
  }
  worker.onmessage=event=>{
   const msg=event.data||{};if(msg.id!==id)return;
   if(msg.type==='progress'){report(msg.message||'Analysiere Bauplan im Hintergrund …');return;}
   if(msg.type==='error')end(Error(msg.message||'Import konnte nicht abgeschlossen werden.'));
   if(msg.type==='result')end(null,msg.data);
  };
  worker.onerror=event=>{
   event.preventDefault?.();
   end(Object.assign(Error('Der Import-Worker konnte nicht ausgeführt werden.'),{workerUnavailable:true}));
  };
  worker.postMessage({id,file});
 });
}
async function handleImport(file){
 if(!file||loading)return;
 if(file.size>importer.MAX_COMPRESSED){report('Die Datei überschreitet das sichere Limit von 64 MiB. Bitte einen kleineren Bauplan wählen.','error');return;}
 loading=true;parsed=null;preview.hidden=true;
 report('Importiere Bauplan ohne Server-Upload und prüfe die Blockdaten …');
 const start=performance.now();
 try{
  let result;
  try{result=await parseInWorker(file);}
  catch(error){
   if(!error.workerUnavailable)throw error;
   report('Web Worker nicht verfügbar. Verwende den geschützten direkten Import …');
   result=await importer.parseBlueprintFile(file);
  }
  parsed=result;renderPreview(file.name);
  const seconds=((performance.now()-start)/1000).toFixed(2);
  report('Datei sicher analysiert: '+parsed.blocks.length.toLocaleString('de')+' Blöcke in '+seconds+' s. Prüfe die Hinweise und speichere den Entwurf.','good');
 }catch(error){parsed=null;report('Import fehlgeschlagen: '+error.message,'error');}
 finally{loading=false;}
}
async function onSave(){if(!parsed||loading)return;const fields=getForm();if(!fields.name?.trim())return report('Bitte Namen eingeben.','error');
 try{loading=true;const draft=importer.draftFromParsed(parsed,fields.name,{maxPerStep:fields.maxPerStep,mode:fields.mode});draft.category=fields.category;draft.difficulty=fields.difficulty;await store.save(draft);report('Entwurf lokal gespeichert. Öffne die Galerie, um die Bauanleitung zu prüfen.','good');await renderDrafts();location.href='index.html#'+encodeURIComponent(draft.id);}
 catch(e){report('Entwurf konnte nicht gespeichert werden: '+e.message,'error');}
 finally{loading=false;}
}
document.querySelector('#schem-file').addEventListener('change',e=>{void handleImport(e.target.files?.[0]);});
document.querySelector('#project-file')?.addEventListener('change',async event=>{
 const file=event.target.files?.[0];if(!file)return;
 report('Überprüfe CraftSteps-Projektdatei lokal …');
 try{
  const draft=await projects.parseProjectFile(file);
  await store.save(draft);
  report('Projekt sicher importiert: '+draft.name+' · '+draft.blocks.length+' Blöcke. Bestehende Entwürfe wurden nicht überschrieben.','good');
  await renderDrafts();
 }catch(e){report('Projektdatei konnte nicht importiert werden: '+e.message,'error');}
 event.target.value='';
});
function download(name,text,contentType){
 const blob=new Blob([text],{type:contentType}),url=URL.createObjectURL(blob);
 const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),5000);
}
document.addEventListener('click',event=>{
 const id=event.target.closest('[data-project-export]')?.dataset.projectExport;
 const csv=event.target.closest('[data-csv-export]')?.dataset.csvExport;
 if(!id&&!csv)return;
 void store.all().then(builds=>{
  const build=builds.find(b=>b.id===(id||csv));if(!build)throw Error('Gespeicherter Entwurf fehlt.');
  const slug=build.name.normalize('NFKD').replace(/[^a-zA-Z0-9_-]+/g,'-').slice(0,55)||'bauwerk';
  if(id)download(slug+'.craftsteps.json',projects.exportProject(build),'application/json;charset=utf-8');
  else download(slug+'-materialien.csv',projects.materialCSV(build),'text/csv;charset=utf-8');
  report('Export erfolgreich erstellt.','good');
 }).catch(e=>report('Export fehlgeschlagen: '+e.message,'error'));
});
document.addEventListener('submit',e=>{if(e.target.id==='draft-form'){e.preventDefault();void onSave();}});
document.addEventListener('click',e=>{const button=e.target.closest('[data-delete]');if(!button)return;const id=button.dataset.delete;if(!confirm('Diesen lokalen Entwurf wirklich löschen?'))return;void store.remove(id).then(()=>{report('Entwurf gelöscht.','good');return renderDrafts();}).catch(err=>report('Löschen fehlgeschlagen: '+err.message,'error'));});
window.addEventListener('resize',()=>requestAnimationFrame(drawPreviews));
window.addEventListener('craftsteps:assets',()=>requestAnimationFrame(drawPreviews));
let rotating=null;document.addEventListener('pointerdown',e=>{if(e.target.id!=='import-3d')return;rotating={pointer:e.pointerId,x:e.clientX,y:e.clientY};e.target.setPointerCapture?.(e.pointerId);});document.addEventListener('pointermove',e=>{if(!rotating||rotating.pointer!==e.pointerId)return;viewYaw+=(e.clientX-rotating.x)*.014;viewPitch=Math.min(1.33,Math.max(.24,viewPitch+(e.clientY-rotating.y)*.009));rotating.x=e.clientX;rotating.y=e.clientY;drawPreviews();});for(const name of ['pointerup','pointercancel'])document.addEventListener(name,()=>{rotating=null;});
void renderDrafts();
})();
