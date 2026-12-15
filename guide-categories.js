/** AV V2.2 UI taxonomy. Never mutate source place records or their original tags. */
export const guideCategories = Object.freeze([
  ['sightseeing','觀光景點','📍'],
  ['religion','宗教文化','⛩️'],
  ['nature','自然景觀','🌿'],
  ['leisure','休閒娛樂','🎡'],
  ['food','特色美食','🍜'],
  ['cafe','咖啡甜點','☕'],
  ['shop','特色商店','🛍️'],
  ['shopping','購物商圈','🏬'],
  ['experience','旅遊體驗','♨️'],
].map(([id,label,icon])=>Object.freeze({id,label,icon})))

const variants = {'温':'溫','観':'觀','楽':'樂','薬':'藥','広':'廣','国':'國','湾':'灣','园':'園','馆':'館','购':'購','观':'觀','乐':'樂','药':'藥','庙':'廟','圣':'聖','会':'會','电':'電','饮':'飲','汤':'湯','龙':'龍','体':'體','验':'驗','卖':'賣','歴':'歷','术':'術'}
const normalize = value => typeof value==='string' ? value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ').replace(/[温観楽薬広国湾园馆购观乐药庙圣会电饮汤龙体验卖歴术]/g,c=>variants[c]) : ''
const typeKey = value => normalize(value).replace(/(?:[_-]+|\s+)/g,' ')
const list = value => Array.isArray(value) ? value : [value]
const labels = value => list(value).filter(x=>typeof x==='string' && x.trim())
const keys = value => new Set(labels(value).map(typeKey))
const tagFields = ['tags','originalTags','original_tags','labels','subcategories','subCategory','sub_category','subcategory','type','category']
export function originalTags(place={}) {
  return [...new Set(tagFields.flatMap(field=>labels(place?.[field])))]
}
const namesOf = place => ['name','name_zh','name_ja','name_en','name_ko','local','aliases']
  .flatMap(field=>labels(place?.[field])).map(normalize).filter(Boolean)
const primaryNames = place => ['name','name_zh','name_ja','name_en','name_ko','local']
  .flatMap(field=>labels(place?.[field])).map(normalize).filter(Boolean)

// Inspect venue names and type labels only, not descriptions or address text.
// Generic “成人”, “host”, “風俗” and “bath” are not sufficient evidence.
const prohibited = /\b(?:soap[\s_-]*land|adult[\s_-]*(?:entertainment|shop|store|venue|club|theat(?:er|re)|arcade|services)|sex[\s_-]*shop|strip[\s_-]*club|brothel|erotic[\s_-]*massage|love[\s_-]*hotel)\b|ソープ[\s_-]*ランド|成人(?:娛樂|娱乐|用品|場所|商店)|性(?:風俗|风俗|用品)|風俗営業|風俗店|情色(?:按摩|場所|服務)|色情(?:按摩|場所|服務)|(?:成人|色情|日式|日本式)泡泡浴|アダルト(?:ショップ|グッズ|ビデオ)|ラブホテル|ピンクサロン|デリヘル|キャバクラ|(?:ストリップ劇場)|성인용품|성인오락|유흥업소/u
const prohibitedTypes = keys(['adult','adult_only','adult_entertainment','adult_shop','adult_venue','brothel','soapland','stripclub','strip_club','erotic_massage','sex_shop','sex_work','love_hotel','アダルト','風俗店','ソープ','成人娛樂','成人場所','泡泡浴'])
export function isAdultPlace(place={}) {
  const tags = originalTags(place)
  return tags.some(tag=>prohibitedTypes.has(typeKey(tag)) || prohibited.test(normalize(tag)))
    || namesOf(place).some(name=>prohibited.test(name))
}

const specific = [
  ['religion',['宗教文化','宗教','神社','寺院','寺廟','佛寺','寺社','神社寺廟','神社寺庙','教堂','大教堂','修道院','清真寺','禮拜堂','祠廟','神宮','神殿','宗教場所','worship','place_of_worship','religion','religious','shrine','temple','church','cathedral','chapel','mosque','synagogue','monastery','사찰','성당','교회','모스크'],/神社|神宮|清真寺|大教堂|修道院|天主堂|禮拜堂|(?:[寺廟]|大社)(?:\s|$)|\b(?:shrine|temple|church|cathedral|chapel|mosque|synagogue|monastery)\b|(?:사찰|성당|교회|모스크)$/u],
  ['shopping',['購物商圈','商圈','百貨公司','百貨','商店街','購物中心','購物街','傳統市場','市場','市集','夜市','奧特萊斯','購物商城','mall','shopping_center','shopping_centre','shopping_mall','department_store','shopping_street','marketplace','market','traditional_market','outlet_mall','商業街','市場/商店街','백화점','전통시장','쇼핑몰'],/商店街|購物中心|購物廣場|百貨公司|傳統市場|夜市|\b(?:shopping mall|department store|traditional market|shopping street|outlet mall)\b|(?:백화점|전통시장|쇼핑몰)$/u],
  ['experience',['旅遊體驗','特色體驗','體驗','文化體驗','溫泉','露天溫泉','泉浴','湯屋','錢湯','洗浴中心','洗浴','澡堂','公共澡堂','三溫暖','桑拿','汗蒸幕','足湯','足浴','溫泉浴場','浴場','水療','按摩','滑雪','滑雪場','雪地活動','纜車','遊船','觀光列車','採果','手作','工藝體驗','自行車','祭典','賞鯨','賞櫻體驗','採摘體驗','一日遊','遊樂體驗','戶外體驗','溫泉旅館','experience','cultural_experience','onsen','hot_spring','bathhouse','public_bath','public_bathhouse','spa','sauna','sento','jjimjilbang','massage','ski','skiing','ski_resort','boat_tour','tour','activity','craft_workshop','tourist_train','cable_car','サウナ','銭湯','スーパー銭湯','スキー','まっさーじ','マッサージ','온천','찜질방','사우나','목욕탕','스파','마사지','스키장'],/溫泉|三溫暖|桑拿|汗蒸幕|[錢銭]湯|澡堂|洗浴中心|公共浴場|按摩|滑雪|(?:足|露天)湯|\b(?:onsen|hot springs?|spa|sauna|public bath|bathhouse|sento|jjimjilbang|massage|ski resort)\b|サウナ|スキー場|マッサージ|온천|찜질방|사우나|목욕탕|스파|마사지|스키장/u],
  ['leisure',['休閒娛樂','博物館','美術館','畫廊','展覽館','展館','科學館','科技館','紀念館','資料館','水族館','動物園','遊樂園','主題樂園','遊樂場','主題公園','影城','劇院','劇場','兒童樂園','遊戲中心','樂園','museum','art_museum','gallery','aquarium','zoo','amusement_park','theme_park','water_park','theatre','theater','cinema','exhibition','planetarium','leisure','박물관','미술관','동물원','수족관','놀이공원'],/博物館|美術館|水族館|動物園|遊樂園|主題樂園|科學館|\b(?:museum|art gallery|aquarium|zoo|amusement park|theme park)\b|(?:박물관|미술관|동물원|수족관|놀이공원)$/u],
  ['cafe',['咖啡甜點','咖啡','咖啡館','咖啡廳','甜點','甜點店','甜品','甜品店','蛋糕店','麵包店','烘焙','茶飲','冰品','冰淇淋','和菓子','cafe','café','coffee','coffee_shop','dessert','dessert_shop','bakery','pastry','ice_cream','tea_room','confectionery','喫茶店','カフェ','洋菓子','카페','베이커리','디저트'],/咖啡廳|咖啡館|甜點店|甜品店|蛋糕店|麵包店|喫茶店|カフェ|洋菓子|\b(?:café|cafe|coffee shop|bakery|dessert shop)\b|(?:카페|베이커리|디저트)$/u],
  ['food',['特色美食','餐廳','食堂','飲食店','小吃','特色小吃','街邊小吃','拉麵','拉麵店','美食','夜間美食','居酒屋','當地美食','料理','餐飲','壽司','燒肉','火鍋','restaurant','street_food','food','fast_food','ramen','eatery','diner','izakaya','food_court','dining','식당','음식점'],null],
  ['shop',['特色商店','商店','特色店家','街邊商店','藥妝','藥妝店','藥局','電器','電器店','服飾','服裝','鞋店','生活雜貨','生活用品','雜貨','伴手禮','書店','日本限定','唐吉訶德','超市','購物','超級市場','便利商店','旗艦店','shop','retail','specialty_shop','pharmacy','drugstore','electronics','clothes','clothing','shoes','variety_store','souvenir','gift','books','bookstore','supermarket','convenience','약국','전자제품','옷가게','편의점'],null],
  ['nature',['自然景觀','自然','公園','國家公園','自然公園','庭園','植物園','瀑布','山','山岳','河川','河流','湖','湖泊','海','海濱','海岸','沙灘','海灘','島嶼','森林','濕地','峽谷','溪谷','景觀','步道','觀景點','nature','park','national_park','garden','botanical_garden','waterfall','mountain','peak','lake','river','beach','forest','coast','wetland','trail','island','자연','국립공원','해변','공원'],null],
  ['sightseeing',['觀光景點','古蹟','城郭','城堡','世界遺產','世界文化遺產','城市地標','地標','紀念碑','雕塑','歷史街道','歷史景點','歷史建築','歷史文化','文化','展望台','展望臺','觀景台','觀景臺','觀光','景點','attraction','sightseeing','landmark','heritage','historic','castle','monument','sculpture','memorial','viewpoint','observation_deck','historic_site','historic_district','관광명소','랜드마크'],null],
].map(([id,types,pattern])=>[id,keys(types),pattern])

// Most informative venue type first; old tags like 親子/購物/文化 must not override
// venue-specific metadata. A generic AV V2.1 category can corroborate an old tag,
// but borderline translated names are never used to erase the original taxonomy.
// Review known compound source category labels without rewriting the source. Rules
// are restricted to category metadata (never description or address text).
const compound = [
  ['religion', /神社|寺院|佛寺|古寺|佛堂|寺堂|宗教(?:參道|建築|地標|歷史建築)|教堂|教會建築|清真寺/u],
  ['shopping', /商場|商圈|商店街|商業街|購物(?:街區|與文化)|商街|百貨|(?:海鮮|海產|港灣物產|地方|食品|食材|美食|傳統|復興|批發)市場|市集|早市|道之驛與購物|道之驛與農產|^市場(?:與地方展示|購物)$|海景商業區|鐵道站城與購物/u],
  ['leisure', /博物館|美術館|水族館|水族與動物|遊樂園|主題樂園|動物(?:園區|園|公園|自然公園|保育)|動植物園|娛樂複合|表演(?:劇場|會場|場館|館)|(?:歷史|文學|史料|文化|展覽)館|展(?:覽場館|覽設施|示館|館)|(?:體育|運動).*(?:場館|會館)|球場|工藝館|藝文中心|藝術園區|美術園區|科學展覽|設計展示|自然科學館|歷史船館|主題園區|休閒園區|民俗村|劇場|紀念館|解說館|教育館/u],
  ['experience', /(?:溫泉|露天|公共)浴場|砂浴|足湯|體驗|遊船|觀光船|巡航|乘船|(?:潛水|浮潛)|纜車|觀光(?:鐵道|交通|破冰船|列車)|工廠參觀|產業參觀|酒藏見學|冬季活動|節慶|滑雪|高原度假|野生動物船遊|傳統食品工藝|產業觀光/u],
  ['cafe', /咖啡(?:廳|店|館)|甜點(?:店|商店)|甜品(?:屋|店)|(?:蛋糕|麵包)店/u],
  ['food', /美食(?:街區|店)|(?:飲食|海鮮料理)街區|在地飲食街|地方美食|(?:餐廳|小吃)(?:店|店家)/u],
  ['shop', /(?:工藝|海濱|玻璃工藝與)商店|(?:藥妝|電器|服飾)店|乳製品工房/u],
  ['sightseeing', /城(?:郭|址|跡)|(?:古|山|王)城|展望(?:台|塔|地標|景點|設施)|觀景(?:台|設施)|歷史(?:街區|宅邸|住宅|參道|建築|水道|車站|隧道|地景|地標|墓所|景觀|民宅|聚落|設施|橋梁|遺址|遺跡|陵寢|茶室|港口街區|水岸街區)|(?:建築|港灣|都市|橋梁|橋|運動|海岸紀念|湖畔)地標|古蹟|史蹟|史跡|遺(?:址|跡|構|產)|燈塔|古宅|武家(?:宅邸|建築)|傳統(?:街區|聚落)|歷史地景|商家古宅|世界遺產|橋梁|橋景觀|吊橋|雕塑|公共藝術|名水與歷史水道|宿場町|國寶|建築景點|歷史園區|文化街區|文學故居|鐵道建築|城市門戶建築|^展望(?:$|館|與媒體|與文化設施|與旅遊服務)|高樓展望|山頂展望|山坡歷史巷道/u],
  ['nature', /公園|庭園|花園|花景|植物園|花原|牧場|(?:山岳|山景|森林|濕地|自然).*健行|(?:溪谷|自然|賞櫻|森林|海濱|潮汐|湖沼|山溪|登山|地熱|河谷|地質|瀑布|島嶼|喀斯特).*步道|(?:海岸|海岬|海濱|海灘|海蝕|濕地|火山|山岳|山林|溪谷|峽谷|瀑布|地熱|梯田|農地|農業|島嶼|離島|湧水|水域|湖沼|高山|湖泊|河川|河谷).*(?:地形|地貌|地質|地景|景觀|步道|地層|水潭|夕景|景區|健行|賞景|草原|高原|濕原|濕地|台地|洞穴|湖景)|石灰岩洞穴|鐘乳洞|熔岩洞穴|喀斯特|自然景觀|自然洞穴|天然紀念物|間歇泉|火山湖|湧泉|離島散策|高山湖泊|溪流|海岬|湖景|(?:山岳|峽谷|海岸)展望|地質海岸|自然瀑布|瀑布與山景|山林湖沼|海岸島嶼|海蝕岩岸|海蝕洞|海岸觀景|濕地與賞鳥|高山觀景|湖畔景觀|景觀步道|健行景點|丘陵(?:展望|步行路線)|洞窟與神話地景/u],
]

const generic = keys(['文化','古蹟','世界遺產','景點','觀光景點','attraction','historic','heritage','景觀','自然景觀','nature','美食','food','商店','shop','retail','購物','親子','旅遊體驗','experience','休閒娛樂','leisure'])
export function classifyPlace(place={}) {
  if (!place || typeof place!=='object' || isAdultPlace(place)) return null
  const values = [...new Set(originalTags(place).map(typeKey))]
  // A supplied stable primary ID is explicit, not a guessed tag.
  const explicit = typeKey(place.mainCategory ?? place.primaryCategory ?? place.avCategory)
  if (guideCategories.some(x=>x.id===explicit)) return explicit
  const names = primaryNames(place)
  for (const [id,types] of specific) {
    if (values.some(tag=>types.has(tag) && !generic.has(tag))) return id
  }
  for (const [id,pattern] of compound) if (values.some(tag=>!generic.has(tag) && pattern.test(tag))) return id
  for (const [id,,pattern] of specific) if (pattern && names.some(name=>pattern.test(name))) return id
  for (const [id,types] of specific) if (values.some(tag=>types.has(tag))) return id
  return null
}
