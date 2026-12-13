// Original category vignettes: decorative, not representations of individual sites.
const scenes=[
 [['神社'],['#f7dcc5','#8a3c36','#d2654c'], '<path d="M52 60Q145 74 238 60M63 83H226M81 76v70m126-70v70" stroke-width="12"/><path d="M114 111q32 5 63 0m-54 9v19m45-19v19" stroke-width="5"/>'],
 [['寺院','城郭'],['#e4e9d4','#3e5f51','#b77f54'],'<path d="M100 63q28-5 45-32 18 26 45 32zm-17 28q34-7 62-29 28 22 62 29zm-21 33q46-9 83-32 36 24 83 32z"/><path d="M110 64v10m70-10v10M98 93v15m94-15v15m-111 17v24h128v-24m-87 4v20m46-20v20" fill="none" stroke-width="5"/>'],
 [['歷史街道','商店街'],['#f6dfc4','#654c45','#a77159'],'<path d="M12 74l44-20 36 15v70H12zm183 0l38-18 45 20v63h-83z"/><path d="M16 84h69m-69 12h69m115-12h76m-76 12h76m-244 4v34m30-34v34m160-34v34m31-34v34" fill="none" stroke="#f8e6c5" stroke-width="4"/><path d="M53 144h180m-154-10h135m-114-11h93m-72-10h56" fill="none" stroke-width="3"/>'],
 [['瀑布','水族館'],['#d9edf1','#426f82','#87b4b5'],'<path d="M8 121l33-30 35-5 20-38 41 14 40-18 30 47 44 12 34 31z"/><path d="M121 65q20 23 13 42-7 18-26 35m46-80q19 24 12 44-6 20 11 37" fill="none" stroke="#effbfb" stroke-width="9"/><path d="M39 149q36-8 72 0t68 0 72 0" fill="none" stroke-width="3"/>'],
 [['庭園','公園','自然景觀','觀景點','溫泉'],['#e0edda','#41695f','#8ca77f'],'<path d="M17 130 101 53l45 38 39-53 87 92z"/><path d="M160 71l25-33 31 33-16-7-13 8-13-8z" stroke="none" fill="#f7f5df"/><path d="M31 144q38-12 76 0t76 0 74 0" fill="none" stroke-width="4"/>'],
 [['市場','美食','小吃'],['#f4e0c9','#7f4e43','#b77455'],'<path d="M36 71h217l-16 40H51z"/><path d="M66 73l-6 34m37-34-4 34m39-34-1 34m34-34 1 34m33-34 4 34m28-34 7 34" stroke="#fff3d9" stroke-width="6"/><path d="M81 116h129q-9 31-64 33-55-2-65-33z"/>'],
 [['商店','購物','鞋店','電器店','藥妝','服飾'],['#ecdfd1','#66546f','#ad8e9e'],'<path d="M61 77h164l15 29H47zM68 110h151v39H68z"/><path d="M81 85h126m-113 31v27m21-27v27m65-27v27m21-27v27" fill="none" stroke="#fff3de" stroke-width="4"/><path d="M133 122h24l5 23h-34zm7 0q0-14 5-14t6 14" stroke="#fff3de" fill="none" stroke-width="3"/>'],
 [['遊樂園','親子','動物園'],['#f7e8d6','#875c69','#c4847f'],'<circle cx="145" cy="86" r="48" fill="none" stroke-width="5"/><path d="M145 38v96m-48-48h96m-82-34 68 68m0-68-68 68m34-34-27 64m27-64 27 64" fill="none" stroke-width="4"/><circle cx="145" cy="86" r="7"/>'],
 [['博物館','美術館','古蹟','文化'],['#e8e5f0','#585571','#997f9c'],'<path d="M54 78l90-39 92 39zm10 65h162v8H64z"/><path d="M79 84v57m32-57v57m33-57v57m34-57v57m32-57v57" stroke-width="8"/>'],
 [['城市地標','旅遊體驗'],['#dce8ee','#47667a','#7599ad'],'<path d="M26 144V96h38v48m4 0V79h39v65m54 0V87h28v57m9 0V69h35v75m7 0v-42h26v42m-153 0 11-41 13-75 13 75 11 41z"/><path d="M126 100h24m58-18v50m13-50v50m-136-38v38" fill="none" stroke="#eaf6f8" stroke-width="4"/>']
]
export function guideScene(place){
 const [,colors,art]=scenes.find(([tags])=>tags.some(tag=>place.tags.includes(tag)))||scenes[9]
 const ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg')
 const [sky,ink,paint]=colors
 let seed=0
 for(const c of place.name+'|'+place.city)seed=(Math.imul(seed,31)+c.codePointAt(0))>>>0
 svg.setAttribute('viewBox','0 0 290 172')
 svg.setAttribute('class','guide-scene')
 svg.setAttribute('aria-hidden','true')
 // Only constant art and palette plus bounded numbers are interpolated; no record markup is serialized.
 svg.innerHTML='<rect width="290" height="172" rx="12" fill="'+sky+'"/><circle cx="'+(46+seed%192)+'" cy="'+(30+seed%14)+'" r="19" fill="#fff0c4"/><path d="M0 119Q38 91 73 117T151 115 211 114 290 99V172H0Z" fill="'+paint+'" opacity=".23"/><g fill="'+paint+'" stroke="'+ink+'" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5">'+art+'</g><path d="M15 151h260" stroke="'+ink+'" stroke-width="3" stroke-linecap="round" opacity=".5"/>'
 return svg
}
