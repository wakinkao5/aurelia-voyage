// Closed access by default for the next authenticated build. Never rely on this UI
// policy in lieu of server authorization, and never delete old local travel books.
export function accessMode({validatedSession,deviceCache,online}={}){
  const uid=validatedSession?.uid
  if(typeof uid!=='string'||!uid||validatedSession?.emailVerified!==true)
    return {view:'signin',features:false,canSync:false,legacyMigration:false}
  if(online===true)return {view:'application',features:true,canSync:true,legacyMigration:true}
  if(deviceCache?.uid===uid&&deviceCache?.verifiedOnDevice===true)
    return {view:'application-offline',features:true,canSync:false,legacyMigration:false}
  return {view:'connect-first',features:false,canSync:false,legacyMigration:false}
}
