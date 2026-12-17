import {loginEvent} from './auth-activity.js';
import {ADMIN_EMAIL,FEATURES,taipeiDay,dateOffset,summarizeActivity} from './operations-metrics.js';
const MEMBER_LIMIT=3000,DAY_LIMIT=6000,LOGIN_LIMIT=6000;
export const STATS_START='2026-12-14';
const count=n=>Number.isSafeInteger(n)&&n>=0;
const PRESENCE_WINDOW=5*60*1000,PRESENCE_THROTTLE=4*60*1000,ONLINE_LIMIT=1000;
const tsMs=value=>typeof value?.toMillis==='function'?value.toMillis():value instanceof Date?value.getTime():NaN;
export function countOnline(rows,now=Date.now()){
  return new Set(rows.filter(row=>{
    const age=now-tsMs(row?.updatedAt);
    return typeof row?.uid==='string'&&row.uid&&age>=0&&age<=PRESENCE_WINDOW;
  }).map(row=>row.uid)).size;
}
export function reconcileAuthStats(snapshot,today,observed,now=Date.now()){
 const recent=snapshot?.kind==='auth-aggregate-v2'&&count(snapshot.signedIn)&&count(snapshot.registered)&&
  snapshot.signedIn<=snapshot.registered&&count(snapshot.recentSignedIn)&&snapshot.recentSignedIn<=snapshot.signedIn&&
  /^\d{4}-\d{2}-\d{2}$/.test(snapshot.registrationCoverageStart)&&typeof snapshot.checkedAt==='string'&&
  Number.isFinite(Date.parse(snapshot.checkedAt))&&Date.parse(snapshot.checkedAt)<=now+120000&&
  now-Date.parse(snapshot.checkedAt)<36*3600000&&snapshot.registrations&&snapshot.latestLogins;
 const published=recent?snapshot:null;
 const through=published?taipeiDay(new Date(published.checkedAt)):null;
 const known=(map,day)=>count(map?.[day])?map[day]:0;
 const trend=observed.trend.filter(d=>d.day>=STATS_START).map(d=>{
  // Last sign-in supplies only a lower bound. Never sum with client activity:
  // the same UID may exist in both datasets.
  const lower=d.active;
  return {day:d.day,active:lower||null,
    newMembers:published&&d.day>=published.registrationCoverageStart&&d.day<=through?known(published.registrations,d.day):null};
 });
 const first=today.slice(0,7)+'-01';
 const month=published&&through.slice(0,7)===today.slice(0,7)&&
  published.registrationCoverageStart<=(first<STATS_START?STATS_START:first)?
  Object.entries(published.registrations).reduce((n,[day,v])=>n+(day>=first&&day<=through&&count(v)?v:0),0):null;
 return {authReady:!!published,registered:published?.registered??null,
  signedIn:published?Math.max(published.signedIn,observed.verifiedSignedIn||0):observed.verifiedSignedIn||null,checkedAt:published?.checkedAt??null,
  newToday:through===today?known(published.registrations,today):null,newThisMonth:month,
  dailyActive:trend.at(-1)?.active??null, active30Days:observed.active30Days||null, booksCreated:observed.booksCreated||null,trend};
}

export function operationsFirestore({sdk,db,auth}){
 let cache=null, pending=null;
 const recentLoginEvents=new Set();
 const verified=()=>{
  const user=auth.currentUser;if(!user?.emailVerified)throw Error('verified-account-required');return user;
 };
 async function observeMember(){
  const user=verified(),uid=user.uid,day=taipeiDay();
  const member=sdk.doc(db,'avOperationsMembers',uid);
  return sdk.runTransaction(db,async tx=>{
    const known=await tx.get(member);
    if(auth.currentUser?.uid!==uid||!auth.currentUser?.emailVerified)throw Error('session-changed');
    if(!known.exists()){
      tx.set(member,{day,firstSeen:sdk.serverTimestamp()});
      cache=null;
    }
  });
 }
 async function record(feature,options={}){
  const user=verified(),uid=user.uid,day=taipeiDay();
  if(!FEATURES.includes(feature))throw Error('unknown-feature');
  const member=sdk.doc(db,'avOperationsMembers',uid);
  const activity=sdk.doc(db,'avOperationsActivity',day+'_'+uid);
  return sdk.runTransaction(db,async tx=>{
    const bookId=options.bookId;
    const receipt=bookId?sdk.doc(db,'users',uid,'avOperationsBookCreated',bookId):null;
    const bookRef=bookId?sdk.doc(db,'users',uid,'books',bookId):null;
    const [known,prior,bookSeen,synced]=await Promise.all([tx.get(member),tx.get(activity),
      receipt?tx.get(receipt):null,bookRef?tx.get(bookRef):null]);
    if(bookSeen?.exists())return true;
    if(bookRef&&!synced?.exists())return false;
    if(auth.currentUser?.uid!==uid)throw Error('session-changed');
    const old=prior.exists()?prior.data():{features:{},booksCreated:0,place:0};
    const book=options.bookCreated===true&&old.booksCreated<30;
    if(receipt&&!book)return false;
    if(prior.exists()&&known.exists()&&!book&&old.features[feature]===true)return;
    if(!known.exists())tx.set(member,{day,firstSeen:sdk.serverTimestamp()});
    tx.set(activity,{uid,day,features:{...old.features,[feature]:true},
      booksCreated:old.booksCreated+(book?1:0),place:book&&options.place>0?options.place:old.place,
      updatedAt:sdk.serverTimestamp()});
    if(receipt)tx.set(receipt,{recordedAt:sdk.serverTimestamp()});
    return true;
  });
 }
 async function touchPresence(){
  const user=verified(),uid=user.uid,day=taipeiDay();
  const activity=sdk.doc(db,'avOperationsActivity',day+'_'+uid);
  return sdk.runTransaction(db,async tx=>{
    const existing=await tx.get(activity);
    if(auth.currentUser?.uid!==uid||!auth.currentUser?.emailVerified||!existing.exists())return false;
    const row=existing.data(),age=Date.now()-tsMs(row.updatedAt);
    if(Number.isFinite(age)&&age<PRESENCE_THROTTLE)return true;
    tx.set(activity,{...row,updatedAt:sdk.serverTimestamp()});
    return true;
  });
 }
 async function onlineNow(){
  const user=verified();
  if(user.email?.toLowerCase()!==ADMIN_EMAIL)throw Error('admin-required');
  const start=new Date(Date.now()-PRESENCE_WINDOW);
  const recent=await sdk.getDocsFromServer(sdk.query(sdk.collection(db,'avOperationsActivity'),
    sdk.where('updatedAt','>=',start),sdk.limit(ONLINE_LIMIT+1)));
  if(auth.currentUser?.uid!==user.uid||!auth.currentUser?.emailVerified)throw Error('session-changed');
  const at=Date.now();
  return {count:recent.size>ONLINE_LIMIT?null:countOnline(recent.docs.map(d=>d.data()),at),at};
 }
 async function recordVerifiedLogin(method,device){
  const user=verified();
  const {claims}=await sdk.getIdTokenResult(user);
  if(auth.currentUser?.uid!==user.uid||!auth.currentUser?.emailVerified)return false;
  const event=loginEvent({user,claims,method,device});
  if(!event||recentLoginEvents.has(event.key))return false;
  recentLoginEvents.add(event.key);
  try{
    await sdk.runTransaction(db,async tx=>{
      if(auth.currentUser?.uid!==user.uid)throw Error('session-changed');
      tx.set(sdk.doc(db,'avOperationsLogins',event.key),{...event.data,recordedAt:sdk.serverTimestamp()});
    });
    cache=null;
  }catch(e){recentLoginEvents.delete(event.key);throw e;}
  return true;
 }
 const readSource=async(load)=>{
  let timer;
  try{
    const data=await Promise.race([Promise.resolve().then(load),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Object.assign(Error('timeout'),{code:'deadline-exceeded'})),7500);
    })]);
    return {data,state:'ready'};
  }catch(e){
    const code=String(e?.code||'').split('/').at(-1);
    return {data:null,state:['permission-denied','unavailable','failed-precondition','deadline-exceeded','resource-exhausted','unauthenticated'].includes(code)?code:'read-failed'};
  }finally{clearTimeout(timer)}
 };
 async function report(){
  const user=verified();
  if(user.email?.toLowerCase()!==ADMIN_EMAIL)throw Error('admin-required');
  const today=taipeiDay();
  if(cache?.uid===user.uid&&cache.today===today&&Date.now()-cache.at<90000)return cache.result;
  if(pending?.uid===user.uid)return pending.promise;
  const promise=(async()=>{
    const [m,a,s,l,presence]=await Promise.all([
      readSource(()=>sdk.getDocsFromServer(sdk.query(sdk.collection(db,'avOperationsMembers'),sdk.limit(MEMBER_LIMIT+1)))),
      readSource(()=>sdk.getDocsFromServer(sdk.query(sdk.collection(db,'avOperationsActivity'),sdk.where('day','>=',dateOffset(today,-29)),sdk.where('day','<=',today),sdk.limit(DAY_LIMIT+1)))),
      readSource(()=>sdk.getDocFromServer(sdk.doc(db,'avOperationsActivity','_auth_live')).then(d=>d.data())),
      readSource(()=>sdk.getDocsFromServer(sdk.query(sdk.collection(db,'avOperationsLogins'),
        sdk.where('authTime','>=',Math.floor(Date.parse(dateOffset(today,-29)+'T00:00:00+08:00')/1000)),sdk.limit(LOGIN_LIMIT+1)))),
      readSource(()=>onlineNow())
    ]);
    const [members,days,snapshot,logins]=[m.data,a.data,s.data,l.data];
    const memberLimit=members?.size>MEMBER_LIMIT, activityLimit=days?.size>DAY_LIMIT, loginLimit=logins?.size>LOGIN_LIMIT;
    if(auth.currentUser?.uid!==user.uid||!auth.currentUser?.emailVerified||auth.currentUser.email?.toLowerCase()!==ADMIN_EMAIL)throw Error('session-changed');
    const activeRows=days&&!activityLimit?days.docs.map(d=>d.data()).filter(Boolean):[];
    const observed=summarizeActivity(activeRows,today,[]);
    const loginRows=(logins?.docs.map(d=>d.data()).filter(d=>d?.uid&&d.email&&Number.isSafeInteger(d.authTime)&&d.authTime>0&&d.authTime<8640000000000)??[])
      .sort((a,b)=>b.authTime-a.authTime);
    observed.verifiedSignedIn=new Set(loginRows.map(d=>d.uid)).size;
    const summaryByUid=new Map();
    for(const a of activeRows){
      const row=summaryByUid.get(a.uid)??{lastActive:null,books30:0};
      if(!row.lastActive||a.day>row.lastActive)row.lastActive=a.day;
      row.books30+=Number.isSafeInteger(a.booksCreated)&&a.booksCreated>0?a.booksCreated:0;
      summaryByUid.set(a.uid,row);
    }
    const history=(logins?.size>LOGIN_LIMIT?[]:loginRows.slice(0,100)).map(d=>({...d,...summaryByUid.get(d.uid)}));
    const metrics=reconcileAuthStats(snapshot,today,observed);
    const sources={auth:s.state==='ready'&&!metrics.authReady?'not-ready':s.state,
      members:memberLimit?'limit':m.state,activity:activityLimit?'limit':a.state,
      logins:loginLimit?'limit':l.state,online:presence.data&&presence.data.count==null?'limit':presence.state};
    const result={...observed,...metrics,
      everUsed:members&&!memberLimit?members.size:null,online:presence.data?.count??null,onlineAt:presence.data?.at??null,
      today,sources,activityReady:!!days&&!activityLimit,loginLedgerReady:!!logins&&!loginLimit,history,historyLimited:(logins?.size??0)>100,
      partial:!!(memberLimit||activityLimit||loginLimit)};
    if(Object.values(sources).every(v=>v==='ready'))cache={uid:user.uid,today,at:Date.now(),result};
    return result;
  })();
  pending={uid:user.uid,promise};
  try{return await promise;}finally{if(pending?.promise===promise)pending=null;}
 }
 return {observeMember,record,touchPresence,onlineNow,recordVerifiedLogin,report};
}
