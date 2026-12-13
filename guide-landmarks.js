// Original landmark drawings. These are explicitly labelled as illustrations, never real photographs.
const shapes={
 '東京鐵塔':{ground:'#d7d7c3',sky:'#edf1de',red:'#ba4531',paint:[
  ['circle',{cx:111,cy:28,r:13,fill:'#e9c88f'}],
  ['path',{d:'M49 89 C64 72 71 53 75 30 L78 11 L83 11 L85 30 C89 53 95 72 112 89 H100 L94 80 H68 L61 89 Z',fill:'#e46b4b'}],
  ['path',{d:'M73 53h16 M66 67h30 M57 80h49 M77 30h8 M81 11V5',stroke:'#fcf4de','stroke-width':3,fill:'none'}],
  ['path',{d:'M77 43l14 22-23 16 M86 43L72 65l24 16',stroke:'#962c22','stroke-width':2,fill:'none'}]
 ]},
 '東京晴空塔':{ground:'#c5d9df',sky:'#e9f4f4',paint:[
  ['circle',{cx:112,cy:28,r:13,fill:'#f4cf9c'}],
  ['path',{d:'M68 89 Q76 66 77 34 L80 8 H82 L85 34 Q87 66 94 89 Z',fill:'#8099aa'}],
  ['path',{d:'M72 64h17 M73 48h15 M77 29h9 M81 8V3',stroke:'#46677b','stroke-width':3,fill:'none'}],
  ['path',{d:'M73 82l14-17-11-18 10-12',stroke:'#dcebef','stroke-width':2,fill:'none'}]
 ]},
 '伏見稻荷大社':{ground:'#ead4ab',sky:'#e9efdf',paint:[
  ['path',{d:'M51 89l22-31h15l24 31z',fill:'#d7c2a1'}],
  ['path',{d:'M55 66h55 M60 58h45 M66 57v22 M99 57v22',stroke:'#bd6749','stroke-width':4,fill:'none'}],
  ['path',{d:'M26 40 Q76 48 136 40 M29 54h103 M44 47v39 M117 48v38',stroke:'#b84432','stroke-width':7,fill:'none'}],
  ['path',{d:'M23 37 Q75 45 138 37',stroke:'#63372c','stroke-width':4,fill:'none'}]
 ]},
 '通天閣':{ground:'#cdd6d0',sky:'#eaf1e9',paint:[
  ['circle',{cx:117,cy:25,r:13,fill:'#edd596'}],
  ['path',{d:'M58 88l12-29V43h20v16l12 29H90l-4-12H74l-4 12Z',fill:'#90a29a'}],
  ['path',{d:'M66 44l4-13h21l5 13z M70 31V20h21v11z M77 20v-7h7v7z',fill:'#496762'}],
  ['path',{d:'M80 13V6 M68 49h27 M70 63h20 M62 79h34 M72 69l14 13 M88 69L74 82',stroke:'#eaf4dc','stroke-width':2,fill:'none'}]
 ]},
 '東京都廳展望室':{ground:'#cdd8df',sky:'#e8edf2',paint:[
  ['circle',{cx:116,cy:27,r:13,fill:'#f2ce9b'}],
  ['path',{d:'M39 89V44h8V32h9V22h13v12h7v9h8v5h8V38h7V23h14v12h7v12h8v42Z',fill:'#8295ac'}],
  ['path',{d:'M65 40v44 M54 48v36 M75 52v32 M101 41v43 M112 46v38 M122 57v27 M86 61v23',stroke:'#b8c6d1','stroke-width':4}]
 ]},
 '阿倍野 HARUKAS 300':{ground:'#c6d4d9',sky:'#e9f1f1',paint:[
  ['circle',{cx:115,cy:27,r:14,fill:'#f6d2a0'}],
  ['path',{d:'M51 88V68h12V43h10V18h41v70Z',fill:'#7c99ac'}],
  ['path',{d:'M78 22v63m9-63v63m9-63v63m9-63v63 M65 48h46 M65 60h46 M53 74h59',stroke:'#c5dde0','stroke-width':2,fill:'none'}]
 ]}
}
export function landmarkDrawing(name){
 const design=shapes[name];if(!design)return null
 const ns='http://www.w3.org/2000/svg'
 const e=(tag,props)=>{const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(props))n.setAttribute(k,v);return n}
 const svg=e('svg',{viewBox:'0 0 160 100','aria-hidden':'true',class:'landmark-drawing'})
 svg.append(e('rect',{x:0,y:0,width:160,height:100,rx:11,fill:design.sky}),
   e('path',{d:'M0 77Q32 68 63 81T125 80L160 74V100H0Z',fill:design.ground}),
   e('path',{d:'M0 90Q42 82 79 89T160 85V100H0Z',fill:'#c1cfc0'}))
 for(const [tag,props] of design.paint)svg.append(e(tag,props))
 return svg
}
