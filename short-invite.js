const codePattern=/^[a-f0-9]{32}$/
export const validInviteCode=code=>typeof code==='string'&&codePattern.test(code)
export const inviteHash=hash=>validInviteCode(hash?.slice(3))&&hash.startsWith('#s=')?hash.slice(3):''
export const inviteCode=()=>crypto.randomUUID().replaceAll('-','')

export function inviteLink(base,code){
  if(!validInviteCode(code))throw new Error('invalid-invite-code')
  const link=new URL(base)
  link.search=''
  link.hash='s='+code
  return link.href
}

export function inviteMessage(book,role,href){
  const dates=[book.request?.start,book.request?.end].filter(Boolean).filter((value,i,all)=>all.indexOf(value)===i)
  const date=dates.join(' ～ ')||
    (book.request?.days?'日期未定 · '+book.request.days+' 天':'日期未定')
  return ['AURELIA VOYAGE',book.title,date,role==='editor'?'邀請共同編輯':'邀請觀看',href].join('\n')
}

export const lineInvite=text=>'https://line.me/R/share?text='+encodeURIComponent(text)
