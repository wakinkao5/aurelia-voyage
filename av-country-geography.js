import {previewCountry} from './av-country-registry.js'
const cache=new Map()
const source=id=>previewCountry(id)?.geography?new URL(previewCountry(id).geography,import.meta.url):null
const label=(item)=>String(item?.name?.zhHant ?? item?.zhHant ?? item?.label ?? (typeof item?.name==='string'?item.name:''))
const aliases=(item)=>[label(item),...Object.values(item?.name&&typeof item.name==='object'?item.name:{}),
  ...(Array.isArray(item?.aliases)?item.aliases:Object.values(item?.aliases??{}).flat()),
  ...(Array.isArray(item?.searchAliases)?item.searchAliases:[])].filter(x=>typeof x==='string'&&x)
const normalize=(v)=>String(v??'').normalize('NFKC').toLowerCase().replace(/[\s·・.、，,\-()（）]/gu,'').replaceAll('臺','台')
const citySlug=(v)=>normalize(v).replace(/(特別自治市|特別市|廣域市|自治區|區|市|郡)$/u,'')
const collections=(raw)=>Object.fromEntries(['regions','provinces','cities'].map(k=>[k,
  Array.isArray(raw?.[k])?raw[k]:Object.entries(raw?.[k]??{}).map(([id,row])=>({...row,id:row.id??id}))
]))
export function compileCountryGeography(raw){
  const lists=collections(raw)
  lists.cities=[...lists.cities,...(Array.isArray(raw?.municipalities)?raw.municipalities:[])]
  for(const [key,list] of Object.entries(lists))if(!list.length||list.some(x=>!x.id||!label(x))||new Set(list.map(x=>x.id)).size!==list.length)throw new Error('Invalid geography '+key)
  const lookup=Object.fromEntries(Object.entries(lists).map(([k,a])=>[k,new Map(a.map(x=>[x.id,x]))]))
  if(lists.provinces.some(x=>!lookup.regions.has(x.regionId))||lists.cities.some(x=>!lookup.provinces.has(x.provinceId)))throw new Error('Orphan geography row')
  return {...lists,lookup,descriptor:previewCountry(raw.countryId||raw.id),groupCount:lists.provinces.length}
}
export function loadCountryGeography(country,{fetcher=globalThis.fetch}={}){
  const key=String(country??'').toUpperCase()
  const path=source(key)
  if(!path)return Promise.resolve(null)
  if(!cache.has(key))cache.set(key,Promise.resolve().then(()=>fetcher(path.href)).then(r=>{
    if(!r.ok)throw new Error('Geography HTTP '+r.status)
    return r.json()
  }).then(compileCountryGeography).catch(err=>{cache.delete(key);throw err}))
  return cache.get(key)
}
const own=(s,k)=>String(s?.geo?.[k]??s?.[k]??'')
const accepted=(x,y)=>aliases(x).some(v=>normalize(v)===normalize(y))
const legacyRegion=(s)=>({東南部:'釜山・蔚山・慶南地區',濟州:'濟州地區'}[s]??s)
export function restoreGeographyState(config,state={}){
  const c=config.lookup?config:compileCountryGeography(config)
  const initialRegion=own(state,'regionId')
  const initialProvince=own(state,'provinceId')
  const sourceNames=Array.isArray(state.cities)?state.cities:[]
  const sourceIds=Array.isArray(state.geo?.cityIds)?state.geo.cityIds:Array.isArray(state.cityIds)?state.cityIds:[]
  let province=c.lookup.provinces.get(initialProvince)||c.provinces.find(x=>accepted(x,state.province||state.region))
  let region=c.lookup.regions.get(initialRegion)||c.regions.find(x=>accepted(x,state.region)||accepted(x,legacyRegion(state.region)))
  const cities=[]
  for(const id of sourceIds){const city=c.lookup.cities.get(id);if(city&&(!province||city.provinceId===province.id)&&!cities.some(x=>x.id===city.id))cities.push(city)}
  const unresolved=[]
  for(const name of sourceNames){
    if(cities.some(x=>accepted(x,name)))continue
    let matches=c.cities.filter(x=>accepted(x,name))
    // Legacy saved books often have short city names (e.g. 水原) without a 市 suffix.
    if(!matches.length)matches=c.cities.filter(x=>aliases(x).some(a=>citySlug(a)===citySlug(name)))
    if(matches.length>1&&province){const narrowed=matches.filter(x=>x.provinceId===province.id);if(narrowed.length)matches=narrowed}
    if(matches.length>1&&region){const narrowed=matches.filter(x=>c.lookup.provinces.get(x.provinceId)?.regionId===region.id);if(narrowed.length)matches=narrowed}
    // A unique city takes precedence over an old broad region (notably 慶州/大邱).
    const parents=matches.filter(x=>x.type==='municipal-group'&&accepted(x,name));if(parents.length===1)matches=parents
    if(matches.length===1&&(!province||matches[0].provinceId===province.id)){if(!cities.some(x=>x.id===matches[0].id))cities.push(matches[0])}
    else unresolved.push(name)
  }
  if(!province&&cities.length)province=c.lookup.provinces.get(cities[0].provinceId)
  if(province)region=c.lookup.regions.get(province.regionId)
  return {regionId:region?.id??'',provinceId:province?.id??'',cityIds:cities.map(row=>row.id),unresolved:[...new Set(unresolved)]}
}
export function mountGeographyControls({root,config,state={},onChange=()=>{},scope='plan',singleCity=scope==='world',prefix=scope==='world'?'world-':'',required=false}){
  const c=config.lookup?config:compileCountryGeography(config)
  const doc=root.ownerDocument
  let current=restoreGeographyState(c,state)
  let pendingLegacy=Boolean(current.unresolved.length)
  let disposed=false
  const elem=(tag,attrs={})=>{const n=doc.createElement(tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n}
  const control=(key)=>elem('select',{id:prefix+'kr-'+key,'data-geo-level':key,...(required?{'aria-required':'true'}:{})})
  const region=control('region'), province=control('province'), city=control('city')
  const search=elem('input',{type:'search',id:prefix+'kr-city-search',placeholder:'輸入中文、韓文或英文',autocomplete:'off'})
  const chips=elem('div',{class:'chosen-cities'})
  const feedback=elem('p',{class:'form-feedback',role:'status'})
  const wrap=(control,text)=>{
    const field=elem('label',{class:'av-country-geo-field',for:control.id})
    const title=elem('span');title.textContent=text
    if(required&&control!==search){const mark=elem('span',{class:'required-mark','aria-hidden':'true'});mark.textContent=' *';title.append(mark)}
    field.append(title,control)
    return field
  }
  const cityWrap=wrap(city,(scope==='catalogue'?'城市或地區':'城市／市郡區'))
  const searchWrap=wrap(search,'搜尋城市')
  const setOptions=(select,choices,placeholder,key)=>{
    const blank=elem('option',{value:''});blank.textContent=placeholder
    select.replaceChildren(blank,...choices.map(x=>{const op=elem('option',{value:x.id});op.textContent=label(x);return op}))
    select.value=key||''
  }
  const get=()=>{
    const cityLabels=current.cityIds.map(id=>label(c.lookup.cities.get(id))).filter(Boolean)
    const cityNames=[...new Set([...cityLabels,...current.unresolved])]
    return {country:c.descriptor?.label||state.country||'韓國',region:label(c.lookup.regions.get(current.regionId))||(pendingLegacy?state.region||'':''),
      cities:cityNames,customCities:pendingLegacy?state.customCities||'':'',
      customRegion:false,customCity:pendingLegacy&&Boolean(state.customCity),
      geography:{country:c.descriptor?.id||'KR',regionId:current.regionId,provinceId:current.provinceId,cityIds:[...current.cityIds]},
      geo:{regionId:current.regionId,provinceId:current.provinceId,cityIds:[...current.cityIds]}}
  }
  const valid=()=>Boolean(get().region&&(current.cityIds.length||pendingLegacy))
  const notify=()=>{if(!disposed)onChange(get(),valid())}
  const renderCity=()=>{
    const query=normalize(search.value)
    const cityList=c.cities.filter(x=>x.provinceId===current.provinceId&&(!query||aliases(x).some(a=>normalize(a).includes(query))))
    setOptions(city,cityList,current.provinceId?(query&&!cityList.length?'查無城市':'選擇城市'):'請先選擇道／廣域市',cityList.some(x=>x.id===current.cityIds.at(-1))?current.cityIds.at(-1):'')
    city.disabled=search.disabled=!current.provinceId
    // One-level municipalities with no own district row remain selectable if included in the config.
    searchWrap.hidden=!current.provinceId
    chips.replaceChildren()
    if(!singleCity){
      for(const id of current.cityIds){
        const record=c.lookup.cities.get(id)
        if(!record)continue
        const remove=elem('button',{type:'button','aria-label':'移除 '+label(record)})
        remove.textContent=label(record)+' ×'
        remove.onclick=()=>{current.cityIds=current.cityIds.filter(x=>x!==id);renderCity();notify()}
        chips.append(remove)
      }
    }
    feedback.hidden=!pendingLegacy
    feedback.textContent=pendingLegacy?'保留原有目的地：'+current.unresolved.join('、')+'。若要更新，請重新選擇行政區。':''
  }
  const renderProvince=()=>{
    const available=c.provinces.filter(x=>x.regionId===current.regionId)
    setOptions(province,available,current.regionId?'選擇道／廣域市':'請先選擇地區',current.provinceId)
    province.disabled=!current.regionId
    renderCity()
  }
  const render=()=>{setOptions(region,c.regions,'選擇地區',current.regionId);renderProvince()}
  const resetDependent=()=>{pendingLegacy=false;current.cityIds=[];current.unresolved=[];search.value=''}
  region.onchange=()=>{current.regionId=region.value;current.provinceId='';resetDependent();renderProvince();notify()}
  province.onchange=()=>{current.provinceId=province.value;resetDependent();renderCity();notify()}
  city.onchange=()=>{
    const id=city.value
    if(!id){current.cityIds=[];current.unresolved=[];pendingLegacy=false;renderCity();notify();return}
    const target=c.lookup.cities.get(id)
    if(!target||target.provinceId!==current.provinceId)return
    pendingLegacy=false;current.unresolved=[]
    current.cityIds=singleCity?[id]:[...new Set([...current.cityIds,id])]
    renderCity();notify()
  }
  search.oninput=renderCity
  root.replaceChildren(wrap(region,'旅遊區域'),wrap(province,'一級行政區'),cityWrap,searchWrap,chips,feedback)
  render()
  notify()
  return {get,valid,choose(selection){state=selection;current=restoreGeographyState(c,state);pendingLegacy=Boolean(current.unresolved.length);search.value='';render();notify()},
    focusInvalid(){(!current.regionId?region:!current.provinceId?province:city).focus()},
    dispose(){disposed=true}}
}
