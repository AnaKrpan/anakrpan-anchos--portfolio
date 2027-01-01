import '../../../public/project-model.js';
const M=globalThis.PortfolioProjectModel;
const opts={type:'json',consistency:'strong'};
export const SHOWER_RELEASE='silverex-shower-owner-approved-v1';
const silverex=doc=>doc?.projects?.find(p=>p.id==='silverex');
const shower=v=>v.id==='silverex-video-3';
// Publish only the explicitly approved saved third slot. Never replace the two live videos.
export async function releaseSilverexShower(primary,review,current){
  if(current.data.silverexShowerRelease?.id===SHOWER_RELEASE)return current;
  const live=silverex(current.data.published?.document);
  if(!live||live.status!=='published')return current;
  const snapshot=await review.getWithMetadata('state',opts);
  const sources=[['production-draft',current.data.draft?.document],['preview-draft',snapshot?.data.draft?.document],['preview-published',snapshot?.data.published?.document]];
  let chosen=null;
  for(const [source,doc] of sources){const video=silverex(doc)?.videos?.find(v=>shower(v)&&v.src);if(video){chosen={source,video};break;}}
  const next=structuredClone(current.data);
  let status=live.videos.some(v=>shower(v)&&v.src)?'already-published':'not-found';
  if(status!=='already-published'&&chosen){
    const video=structuredClone(chosen.video);
    for(const src of [video.src,video.poster].filter(s=>s?.startsWith('/media/'))){
      if(!await primary.get('media/'+src.slice(7),opts)&&!await review.get('media/'+src.slice(7),opts))throw Error('Silverex shower upload is incomplete');
    }
    const project=silverex(next.published.document);
    if(project.videos.some(v=>v.src===video.src))throw Error('Shower source is already used by an existing Silverex slot');
    const index=project.videos.findIndex(shower);
    if(index>=0)project.videos[index]=video;else project.videos.push(video);
    next.published.document=M.publicDocument(next.published.document);M.validate(next.published.document,true);
    next.published.revision=(next.published.revision||0)+1;next.published.updatedAt=new Date().toISOString();
    const draft=silverex(next.draft?.document);
    if(draft&&!draft.videos.some(v=>shower(v)&&v.src===video.src)){
      const slot=draft.videos.findIndex(shower);if(slot>=0)draft.videos[slot]=structuredClone(video);else draft.videos.push(structuredClone(video));
      delete draft.reviewed;draft.needsReview=true;next.draft.revision=(next.draft.revision||0)+1;
    }
    status='published';
  }
  if((await review.getWithMetadata('state',opts))?.etag!==snapshot?.etag)throw Error('Preview changed during shower publication');
  next.silverexShowerRelease={id:SHOWER_RELEASE,status,...(status==='published'?{source:chosen.source}:{}),at:new Date().toISOString()};
  await primary.setJSON('production-releases/'+SHOWER_RELEASE+'/before/'+encodeURIComponent(current.etag),current.data,{onlyIfNew:true});
  const result=await primary.setJSON('state',next,{onlyIfMatch:current.etag});
  const fresh=await primary.getWithMetadata('state',opts);
  if(!result.modified&&fresh?.data.silverexShowerRelease?.id!==SHOWER_RELEASE)throw Error('Production changed during shower publication');
  return fresh;
}
