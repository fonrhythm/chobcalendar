// Separate from Schedule event submissions. A failed request never clears the draft.
export function createDramaIntake(call,getUser){
 return async ({id,kind,payload,seriesId=null})=>{
  if(getUser&&!await getUser())throw Object.assign(Error('请先登录后提交，已填写内容会保留'),{code:'LOGIN_REQUIRED'});
  if(!id||!['addition','correction'].includes(kind))throw Error('投稿类型或编号无效');
  if(kind==='correction'&&(!seriesId||!payload?.message?.trim()))throw Error('请填写纠错说明');
  return await call('chob_submit_drama',{request_id:id,submission_kind:kind,proposal:payload,target_series:seriesId});
 };
}
