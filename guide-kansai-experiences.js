import {japanIndex} from './japan-index.js'
// Operator/municipal links are source of truth. Durations include a suggested visiting buffer.
const rows=[
 ['osaka-kart','大阪街頭卡丁車','ストリートカート大阪','大阪','27','特色體驗','大阪卡丁車,跑跑卡丁車,Street Kart Osaka','從南堀江出發，在公共道路跟隊駕駛。不是封閉場地遊樂設施，預約前先確認資格。','四橋站步行至南堀江集合點。','約 90–120 分鐘','台灣駕照須附合規日文譯本並攜帶護照、實體駕照。','https://streetkart.com/en/booking_osaka.html'],
 ['tombori-cruise','道頓堀觀光船','とんぼりリバークルーズ','大阪','27','遊船,親子','道頓堀遊船,道頓堀水上觀光船,Tombori River Cruise','從道頓堀川上看橋梁、招牌與河岸街景。它是獨立體驗，不等於商店街散步。','難波或日本橋站步行至太左衛門橋船著場。','遊船約 20 分鐘，另留候船時間。','班次依船公司公告、天候及河況而定。','https://www.ipponmatsu.co.jp/cruise/tombori.html'],
 ['katsuoji','勝尾寺','勝尾寺','箕面','27','寺院,文化,古蹟','勝ちダルマ,勝尾寺達摩,Katsuo-ji,Katsuoji','沿著山門、步道和庭園走到本堂，沿途可見大小不同的達摩。','可從箕面萱野站轉巴士，先核對回程班次。','約 90–120 分鐘','秋色與交通管制依當年公告；山區石階較多。','https://katsuo-ji-temple.or.jp/access/index.php'],
 ['kyoto-ninja','京都武士忍者博物館','SAMURAI NINJA MUSEUM KYOTO with EXPERIENCE','京都','26','特色體驗,博物館,文化,親子','忍者體驗,武士體驗,京都忍者博物館','室內武士與忍者展示。主館在六角通高倉東入，另有錦市場分館；部分方案提供裝束或忍者體驗。','四條站或烏丸御池站步行至中京區堀之上町 109；先確認你的預約館別。','約 60–90 分鐘','體驗內容、語言、年齡限制與預約以館方頁面為準。','https://ja.kyoto.travel/tourism/single01.php?category_id=11&tourism_id=2970'],
 ['hozu-boat','保津川遊船','保津川下り','亀岡','26','遊船,自然景觀','保津川泛舟,Hozugawa River Boat Ride','從龜岡順流穿過峽谷，到京都嵐山下船，並非來回遊船。','JR 亀岡站步行至龜岡乘船處；從小火車龜岡站過來須另外轉乘。','航程約 120 分鐘，另留報到時間。','冬季與水位、天候可能影響出航。','https://www.hozugawakudari.jp/access',[['2026-12-29','2027-01-04']]],
 ['sagano-train','嵐山觀光小火車','嵯峨野トロッコ列車','京都','26','觀光列車,親子,自然景觀','嵯峨野小火車,嵯峨野觀光鐵道,嵐山小火車,Sagano Romantic Train','搭觀光列車沿保津峽往龜岡方向欣賞山谷，可依當日交通另排回程。','JR 嵯峨嵐山站旁的トロッコ嵯峨站上車；龜岡端轉乘使用 JR 馬堀站。','單程約 25 分鐘，另留報到、轉車時間。','有停駛日及冬季調整，須查運行日曆與預約。','https://www.sagano-kanko.co.jp/train-info/',[['2026-12-30','2027-02-28']]],
 ['kyobasha','京馬車體驗','京馬車','亀岡','26','特色體驗,親子','京馬車,京都觀光馬車','從小火車龜岡站周邊出發，搭馬車慢行，可依行程選擇與保津川交通銜接。','トロッコ亀岡站或 JR 馬堀站步行至各路線集合處。','約 30–60 分鐘，視路線。','短程周遊及 14:35 班次暫停，其他場次與集合點依官網。','https://www.kyobasha.jp/access/'],
 ['ine-boat','伊根灣遊船','伊根湾めぐり遊覧船','伊根町','26','遊船,親子','伊根遊船,伊根舟屋遊船,Ine Bay Sightseeing Boat','在伊根灣搭船看水邊舟屋及港灣聚落。','由天橋立站搭往伊根方向的巴士，在伊根湾めぐり・日出下車。','遊船約 25 分鐘，另留轉乘時間。','海況可能停航，需先查回程巴士班次。','https://www.tankai.jp/trip/ineboat/'],
 ['kasamatsu-cable','天橋立纜車（傘松公園）','天橋立ケーブルカー・リフト','宮津','26','纜車,觀景點','天橋立纜車,傘松公園纜車,Kasamatsu Park Cable Car','從北岸府中站登上傘松公園俯瞰沙洲，和南岸 View Land 是不同設施。','天橋立站轉公車或觀光船到北岸，再步行到府中站。','約 60–90 分鐘','注意纜車與吊椅各自的運行、維護公告。','https://www.tankai.jp/trip/cable/'],
 ['miyama-kayabuki','美山茅草屋之里','美山かやぶきの里','南丹','26','文化,古蹟','美山茅葺之里,茅草屋之里,Miyama Kayabuki no Sato','在仍有居民生活的山村看茅葺屋頂與田園聚落，公共步道適合步行。','由 JR 園部站依官方交通圖轉乘公車，預留候車時間。','約 90–120 分鐘','私人土地勿進入。2026/12/25–2027/1/4 民俗資料館休館，不等於聚落禁止進入。','https://kayabukinosato.jp/visit/'],
 ['tango-akamatsu','丹後赤松觀光列車','丹後あかまつ号','舞鶴','26','觀光列車','丹後觀光列車,京都丹後鐵道,Tango Akamatsu','丹後鐵道的觀光車班，在列車上看宮津灣與沿線景色。','依班次由西舞鶴站上車，先核對方向與下車站。','約 1–2 小時，依車次。','需依營運日曆及乘車券規定安排；不同列車不可混用。','https://travel.willer.co.jp/train/tantetsu/akamatsu/'],
 ['kimono-forest','和服森林','キモノフォレスト','京都','26','文化,城市地標','京友禪光柱,嵐山和服森林,Kimono Forest','在嵐電嵐山站看包覆京友禪花紋的光柱，是車站公共藝術，不是和服租借。','嵐電嵐山站；阪急嵐山和 JR 嵯峨嵐山是不同車站。','約 20–40 分鐘','夜間點燈依營運公告。','https://www.kyoto-kankou.or.jp/info_search/8193'],
 ['hakodateyama-ski','箱館山滑雪體驗','びわこ箱館山スキー場','高島','25','滑雪,季節體驗','箱館山滑雪場,琵琶湖箱館山,Hakodateyama Ski Resort','在滋賀縣琵琶湖北西側山區滑雪，與北海道函館無關。','JR 近江今津站轉巴士至箱館山，山麓搭纜車。','半天至一天','雪季以積雪、纜車與營業公告為準。','https://www.hakodateyama.com/winter/access/',[],true],
 ['arima-onsen','有馬溫泉','有馬温泉','神戸','28','溫泉,文化','有馬溫泉街,有馬温泉,Arima Onsen','在神戶北區的山間溫泉街散步，可按各浴場的營業資訊安排泡湯。','神戶電鐵有馬溫泉站或高速巴士抵達。','約 2–4 小時','金之湯、銀之湯是不同浴場；兩館公告 2027/1/1 休館，溫泉街仍可走訪。','https://www.arima-onsen.com/'],
 ['solaniwa','空庭溫泉','空庭温泉 OSAKA BAY TOWER','大阪','27','溫泉,親子','空庭温泉,Solaniwa Onsen','弁天町站旁的溫泉設施，入浴之外可依園方安排逛室內與庭園。','JR 大阪環狀線或地鐵中央線弁天町站，依連通指標。','約 2–4 小時','年齡、刺青遮蓋、收費及營業日先查官網。','https://solaniwa.com/access/'],
 ['gonzabune','大阪城御座船','大阪城御座船','大阪','27','遊船,親子','御座船,Osaka Castle Gozabune','沿大阪城護城河搭船近看石垣；和大阪港船、道頓堀船是不同體驗。','由大阪城公園步行到城內乘船處。','約 45–60 分鐘含候船。','河況與天候可能影響營運。','https://www.e-pass.osaka-info.jp/jp/facility/detail?id=251',[['2026-12-28','2027-01-03']]],
 ['tempozan-wheel','天保山大摩天輪','天保山大観覧車','大阪','27','觀景點,親子','天保山大觀覽車,Tempozan Giant Ferris Wheel','從港區摩天輪看大阪灣，附近就是海遊館。','大阪地鐵中央線大阪港站步行。','約 30–45 分鐘含候位。','遇強風可能停駛。','https://osaka-info.jp/experience/ja/osaka/spot/345'],
 ['santa-maria','聖瑪利亞大阪港觀光船','帆船型観光船 サンタマリア','大阪','27','遊船,親子','聖瑪利亞號,大阪港遊船,Santa Maria','由天保山一帶出發，從水面看大阪港岸線。','由大阪港站走到海遊館旁碼頭。','約 60–90 分鐘含報到。','查當日是否運航與登船時間。','https://suijo-bus.osaka/cruiselist/santamaria/'],
 ['kyoto-rail-museum','京都鐵道博物館','京都鉄道博物館','京都','26','博物館,親子,文化','京都鐵路博物館,Kyoto Railway Museum','在梅小路看保存的列車與鐵道展示，部分體驗須另行預約或購票。','JR 梅小路京都西站下車步行。','約 2–3 小時','休館日及蒸汽列車體驗請查館方日曆。','https://www.kyotorailwaymuseum.jp/about/info/',[['2026-12-30','2027-01-01']]],
 ['kyoto-aquarium','京都水族館','京都水族館','京都','26','水族館,親子','Kyoto Aquarium,梅小路水族館','在梅小路公園旁看水生動物，可和鐵道博物館安排在同區。','JR 梅小路京都西站或京都站步行。','約 90–150 分鐘','日本原生水域展示區部分施工，最新範圍以館方公告為準。','https://www.kyoto-aquarium.com/lp/kyoto_business_status/'],
 ['toei-movie-park','東映太秦映畫村','東映太秦映画村','京都','26','遊樂園,親子,文化','太秦電影村,東映京都電影村,Toei Kyoto Studio Park','在影視片場布景中走訪日式街道，可按當日節目安排體驗。','從嵐電太秦廣隆寺站或 JR 太秦站依指標步行。','約半天','展區與演出以園方當日公告為準。','https://www.eigamura.com/access/'],
 ['fushimi-boat','伏見十石舟','伏見十石舟','京都','26','遊船,季節體驗','伏見十石船,Fushimi Jikkokubune','從伏見水道看酒藏街景，是有運航季節的遊船。','京阪中書島站步行到乘船處。','約 60–90 分鐘含報到。','非全年航行。僅在確認當季營運時預約。','https://www.keihan.co.jp/visiting/spot/detail/513.html',[],true],
 ['uji-chazuna','宇治茶文化公園 茶づな','お茶と宇治のまち歴史公園 茶づな','宇治','26','文化,博物館,特色體驗','宇治茶づな,Chazuna','介紹宇治茶與地方歷史，可依開放場次選擇製茶或抹茶體驗。','京阪宇治站步行，與平等院分屬河岸不同方向。','約 60–120 分鐘','先查體驗預約及年齡限制。','https://uji-chazuna.kyoto/']
]
// Map only operator-verified or corroborated boarding/entrance locations.
const pins={
 'osaka-kart':[34.67172,135.49433],
 'ine-boat':[35.67051,135.27737],
 'kasamatsu-cable':[35.58323,135.19530],
 'miyama-kayabuki':[35.31230,135.62270],
 'tango-akamatsu':[35.44168,135.33053],
 'hakodateyama-ski':[35.42747,135.99589],
 'arima-onsen':[34.79780,135.24770],
 'gonzabune':[34.689239,135.526031],
 'solaniwa':[34.67036,135.45955],
 'tempozan-wheel':[34.65627,135.43096],
 'santa-maria':[34.65505,135.42829],
 'toei-movie-park':[35.01619,135.70863],
 'fushimi-boat':[34.92842,135.76156],
 'uji-chazuna':[34.89659,135.80557],
 'kyoto-rail-museum':[34.98722,135.74250],
 'kyoto-aquarium':[34.98756,135.74761],
 'tombori-cruise':[34.66912,135.50271],
 'katsuoji':[34.865736,135.491608],
 'kyoto-ninja':[35.007536,135.763645],
 'hozu-boat':[35.017843,135.586605],
 'sagano-train':[35.018406,135.680886],
 'kyobasha':[35.01311,135.60683],
 'kimono-forest':[35.01529,135.67845]
}
export const kansaiExperiences=rows.map(([key,name,local,city,prefCode,kinds,alts,intro,transport,duration,caution,source,closed=[],seasonal=false])=>{
 const [pref,region]=japanIndex[prefCode]
 return {key,id:key==='kyoto-aquarium'?'Q11375621':undefined,name,local,city,prefCode,pref,region,destination:'日本',tags:kinds.split(','),aliases:[local,...alts.split(',')],intro,transport,duration,caution,source,closed,seasonal,pin:pins[key],window:key==='hakodateyama-ski'?['2026-12-25','2027-03-22']:undefined,
  map:'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(local+' '+pref+' '+city)}
})

export function mergeKansaiGuide(existing){
 const matches=(e,x)=>e.prefCode===x.prefCode&&e.city===x.city&&e.name===x.name
 return [...existing.map(entry=>{
   const extra=kansaiExperiences.find(x=>matches(entry,x))
   return extra?{...entry,...extra,photo:entry.photo,
     aliases:[...new Set([...entry.aliases,...extra.aliases])],tags:[...new Set([...entry.tags,...extra.tags])]}:entry
 }),...kansaiExperiences.filter(x=>!existing.some(e=>matches(e,x)))]
}
