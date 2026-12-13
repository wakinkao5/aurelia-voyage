const source = 'https://www.gotokyo.org/en/destinations/index.html'
const routes = [
 ['淺草・押上','淺草寺|從淺草站步行到雷門，沿仲見世走到本堂|雷門附近蕎麥麵或茶點|浅草寺,Senso-ji,Sensoji;隅田公園|從淺草寺沿街走到隅田川，沿河看晴空塔|沿河咖啡或簡餐|隅田川;東京晴空塔|沿隅田川步行過橋到押上，視能見度決定是否登塔|東京晴空街道用餐|晴空塔,Skytree,Tokyo Skytree'],
 ['築地・銀座','築地場外市場|築地站下車步行，先逛場外商店|海鮮丼或玉子燒|築地市場,築地,Tsukiji;銀座四丁目|從築地步行向銀座，沿同一區逛商店|銀座百貨地下美食街|銀座;日比谷公園|從銀座向西步行，留一段公園散步時間|公園周邊咖啡|日比谷'],
 ['芝公園・東京鐵塔','增上寺|從御成門站步行至寺院，先看山門與寺院外觀|芝公園周邊早餐|増上寺;芝公園|從增上寺步行到公園，找角度拍東京鐵塔|公園旁咖啡或點心|;東京鐵塔|從芝公園步行上坡，視天氣決定是否登塔|鐵塔周邊簡餐|東京鉄塔,Tokyo Tower'],
 ['上野・谷中','上野恩賜公園|上野站下車後步行，沿園路看不忍池|車站附近早餐|上野公園;東京國立博物館|從公園步行到館，挑感興趣的展館參觀|上野定食或咖哩|東京国立博物館;谷中銀座|從上野搭 JR 到日暮里再步行，逛短段老街|商店街小吃或茶店|谷中'],
 ['皇居外苑・丸之內','皇居外苑|從二重橋前站步行，沿護城河看石牆|丸之內早餐|皇居;丸之內仲通|從外苑步行，逛沿街商店|街邊咖啡或簡餐|丸之內;東京車站|走到丸之內側拍紅磚站房，預留取行李或搭車時間|車站便當或伴手禮|東京站,Tokyo Station'],
 ['原宿・表參道','明治神宮|原宿站下車，步行沿參道參拜|原宿早餐|;代代木公園|從神宮入口附近步行，沿園路散步|附近咖啡或外帶|代々木公園;表參道|沿原宿街區往表參道，選幾家想逛的店|表參道咖啡|表参道'],
 ['新宿','新宿御苑|新宿御苑前站下車後步行，挑一條園內路線|園區外早餐|;東京都廳|搭丸之內線或步行往新宿西側，視開放情況登展望台|西新宿定食|東京都庁;新宿站東口|從都廳一帶步行或搭地鐵到新宿站，逛東口街區|車站旁簡餐|新宿東口']
].map(([theme,line])=>({theme,stops:line.split(';').map(stop=>{
 const [name,transport,meal,aliases]=stop.split('|')
 return {name,transport,meal,aliases:[name,...aliases.split(',').filter(Boolean)]}
})}))
const text = value => String(value ?? '').normalize('NFKC').trim().toLowerCase()
const fields = value => (Array.isArray(value)?value:[value]).flatMap(x=>String(x??'').split(/[、,，;；\n]/)).map(x=>x.trim()).filter(Boolean)
const find = item => routes.flatMap((r,i)=>r.stops.map(s=>({index:i,stop:s}))).find(({stop})=>stop.aliases.some(alias=>text(alias)===text(item)))
const validDate = value => {
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false
 const time = Date.parse(value+'T00:00:00Z')
 return Number.isFinite(time) && new Date(time).toISOString().slice(0,10)===value
}
export function supportsTokyoPlan(req) {
 const places=[...fields(req?.cities),...fields(req?.customCities)]
 return req?.country==='日本' && Number(req.days)===5 && places.length>0 && places.every(x=>['東京','東京都','tokyo'].includes(text(x)))
}
export function makeTokyoPlan(req) {
 if(!supportsTokyoPlan(req))return {error:'目前一鍵草稿支援「日本・東京・5 天」，其他旅程可沿用下方的匯入。'}
 const start=String(req.start||''),end=String(req.end||'')
 if((start&&!validDate(start))||(end&&!validDate(end)))return {error:'請先修正旅遊日期，再安排行程。'}
 if(start&&end&&Date.parse(end)-Date.parse(start)!==4*86400000)return {error:'起訖日期與 5 天不一致，請修改旅遊需求。'}
 const basis=start|| (end?new Date(Date.parse(end)-4*86400000).toISOString().slice(0,10):'')
 const must=fields(req.must),avoid=fields(req.avoid)
 const unknown=must.filter(x=>!find(x))
 if(unknown.length)return {error:'目前的東京資料還沒有：'+unknown.join('、')+'。可改用下方匯入，或先在旅遊需求調整必去景點。'}
 const excluded=new Set(avoid.flatMap(x=>{const hit=find(x);return hit?[hit.index]:[]}))
 const required=new Set(must.map(x=>find(x).index))
 const natural=text(req.natural)
 routes.forEach((r,i)=>{
  for(const {aliases} of r.stops)for(const a of aliases){
   const pos=natural.indexOf(text(a))
   if(pos<0)continue
   if(/(?:不想去|不要去|避開|不去|不想)\s*$/.test(natural.slice(Math.max(0,pos-10),pos)))excluded.add(i)
   else if(!excluded.has(i)) required.add(i)
  }
 })
 if([...required].some(i=>excluded.has(i)))return {error:'必去景點和避開的行程區域重疊，請先調整需求。'}
 if(required.size>5)return {error:'必去景點跨超過五個區域，請減少必去區域，或沿用匯入。'}
 const available=routes.map((_,i)=>i).filter(i=>!excluded.has(i))
 if(available.length<5)return {error:'避開的區域太多，現有資料不足以排滿五天。'}
 const selected=new Set(required)
 for(const i of available){if(selected.size===5)break;selected.add(i)}
 return {days:[...selected].sort((a,b)=>a-b).map((i,d)=>({
  date:basis?new Date(Date.parse(basis+'T00:00:00Z')+d*86400000).toISOString().slice(0,10):'',
  theme:routes[i].theme,
  stops:routes[i].stops.map(({name,transport,meal},j)=>({
   name,country:'日本',region:'關東',city:'東京',time:['09:30','12:30','15:00'][j],
   duration:'約 60–90 分鐘，可自行調整',transport,meal,source,cost:'票價、餐費及交通以現場為準',
   intro:'建議區域：'+routes[i].theme,caution:'出發前確認開放時間；首末日請依航班或住宿調整。'
  }))
 }))}
}
