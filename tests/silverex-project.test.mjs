import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {upgradeProjects} from '../netlify/edge-functions/lib/project-seeds.js';
const M=globalThis.PortfolioProjectModel;
const baseline=JSON.parse(await readFile(new URL('./fixtures/language-content.json',import.meta.url))).document;
function existingPortfolio(){
 const doc=M.upgrade(upgradeProjects(baseline));
 doc.projects=doc.projects.filter(p=>p.id!=='silverex');delete doc.silverexDraftPrepared;
 return doc;
}
test('Silverex has three editable UGC slots directly after Holiday without altering existing portfolio data',()=>{
 const before=existingPortfolio(),snapshot=structuredClone(before),doc=upgradeProjects(before),silverex=doc.projects.find(p=>p.id==='silverex');
 assert.deepEqual(before,snapshot);
 assert.deepEqual(doc.projects.filter(p=>p.id!=='silverex'),before.projects);
 for(const field of Object.keys(before).filter(k=>k!=='projects'))assert.deepEqual(doc[field],before[field]);
 assert.equal(silverex.client,'Silverex');assert.equal(silverex.status,'draft');assert.equal(silverex.visibility,'both');
 assert.equal(silverex.videos.length,3);assert.equal(new Set(silverex.videos.map(v=>v.id)).size,3);
 assert.deepEqual(silverex.videos.map(v=>v.title.hr),['Silverex – video 1','Silverex – video 2','Silverex – video 3 (Silverex tuš)']);
 assert.equal(silverex.videos[2].title.en,'Silverex – video 3 (Silverex Shower)');
 assert(silverex.videos.every(v=>v.src===''&&v.poster===''&&v.types.length===1&&v.types[0]==='UGC'));
 const ordered=[...doc.projects].sort((a,b)=>a.order-b.order);
 assert.equal(ordered.findIndex(p=>p.id==='silverex'),ordered.findIndex(p=>p.id==='holiday-house-the-view')+1);
 assert.doesNotThrow(()=>M.validate(doc));
 assert(!M.publicDocument(doc).projects.some(p=>p.id==='silverex'));
});
test('two uploaded videos can be published while the third private slot stays ready for later upload',()=>{
 const doc=upgradeProjects(baseline),silverex=doc.projects.find(p=>p.id==='silverex');silverex.status='published';
 for(let i=0;i<2;i++){silverex.videos[i].src=baseline.videos[i].src;silverex.videos[i].poster='/viewing-videos/33f0e71d-f955-4d52-b154-dd6ed2a07090-first-frame.jpg';}
 const publicDoc=M.publicDocument(doc),visible=publicDoc.projects.find(p=>p.id==='silverex');
 assert.equal(visible.videos.length,2);assert.equal(silverex.videos.length,3);assert.equal(silverex.videos[2].src,'');
 assert.doesNotThrow(()=>M.validate(publicDoc,true));
 assert.deepEqual(upgradeProjects(doc).projects.find(p=>p.id==='silverex'),silverex);
 silverex.videos[2].src=baseline.videos[2].src;silverex.videos[2].poster=silverex.videos[0].poster;
 assert.equal(M.publicDocument(doc).projects.find(p=>p.id==='silverex').videos.length,3);
});
test('existing Silverex projects and later owner edits are never replaced or duplicated',()=>{
 const doc=existingPortfolio(),project=M.emptyProject();Object.assign(project,{id:'owner-silverex',client:' Silverex ',title:M.pair('Moj naslov','My title'),order:3});
 project.videos=[{...M.emptyVideo(),src:baseline.videos[0].src}];doc.projects.push(project);
 const updated=upgradeProjects(doc);assert.equal(updated.projects.length,doc.projects.length);assert.deepEqual(updated.projects.find(p=>p.id===project.id),project);
 const prepared=M.upgrade(upgradeProjects(baseline));prepared.projects.find(p=>p.id==='silverex').title.hr='Uređeni naslov';
 assert.deepEqual(upgradeProjects(prepared),prepared);
 prepared.projects=prepared.projects.filter(p=>p.id!=='silverex');assert(!upgradeProjects(prepared).projects.some(p=>p.id==='silverex'));
});
