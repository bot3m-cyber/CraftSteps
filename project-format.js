/* CraftSteps portable .craftsteps.json v1 and material CSV.
 * A local, versioned lossless project container: no video/screenshots invented.
 */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.CraftStepsProjects=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const FORMAT='craftsteps-project',VERSION=1,MAX_PROJECT_BYTES=64*1024*1024,MAX_BLOCKS=200000;
 const forbidden=['__proto__','constructor','prototype'];
 const safeText=s=>String(s||'').trim().slice(0,200);
 function coreLib(){return (typeof globalThis!=='undefined'&&globalThis.CraftStepsCore)||(typeof require==='function'?require('./core.js'):null);}
 function importer(){return (typeof globalThis!=='undefined'&&globalThis.CraftStepsSchem)||(typeof require==='function'?require('./schem.js'):null);}
 function check(build){
  if(!build||typeof build!=='object'||Array.isArray(build))throw Error('Kein gültiges CraftSteps-Projekt.');
  if(!Array.isArray(build.blocks)||!Array.isArray(build.steps)||build.blocks.length>MAX_BLOCKS)throw Error('Die Bauplandaten sind ungültig oder überschreiten 200.000 Blöcke.');
  if(build.name?.length>200)throw Error('Projektname ist zu lang.');
  if(typeof build.name!=='string'||!build.name.trim())throw Error('Der Projektname fehlt.');
  if(!build.steps.length&&build.blocks.length)throw Error('Bauschritte fehlen.');
  for(const b of build.blocks){
   if(!b||!Number.isSafeInteger(b.x)||!Number.isSafeInteger(b.y)||!Number.isSafeInteger(b.z)||Math.abs(b.x)>1000000||Math.abs(b.y)>1000000||Math.abs(b.z)>1000000||typeof b.type!=='string'||b.type.length>150||!b.type)throw Error('Ungültiger Blocktyp oder beschädigte Koordinate.');
   if(b.properties&&(!Object.getPrototypeOf(b.properties)||Array.isArray(b.properties)))throw Error('Ungültige Blockeigenschaften.');
   if(Object.keys(b.properties||{}).some(k=>forbidden.includes(k)))throw Error('Ungültiger Blockstate.');
  }
  const normalized={...build,draft:true};
  const core=coreLib();if(!core)throw Error('CraftSteps-Core ist nicht verfügbar.');
  importer()?.registerMaterials(normalized,core.MATERIALS);
  core.validateBuild(normalized);
  return true;
 }
 function exportProject(build){
  check(build);
  const pkg={
   format:FORMAT,schemaVersion:VERSION,exportedAt:new Date().toISOString(),
   generator:'CraftSteps',metadata:{sourceId:safeText(build.id),license:safeText(build.license||''),creator:safeText(build.author||'')},
   build
  };
  return JSON.stringify(pkg,null,2);
 }
 function parseProject(text){
  if(typeof text!=='string'||text.length>MAX_PROJECT_BYTES)throw Error('Projektdatei überschreitet das maximale Limit von 64 MiB.');
  let obj;try{obj=JSON.parse(text);}catch{throw Error('Beschädigtes CraftSteps-Projekt: JSON ist ungültig.');}
  if(!obj||obj.format!==FORMAT||obj.schemaVersion!==VERSION||!obj.build)throw Error('Unbekanntes oder nicht unterstütztes CraftSteps-Projektformat.');
  const source=obj.build;
  check(source);
  const copy=JSON.parse(JSON.stringify(source));
  copy.id='local-'+(globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));
  copy.draft=true;
  copy.name=copy.name.slice(0,70);
  copy.verified='Importiert, nicht geprüft';
  copy.sourceProjectId=safeText(obj.metadata?.sourceId||source.id);
  copy.updated=new Date().toISOString().slice(0,10);
  copy.warnings=[...(Array.isArray(copy.warnings)?copy.warnings.filter(x=>typeof x==='string').slice(0,100):[]),
   'Als privates, neues CraftSteps-Projekt importiert. Alte lokale Entwürfe wurden nicht überschrieben.'];
  check(copy);
  return copy;
 }
 async function parseProjectFile(file){
  if(!file||!/\.(craftsteps\.json|json)$/i.test(file.name||''))throw Error('Bitte eine .craftsteps.json-Datei auswählen.');
  if(file.size>MAX_PROJECT_BYTES)throw Error('Projektdatei ist größer als 64 MiB.');
  return parseProject(await file.text());
 }
 function csvEscape(v){const s=String(v??'');return /[",\r\n;]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;}
 function materialCSV(build){
  check(build);
  const core=coreLib(),amounts=core.countMaterials(build.blocks);
  const lines=[['Block-ID','Name','Menge','Volle Stacks','Rest','Stackgröße']];
  for(const [id,count] of Object.entries(amounts).sort(([a],[b])=>a.localeCompare(b))){
   const data=core.MATERIALS[id]||{},size=Math.max(1,Number(data.stack)||64);
   lines.push([id,data.de||id,count,Math.floor(count/size),count%size,size]);
  }
  return '\uFEFF'+lines.map(row=>row.map(csvEscape).join(',')).join('\r\n')+'\r\n';
 }
 return {FORMAT,VERSION,MAX_PROJECT_BYTES,MAX_BLOCKS,check,exportProject,parseProject,parseProjectFile,materialCSV};
});
