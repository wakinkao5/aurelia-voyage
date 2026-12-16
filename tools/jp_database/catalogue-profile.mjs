import {curatedCatalogue} from '../../japan-catalog.js';
import {indexGuide} from '../../japan-guide.js';
const c=curatedCatalogue.map(indexGuide).filter(x=>x.destination==='日本');
console.log(JSON.stringify(Object.fromEntries(c.map(x=>[x.key||x.id||x.name,x]))));
