/* CraftSteps offline schematic import worker (v0.12.0 Phase 1).
 * Parses only locally selected files using existing guarded NBT parser.
 * This worker never executes code contained in a schematic or mod file.
 */
'use strict';
importScripts('schem.js');
self.onmessage=async event=>{
 const message=event.data||{},id=message.id;
 try{
  if(!message.file||!message.file.name)throw Error('Keine gültige Bauplandatei ausgewählt.');
  postMessage({type:'progress',id,stage:'read',message:'Bauplandatei wird im Hintergrund geprüft …'});
  const data=await self.CraftStepsSchem.parseBlueprintFile(message.file);
  postMessage({type:'result',id,data});
 }catch(error){
  postMessage({type:'error',id,message:error&&error.message?String(error.message):'Bauplan konnte nicht verarbeitet werden.'});
 }
};