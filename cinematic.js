/* CraftSteps Cinematic – independent native-friendly step guide.
 * User-owned Minecraft images/Java assets are never distributed by CraftSteps. */
(function(){
'use strict';
const core=window.CraftStepsCore,visuals=window.CraftStepsVisuals,assets=window.CraftStepsAssets?.manager,gpu=window.CraftStepsGPU;
const gpuReady=!!gpu?.supported?.();
const root=document.getElementById('cinematic-app'),toastNode=document.getElementById('cinematic-status');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const items=core.builds;
const get=(key,defaultValue)=>{try{return JSON.parse(localStorage.getItem('craftsteps:'+key))??defaultValue;}catch{return defaultValue;}};
const save=(key,value)=>{try{localStorage.setItem('craftsteps:'+key,JSON.stringify(value));}catch{}};
const st={screen:'home',id:null,step:1,category:'Alle',query:'',mode:gpuReady?'3d':'image',yaw:Math.PI/4,pitch:.6,zoom:1,
  favorites:get('favorites',[]),progress:get('progress',{}),view:'all',animate:true,playing:false,gpuProfile:get('gpuProfile','Balanced'),gpuProjection:get('gpuProjection','perspective'),daylight:get('gpuDaylight','noon')};
let frameToken=0,reveal=1,lastStage=null,playTimer=null,toastTimer=null,drag=null;
const build=()=>items.find(b=>b.id===st.id)||items[0];
function message(text){
 toastNode.textContent=text;toastNode.classList.add('visible');
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>toastNode.classList.remove('visible'),3500);
}
function nativeHeader(guide){
 return '<header class="cs-header">'+
 '<button type="button" class="cs-icon" data-action="'+(guide?'home':'settings')+'" aria-label="'+(guide?'Zurück zur Galerie':'Einstellungen')+'">'+(guide?'‹':'☰')+'</button>'+
 '<span class="brand">CRAFT<span>STEPS</span></span>'+
 '<button type="button" class="cs-icon right" data-action="'+(guide?'switch-mode':'settings')+'" aria-label="'+(guide?'Ansichtsmodus umschalten':'Originaltexturen')+'">'+(guide?'◈':'⚙')+'</button></header>';
}
function bottomTabs(){
 return '<nav class="cs-tabs" aria-label="App-Navigation">'+
 '<button data-action="home" class="'+(st.screen==='home'&&st.view!=='favorites'?'active':'')+'"><b>⌂</b>Entdecken</button>'+
 '<button data-action="favorites" class="'+(st.view==='favorites'?'active':'')+'"><b>♡</b>Favoriten</button>'+
 '<a href="image-studio.html"><b>＋</b>Erstellen</a>'+
 '<button data-action="settings" class="'+(st.screen==='settings'?'active':'')+'"><b>⚙</b>Texturen</button></nav>';
}
function categories(){return ['Alle',...new Set(items.map(x=>x.category))];}
function categoryButtons(){return categories().map(c=>'<button data-action="category" data-id="'+esc(c)+'" class="'+(st.category===c?'active':'')+'">'+esc(c)+'</button>').join('');}
function filtered(){
 return items.filter(b=>{
  if(st.view==='favorites'&&!st.favorites.includes(b.id))return false;
  if(st.category!=='Alle'&&st.category!==b.category)return false;
  const needle=st.query.toLocaleLowerCase('de');
  return !needle||[b.name,b.category,b.description].join(' ').toLocaleLowerCase('de').includes(needle);
 });
}
function card(b){
 return '<button class="cs-card" type="button" data-action="detail" data-id="'+esc(b.id)+'">'+
 '<canvas class="cs-card-canvas" data-preview="'+esc(b.id)+'" aria-label="Bauwerksvorschau" role="img"></canvas>'+
 '<div class="cs-card-body"><strong>'+esc(b.name)+'</strong><small>'+esc(b.description.slice(0,83))+'</small>'+
 '<div class="cs-card-extra"><span class="cs-chip">'+b.steps.length+' Schritte</span><span class="cs-chip">'+esc(b.difficulty)+'</span></div></div></button>';
}
function home(){
 return nativeHeader(false)+'<div class="cs-home"><div class="cs-eyebrow">BLOCK FÜR BLOCK</div><h1 class="cs-heading">'+(st.view==='favorites'?'Deine Favoriten':'Minecraft-Bauwerke entdecken')+'</h1>'+
 '<p class="cs-sub">Bauen wie im Video: klare Schritte, farbige Platzierungsmarkierungen und Materiallisten. Mit eigenen Java-Assets auch in Originaltexturen.</p>'+
 '<input class="cs-search" id="cs-search" placeholder="Bauwerke suchen …" aria-label="Bauwerke suchen" value="'+esc(st.query)+'">'+
 '<nav class="cs-cats" aria-label="Kategorien">'+categoryButtons()+'</nav>'+
 '<div class="cs-feature"><div><strong>Deine eigenen Bauanleitungen</strong><p>Bilder hochladen oder Minecraft-Baupläne als 3D-Anleitung importieren.</p></div><a class="cs-btn" href="image-studio.html">Erstellen</a></div>'+
 '<div class="cs-section-row"><strong>Bauanleitungen</strong><small id="cs-count">'+filtered().length+' Bauwerke</small></div>'+
 '<div class="cs-grid" id="cs-grid">'+filtered().map(card).join('')+'</div>'+
 (filtered().length?'':'<p class="cs-empty">Keine passenden Bauwerke gefunden.</p>')+
 '<p class="cs-sub">Unabhängige CraftSteps-App · Minecraft und WBuilds sind Marken ihrer jeweiligen Eigentümer.</p></div>'+bottomTabs();
}
function materialName(type){return core.MATERIALS[type]?.de||type.replaceAll('_',' ');}
function totalMaterials(b){
 const n=core.countMaterials(b.blocks);return Object.entries(n).slice(0,20);
}
function materialHTML(entries){
 return '<div class="cs-material-list">'+(entries.length?entries.map(([type,n])=>
 '<div class="cs-material" title="'+esc(materialName(type))+'"><canvas class="cs-material-icon" data-material="'+esc(type)+'" width="48" height="48" aria-hidden="true"></canvas>'+
 '<small>'+esc(materialName(type))+'</small><strong>×'+n+'</strong></div>').join(''):'<p class="cs-sub">Keine zusätzlichen Materialien</p>')+'</div>';
}
function detail(){
 const b=build();
 return nativeHeader(true)+'<div class="cs-detail"><div class="cs-detail-preview"><canvas id="cs-detail-canvas" role="img" aria-label="Dreidimensionale Vorschau von '+esc(b.name)+'"></canvas></div>'+
 '<h1>'+esc(b.name)+'</h1><p>'+esc(b.description)+'</p>'+
 '<div class="cs-card-extra"><span class="cs-chip">'+b.steps.length+' Schritte</span><span class="cs-chip">'+esc(b.category)+'</span><span class="cs-chip">'+esc(b.difficulty)+'</span></div>'+
 '<div class="cs-detail-actions"><button class="cs-btn" type="button" data-action="guide">Bauanleitung starten →</button>'+
 '<button class="cs-btn" type="button" data-action="favorite">'+(st.favorites.includes(b.id)?'♥ Gespeichert':'♡ Merken')+'</button></div>'+
 '<h3>Alle benötigten Blöcke</h3>'+materialHTML(totalMaterials(b))+
 '<p class="cs-sub">Der Bildmodus zeigt eine feste Bauperspektive mit Blockmarkierungen. Im 3D-Modus kannst du frei drehen und hineinzoomen.</p>'+
 '</div>'+bottomTabs();
}
function stepEntries(){
 const b=build(),data=core.stepState(b,st.step);
 return {b,data,materials:Object.entries(data.stepMaterials)};
}
function instruction({materials}){
 if(st.step===1&&materials.length===0)return 'Lies zuerst die Beschreibung, bevor du mit dem Bauen anfängst.';
 if(!materials.length)return 'Überprüfe diesen Bauschritt anhand der markierten Blockpositionen.';
 const parts=materials.map(([t,n])=>n+' × '+materialName(t));
 return 'Platziere '+parts.join(', ')+'. Die farbigen Markierungen zeigen die neuen Blockpositionen.';
}
function guide(){
 const {b,data,materials}=stepEntries(),pct=st.step/b.steps.length*100;
 return nativeHeader(true)+'<div class="cs-step-page"><div class="cs-step-pill">Schritt '+st.step+' / '+b.steps.length+'</div>'+
 '<div class="cs-step-progress"><i style="width:'+pct+'%"></i></div>'+
 '<div class="cs-stage"><canvas id="cs-stage" data-gpu="'+(st.mode==='3d')+'" role="img" aria-label="Bauschritt '+st.step+' mit farbig markierten Minecraft-Blöcken"></canvas>'+
 '<button type="button" class="cs-vanilla '+(assets?.info().ready?'loaded':'')+'" data-action="assets-help" id="cs-asset-indicator" aria-label="Minecraft-Originaltexturen einrichten">'+(assets?.info().ready?(assets.info().images?'✓ Originaltexturen · '+assets.info().images+' PNGs':'Minecraft-Datei geladen · Texturen werden vorbereitet'):'Originaltexturen nicht geladen · Hier tippen')+'</button>'+
 (st.mode==='3d'?'<nav class="cs-viewcube" aria-label="3D-Kameraansichten">'+
   '<button type="button" data-action="view-preset" data-id="iso" aria-label="Isometrische Ansicht">3D</button>'+
   '<button type="button" data-action="view-preset" data-id="top" aria-label="Von oben">Oben</button>'+
   '<button type="button" data-action="view-preset" data-id="bottom" aria-label="Von unten">Unten</button>'+
   '<button type="button" data-action="view-preset" data-id="front" aria-label="Vorderansicht">Vorne</button>'+
   '<button type="button" data-action="view-preset" data-id="back" aria-label="Rückansicht">Hinten</button>'+
   '<button type="button" data-action="view-preset" data-id="left" aria-label="Linke Seite">Links</button>'+
   '<button type="button" data-action="view-preset" data-id="right" aria-label="Rechte Seite">Rechts</button>'+
 '</nav>':'')+
 '<div class="cs-overlay-controls"><button type="button" data-action="switch-mode">'+(st.mode==='image'?'3D ansehen':'Bildansicht')+'</button>'+
 (st.mode==='3d'?'<button type="button" data-action="zoom-out" aria-label="Herauszoomen">−</button><button type="button" data-action="zoom-in" aria-label="Hineinzoomen">＋</button>':'')+'</div></div>'+
 '<div class="cs-message">'+esc(instruction({materials}))+'</div>'+
 '<div class="cs-guide-actions"><button data-action="switch-mode" class="'+(st.mode==='image'?'active':'')+'">Bild</button>'+
 '<button data-action="switch-mode" class="'+(st.mode==='3d'?'active':'')+'">3D drehen</button>'+
 '<button data-action="replay">↻ Animation</button>'+
 '<button data-action="autoplay">'+(st.playing?'Ⅱ Pause':'▶ Automatisch')+'</button></div>'+
 (st.mode==='3d'?'<div class="cs-gpu-tools"><label>Kamera <select id="cs-gpu-projection"><option value="perspective" '+(st.gpuProjection==='perspective'?'selected':'')+'>Perspektive</option><option value="orthographic" '+(st.gpuProjection==='orthographic'?'selected':'')+'>Isometrisch</option></select></label><label>Grafik <select id="cs-gpu-profile">'+['Performance','Balanced','Vanilla','Cinematic','Ultra'].map(x=>'<option value="'+x+'" '+(st.gpuProfile===x?'selected':'')+'>'+x+'</option>').join('')+'</select></label><label>Tageszeit <select id="cs-gpu-daylight">'+[['dawn','Morgen'],['noon','Tag'],['dusk','Abend'],['night','Nacht']].map(([value,label])=>'<option value="'+value+'" '+(st.daylight===value?'selected':'')+'>'+label+'</option>').join('')+'</select></label></div>':'')+
 '<section class="cs-material-block"><h3>Blöcke</h3>'+materialHTML(materials)+
 (st.mode==='3d'?'<p class="cs-tip">Mit dem Finger drehen, auch unter die Plattform; mit +/− zoomen.</p>':'<p class="cs-tip">Der Bildmodus zeigt eine feste Bauperspektive wie in einer Fotoanleitung.</p>')+
 '</section></div>'+
 '<footer class="cs-step-footer"><button data-action="previous" '+(st.step===1?'disabled':'')+'>← Zurück</button><button data-action="next" '+(st.step===b.steps.length?'disabled':'')+'>Weiter →</button></footer>';
}
function settings(){
 const info=assets?.info()||{};
 const diagnostics=(info.diagnostics||[]).slice(0,5).join(' · ');
 const packs=(info.packs||[]).map((p,i)=>'<div class="cs-pack-row"><label><input type="checkbox" data-pack-toggle="'+esc(p.id)+'" '+(p.enabled?'checked':'')+'><span>'+esc(p.name)+'<small>'+esc(p.kind)+' · '+p.textures+' Texturen'+(p.persisted?' · gespeichert':' · nur Sitzung')+'</small></span></label><div><button data-pack-move="'+esc(p.id)+'" data-direction="1" '+(i===(info.packs?.length||0)-1?'disabled':'')+' aria-label="Paket höher priorisieren">↑</button><button data-pack-move="'+esc(p.id)+'" data-direction="-1" '+(i===0?'disabled':'')+' aria-label="Paket niedriger priorisieren">↓</button><button data-pack-remove="'+esc(p.id)+'" aria-label="Paket entfernen">×</button></div></div>').join('');

 return nativeHeader(true)+'<div class="cs-detail"><h1>Originaltexturen</h1>'+
 '<div class="cs-asset-panel"><strong>'+ (info.ready?'✓ Minecraft-Datei geladen':'Minecraft-Java-Datei auswählen')+'</strong>'+
 '<p>'+(info.ready?'Version: '+esc(info.version||'unbekannt')+' · '+esc(info.source)+'.':'Die Minecraft-Texturen fehlen noch. Tippe auf „Originaltexturen automatisch laden“. In der Android-App lädt CraftSteps die geprüfte Minecraft-1.21.1-Datei nach deiner Bestätigung direkt von Mojang und speichert sie privat auf deinem Gerät. Danach ist keine erneute Auswahl nötig. Alternativ kannst du deine eigene Java-Client-JAR auswählen.')+'</p>'+
 '<button type="button" class="cs-btn" data-action="download-official-assets">Originaltexturen automatisch laden</button>'+
 '<label class="cs-upload">Originaldatei auswählen<input type="file" id="cs-file" accept=".jar,.zip,application/zip,application/java-archive"></label>'+
 '<p>Windows: %APPDATA%\\.minecraft\\versions\\ · Für Android kannst du die eigene .jar-Datei vorher vom PC auf das Handy kopieren. Sie wird nur lokal gelesen und gespeichert.</p>'+
 '<p class="cs-asset-diagnostics '+(diagnostics?'error':'')+'" id="cs-diagnostics">'+(diagnostics?esc(diagnostics):(info.persisted?'Für spätere Besuche lokal gespeichert.':''))+'</p>'+
 '<button class="cs-btn" type="button" data-action="remove-assets" '+(!info.ready?'disabled':'')+'>Geladene Datei entfernen</button></div>'+
 '<section class="cs-asset-panel" aria-label="Ressourcenpaket-Manager"><h3>Resource Packs und Mod-Texturen</h3>'+
 '<p>Importiere zusätzliche Minecraft-Ressourcenpakete (.zip) oder deklarative Mod-Ressourcen (.jar). Das zuletzt angezeigte aktive Paket hat die höchste Priorität. Java-Code wird nicht ausgeführt.</p>'+
 '<label class="cs-upload">Paket hinzufügen<input type="file" id="cs-pack-file" accept=".zip,.jar,application/zip,application/java-archive"></label>'+
 '<div class="cs-pack-list">'+(packs||'<p class="cs-sub">Noch keine zusätzlichen Pakete installiert.</p>')+'</div></section>'+
 '<h3>Weitere Funktionen</h3><div class="cs-detail-actions"><a class="cs-btn" href="image-studio.html">Bilder hochladen</a><a class="cs-btn" href="studio.html">3D-Bauplan importieren</a></div>'+
 '<p class="cs-sub">Offline verwendbare Android-App mit lokal gespeicherten Anleitungen. Eigene Bildanleitungen bleiben auf diesem Gerät. Nicht sämtliche speziellen Minecraft-Modelle sind bereits exakt gerendert.</p>'+
 '<a class="cs-btn" href="index.html">Erweiterte CraftSteps-Webansicht</a></div>'+bottomTabs();
}
function render(){
 document.title='CraftSteps · '+(st.screen==='guide'?'Schritt '+st.step:st.screen==='detail'?build().name:'Bauguide');
 root.innerHTML=st.screen==='home'?home():st.screen==='guide'?guide():st.screen==='detail'?detail():settings();
 gpu?.prune?.();
 requestAnimationFrame(drawCanvases);
}
function drawCanvases(){
 const previews=root.querySelectorAll('canvas[data-preview]');
 for(const canvas of previews){
  const b=items.find(x=>x.id===canvas.dataset.preview);
  if(b)visuals?.draw(canvas,b,{context:'card',yaw:Math.PI/4,pitch:.6,limit:480,hideBadge:true});
 }
 const detailCanvas=root.querySelector('#cs-detail-canvas');
 if(detailCanvas)visuals?.draw(detailCanvas,build(),{context:'hero',yaw:st.yaw,pitch:st.pitch,hideBadge:true});
 drawStage();
 root.querySelectorAll('canvas[data-material]').forEach(canvas=>visuals?.drawIcon(canvas,canvas.dataset.material));
}
function drawStage(){
 const canvas=root.querySelector('#cs-stage');
 if(!canvas||!visuals)return;
 const {b,data}=stepEntries();
 const cameraYaw=st.mode==='image'?Math.PI/4:st.yaw;
 const cameraPitch=st.mode==='image'?.75:st.pitch;
 const options={
  blocks:data.placed,highlight:data.current,
  guideStage:true,hideBadge:true,context:'cinematic',
  outlineColors:typeof visuals.materialOutlineColors==='function'?visuals.materialOutlineColors(b.blocks):null,
  yaw:cameraYaw,pitch:cameraPitch,
  zoom:st.mode==='image'?1:st.zoom,followStep:true,
  stepReveal:reveal,inPlaceReveal:false,limit:3500
 };
 if(st.mode==='3d'&&gpuReady){
  try{
   const info=assets?.info?.()||{};
   gpu.draw(canvas,b,{...options,manager:assets,fallback:visuals,
    projection:st.gpuProjection,profile:st.gpuProfile,daylight:st.daylight,
    sceneKey:b.id+'|'+st.step+'|'+info.source+'|'+info.revision+'|'+info.models+'|'+info.images
   });
   canvas.parentElement?.querySelector('.cs-gpu-error')?.remove();
   return;
  }catch(e){
   if(!canvas.parentElement?.querySelector('.cs-gpu-error')){
    const note=document.createElement('div');note.className='cs-gpu-error';note.setAttribute('role','alert');
    note.textContent='GPU-Anzeige konnte nicht gestartet werden: '+e.message+'. Bitte zur Bildansicht wechseln.';
    canvas.parentElement?.appendChild(note);
   }
   console.warn('CraftSteps GPU:',e);
   return;
  }
 }
 if(st.mode==='3d'&&!gpuReady&&!canvas.parentElement?.querySelector('.cs-gpu-error')){
  const note=document.createElement('div');note.className='cs-gpu-error';note.textContent='WebGL2 ist nicht verfügbar; vereinfachte 2D-Vorschau aktiv.';
  canvas.parentElement?.appendChild(note);
 }
 visuals.draw(canvas,b,options);
}
function saveProgress(){
 st.progress[st.id]=st.step;
 save('progress',st.progress);
}
function animate(){
 frameToken++;
 const token=frameToken;
 const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
 if(reduced||!st.animate){reveal=1;drawStage();return;}
 reveal=0;
 const start=performance.now();
 function frame(now){
  if(token!==frameToken||st.screen!=='guide')return;
  const t=Math.max(0,Math.min(1,(now-start)/650));
  reveal=1-Math.pow(1-t,3);drawStage();
  if(t<1)requestAnimationFrame(frame);
 }
 requestAnimationFrame(frame);
}
function changeStep(delta){
 const count=build().steps.length;
 const next=Math.max(1,Math.min(count,st.step+delta));
 if(next===st.step)return;
 st.step=next;saveProgress();render();animate();
}
function stopAuto(){if(playTimer){clearInterval(playTimer);playTimer=null;}st.playing=false;}
function go(screen,id){
 stopAuto();
 if(id)st.id=id;
 st.screen=screen;
 if(screen==='guide'){
  st.step=Math.max(1,Math.min(build().steps.length,Number(st.progress[st.id])||1));
  st.mode=gpuReady?'3d':'image';st.yaw=Math.PI/4;st.pitch=.6;st.zoom=1;
 }
 if(screen==='home'){st.view='all';st.category='Alle';}
 history.pushState({screen:st.screen,id:st.id},'',screen==='guide'?'?build='+encodeURIComponent(st.id):screen==='detail'?'?detail='+encodeURIComponent(st.id):'cinematic.html');
 render();if(screen==='guide')animate();
 window.scrollTo({top:0,behavior:'instant'});
}
let viewMotion=0;
function viewPreset(name){
 const target={
  iso:[Math.PI/4,.63],
  top:[Math.PI/4,1.48],
  bottom:[Math.PI/4,-1.48],
  front:[0,0],
  back:[Math.PI,0],
  left:[-Math.PI/2,0],
  right:[Math.PI/2,0]
 }[name];
 if(!target||st.mode!=='3d')return;
 const token=++viewMotion,fromYaw=st.yaw,fromPitch=st.pitch;
 const desiredYaw=fromYaw+Math.atan2(Math.sin(target[0]-fromYaw),Math.cos(target[0]-fromYaw));
 const start=performance.now(),duration=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches?0:340;
 function advance(now){
  if(viewMotion!==token||st.screen!=='guide')return;
  const t=duration?Math.min(1,(now-start)/duration):1;
  const eased=t*t*(3-2*t);
  st.yaw=fromYaw+(desiredYaw-fromYaw)*eased;
  st.pitch=fromPitch+(target[1]-fromPitch)*eased;
  drawStage();
  if(t<1)requestAnimationFrame(advance);
 }
 requestAnimationFrame(advance);
}
function perform(action,id){
 switch(action){
  case 'home':go('home');break;
  case 'settings':go('settings');break;
  case 'favorites':st.view='favorites';st.category='Alle';st.screen='home';render();break;
  case 'category':st.category=id;render();break;
  case 'detail':go('detail',id);break;
  case 'guide':go('guide');break;
  case 'next':changeStep(1);break;
  case 'previous':changeStep(-1);break;
  case 'favorite':{const k=st.id;if(st.favorites.includes(k))st.favorites=st.favorites.filter(x=>x!==k);else st.favorites.push(k);save('favorites',st.favorites);render();break;}
  case 'switch-mode':st.mode=st.mode==='image'?'3d':'image';render();break;
  case 'zoom-in':st.zoom=Math.min(2.4,st.zoom+.18);drawStage();break;
  case 'zoom-out':st.zoom=Math.max(.48,st.zoom-.18);drawStage();break;
  case 'view-preset':viewPreset(id);break;
  case 'replay':animate();break;
  case 'autoplay':
    if(st.playing){stopAuto();render();break;}
    st.playing=true;render();
    playTimer=setInterval(()=>{
      if(st.screen!=='guide'||st.step>=build().steps.length){stopAuto();render();return;}
      changeStep(1);
    },1700);break;
  case 'assets-help':st.screen='settings';render();break;
  case 'download-official-assets':void automaticTextures({requested:true});break;
  case 'remove-assets':void assets?.clear().then(()=>{message('Lokale Texturen entfernt.');render();});break;
 }
}
root.addEventListener('click',event=>{
 const order=event.target.closest('[data-pack-move]');
 const remove=event.target.closest('[data-pack-remove]');
 if(order||remove){
  event.preventDefault();
  void (order?assets.movePack(order.dataset.packMove,Number(order.dataset.direction)):assets.removePack(remove.dataset.packRemove))
   .then(()=>{render();message(order?'Paketpriorität aktualisiert.':'Paket entfernt.');})
   .catch(e=>message('Paketfehler: '+e.message));
  return;
 }
 const element=event.target.closest('[data-action]');
 if(element){event.preventDefault();perform(element.dataset.action,element.dataset.id);}
});
root.addEventListener('input',event=>{
 if(event.target.id==='cs-search'){
  st.query=event.target.value;const box=root.querySelector('#cs-grid');
  if(box){box.innerHTML=filtered().map(card).join('');root.querySelector('#cs-count').textContent=filtered().length+' Bauwerke';requestAnimationFrame(drawCanvases);}
 }
});
root.addEventListener('change',async event=>{
 if(event.target.id==='cs-pack-file'){
  const file=event.target.files?.[0];if(!file)return;
  message('Prüfe Ressourcenpaket …');
  try{const info=await assets.addPack(file);message(info.packs.at(-1)?.persisted?'Ressourcenpaket gespeichert.':'Paket geladen; dauerhafte Speicherung nicht verfügbar.');render();}
  catch(e){message('Paket konnte nicht geladen werden: '+e.message);}
  return;
 }
 if(event.target.dataset?.packToggle){
  try{await assets.setPackEnabled(event.target.dataset.packToggle,event.target.checked);render();}
  catch(e){message('Ressourcenpaket-Fehler: '+e.message);}
  return;
 }
 if(event.target.id==='cs-gpu-projection'){st.gpuProjection=event.target.value;save('gpuProjection',st.gpuProjection);render();return;}
 if(event.target.id==='cs-gpu-profile'){st.gpuProfile=event.target.value;save('gpuProfile',st.gpuProfile);render();return;}
 if(event.target.id==='cs-gpu-daylight'){st.daylight=event.target.value;save('gpuDaylight',st.daylight);render();return;}
 if(event.target.id!=='cs-file')return;
 const file=event.target.files?.[0];if(!file)return;
 message('Lese Originaltexturen aus deiner Datei …');
 try{
  const inf=await assets.load(file);
  message('Originaltexturen aktiv'+(inf.version?' ('+inf.version+')':'')+'.');
  render();
 }catch(error){message('Minecraft-Datei konnte nicht geladen werden: '+error.message);}
 event.target.value='';
});
const activeTouches=new Map();
let previousPinch=0;
root.addEventListener('pointerdown',event=>{
 if(event.target.id!=='cs-stage'||st.mode!=='3d')return;
 viewMotion++;
 activeTouches.set(event.pointerId,{x:event.clientX,y:event.clientY});
 if(activeTouches.size===1)drag={pointer:event.pointerId,x:event.clientX,y:event.clientY};
 if(activeTouches.size===2)previousPinch=0;
 event.target.setPointerCapture?.(event.pointerId);
});
root.addEventListener('pointermove',event=>{
 if(st.screen!=='guide'||st.mode!=='3d'||!activeTouches.has(event.pointerId))return;
 activeTouches.set(event.pointerId,{x:event.clientX,y:event.clientY});
 if(activeTouches.size===2){
  const [a,b]=[...activeTouches.values()],distance=Math.hypot(a.x-b.x,a.y-b.y);
  if(previousPinch>2&&distance>2)st.zoom=Math.max(.48,Math.min(3.2,st.zoom*distance/previousPinch));
  previousPinch=distance;drawStage();return;
 }
 if(!drag||drag.pointer!==event.pointerId)return;
 st.yaw+=(event.clientX-drag.x)*.012;
 st.pitch=Math.max(-1.48,Math.min(1.48,st.pitch+(event.clientY-drag.y)*.009));
 drag.x=event.clientX;drag.y=event.clientY;drawStage();
});
function endCameraGesture(event){activeTouches.delete(event.pointerId);drag=null;previousPinch=0;}
root.addEventListener('pointerup',endCameraGesture);
root.addEventListener('pointercancel',endCameraGesture);
document.addEventListener('keydown',event=>{
 if(st.screen!=='guide'||['INPUT','TEXTAREA'].includes(document.activeElement?.tagName))return;
 if(event.key==='ArrowRight')changeStep(1);
 if(event.key==='ArrowLeft')changeStep(-1);
});
window.addEventListener('resize',()=>requestAnimationFrame(drawCanvases));
window.addEventListener('popstate',()=>{
 const q=new URLSearchParams(location.search);
 if(q.has('build')){st.id=q.get('build');st.screen='guide';}
 else if(q.has('detail')){st.id=q.get('detail');st.screen='detail';}
 else{st.screen='home';}
 render();
});
if(assets){
 assets.subscribe(()=>{requestAnimationFrame(drawCanvases);const badge=root.querySelector('#cs-asset-indicator');if(badge){const status=assets.info();badge.textContent=status.ready?(status.images?'✓ Originaltexturen · '+status.images+' PNGs':'Minecraft-Datei geladen · Texturen werden vorbereitet'):'Originaltexturen nicht geladen · Hier tippen';badge.classList.toggle('loaded',status.ready);}});
 void assets.restore().then(async()=>{
   if(!assets?.info?.().ready && androidAssets?.hasOfficialClient?.()){
     try{await restoreAndroidAssets();}
     catch(error){console.warn('Gespeicherte Android-Texturen:',error);message('Minecraft-Texturen konnten nicht wiederhergestellt werden. Öffne Texturen.');}
   }
   render();
   if(!assets?.info?.().ready && !androidAssets)void automaticTextures({requested:false});
  }).catch(error=>{
   message('Lokale Minecraft-Datei nicht geladen: '+error.message);
   if(!androidAssets)void automaticTextures({requested:false});
  });
}
const androidAssets=window.CraftStepsAndroid||null;
let androidDownloading=false;
async function restoreAndroidAssets(){
 const response=await fetch('minecraft/client.jar',{cache:'no-store',credentials:'same-origin'});
 if(!response.ok)throw Error('Die gespeicherte Java-Datei ist nicht erreichbar (HTTP '+response.status+').');
 const blob=await response.blob();
 if(blob.size!==26836906)throw Error('Die gespeicherte Minecraft-Datei ist unvollständig.');
 const jar=new File([blob],'minecraft-1.21.1.jar',{type:'application/java-archive'});
 await assets.load(jar,{persist:false,restored:true});
 render();
 return true;
}
window.addEventListener('craftsteps:native-client',async event=>{
 androidDownloading=false;
 if(!event.detail?.ok){message('Minecraft-Download fehlgeschlagen: '+(event.detail?.error||'Netzwerkfehler')+'. Alternativ eigene Java-Datei auswählen.');return;}
 try{
  await restoreAndroidAssets();
  message('Minecraft-Originaltexturen gespeichert und geladen. Die Bauwerke werden nun texturiert.');
 }catch(error){message('Minecraft-Datei geladen, aber die Texturen können nicht geöffnet werden: '+error.message);}
});
let automaticTexturesInFlight=null;
async function automaticTextures({requested=false}={}){
 if(automaticTexturesInFlight)return automaticTexturesInFlight;
 if(!window.CraftStepsAssets?.fetchDefaultClient)return;
 if(assets.info().ready){if(requested)message('Die Originaltexturen sind bereits geladen.');return;}
 if(androidAssets){
   if(!requested)return;
   if(androidDownloading){message('Minecraft-Datei wird bereits heruntergeladen.');return;}
   androidDownloading=true;
   message('Lade originale Minecraft-1.21.1-Datei direkt von Mojang herunter, prüfe sie und speichere sie privat …');
   try{androidAssets.downloadOfficialClient();}
   catch(error){androidDownloading=false;message('Android-Download konnte nicht gestartet werden: '+error.message);}
   return;
 }
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),60000);
 message('Lade Minecraft 1.21.1 über die geprüfte offizielle Quelle …');
 automaticTexturesInFlight=(async()=>{
  try{
   const jar=await window.CraftStepsAssets.fetchDefaultClient(controller.signal);
   if(assets.info().ready)return;
   const info=await assets.load(jar);
   if(!info.persisted)message('Originaltexturen geladen. Der Gerätespeicher reicht möglicherweise nicht für dauerhafte Speicherung.');
   else message('Originaltexturen geladen und lokal gespeichert.');
   render();
  }catch(error){
   message('Minecraft-Originaltexturen nicht automatisch verfügbar. Bitte deine Java-Client-JAR unter Einstellungen auswählen.');
   console.warn('CraftSteps original Minecraft textures:',error);
  }finally{clearTimeout(timeout);automaticTexturesInFlight=null;}
 })();
 return automaticTexturesInFlight;
}
async function loadDrafts(){
 try{
  const stored=await window.CraftStepsDrafts?.all();
  if(stored)for(const item of stored){
   if(!item||!item.draft||!Array.isArray(item.blocks)||items.some(b=>b.id===item.id))continue;
   try{window.CraftStepsSchem?.registerMaterials(item,core.MATERIALS);core.validateBuild(item);items.push(item);}catch{}
  }
 }catch{}
 const q=new URLSearchParams(location.search);
 if(q.has('build')&&items.some(b=>b.id===q.get('build'))){st.id=q.get('build');st.screen='guide';st.mode=gpuReady?'3d':'image';st.step=Math.max(1,Math.min(build().steps.length,Number(st.progress[st.id])||1));}
 else if(q.has('detail')&&items.some(b=>b.id===q.get('detail'))){st.id=q.get('detail');st.screen='detail';}
 render();
}
void loadDrafts();
})();