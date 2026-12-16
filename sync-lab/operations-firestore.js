import {ADMIN_EMAIL,FEATURES,taipeiDay,dateOffset,summarizeActivity} from './operations-metrics.js';
const MEMBER_LIMIT=3000,DAY_LIMIT=6000;
export const STATS_START='2026-12-14';
const count=n=>Number.isSafeInteger(n)&&n>=0;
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
  const lower=Math.max(d.active,known(published?.latestLogins,d.day));
  return {day:d.day,active:lower||null,
    newMembers:published&&d.day>=published.registrationCoverageStart&&d.day<=through?known(published.registrations,d.day):null};
 });
 const first=today.slice(0,7)+'-01';
 const month=published&&through.slice(0,7)===today.slice(0,7)&&
  published.registrationCoverageStart<=(first<STATS_START?STATS_START:first)?
  Object.entries(published.registrations).reduce((n,[day,v])=>n+(day>=first&&day<=through&&count(v)?v:0),0):null;
 return {authReady:!!published,registered:published?.registered??null,
  signedIn:published?.signedIn??null,checkedAt:published?.checkedAt??null,
  newToday:through===today?known(published.registrations,today):null,newThisMonth:month,
  dailyActive:trend.at(-1)?.active??null, active30Days:Math.max(observed.active30Days,
   published?.recentSignedIn??0)||null, booksCreated:observed.booksCreated||null,trend};
}

export function operationsFirestore({sdk,db,auth}){
 let cache=null, pending=null;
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
    const [known,prior]=await Promise.all([tx.get(member),tx.get(activity)]);
    if(auth.currentUser?.uid!==uid)throw Error('session-changed');
    const old=prior.exists()?prior.data():{features:{},booksCreated:0,place:0};
    const book=options.bookCreated===true&&old.booksCreated<30;
    if(prior.exists()&&known.exists()&&!book&&old.features[feature]===true)return;
    if(!known.exists())tx.set(member,{day,firstSeen:sdk.serverTimestamp()});
    tx.set(activity,{uid,day,features:{...old.features,[feature]:true},
      booksCreated:old.booksCreated+(book?1:0),place:book&&options.place>0?options.place:old.place,
      updatedAt:sdk.serverTimestamp()});
  });
 }
 async function report(){
  const user=verified();
  if(user.email?.toLowerCase()!==ADMIN_EMAIL)throw Error('admin-required');
  const today=taipeiDay();
  if(cache?.uid===user.uid&&cache.today===today&&Date.now()-cache.at<90000)return cache.result;
  if(pending?.uid===user.uid)return pending.promise;
  const promise=(async()=>{
    const [members,days,snapshot]=await Promise.all([
      sdk.getDocsFromServer(sdk.query(sdk.collection(db,'avOperationsMembers'),sdk.limit(MEMBER_LIMIT+1))),
      sdk.getDocsFromServer(sdk.query(sdk.collection(db,'avOperationsActivity'),sdk.where('day','>=',dateOffset(today,-29)),sdk.where('day','<=',today),sdk.limit(DAY_LIMIT+1))),
      sdk.getDocFromServer(sdk.doc(db,'avOperationsActivity','_auth_live')).then(d=>d.data()).catch(()=>null)
    ]);
    if(auth.currentUser?.uid!==user.uid||!auth.currentUser?.emailVerified||auth.currentUser.email?.toLowerCase()!==ADMIN_EMAIL)throw Error('session-changed');
    const observed=summarizeActivity(days.docs.map(d=>d.data()),today,members.docs.map(d=>d.data()));
    const result={...observed,...reconcileAuthStats(snapshot,today,observed),
      today,partial:members.size>MEMBER_LIMIT||days.size>DAY_LIMIT};
    cache={uid:user.uid,today,at:Date.now(),result};return result;
  })();
  pending={uid:user.uid,promise};
  try{return await promise;}finally{if(pending?.promise===promise)pending=null;}
 }
 return {observeMember,record,report};
}
