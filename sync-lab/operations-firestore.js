import {ADMIN_EMAIL,FEATURES,taipeiDay,dateOffset,summarizeActivity} from './operations-metrics.js';
const MEMBER_LIMIT=3000,DAY_LIMIT=6000;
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
      sdk.getDocFromServer(sdk.doc(db,'avOperationsActivity','_auth_snapshot')).then(d=>d.data()).catch(()=>null)
    ]);
    if(auth.currentUser?.uid!==user.uid||!auth.currentUser?.emailVerified||auth.currentUser.email?.toLowerCase()!==ADMIN_EMAIL)throw Error('session-changed');
    const validSnapshot=snapshot?.kind==='auth-aggregate-v1'&&Number.isSafeInteger(snapshot.signedIn)&&snapshot.signedIn>=0&&
      Number.isSafeInteger(snapshot.registered)&&snapshot.registered>=snapshot.signedIn&&
      typeof snapshot.checkedAt==='string'&&Number.isFinite(Date.parse(snapshot.checkedAt));
    const authSnapshot=validSnapshot?{signedIn:snapshot.signedIn,registered:snapshot.registered,checkedAt:snapshot.checkedAt}:null;
    const result={authSnapshot,observedMembers:members.size,...summarizeActivity(days.docs.map(d=>d.data()),today,members.docs.map(d=>d.data())),
      today,partial:members.size>MEMBER_LIMIT||days.size>DAY_LIMIT};
    cache={uid:user.uid,today,at:Date.now(),result};return result;
  })();
  pending={uid:user.uid,promise};
  try{return await promise;}finally{if(pending?.promise===promise)pending=null;}
 }
 return {observeMember,record,report};
}
