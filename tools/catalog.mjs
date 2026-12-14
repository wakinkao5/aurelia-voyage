import {applyTohokuDelivery} from '../tohoku-import.js'
import {applyChubuDelivery} from '../chubu-import.js'
import {applyKyushuDelivery} from '../kyushu-import.js'
import {applyHokkaidoDelivery} from '../hokkaido-import.js'
import {applyKantoDelivery} from '../kanto-import.js'
import {applyKansaiDelivery} from '../kansai-import.js'
import fs from 'node:fs'
import {mergeKansaiGuide} from '../guide-kansai-experiences.js'
import {spotGuide} from '../spot-guide.js'
import {popularJapan} from '../guide-popular-japan.js'
import {indexGuide,guideVisible,loadGuide} from '../japan-guide.js'
globalThis.fetch=async path=>new Response(fs.readFileSync(path))
const c=applyTohokuDelivery(applyChubuDelivery(applyKyushuDelivery(applyHokkaidoDelivery(applyKantoDelivery(applyKansaiDelivery(mergeKansaiGuide([...spotGuide,...popularJapan]))))))).filter(guideVisible).map(indexGuide)
const data=await loadGuide(c)
if(!data.complete)throw Error('missing region')
for(const {id,name,destination,city,prefCode,tags,photo,weight,aliases} of [...c,...data.basics]){
 console.log(JSON.stringify({key:id||[destination,prefCode,city,name].join('|'),name,destination,city,tags,photo,weight,aliases}))
}
