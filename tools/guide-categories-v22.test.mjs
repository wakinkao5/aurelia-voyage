import assert from 'node:assert/strict'
import test from 'node:test'
import {guideCategories,classifyPlace,isAdultPlace,originalTags} from '../guide-categories.js'

test('exact nine global categories and a stable order', ()=>{
  assert.deepEqual(guideCategories.map(x=>x.label), ['觀光景點','宗教文化','自然景觀','休閒娛樂','特色美食','咖啡甜點','特色商店','購物商圈','旅遊體驗'])
  assert.equal(new Set(guideCategories.map(x=>x.id)).size,9)
})
test('real-style curated points map independently from legacy ancillary categories', ()=>{
  const tests=[
    ['淺草寺',['古蹟','文化','寺院'],'religion'],
    ['景福宮',['古蹟','文化'],'sightseeing'],
    ['中正紀念堂',['古蹟','文化'],'sightseeing'],
    ['大英博物館',['博物館','文化','旅遊體驗'],'leisure'],
    ['聖家堂',['大教堂','古蹟'],'religion'],
    ['Sultan Mosque',['古蹟','文化'],'religion'],
    ['洛東江濕地',['自然景觀'],'nature'],
    ['日月潭',['湖泊','親子'],'nature'],
    ['臺北101觀景臺',['展望台','自然景觀'],'sightseeing'],
    ['築地市場',['市場','購物','美食','商店'],'shopping'],
    ['潮牌門市',['服飾','購物'],'shop'],
    ['連鎖藥妝',['藥妝店','購物','商店'],'shop'],
    ['大丸心齋橋店',['百貨公司','購物','商店'],'shopping'],
    ['平價拉麵',['小吃','美食'],'food'],
    ['甜點工作室',['甜點','美食'],'cafe'],
    ['箱根溫泉',['自然景觀'],'experience'],
    ['北投三溫暖',['溫泉','親子'],'experience'],
    ['釜山汗蒸幕',['休閒娛樂','親子'],'experience'],
    ['名古屋スーパー銭湯',[],'experience'],
    ['Seoul Dragon Hill Spa',['親子'],'experience'],
    ['韓國汗蒸幕',['汗蒸幕','文化'],'experience'],
    ['市民洗浴中心',[],'experience']
  ]
  for (const [name,tags,expected] of tests) assert.equal(classifyPlace({name,tags}),expected,name)
})
test('English V2.1 structured types remain compatible, including overrides', ()=>{
  const types={
    restaurant:'food',heritage:'sightseeing',cafe:'cafe',worship:'religion',
    street_food:'food',dessert:'cafe',museum:'leisure',gallery:'leisure',
    electronics:'shop',attraction:'sightseeing',park:'nature',viewpoint:'sightseeing',
    shop:'shop',pharmacy:'shop',theme_park:'leisure',mall:'shopping',department_store:'shopping',
    traditional_market:'shopping',cultural_experience:'experience',cable_car:'experience'
  }
  for (const [category,id] of Object.entries(types)) assert.equal(classifyPlace({category}),id,category)
  assert.equal(classifyPlace({category:'heritage',tags:['神社']}),'religion')
  assert.equal(classifyPlace({category:'restaurant',tags:['咖啡廳']}),'cafe')
  assert.equal(classifyPlace({mainCategory:'experience',category:'shop'}),'experience')
  assert.equal(classifyPlace({category:'worship',name:'草津溫泉 光泉寺'}),'religion')
})
test('adult venues excluded but not lawful bathing or innocuous keywords', ()=>{
  for(const place of [
    {name:'渋谷ソープランド△',tags:['洗浴中心']},
    {name:'Test Soapland',category:'spa',mainCategory:'experience'},
    {name:'Example',category:'adult_entertainment'},
    {name:'Example',aliases:['Adult Shop'],category:'shop'},
    {name:'Example',tags:['泡泡浴']},
    {name:'Example',category:'erotic-massage'}
  ]) {
    assert.equal(isAdultPlace(place),true)
    assert.equal(classifyPlace(place),null)
  }
  for(const place of [
    {name:'東京風俗博物館',tags:['博物館']},
    {name:'成人教育館',tags:['展覽館']},
    {name:'親子泡泡浴體驗',tags:['旅遊體驗']},
    {name:'Hostel Museum',tags:['博物館']},
    {name:'附近溫泉',tags:['泡湯'],intro:'不提供成人娛樂'}
  ]) {
    assert.equal(isAdultPlace(place),false,place.name)
    assert.notEqual(classifyPlace(place),null)
  }
})
test('source data preserved and unknown/pending data not guessed', ()=>{
  const tags=Object.freeze(['  親子  ','美食','美食'])
  const entry=Object.freeze({name:'測試',tags,category:'restaurant'})
  assert.equal(classifyPlace(entry),'food')
  assert.deepEqual(originalTags(entry),['  親子  ','美食','restaurant'])
  assert.deepEqual(entry.tags,['  親子  ','美食','美食'])
  assert.equal(classifyPlace({name:'未核定',tags:['未知分類','親子']}),null)
  assert.equal(classifyPlace(null),null)
})
