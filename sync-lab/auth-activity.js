// Private event records; auth_time is a signed Firebase claim, never a browser clock.
const METHODS=new Set(['password','email-link']);
export const deviceKind=(ua='',width=1024,touches=0)=>(
 /iPad|Tablet/i.test(ua)||(/Macintosh/i.test(ua)&&touches>1)||(/Android/i.test(ua)&&!/Mobile/i.test(ua))
 ?'tablet':/iPhone|iPod|Mobile|Android/i.test(ua)||width<550?'phone':'computer');
export function loginEvent({user,claims,method,device,now=Date.now()}) {
 const authTime=claims?.auth_time, registered=Date.parse(user?.metadata?.creationTime||'');
 if(!user?.uid || !user.emailVerified || claims?.email_verified!==true ||
    claims.sub!==user.uid || claims.email!==user.email || !user.email || !METHODS.has(method) ||
    !Number.isSafeInteger(authTime)||authTime<=0||now/1000-authTime>300||authTime>now/1000+30)return null;
 return {key:user.uid+'_'+authTime,data:{uid:user.uid,email:user.email,authTime,method,
  device:['phone','tablet','computer'].includes(device)?device:'computer',
  createdMillis:Number.isFinite(registered)&&registered<=authTime*1000+999?registered:0}};
}
