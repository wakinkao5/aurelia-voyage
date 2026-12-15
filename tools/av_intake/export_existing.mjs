/* Read-only catalogue export. No auth, user data or deployed assets are written. */
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {fileURLToPath} from 'node:url';
const root = path.resolve(process.argv[2] || fileURLToPath(new URL('../../',import.meta.url)));
const includeBasic=process.argv[3]!=='curated-only';
const {curatedCatalogue}=await import(pathToFileURL(path.join(root,'japan-catalog.js')));
const {indexGuide,loadGuide}=await import(pathToFileURL(path.join(root,'japan-guide.js')));
const {mapPin}=await import(pathToFileURL(path.join(root,'travel-map.js')));
const oldFetch=globalThis.fetch;
globalThis.fetch=async request=>{
  const filename=typeof request === 'string' ? request : request.url;
  const relative=path.basename(filename);
  if(!/^japan-places-[1-9][0-9]*\.json\.gz$/.test(relative))throw Error('Unexpected base resource: '+filename);
  return new Response(fs.readFileSync(path.join(root,relative)));
};
const curated=curatedCatalogue.filter(x=>x.destination==='日本').map(indexGuide);
let basic=[];
if(includeBasic){
  const all=await loadGuide(curated);
  if(!all.complete)throw Error('Base catalogue sharding incomplete');
  basic=all.basics;
}
globalThis.fetch=oldFetch;
const tags={古蹟:'heritage',神社:'worship',寺院:'worship',寺廟:'worship',博物館:'museum',美術館:'gallery',動物園:'attraction',水族館:'attraction',公園:'park',自然景觀:'nature',遊樂園:'theme_park',展望台:'viewpoint',購物中心:'mall',百貨公司:'department_store',商店街:'shopping_street',小吃:'street_food',商店:'shop',藥妝店:'pharmacy',電器店:'electronics',市場:'market',美食:'restaurant',溫泉:'hot_spring'};
for(const p of [...curated,...basic]){
 const pin=mapPin(p);
 const qid=/^Q\d+$/.test(p.id || '') ? p.id : /(?:^|-)Q\d+$/.test(p.key||'') ? (p.key||'').split('-').at(-1) : null;
 const row={key:p.key||p.id||p.name,source:qid?'wikidata':'av',source_id:qid||p.key||p.name,reference_kind:p.basic?'base_index':'curated',
   wikidata:qid, name:p.name,local:p.local||null,aliases:[...p.aliases,...(p.rawNames||[])],city:p.city,pref_code:p.prefCode,
   lat:pin?.lat??(Array.isArray(pin)?pin[0]:null),lon:pin?.lng??pin?.lon??(Array.isArray(pin)?pin[1]:null),
   address:p.address||pin?.address||null,site:p.source||null,category:p.tags.map(x=>tags[x]).find(Boolean)||null};
 console.log(JSON.stringify(row));
}
