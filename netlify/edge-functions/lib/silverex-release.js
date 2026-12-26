import '../../../public/project-model.js';
const M=globalThis.PortfolioProjectModel;
const opts={type:'json',consistency:'strong'};
export const SILVEREX_RELEASE='silverex-two-videos-approved-v1';
const find=doc=>{
  const projects=(doc?.projects||[]).filter(p=>p.status!=='archived'&&(p.id==='silverex'||p.client?.trim().toLowerCase()==='silverex'));
  if(projects.length>1)throw Error('Ambiguous Silverex projects');
  return projects[0];
};
export async function releaseSilverex(primary,review,current){
  if(current.data.silverexRelease?.id===SILVEREX_RELEASE)return current;
  const snapshot=await review.getWithMetadata('state',opts);
  const candidates=[current.data.draft?.document,snapshot?.data.draft?.document,snapshot?.data.published?.document].map(find);
  const project=candidates.find(p=>p?.videos?.some(v=>v.src));
  const next=structuredClone(current.data);
  let status='not-found';
  if(project){
    const complete=project.videos.filter(v=>v.src);
    status='not-ready';
    if(complete.length>=2&&project.videos.length<=3){
      const prepared=structuredClone(project);prepared.status='published';
      const doc=next.published.document,holiday=doc.projects.find(p=>p.id==='holiday-house-the-view');
      if(!holiday)throw Error('Existing Holiday project is missing');
      const after=doc.projects.filter(p=>p.id!==holiday.id&&p.id!==prepared.id&&p.order>holiday.order).map(p=>p.order);
      prepared.order=after.length?(holiday.order+Math.min(...after))/2:holiday.order+1;
      const previousIndex=doc.projects.findIndex(p=>p.id===prepared.id);
      if(previousIndex>=0)doc.projects[previousIndex]=prepared;else doc.projects.push(prepared);
      next.published.document=M.publicDocument(doc);
      M.validate(next.published.document,true);
      for(const src of M.refs({projects:[prepared]})){
        if(!await primary.get('media/'+src.slice(7),opts)&&!await review.get('media/'+src.slice(7),opts))throw Error('Silverex file is incomplete');
      }
      if(!next.draft)next.draft={document:structuredClone(current.data.published.document),revision:0};
      const draftProject=find(next.draft.document);
      if(draftProject){
        // The selected primary draft wins. A review project is used only when it has no uploaded primary counterpart.
        Object.assign(draftProject,structuredClone(prepared));
      }else next.draft.document.projects.push(structuredClone(prepared));
      next.draft.document.silverexDraftPrepared=true;
      next.draft.revision=(next.draft.revision||0)+1;
      next.published.revision=(next.published.revision||0)+1;
      next.published.updatedAt=new Date().toISOString();status='published';
    }
  }
  if((await review.getWithMetadata('state',opts))?.etag!==snapshot?.etag)throw Error('Saved review changed during Silverex publication');
  next.silverexRelease={id:SILVEREX_RELEASE,status,at:new Date().toISOString()};
  await primary.setJSON('production-releases/'+SILVEREX_RELEASE+'/before/'+encodeURIComponent(current.etag),current.data,{onlyIfNew:true});
  const result=await primary.setJSON('state',next,{onlyIfMatch:current.etag});
  const fresh=await primary.getWithMetadata('state',opts);
  if(!result.modified&&fresh?.data.silverexRelease?.id!==SILVEREX_RELEASE)throw Error('Production changed during Silverex publication');
  return fresh;
}
