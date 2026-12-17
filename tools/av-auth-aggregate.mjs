import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
const publicFirebaseConfig=()=>readFileSync(new URL('../av-sync-config.js',import.meta.url),'utf8');
const START='2026-12-14';
const num=x=>typeof x==='string'&&/^\d{1,14}$/.test(x)?Number(x):null;
const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'});
const day=x=>fmt.format(new Date(x));
const inc=(o,d)=>o[d]=(o[d]??0)+1;
export function aggregate(users,writerUid,now=Date.now()){
 const today=day(now);
 const first=day(now-29*86400000);
 const regStart=START>day(now-35*86400000)?START:day(now-35*86400000);
 const a={kind:'auth-aggregate-v2',registered:0,signedIn:0,recentSignedIn:0,registrationCoverageStart:regStart,
  checkedAt:new Date(now).toISOString(),registrations:{},latestLogins:{}};
 const seen=new Set();
 for(const u of users){
  if(!u.localId||u.localId===writerUid||seen.has(u.localId)||!u.email)continue;
  seen.add(u.localId);a.registered++;
  const creation=num(u.createdAt),login=num(u.lastLoginAt);
  if(creation&&creation<=now&&day(creation)>=regStart)inc(a.registrations,day(creation));
  if(u.emailVerified===true&&login&&login<=now&&(!creation||login>=creation)){
   a.signedIn++;
   if(day(login)>=first)a.recentSignedIn++;
   if(day(login)>=first&&day(login)>=START&&day(login)<=today)inc(a.latestLogins,day(login));
  }
 }
 return a;
}
const encode=v=>typeof v==='string'?{stringValue:v}:Number.isInteger(v)?{integerValue:String(v)}:
 {mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,encode(x)]))}};
const required=k=>{const value=process.env[k];if(!value)throw Error('Missing '+k);return value};
const browserHeaders=t=>({Authorization:'Bearer '+t,'Content-Type':'application/json'});
async function request(url,options){
 const r=await fetch(url,{signal:AbortSignal.timeout(20000),...options});
 if(!r.ok)throw Error(new URL(url).pathname+' HTTP '+r.status);
 return r.json();
}
async function run(){
 const project=required('AV_FIREBASE_PROJECT');
 const config=publicFirebaseConfig();
 const apiKey=process.env.AV_FIREBASE_WEB_API_KEY || /\bapiKey:\s*['"]([\w-]+)['"]/.exec(config)?.[1];
 if(!apiKey||/\bprojectId:\s*['"]([\w-]+)['"]/.exec(config)?.[1]!==project)throw Error('Unexpected Firebase configuration');
 const writerEmail=required('AV_STATS_WRITER_EMAIL'),writerPassword=required('AV_STATS_WRITER_PASSWORD');
 const writer=await request('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='+encodeURIComponent(apiKey),
  {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:writerEmail,password:writerPassword,returnSecureToken:true})});
 if(!writer.idToken||!writer.localId||writer.localId!==required('AV_STATS_WRITER_UID'))throw Error('Writer identity mismatch');
 const path=encodeURIComponent(project);
 const access=execFileSync('gcloud',['auth','application-default','print-access-token'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
 if(!access)throw Error('No read-only Google access token');
 let cursor='', users=[], iterations=0;
 do{
  if(++iterations>30)throw Error('Auth page cap reached; refusing incomplete counts');
  const u=new URL('https://identitytoolkit.googleapis.com/v1/projects/'+path+'/accounts:batchGet');
  u.searchParams.set('maxResults','1000');
  u.searchParams.set('fields','nextPageToken,users(localId,createdAt,lastLoginAt,disabled,email,emailVerified)');if(cursor)u.searchParams.set('nextPageToken',cursor);
  const result=await request(u,{headers:browserHeaders(access)});
  if(result.users!=null&&!Array.isArray(result.users))throw Error('Unexpected Auth result');
  users.push(...(result.users??[]));cursor=result.nextPageToken??'';
 }while(cursor);
 const a=aggregate(users,writer.localId);
 const db='https://firestore.googleapis.com/v1/projects/'+path+'/databases/(default)/documents/avOperationsActivity/_auth_live';
 const claim=JSON.parse(Buffer.from(writer.idToken.split('.')[1],'base64url').toString('utf8'));
 if(claim.sub!==writer.localId||claim.aud!==project||claim.iss!=='https://securetoken.google.com/'+project||claim.email!==writerEmail||claim.email_verified!==false||claim.firebase?.sign_in_provider!=='password')throw Error('Unexpected dedicated writer credential');
 await request(db,{method:'PATCH',headers:browserHeaders(writer.idToken),
  body:JSON.stringify({fields:encode(a).mapValue.fields})});
 console.log('AV private aggregate updated; no account values logged.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
 run().catch(err=>{console.error(err.message);process.exitCode=1});
