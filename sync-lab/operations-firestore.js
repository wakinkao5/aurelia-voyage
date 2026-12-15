import {ADMIN_EMAIL,FEATURES,taipeiDay,summarizeActivity} from './operations-metrics.js';
export function operationsFirestore({sdk,db,auth}) {
  const verified = () => {
    const user=auth.currentUser;
    if(!user?.emailVerified) throw Error('verified-account-required');
    return user;
  };
  async function record(feature) {
    const user=verified(), uid=user.uid, day=taipeiDay();
    if(!FEATURES.includes(feature)) throw Error('unknown-feature');
    const member=sdk.doc(db,'avOperationsMembers',uid);
    const activity=sdk.doc(db,'avOperationsMembers',uid,'avOperationsDays',day);
    await sdk.runTransaction(db,async tx=>{
      const existing=await tx.get(member);
      if(!existing.exists()) tx.set(member,{firstSeen:sdk.serverTimestamp()});
      tx.set(activity,{uid,day,features:{[feature]:true},updatedAt:sdk.serverTimestamp()},{merge:true});
    });
  }
  async function report() {
    const user=verified();
    if(user.email?.toLowerCase()!==ADMIN_EMAIL) throw Error('admin-required');
    const today=taipeiDay();
    const start=new Date(Date.parse(today+'T00:00:00Z')-29*86400000).toISOString().slice(0,10);
    const members=await sdk.getDocsFromServer(sdk.collection(db,'avOperationsMembers'));
    const rows=[];
    for(let i=0;i<members.docs.length;i+=10){
      const batch=await Promise.all(members.docs.slice(i,i+10).map(member=>sdk.getDocsFromServer(sdk.query(sdk.collection(db,'avOperationsMembers',member.id,'avOperationsDays'),sdk.where('day','>=',start),sdk.where('day','<=',today)))));
      for(const activity of batch)for(const doc of activity.docs)rows.push(doc.data());
    }
    if(auth.currentUser?.uid!==user.uid) throw Error('session-changed');
    return {observedMembers:members.size,...summarizeActivity(rows,today),today};
  }
  return {record,report};
}
