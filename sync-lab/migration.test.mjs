import test from 'node:test'
import assert from 'node:assert/strict'
import {parse} from '../schema.js'
import {emptyState,cloudDecision,syncPass} from './sync-core.js'
import {prepareMigration,stageMigration} from './migration.js'
const session={uid:'alice',emailVerified:true}
const make=(id,notes='first')=>({id,title:'測試行程',owner:'local-v1',revision:1,original:[],working:[],notes})
const localBooks=[make('selected'),make('not-selected','do not upload')]
const prepared=prepareMigration(session,localBooks,['selected'])
const opts={session,prepared,localBooks,state:emptyState(),confirmed:true,backupDownloaded:true,newId:()=> 'alternate',newOperation:()=> 'migration-id'}
test('only selected book is backed up and staged, without mutating source',()=>{
 const backup=parse(JSON.parse(prepared.backup))
 assert.deepEqual(backup.map(x=>x.id),['selected'])
 assert.equal(backup[0].owner,undefined)
 assert.equal(backup[0].notes,'first')
 const staged=stageMigration(opts)
 assert.deepEqual(Object.keys(staged.state.outbox),['selected'])
 assert.equal(localBooks[0].owner,'local-v1')
 assert.deepEqual(opts.state,emptyState())
})
test('refuses no selection, missing backup or consent, wrong account and stale source',()=>{
 assert.throws(()=>prepareMigration(session,localBooks,[]),/explicit-selection/)
 for(const patch of [{confirmed:false},{backupDownloaded:false}])
  assert.throws(()=>stageMigration({...opts,...patch}),/backup-and-consent/)
 assert.throws(()=>stageMigration({...opts,session:{...session,uid:'bob'}}),/account-changed/)
 assert.throws(()=>stageMigration({...opts,localBooks:[make('selected','changed')]}),/local-book-changed/)
})
test('same content skips, conflicting content becomes separate book, never overwrite',()=>{
 const existing=book=>({cloud:{selected:{uid:session.uid,book,revision:1}},outbox:{},conflicts:{}})
 assert.equal(stageMigration({...opts,state:existing(make('selected'))}).results[0].action,'skip-identical')
 const staged=stageMigration({...opts,state:existing(make('selected','newer remote'))})
 assert.equal(staged.results[0].action,'preserve-both')
 assert.deepEqual(Object.keys(staged.state.outbox),['alternate'])
 assert.equal(staged.state.outbox.alternate.base,0)
 assert.equal(staged.state.cloud.selected.book.notes,'newer remote')
 const again=stageMigration({...opts,state:staged.state,newId:()=> 'different-id'})
 assert.deepEqual(Object.keys(again.state.outbox),['alternate'])
 assert.equal(again.results[0].action,'skip-identical-copy')
})
test('an import ID matching an object property is handled as normal data',async()=>{
 const localBooks=[make('__proto__')]
 const prepared=prepareMigration(session,localBooks,['__proto__'])
 const staged=stageMigration({...opts,localBooks,prepared,newOperation:()=> 'constructor'})
 const state=await syncPass(session,staged.state,{pull:async()=>[], push:async op=>cloudDecision(null,null,op,session.uid)})
 assert.equal(Object.hasOwn(state.cloud,'__proto__'),true)
 assert.equal(state.cloud.__proto__.book.id,'__proto__')
 assert.equal(Object.getPrototypeOf(state.cloud),Object.prototype)
})
