// SDK is injected. No production Firebase settings or automatic auth side effects.
export function emailAuth(sdk,auth,continueUrl){
  const settings=continueUrl ? {url:continueUrl,handleCodeInApp:false} : undefined
  const email=value=>String(value??'').trim()
  const identity=async()=>{
    const u=auth.currentUser
    if(!u)return null
    await sdk.reload(u)
    if(auth.currentUser?.uid!==u.uid)return null
    const token=await sdk.getIdTokenResult(u,true)
    if(auth.currentUser?.uid!==u.uid||!u.emailVerified||token.claims.email_verified!==true)return null
    return {uid:u.uid,emailVerified:true,signInProvider:token.signInProvider}
  }
  return {
    async register(address,password){
      const {user}=await sdk.createUserWithEmailAndPassword(auth,email(address),password)
      await sdk.sendEmailVerification(user,settings)
      return {verificationRequired:true}
    },
    async login(address,password){
      await sdk.signInWithEmailAndPassword(auth,email(address),password)
      return identity()
    },
    refresh:identity,
    resend:async()=>{
      if(!auth.currentUser||auth.currentUser.emailVerified)throw Error('unverified-account-required')
      await sdk.sendEmailVerification(auth.currentUser,settings)
    },
    reset:address=>sdk.sendPasswordResetEmail(auth,email(address),settings),
    logout:()=>sdk.signOut(auth)
  }
}
