import {curatedCatalogue} from './japan-catalog.js'
import {verifiedPhoto} from './guide-photo-index.js'
import {japanPhotoAdditions} from './japan-photo-additions.js'
import {westJapanDayRoutes} from './west-japan-catalog.js'
import {tohokuDayRoutes} from './tohoku-catalog.js'
import {chubuDayRoutes} from './chubu-catalog.js'
import {kyushuDayRoutes} from './kyushu-catalog.js'
import {hokkaidoDayRoutes} from './hokkaido-catalog.js'
import {kantoDayRoutes} from './kanto-catalog.js'
import {kansaiDayRoutes} from './kansai-catalog.js'
// Original self-guided suggestions. References are not AV products or endorsements.
const routes=[
 ['京都','京都東山古街一日',['清水寺','三年坂','二年坂','高台寺','八坂神社','祇園花見小路'],'從東山坡道一路走到祇園。途中有石階，請留意私人巷道和拍攝規定。',
  [['Klook 京都一日遊','https://www.klook.com/zh-TW/blog/kyoto-day-tour/'],['KKday 京都一日遊','https://www.kkday.com/zh-tw/product/771321']]],
 ['大阪','大阪城、新世界與道頓堀一日',['大阪城公園','通天閣','黑門市場','道頓堀'],'先逛大阪城，再走新世界與黑門市場；晚餐留給難波。各點可搭地鐵銜接。',
  [['KKday 大阪景點','https://www.kkday.com/zh-tw/blog/3525/asia-japan-osaka-must-visit'],['Klook 大阪市區一日遊','https://www.klook.com/zh-TW/activity/86436-osaka-city-osaka-castle-tombori-river-walk-tsutenkaku-one-day-walking-tour/']]],
 ['京都・龜岡','嵐山與保津峽一日',['嵐山觀光小火車','保津川遊船','和服森林'],'小火車抵達龜岡端後，另轉車到實際上船處；遊船在嵐山下船。先核對鐵道冬季停駛、船班與集合時間，停駛時改走嵐山步行路線。',
  [['嵯峨野觀光鐵道','https://www.sagano-kanko.co.jp/train-info/'],['保津川遊船交通','https://www.hozugawakudari.jp/access']]],
 ['京都北部','天橋立北岸與伊根一日',['天橋立纜車（傘松公園）','伊根灣遊船'],'兩點位於不同市町，先查天橋立北岸往伊根的巴士；纜車從府中站上山，末班車與出海狀況以公告為準。',
  [['天橋立纜車','https://www.tankai.jp/trip/cable/'],['伊根灣遊船','https://www.tankai.jp/trip/ineboat/']]],
 ['大阪','天保山港區親子一日',['大阪海遊館','天保山大摩天輪','聖瑪利亞大阪港觀光船'],'由大阪港站開始，三站在同一港區。若風浪停船，海遊館和港區散步可獨立安排。',
  [['海遊館','https://www.kaiyukan.com/language/eng/'],['聖瑪利亞號','https://suijo-bus.osaka/cruiselist/santamaria/']]],
 ...westJapanDayRoutes,
 ...tohokuDayRoutes,
 ...chubuDayRoutes,
 ...kyushuDayRoutes,
 ...hokkaidoDayRoutes,
 ...kantoDayRoutes,
 ...kansaiDayRoutes
]


const keyPhotoByRoute = {
  '京都東山古街一日':'26-清水寺',
  '大阪城、新世界與道頓堀一日':'27-大阪城公園',
  '嵐山與保津峽一日':'hozu-boat',
  '名古屋城、榮與大須一日遊':'23-nagoya-castle',
  '札幌市中心一日散步':'01-sapporo-susukino',
  '仙台青葉山與伊達歷史半日':'04-sendai-castle'
}
export const guideDayRoutes=routes.map(route=>{
  if(route[1]==='天橋立北岸與伊根一日')return [...route,japanPhotoAdditions['route-amanohashidate-ine']]
  if(route[5]||!Object.hasOwn(keyPhotoByRoute,route[1]))return route
  const place=curatedCatalogue.find(p=>p.key===keyPhotoByRoute[route[1]])
  const photo=place&&(place.photo||verifiedPhoto(place))
  return photo?[...route,{...photo,caption:'路線景點・'+place.name}]:route
})
