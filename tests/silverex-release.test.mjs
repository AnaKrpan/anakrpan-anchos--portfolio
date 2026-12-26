import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {releaseSilverex} from '../netlify/edge-functions/lib/silverex-release.js';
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
 const doc=upgradeProjects(baseline),h=doc.projects.find(p=>p.id==='holiday-house-the-view'),s=doc.projects.find(p=>p.id==='silverex');
 h.status='published';for(let i=0;i<2;i++){h.videos[i].src=baseline.videos[i].src;h.videos[i].poster='/viewing-videos/33f0e71d-f955-4d52-b154-dd6ed2a07090-first-frame.jpg';}
 const published=M.publicDocument(doc);
 const primary=new Store(),review=new Store();
 for(let i=0;i<2;i++){s.videos[i].src='/media/'+(i?'22222222-2222-4222-8222-222222222222':'11111111-1111-4111-8111-111111111111')+'.mp4';s.videos[i].poster=h.videos[0].poster;await primary.setJSON('media/'+s.videos[i].src.slice(7),{size:20,type:'video/mp4'});}
 doc.projects.find(p=>p.id==='jewelry-accessories').description.hr='PRIVATE CHANGE';
 await primary.setJSON('state',{published:{document:published,revision:92},draft:{document:doc,revision:108}});
 await review.setJSON('state',{});return {primary,review,s};
}
test('only approved Silverex is published with two videos, an intact third private slot and immutable backup',async()=>{
 const {primary,review,s}=await fixture(),before=await primary.getWithMetadata('state'),reviewBefore=await review.get('state');
 const result=await releaseSilverex(primary,review,before),doc=result.data.published.document,p=doc.projects.find(p=>p.id==='silverex');
 assert.equal(result.data.silverexRelease.status,'published');assert.equal(p.status,'published');assert.equal(p.videos.length,2);
 assert.equal(result.data.draft.document.projects.find(p=>p.id==='silverex').videos.length,3);assert.equal(result.data.draft.document.projects.find(p=>p.id==='silverex').videos[2].id,s.videos[2].id);
 assert.deepEqual(doc.projects.filter(p=>p.id!=='silverex'),before.data.published.document.projects);
 assert.deepEqual(result.data.draft.document.projects.filter(p=>p.id!=='silverex'),before.data.draft.document.projects.filter(p=>p.id!=='silverex'));
 for(const field of Object.keys(before.data.published.document).filter(k=>k!=='projects'))assert.deepEqual(doc[field],before.data.published.document[field]);
 const sorted=[...doc.projects].filter(p=>p.status==='published').sort((a,b)=>Number(b.featured)-Number(a.featured)||a.order-b.order);
 assert.equal(sorted[0].id,'holiday-house-the-view');assert.equal(sorted[1].id,'silverex');
 assert.deepEqual(await review.get('state'),reviewBefore);
 const backup=[...primary.values.entries()].find(([k])=>k.includes('/before/'));assert.deepEqual(backup[1].data,before.data);
 const writes=primary.writes;await releaseSilverex(primary,review,result);assert.equal(primary.writes,writes);
});
test('incomplete media never changes production state',async()=>{
 const {primary,review,s}=await fixture();primary.values.delete('media/'+s.videos[0].src.slice(7));
 const before=await primary.getWithMetadata('state');await assert.rejects(releaseSilverex(primary,review,before),/incomplete/);assert.deepEqual(await primary.getWithMetadata('state'),before);
});
test('a single saved video is not published by this two-video approval',async()=>{
 const {primary,review}=await fixture(),state=await primary.get('state');state.draft.document.projects.find(p=>p.id==='silverex').videos[1].src='';await primary.setJSON('state',state);
 const before=await primary.getWithMetadata('state'),result=await releaseSilverex(primary,review,before);
 assert.equal(result.data.silverexRelease.status,'not-ready');assert.deepEqual(result.data.published,before.data.published);assert.deepEqual(result.data.draft,before.data.draft);
});
