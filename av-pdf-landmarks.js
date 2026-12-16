// Only exact, manually identified attraction aliases. Never fetch a remote
// URL supplied by a user's trip or use broad substring/fuzzy matching.
const commons='https://commons.wikimedia.org/wiki/File:'
const cc='https://creativecommons.org/'
const landmarks=[
 ['https://upload.wikimedia.org/wikipedia/commons/6/62/Amanohashidate_hiryukan.jpg',
  ['天橋立飛龍觀','天橋立ビューランド','Amanohashidate View Land','飛龍觀'],
  ['宮津','宮津市','Miyazu','Miyazu City','京都府宮津市'],
  '天橋立南側飛龍觀','pastaitaken','Amanohashidate_hiryukan.jpg','CC BY 3.0','licenses/by/3.0/'],
 ['./photos/200793009ca5811e.webp',['天橋立','天橋立沙洲','天橋立砂洲','Amanohashidate','天橋立展望','天橋立（傘松公園）'],
  ['宮津','宮津市','Miyazu','Miyazu City','京都府宮津市'],
  '天橋立沙洲，攝於傘松公園','663highland','Amanohashidate_view_from_Kasamatsu_Park01s3s4410.jpg','CC BY 2.5','licenses/by/2.5/'],
 ['./photos/6a7776593d83392b.webp',['伊根舟屋','伊根舟屋群','伊根舟屋聚落','伊根の舟屋','伊根の舟屋群','伊根町舟屋群','Funaya houses at Ine','Ine Funaya','伊根舟屋・伊根灣遊船'],
  ['伊根','伊根町','Ine','Ine-cho','Ine Town','京都府伊根町','與謝郡伊根町','与謝郡伊根町'],
  '京都府伊根町舟屋群','Naokijp','Funaya_in_Ine_Town,_Yosa_District,_Kyoto_Prefecture_003.jpg','CC BY-SA 4.0','licenses/by-sa/4.0/'],
 ['./spot-osakacastle.webp',['大阪城','大阪城天守閣','大阪城公園','Osaka Castle','Osaka Castle Park','Ōsaka Castle'],
  ['大阪','大阪市','Osaka','Osaka City','大阪市中央區','大阪市中央区','大阪府大阪市'],
  '從大阪城公園的日本庭園望向大阪城天守閣','くるくるすうがく','日本庭園から望む大阪城.jpg','CC0 1.0','publicdomain/zero/1.0/'],
 ['./photos/3fd1574a65d21660.webp',['奈良公園','奈良公園・東大寺','Nara Park','奈良鹿公園','奈良公園（鹿）','奈良公園看鹿'],
  ['奈良','奈良市','Nara','Nara City','奈良縣奈良市','奈良県奈良市','奈良縣','奈良県'],
  '奈良公園的鹿','Sohant','Nara_park_deer.jpg','CC BY 4.0','licenses/by/4.0/']
]
const norm=value=>typeof value==='string'?value.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{M}]+/gu,''):''
const badRoute=/↔|→|➜|⟶|⇢|⇒|->|\/|、|(?:\b(?:flight|transit|airport)\b)|航班|機場|空港/
export function landmarkPdfPhoto(stop,fallbackCountry){
  const raw=String(stop?.name??'')
  if(badRoute.test(raw)||!['日本','japan','jp'].includes(norm(stop?.country||fallbackCountry)))return null
  const key=norm(raw),city=norm(stop?.city)
  for(const [file,names,cities,alt,author,source,license,licensePath] of landmarks){
    if(!names.some(name=>norm(name)===key))continue
    if(city&&!cities.some(name=>norm(name)===city))return null
    return {src:file,alt,credit:author+'／Wikimedia Commons（縮放及轉檔）',
      creditUrl:commons+encodeURIComponent(source).replace(/%2F/g,'/'),license,licenseUrl:cc+licensePath,editorialPriority:9}
  }
  return null
}
