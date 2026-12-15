import {test} from 'node:test'
import assert from 'node:assert/strict'
import {inviteCode,inviteHash,inviteLink,inviteMessage,lineInvite} from '../short-invite.js'
import {decodeLink,encodeLink} from '../share-link.js'

test('short invitation includes only a random 32-character fragment',()=>{
  const codes=new Set(Array.from({length:100},inviteCode))
  assert.equal(codes.size,100)
  for(const code of codes){
    const value=new URL(inviteLink('https://example.test/av/?ignored=1#trip=old',code))
    assert.equal(value.pathname,'/av/')
    assert.equal(value.search,'')
    assert.equal(inviteHash(value.hash),code)
    assert.equal(value.hash.length,35)
  }
  assert.equal(inviteHash('#s=K8M2X9'),'')
  assert.equal(inviteHash('#trip=legacy'),'')
})

test('LINE message contains brand, title, dates, role and short link',()=>{
  const href=inviteLink('https://example.test/av/',inviteCode())
  const book={title:'關西測試本',request:{start:'2026-12-24',end:'2027-01-01'}}
  const message=inviteMessage(book,'editor',href)
  assert.deepEqual(message.split('\n'),
    ['AURELIA VOYAGE',book.title,'2026-12-24 ～ 2027-01-01','邀請共同編輯',href])
  const share=new URL(lineInvite(message))
  assert.equal(share.origin,'https://line.me')
  assert.equal(share.searchParams.get('text'),message)
  assert.match(inviteMessage(book,'viewer',href),/邀請觀看/)
})

test('legacy compressed links can still be read',async()=>{
  const snapshot={kind:'aurelia-trip',schema:1,book:{title:'獨立測試'}}
  const oldLink=await encodeLink(snapshot,'https://example.test/av/')
  assert.deepEqual(await decodeLink(new URL(oldLink).hash),snapshot)
})
