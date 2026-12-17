// Shared line art used by the encyclopaedia and inspiration preference tiles.
  const marks={
    sightseeing:'M12 22s7-5.2 7-12a7 7 0 1 0-14 0c0 6.8 7 12 7 12Z M14.5 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
    religion:'M3 7c5 2 13 2 18 0M4 11h16M7 8v13m10-13v13M7 15h10',
    nature:'M3 20 10 7l4 7 3-5 4 11H3Zm5-10 2 2 2-1',
    leisure:'M8 21h8m-4-4v4m-7-9V9a7 7 0 0 1 14 0v3M5 12a7 7 0 0 0 14 0m-10 0h6m-3-3v6',
    food:'M4 4v6a2 2 0 0 0 2 2h1v8m3-16v6a2 2 0 0 1-2 2H7V4m12 16V4c-3 1-5 4-5 8h5',
    cafe:'M5 8h12v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V8Zm12 1h2a2 2 0 0 1 0 4h-2M3 21h17M8 3v2m5-2v2',
    shop:'M5 9h14l1 12H4L5 9Zm4 1V7a3 3 0 0 1 6 0v3',
    shopping:'M3 9h18l-2-5H5L3 9Zm1 0v12h16V9M9 21v-7h6v7M3 9c0 3 4 3 4 0 0 3 5 3 5 0 0 3 5 3 5 0 0 3 4 3 4 0',
    experience:'M12 3v4m0 10v4m9-9h-4M7 12H3m15-6-2.5 2.5m-7 7L6 18m12 0-2.5-2.5m-7-7L6 6m6 3 1 2 2 1-2 1-1 2-1-2-2-1 2-1 1-2Z'
  }
  export function categoryIcon(id){
    const ns='http://www.w3.org/2000/svg'
    const graphic=document.createElementNS(ns,'svg')
    for(const [key,value] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.65','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}))graphic.setAttribute(key,value)
    const glyph=document.createElementNS(ns,'path')
    glyph.setAttribute('d',marks[id]||marks.sightseeing)
    graphic.append(glyph)
    return graphic
  }

export function categoryCheckmark(){
  const root=document.createElement('span')
  root.className='av-category-check';root.setAttribute('aria-hidden','true')
  const ns='http://www.w3.org/2000/svg'
  const svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path')
  for(const [name,value] of Object.entries({viewBox:'0 0 16 16',fill:'none',focusable:'false'}))svg.setAttribute(name,value)
  for(const [name,value] of Object.entries({d:'m3 8 3.25 3.25L13 4.5',stroke:'currentColor','stroke-width':'2.8','stroke-linecap':'round','stroke-linejoin':'round'}))path.setAttribute(name,value)
  svg.append(path);root.append(svg)
  return root
}
