import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {releaseSilverexShower} from '../netlify/edge-functions/lib/silverex-shower-release.js';
import {upgradeProjects} from '../netlify/edge-functions/lib/project-seeds.js';
const M=globalThis.PortfolioProjectModel;
class Store{
 values=new Map();version=0;writes=0;
 async get(k){return structuredClone(this.values.get(k)?.data??null);}
 async getWithMetadata(k){return structuredClone(this.values.get(k)??null);}
 async setJSON(k,data,o={}){const old=this.values.get(k);if(o.onlyIfNew&&old||o.onlyIfMatch&&o.onlyIfMatch!==old?.etag)return {modified:false};this.values.set(k,{data:structuredClone(data),etag:String(++this.version)});this.writes++;return {modified:true};}
}
async function fixture(){
 const baseline=JSON.parse(await readFile(new URL('./fixtures/language-content.json',import.meta.url))).document;
 const doc=upgradeProjects(baseline),s=doc.projects.find(p=>p.id==='silverex');s.status='published';
 for(let i=0;i<2;i++){s.videos[i].src=baseline.videos[i].src;s.videos[i].poster='/viewing-videos/33f0e71d-f955-4d52-b154-dd6ed2a07090-first-frame.jpg';}
 const published=M.publicDocument(doc),video=s.videos[2];video.src='/media/77777777-7777-4777-8777-777777777777.mp4';video.poster=s.videos[0].poster;
 const primary=new Store(),review=new Store();await primary.setJSON('state',{published:{document:published,revision:93},draft:{document:doc,revision:109}});
 await primary.setJSON('media/'+video.src.slice(7),{size:100,type:'video/mp4'});await review.setJSON('state',{});
 return {primary,review,video};
}
test('only the saved third Silverex video is added; the live first two videos and editor revision stay unchanged',async()=>{
 const {primary,review,video}=await fixture(),before=await primary.getWithMetadata('state');
 const result=await releaseSilverexShower(primary,review,before),doc=result.data.published.document;
 const old=before.data.published.document.projects.find(p=>p.id==='silverex'),p=doc.projects.find(p=>p.id==='silverex');
 assert.deepEqual(p,{...old,videos:[...old.videos,video]});
 assert.deepEqual(doc.projects.filter(p=>p.id!=='silverex'),before.data.published.document.projects.filter(p=>p.id!=='silverex'));
 assert.deepEqual(result.data.draft,before.data.draft);assert.equal(result.data.published.revision,94);
 assert.equal(result.data.silverexShowerRelease.source,'production-draft');
 const backup=[...primary.values.entries()].find(([k])=>k.includes('/before/'));assert.deepEqual(backup[1].data,before.data);
 const writes=primary.writes;await releaseSilverexShower(primary,review,result);assert.equal(primary.writes,writes);
});
test('a shower saved only in the preview is published without replacing unrelated private changes',async()=>{
 const {primary,review,video}=await fixture(),saved=await primary.get('state'),snapshot=structuredClone(saved.draft.document);
 saved.draft.document.projects.find(p=>p.id==='silverex').videos[2].src='';saved.draft.document.phone='PRIVATE PHONE EDIT';await primary.setJSON('state',saved);
 await review.setJSON('state',{draft:{document:snapshot,revision:5}});await review.setJSON('media/'+video.src.slice(7),{size:100});primary.values.delete('media/'+video.src.slice(7));
 const result=await releaseSilverexShower(primary,review,await primary.getWithMetadata('state'));
 assert.equal(result.data.silverexShowerRelease.source,'preview-draft');assert.equal(result.data.draft.document.phone,'PRIVATE PHONE EDIT');
 assert.equal(result.data.draft.document.projects.find(p=>p.id==='silverex').videos[2].src,video.src);assert.equal(result.data.draft.revision,110);
 assert.equal(result.data.published.document.phone,snapshot.phone);
});
test('missing media leaves the public and private state unchanged',async()=>{
 const {primary,review,video}=await fixture();primary.values.delete('media/'+video.src.slice(7));const before=await primary.getWithMetadata('state');
 await assert.rejects(releaseSilverexShower(primary,review,before),/incomplete/);assert.deepEqual(await primary.getWithMetadata('state'),before);
});
test('an unsaved third slot is never guessed from other uploads or automatically published later',async()=>{
 const {primary,review}=await fixture(),state=await primary.get('state');state.draft.document.projects.find(p=>p.id==='silverex').videos[2].src='';await primary.setJSON('state',state);
 const before=await primary.getWithMetadata('state'),result=await releaseSilverexShower(primary,review,before);
 assert.equal(result.data.silverexShowerRelease.status,'not-found');assert.deepEqual(result.data.published,before.data.published);assert.deepEqual(result.data.draft,before.data.draft);
});
