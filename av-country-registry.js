// Register a sandbox country by adding one descriptor plus its own data files.
// Existing Japan catalogue keeps its own loader; this registry never requests an unselected country.
export const previewCountries=Object.freeze([
 Object.freeze({id:'KR',slug:'kr',label:'韓國',published:true,languages:['zh-Hant','zh-Hans','ko','en'],
  geography:'./data/kr-geography.json',catalogue:'./data/kr-catalog-v2/',capabilities:{guide:'geography-ready',events:'geography-ready',tourRoutes:'geography-ready',smartPlan:'geography-ready'}})
])
export const previewCountry=value=>previewCountries.find(d=>d.label===value||d.slug===String(value).toLowerCase()||d.id===value)||null
