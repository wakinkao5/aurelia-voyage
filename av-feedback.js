import {ADMIN_EMAIL,taipeiDay} from './sync-lab/operations-metrics.js';

export const feedbackCategories=Object.freeze([
 ['destination','新增國家或城市'],['place','新增景點或特色商店'],['correction','景點資料或照片修正'],
 ['tool','新增旅遊工具'],['feature','新增或改善系統功能'],['bug','系統錯誤或操作問題'],['other','其他意見與建議']
]);
export const feedbackStatuses=Object.freeze([
 ['pending','待處理'],['active','處理中'],['done','已完成'],['declined','暫不採納']
]);
const categories=new Map(feedbackCategories),statuses=new Map(feedbackStatuses);
const REPORT_LIMIT=300,SELF_LIMIT=25;
const idPattern=/^[a-f0-9]{32}$/;
const rowPattern=/^[A-Za-z0-9_-]{1,128}_[a-f0-9]{32}$/;
const taipeiTime=new Intl.DateTimeFormat('zh-TW',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Taipei'});
const displayTime=ts=>{const d=ts?.toDate?.();return d instanceof Date && Number.isFinite(+d)?taipeiTime.format(d):'時間暫缺';};
const descending=(a,b)=>(b.createdAt?.toMillis?.()??0)-(a.createdAt?.toMillis?.()??0)||a.id.localeCompare(b.id);
export function normalizeFeedback(input){
 const selected=input?.categories, message=typeof input?.message==='string'?input.message.trim():'';
 if(!Array.isArray(selected)||!selected.length||selected.length>feedbackCategories.length||
    new Set(selected).size!==selected.length||!selected.every(id=>categories.has(id)))throw Error('feedback-category');
 if(!message||message.length>2000)throw Error('feedback-message');
 if(typeof input?.wantsReply!=='boolean')throw Error('feedback-reply');
 return {categories:feedbackCategories.map(([id])=>id).filter(id=>selected.includes(id)),message,wantsReply:input.wantsReply};
}

export function feedbackFirestore({sdk,db,auth}){
 const coll='avFeedback', guard='avFeedbackLimits', notes='avFeedbackNotes';
 function identity(admin=false){
   const user=auth.currentUser,email=user?.email?.trim().toLowerCase();
   if(!user?.emailVerified||!email||email.length>254)throw Error('verified-account-required');
   if(admin&&email!==ADMIN_EMAIL)throw Error('admin-required');
   return {uid:user.uid,email};
 }
 function same(user,admin=false){if(identity(admin).uid!==user.uid)throw Error('session-changed');}
 function dataRows(result,cap){
   const rows=result.docs.map(d=>({...d.data(),id:d.id})).sort(descending);
   return {rows:rows.slice(0,cap),partial:rows.length>cap};
 }
 function safeId(id){if(typeof id!=='string'||!idPattern.test(id))throw Error('feedback-id');return id;}
 function safeRow(id){if(typeof id!=='string'||!rowPattern.test(id))throw Error('feedback-id');return id;}
 async function submit(input,id=crypto.randomUUID().replaceAll('-','')){
   const user=identity(),item=normalizeFeedback(input);
   const key=sdk.doc(db,guard,user.uid),target=sdk.doc(db,coll,safeRow(user.uid+'_'+safeId(id)));
   return sdk.runTransaction(db,async tx=>{
     const [prior,already]=await Promise.all([tx.get(key),tx.get(target)]);
     same(user);
     if(already.exists()){
       const old=already.data();
       if(old.ownerUid!==user.uid||old.message!==item.message||old.wantsReply!==item.wantsReply||
          JSON.stringify(old.categories)!==JSON.stringify(item.categories))throw Error('feedback-id');
       return id;
     }
     const old=prior.data(),day=taipeiDay();
     if(old?.day===day&&old.count>=5)throw Error('feedback-day-limit');
     if(old?.at?.toMillis?.()>Date.now()-60000)throw Error('feedback-rate-limit');
     if(old?.lastId){
       const prev=await tx.get(sdk.doc(db,coll,safeRow(user.uid+'_'+safeId(old.lastId))));
       same(user);
       if(prev.exists()&&old.at?.toMillis?.()>Date.now()-86400000&&prev.data().message===item.message&&
          prev.data().wantsReply===item.wantsReply&&JSON.stringify(prev.data().categories)===JSON.stringify(item.categories))throw Error('feedback-duplicate');
     }
     tx.set(key,{lastId:id,day,count:old?.day===day?old.count+1:1,at:sdk.serverTimestamp()});
     tx.set(target,{...item,ownerUid:user.uid,email:user.email,createdAt:sdk.serverTimestamp(),updatedAt:sdk.serverTimestamp(),state:'pending'});
     return id;
   });
 }
 async function mine(){
   const user=identity();
   const data=await sdk.getDocsFromServer(sdk.query(sdk.collection(db,coll),sdk.where('ownerUid','==',user.uid),sdk.limit(SELF_LIMIT+1)));
   same(user);return dataRows(data,SELF_LIMIT);
 }
 async function report(){
   const user=identity(true);
   const data=await sdk.getDocsFromServer(sdk.query(sdk.collection(db,coll),sdk.limit(REPORT_LIMIT+1)));
   same(user,true);return dataRows(data,REPORT_LIMIT);
 }
 async function readNote(id){
   const user=identity(true);
   const data=await sdk.getDocFromServer(sdk.doc(db,notes,safeRow(id)));
   same(user,true);return data.data()?.note??'';
 }
 async function update(id,state,note){
   const user=identity(true);
   if(!statuses.has(state)||typeof note!=='string'||note.length>2000)throw Error('feedback-update');
   const target=sdk.doc(db,coll,safeRow(id)),ops=sdk.doc(db,notes,id);
   return sdk.runTransaction(db,async tx=>{
     const [current,stored]=await Promise.all([tx.get(target),tx.get(ops)]);
     same(user,true);
     if(!current.exists())throw Error('feedback-missing');
     if(current.data().state!==state)tx.update(target,{state,updatedAt:sdk.serverTimestamp()});
     if((stored.data()?.note??'')!==note)tx.set(ops,{note,updatedAt:sdk.serverTimestamp()});
   });
 }
 return {submit,mine,report,readNote,update};
}

// Never interpret user text as HTML. All inserted text uses text nodes.
function node(tag,attrs={},...children){
 const e=document.createElement(tag);
 for(const [key,value] of Object.entries(attrs)){
   if(value==null||value===false)continue;
   if(key==='text')e.textContent=value;
   else if(key==='value')e.value=value;
   else e.setAttribute(key,value===true?'':String(value));
 }
 for(const c of children.flat(Infinity))if(c!=null&&c!==false)e.append(c instanceof Node?c:document.createTextNode(String(c)));
 return e;
}
const paragraph=(text,attrs={})=>node('p',attrs,text);
const feedbackProblems={
 'feedback-category':'請至少選擇一項意見分類。',
 'feedback-message':'請填寫詳細說明，最多 2,000 字。',
 'feedback-day-limit':'今天已送出 5 則回饋，請明天再試。',
 'feedback-rate-limit':'為避免重複提交，請至少等候 1 分鐘再試。',
 'feedback-duplicate':'同一則回饋已收到，不用再送一次。',
 'verified-account-required':'請先登入並驗證 Email。',
 'offline':'請連上網路後再送出。',
 'permission-denied':'無法送出。請確認登入狀態，若剛提交請稍候再試。'
};
const messageFor=e=>feedbackProblems[e?.code||e?.message]||'暫時無法送出，請稍後再試。';
const names=row=>(row.categories??[]).map(id=>categories.get(id)).filter(Boolean).join('、');
const stateName=row=>statuses.get(row.state)??'狀態待確認';
const ownCard=row=>node('details',{class:'av-feedback-row'},
 node('summary',{},names(row)+'｜'+stateName(row)),
 paragraph(displayTime(row.createdAt),{class:'av-feedback-meta'}),paragraph(row.message,{class:'av-feedback-message'}));

export function renderFeedback({runtime}={}){
 const section=node('section',{class:'av-feedback card','aria-labelledby':'av-feedback-title'},
   node('h1',{id:'av-feedback-title'},'意見回饋'));
 const uid=runtime?.current?.()?.uid,email=runtime?.email;
 if(!uid||!email||!runtime?.feedback){
   section.append(paragraph('登入並驗證 Email 後，即可送出意見及查看自己的回饋。'));return section;
 }
 const api=runtime.feedback,current=()=>section.isConnected&&runtime.current()?.uid===uid;
 const details=node('textarea',{name:'feedback-message',maxlength:2000,required:true,rows:5,placeholder:'例如：哪一頁、遇到什麼問題？希望怎麼改善？'});
 const fields=feedbackCategories.map(([id,title])=>({id,title,check:node('input',{type:'checkbox',name:'feedback-category',value:id})}));
 const reply=node('input',{type:'checkbox',name:'feedback-reply'});
 const submit=node('button',{type:'submit',class:'primary'},'送出意見');
 const status=paragraph('',{role:'status','aria-live':'polite'});
 const own=node('details',{class:'av-feedback-self'},node('summary',{},'查看我送出的回饋'));
 const ownContent=node('div',{});own.append(ownContent);
 const form=node('form',{class:'av-feedback-form'},
   node('fieldset',{class:'av-feedback-categories','aria-describedby':'av-feedback-category-note'},
     node('legend',{},'意見分類（至少選一項）'),
     paragraph('可複選。',{id:'av-feedback-category-note',class:'av-feedback-meta'}),
     node('div',{class:'av-feedback-checks'},fields.map(({title,check})=>node('label',{},check,title)))),
   node('label',{class:'av-feedback-field'},'詳細說明（必填）',details),
   node('label',{class:'av-feedback-field'},'聯絡 Email',node('input',{type:'email',value:email,readonly:true})),
   node('label',{class:'av-feedback-opt'},reply,'希望收到處理結果或回覆'),
   paragraph('目前僅接受文字回饋，請勿提交密碼、付款資訊或其他敏感資料。',{class:'av-feedback-meta'}),
   submit,status);
 let inFlight=false, attempt=null, once=false;
 async function loadMine(){
   ownContent.replaceChildren(paragraph('讀取中…',{role:'status'}));
   try{
     const {rows,partial}=await api.mine();if(!current())return;
     ownContent.replaceChildren(...(rows.length?rows.map(ownCard):[paragraph('目前沒有回饋。')]));
     if(partial)ownContent.append(paragraph('目前只顯示部分紀錄。',{class:'av-feedback-meta'}));
   }catch{if(current()){once=false;ownContent.replaceChildren(paragraph('暫時無法讀取，請連線後重新展開。',{role:'alert'}));}}
 }
 own.addEventListener('toggle',()=>{if(own.open&&!once){once=true;void loadMine();}});
 form.addEventListener('submit',async event=>{
   event.preventDefault();if(inFlight||!current())return;
   let item;
   try{item=normalizeFeedback({categories:fields.filter(f=>f.check.checked).map(f=>f.id),message:details.value,wantsReply:reply.checked});
     if(!navigator.onLine)throw Error('offline');}
   catch(error){status.textContent=messageFor(error);(error.message==='feedback-category'?fields[0].check:details).focus();return;}
   const signature=JSON.stringify(item);
   if(attempt?.signature!==signature)attempt={signature,id:crypto.randomUUID().replaceAll('-','')};
   inFlight=true;submit.disabled=true;status.textContent='傳送中…';
   try{
     await api.submit(item,attempt.id);
     if(!current())return;
     form.reset();form.querySelector('input[type=email]').value=email;attempt=null;
     status.textContent='感謝您的寶貴建議，我們已收到您的意見，並將作為 AV 持續改善的參考。';
     once=false;if(own.open){once=true;void loadMine();}
   }catch(error){if(current())status.textContent=messageFor(error);}
   finally{if(current()){inFlight=false;submit.disabled=false;}}
 });
 section.append(paragraph('想新增旅遊內容、回報資料錯誤或改善操作？讓我們知道。'),form,own);
 return section;
}

export function renderFeedbackAdmin({runtime}={}){
 const section=node('section',{class:'av-feedback av-feedback-admin av-ops-section','aria-labelledby':'av-feedback-admin-title'});
 const uid=runtime?.current?.()?.uid,api=runtime?.feedback;
 if(!uid||runtime?.email?.toLowerCase()!==ADMIN_EMAIL||!api){section.hidden=true;return section;}
 const current=()=>section.isConnected&&runtime.current()?.uid===uid&&runtime.email?.toLowerCase()===ADMIN_EMAIL;
 const summary=node('div',{class:'av-feedback-category-counts'});
 const totals=node('dl',{class:'av-feedback-status-grid','aria-label':'意見處理狀態統計','aria-live':'polite'});
 const statusCells=new Map(feedbackStatuses.map(([code,label])=>{
   const value=node('dd',{},'—');
   totals.append(node('div',{class:'av-feedback-status-card','data-state':code},node('dt',{},label),value));
   return [code,value];
 }));
 const select=node('select',{'aria-label':'依狀態篩選'},
   node('option',{value:''},'全部狀態'),feedbackStatuses.map(([code,label])=>node('option',{value:code},label)));
 const category=node('select',{'aria-label':'依分類篩選'},
   node('option',{value:''},'全部分類'),feedbackCategories.map(([code,label])=>node('option',{value:code},label)));
 const refresh=node('button',{type:'button',class:'av-feedback-refresh','aria-label':'重新整理會員意見'},'重新整理');
 const body=node('div',{class:'av-feedback-list'});
 const hint=paragraph('',{role:'status',class:'av-feedback-meta'});
 const stats=node('details',{},node('summary',{},'各分類件數'),summary);
 const filters=node('div',{class:'av-feedback-filters'},
   node('label',{},'狀態',select),node('label',{},'分類',category));
 const titleBar=node('div',{class:'av-feedback-admin-header'},node('h2',{id:'av-feedback-admin-title'},'會員意見管理'),refresh);
 section.append(titleBar,totals,filters,hint,stats,body);
 let rows=[],loading=false,loaded=false;
 function preview(row){
   const title=node('summary',{},stateName(row)+'｜'+names(row)+'｜'+displayTime(row.createdAt));
   const panel=node('details',{class:'av-feedback-row'},title,
     paragraph('聯絡 Email：'+row.email+'｜'+(row.wantsReply?'希望收到回覆':'未要求回覆'),{class:'av-feedback-meta'}),
     paragraph(row.message,{class:'av-feedback-message'}));
   const note=node('textarea',{maxlength:2000,rows:3,placeholder:'僅站長可以看到'});
   const statusPick=node('select',{},feedbackStatuses.map(([key,label])=>node('option',{value:key},label)));
   statusPick.value=row.state;
   const save=node('button',{type:'submit',class:'primary'},'儲存處理結果');save.disabled=true;
   const state=paragraph('備註尚未讀取。',{role:'status'});
   note.disabled=true; statusPick.disabled=true;
   let checked=false, saving=false;
   panel.addEventListener('toggle',async ()=>{
      if(!panel.open||checked)return;
      checked=true; state.textContent='讀取內部備註中…';
      try{const value=await api.readNote(row.id);if(current()&&panel.isConnected){note.value=value;note.disabled=false;statusPick.disabled=false;save.disabled=false;state.textContent='';}}
      catch{if(current()&&panel.isConnected){checked=false;state.textContent='暫時無法讀取備註。請收合後重開。';}}
   });
   const editor=node('form',{class:'av-feedback-form'},
     node('label',{class:'av-feedback-field'},'處理狀態',statusPick),node('label',{class:'av-feedback-field'},'站長內部備註',note),save,state);
   editor.addEventListener('submit',async event=>{
     event.preventDefault();if(!checked||saving||!current())return;
     saving=true;save.disabled=true;state.textContent='儲存中…';
     const nextStatus=statusPick.value,nextNote=note.value; note.disabled=true;statusPick.disabled=true;
     try{
       await api.update(row.id,nextStatus,nextNote);
       if(!current()||!panel.isConnected)return;
       row.state=nextStatus;title.textContent=stateName(row)+'｜'+names(row)+'｜'+displayTime(row.createdAt);
       counts();
       if(select.value&&row.state!==select.value)draw();
       else state.textContent='已儲存。';
     }catch{if(current()&&panel.isConnected)state.textContent='無法儲存，請確認網路及站長權限。';}
     finally{if(current()&&panel.isConnected){saving=false;save.disabled=false;note.disabled=false;statusPick.disabled=false;}}
   });
   panel.append(editor);return panel;
 }
 function counts(){
   for(const [state,cell] of statusCells)cell.textContent=String(rows.filter(r=>r.state===state).length);
   summary.replaceChildren(...feedbackCategories.map(([id,label])=>node('span',{},label+' '+rows.filter(r=>r.categories?.includes(id)).length+' 件')));
 }
 function draw(){
   if(!loaded)return;
   const shown=rows.filter(r=>(!select.value||r.state===select.value)&&(!category.value||r.categories?.includes(category.value)));
   body.replaceChildren(...(shown.length?shown.map(preview):[paragraph(rows.length?'目前沒有符合條件的意見。':'目前沒有會員意見。',{class:'av-feedback-admin-empty'})]));
 }
 async function load(){
   if(loading||!current())return;
   loading=true;refresh.disabled=true;hint.textContent='讀取中…';
   try{
     const result=await api.report();if(!current())return;
     rows=result.rows;loaded=true;counts();draw();
     hint.textContent=result.partial?'只顯示部分回饋，件數為本次載入的統計。':'共 '+rows.length+' 件意見。分類可複選，件數可能重疊。';
   }catch{if(current())hint.textContent='無法讀取意見，請確認網路及站長權限後重試。';}
   finally{if(current()){loading=false;refresh.disabled=false;}}
 }
 refresh.addEventListener('click',()=>void load());
 [select,category].forEach(x=>x.addEventListener('change',draw));
 queueMicrotask(()=>void load());return section;
}
