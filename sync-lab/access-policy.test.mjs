import test from 'node:test'
import assert from 'node:assert/strict'
import {accessMode} from './access-policy.js'
test('no guest or unverified route to the authenticated application',()=>{
 for(const validatedSession of [undefined,{uid:'unknown',emailVerified:false},{uid:null,emailVerified:true}]){
  const out=accessMode({validatedSession,online:true,deviceCache:{uid:'prior',verifiedOnDevice:true}})
  assert.equal(out.view,'signin');assert.equal(out.features,false);assert.equal(out.legacyMigration,false)
 }
})
test('connected verified login, matching offline cache only, no offline cloud migration',()=>{
 const validatedSession={uid:'verified-a',emailVerified:true}
 assert.equal(accessMode({validatedSession,online:true}).canSync,true)
 assert.equal(accessMode({validatedSession,online:false}).features,false)
 assert.equal(accessMode({validatedSession,online:false,deviceCache:{uid:'other-account',verifiedOnDevice:true}}).features,false)
 const offline=accessMode({validatedSession,online:false,deviceCache:{uid:'verified-a',verifiedOnDevice:true}})
 assert.equal(offline.view,'application-offline');assert.equal(offline.canSync,false);assert.equal(offline.legacyMigration,false)
})
