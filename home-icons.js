const outlines = [
  ['circle',{cx:24,cy:24,r:17}],['path',{d:'m31 17-4 10-10 4 4-10z'}],
  ['path',{d:'M13 37c2-5 3-6 8-6h7c5 0 7-4 7-7s-3-7-7-7h-3'}],['circle',{cx:13,cy:37,r:3}],['path',{d:'M24 13c0 4-5 9-5 9s-5-5-5-9a5 5 0 0 1 10 0z'}],
  ['path',{d:'M7 36V18l17-7 17 7v18M7 36h34M15 35v-9m9 9v-9m9 9v-9M5 20h38'}],
  ['path',{d:'M24 14c-6-5-12-6-17-4v25c6-2 12-1 17 4 5-5 11-6 17-4V10c-5-2-11-1-17 4zm0 0v25'}],
  ['path',{d:'M10 17h27m-7-7 7 7-7 7M38 31H11m7-7-7 7 7 7'}],
  ['rect',{x:7,y:16,width:34,height:23,rx:4}],['path',{d:'M19 16v-3a3 3 0 0 1 3-3h4a3 3 0 0 1 3 3v3M7 25h34m-17-3v6'}]
]
const groups = [[0,1],[2,3,4],[5],[6],[7],[8,9]]
export function homeIcon(index) {
  const ns='http://www.w3.org/2000/svg'
  const svg=document.createElementNS(ns,'svg')
  Object.entries({viewBox:'0 0 48 48',fill:'none',stroke:'currentColor','stroke-width':3.4,
    'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}).forEach(([key,value])=>svg.setAttribute(key,value))
  for (const i of groups[index]) {
    const [tag,attrs]=outlines[i]
    const node=document.createElementNS(ns,tag)
    for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value)
    svg.append(node)
  }
  return svg
}
