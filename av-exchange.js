export const EXCHANGE_CURRENCIES = Object.freeze({
  TWD: ['🇹🇼','新臺幣'], JPY: ['🇯🇵','日圓'], KRW: ['🇰🇷','韓元'],
  HKD: ['🇭🇰','港幣'], CNY: ['🇨🇳','人民幣'], USD: ['🇺🇸','美元'],
  EUR: ['🇪🇺','歐元'], THB: ['🇹🇭','泰銖'], SGD: ['🇸🇬','新加坡幣']
});
export const EXCHANGE_STORAGE_KEY = 'av.exchange.fixed-rates.v1';
const foreignCodes = Object.keys(EXCHANGE_CURRENCIES).filter(code => code !== 'TWD');
const ops = { '+': '+', '−': '-', '×': '*', '÷': '/', '折扣': 'discount' };
const maxMagnitude = 1e15;
const digits = /^\d$/;
const acceptedRate = /^(?:\d+(?:\.\d{0,12})?|\.\d{1,12})$/;
const fmt = new Intl.NumberFormat('zh-TW', {maximumFractionDigits: 8});
const rateFmt = new Intl.NumberFormat('zh-TW', {minimumFractionDigits: 4, maximumFractionDigits: 12});
function bounded(n) {
  if (!Number.isFinite(n) || Math.abs(n) >= maxMagnitude) throw new RangeError('超過可計算範圍');
  return Object.is(n,-0) ? 0 : Number(n.toPrecision(14));
}
export function parseExchangeRate(raw) {
  const text = String(raw ?? '').normalize('NFKC').trim();
  const value = Number(text);
  return acceptedRate.test(text) && Number.isFinite(value) && value > 0 && value <= 1e6 ? value : null;
}
function localStore() {
  try { return globalThis.localStorage; } catch { return null; }
}
export function loadExchangeSettings(storage = localStore()) {
  const settings = {currency:'JPY', reverse:false, rates:{}};
  try {
    const value = JSON.parse(storage?.getItem(EXCHANGE_STORAGE_KEY) ?? 'null');
    if (!value || typeof value !== 'object') return settings;
    settings.currency = foreignCodes.includes(value.currency) ? value.currency : 'JPY';
    settings.reverse = value.reverse === true;
    for (const code of foreignCodes) {
      const saved = value.rates?.[code];
      const rate = parseExchangeRate(typeof saved === 'number' && Number.isFinite(saved) ? saved.toFixed(12) : saved);
      if (rate !== null) settings.rates[code] = rate;
    }
  } catch { /* Defaults work even when device storage is blocked. */ }
  return settings;
}
export function saveExchangeSettings(settings, storage = localStore()) {
  if (!storage) return false;
  try { storage.setItem(EXCHANGE_STORAGE_KEY, JSON.stringify(settings)); return true; }
  catch { return false; }
}
export function convertExchange(amount, rate, reverse = false) {
  if (amount == null || !Number.isFinite(amount) || !Number.isFinite(rate) || rate <= 0) return null;
  try { return bounded(reverse ? amount / rate : amount * rate); }
  catch { return null; }
}
export function newCalculator() {
  return {entry:'0', lhs:null, op:null, waiting:false, fresh:false, error:'', isPercent:false};
}
function arithmetic(lhs, op, rhs, percent = false) {
  switch (op) {
    case '+': return bounded(lhs + (percent ? lhs * rhs : rhs));
    case '-': return bounded(lhs - (percent ? lhs * rhs : rhs));
    case '*': return bounded(lhs * rhs);
    case '/':
      if (rhs === 0) throw new RangeError('不能除以零');
      return bounded(lhs / rhs);
    case 'discount': {
      const p = percent ? rhs : rhs / 100;
      if (p < 0 || p > 1) throw new RangeError('折扣請輸入 0 到 100');
      return bounded(lhs * p);
    }
    default: return bounded(rhs);
  }
}
export function calculatorValue(s) {
  if (s.error) return null;
  try {
    return s.op && !s.waiting ? arithmetic(s.lhs,s.op,Number(s.entry),s.isPercent) : Number(s.entry);
  } catch { return null; }
}
export function pressCalculator(state, key) {
  if (key === 'AC') return newCalculator();
  let s = {...state};
  if (s.error) {
    if (digits.test(key) || key === '.') s = newCalculator();
    else return s;
  }
  if (digits.test(key) || key === '.') {
    const next = s.waiting || s.fresh || s.isPercent ? '0' : s.entry;
    if (s.fresh) { s.lhs = null; s.op = null; }
    const input = next === '0' && key !== '.' ? key : key === '.' && next.includes('.') ? next : next + key;
    if (input.replace('.', '').length <= 14) s.entry = input;
    return {...s,waiting:false,fresh:false,isPercent:false};
  }
  if (key === '⌫') {
    if (s.waiting) return s;
    if (s.fresh || s.isPercent || s.entry.includes('e')) return {...s,entry:'0',fresh:false,isPercent:false};
    const next = s.entry.slice(0,-1);
    return {...s,entry:next === '-' || next === '' ? '0' : next};
  }
  try {
    if (key === '%') {
      if (s.waiting || s.isPercent) return s;
      return {...s,entry:String(bounded(Number(s.entry)/100)),isPercent:true};
    }
    if (key === '=') {
      if (!s.op || s.waiting) return s;
      const answer = arithmetic(s.lhs,s.op,Number(s.entry),s.isPercent);
      return {...newCalculator(),entry:String(answer),fresh:true};
    }
    if (Object.hasOwn(ops,key)) {
      const lhs = s.op && !s.waiting ? arithmetic(s.lhs,s.op,Number(s.entry),s.isPercent) : Number(s.entry);
      return {...newCalculator(),entry:String(lhs),lhs,op:ops[key],waiting:true};
    }
  } catch (error) {
    return {...newCalculator(),error:error.message || '無法計算'};
  }
  return s;
}
const keys = [
  ['⌫','退格；長按清除'], ['%','百分比'], ['折扣','折扣：例如原價，按折扣，輸入 80，再按等於'], ['÷','除'],
  ['7','7'], ['8','8'], ['9','9'], ['×','乘'],
  ['4','4'], ['5','5'], ['6','6'], ['−','減'],
  ['1','1'], ['2','2'], ['3','3'], ['+','加'],
  ['⇅','切換換算方向'], ['0','0'], ['.','小數點'], ['=','等於']
];
const keymap = {Enter:'=',Escape:'AC',Backspace:'⌫',Delete:'AC','-':'−','*':'×','/':'÷'};
function node(tag, attributes={}, ...children) {
  const n = document.createElement(tag);
  for (const [key,value] of Object.entries(attributes)) n.setAttribute(key,String(value));
  n.append(...children.filter(x => x != null));
  return n;
}
function currencyLabel(code) {
  return EXCHANGE_CURRENCIES[code].join(' ') + ' ' + code;
}
export function renderExchange({onBack=()=>{}}={}) {
  const settings = loadExchangeSettings();
  let calc = newCalculator();
  const back = node('button',{class:'avfx-back',type:'button','aria-label':'返回'},'‹');
  back.addEventListener('click',onBack);
  const header = node('header',{class:'avfx-header'},back,node('h1',{},'匯率計算機'));
  const selector = node('select',{'aria-label':'外幣幣別'},
    ...foreignCodes.map(code => node('option',{value:code},currencyLabel(code))));
  selector.value = settings.currency;
  const foreign = node('label',{class:'avfx-currency avfx-select'},selector,
    node('span',{'aria-hidden':'true',class:'avfx-chevron'},'⌄'));
  const local = node('span',{class:'avfx-currency'},currencyLabel('TWD'));
  const sourceName = node('div',{class:'avfx-money-name'});
  const destName = node('div',{class:'avfx-money-name'});
  const sourceAmount = node('div',{class:'avfx-money-number','data-avfx-source':'','aria-label':'輸入金額'});
  const destAmount = node('div',{class:'avfx-money-number','data-avfx-result':'','aria-label':'換算金額'});
  const panels = node('div',{class:'avfx-panels'},
    node('div',{class:'avfx-money avfx-input'},sourceName,sourceAmount),
    node('div',{class:'avfx-money avfx-output'},destName,destAmount));
  const status = node('p',{class:'avfx-status',role:'status'});
  const openRate = node('button',{type:'button',class:'avfx-rate-button','aria-haspopup':'dialog'},'');
  const rateInput = node('input',{type:'text',inputmode:'decimal',autocomplete:'off',maxlength:'21',
    'aria-label':'每 1 外幣等於多少新臺幣',placeholder:'輸入匯率'});
  const formNote = node('span',{class:'avfx-rate-error',role:'alert'});
  const rateLabel = node('span',{},'');
  const cancel = node('button',{type:'button'},'取消');
  const form = node('form',{class:'avfx-rate-form'},
    node('h2',{},'設定固定匯率'),node('label',{},rateLabel,rateInput),formNote,
    node('div',{class:'avfx-rate-actions'},cancel,node('button',{type:'submit',class:'avfx-save-rate'},'儲存')));
  const rateDialog = node('dialog',{class:'avfx-rate-dialog','aria-label':'設定固定匯率'},form);
  const pad = node('div',{class:'avfx-keys','aria-label':'計算機按鍵'});
  const section = node('section',{class:'avfx','aria-label':'AV 匯率計算機'},
    header,panels,status,pad,openRate,rateDialog);
  let swap;

  function closeRate() {
    if (rateDialog.open) rateDialog.close();
  }
  cancel.addEventListener('click',closeRate);
  rateDialog.addEventListener('close',()=>{if(section.isConnected)openRate.focus({preventScroll:true});});
  function update() {
    const code = settings.currency, rate = settings.rates[code], reverse = settings.reverse;
    const src = reverse ? local : foreign, dst = reverse ? foreign : local;
    if (!sourceName.contains(src)) {
      sourceName.replaceChildren(src);
      destName.replaceChildren(dst);
    }
    swap.setAttribute('aria-label',reverse ? '切換為外幣換新臺幣' : '切換為新臺幣換外幣');
    const amount = calculatorValue(calc);
    const result = convertExchange(amount,rate,reverse);
    const inputText = calc.error ? '錯誤' : calc.op && !calc.waiting && amount !== null ? fmt.format(amount)
      : calc.entry.includes('.') && !calc.fresh && !calc.isPercent ? calc.entry : fmt.format(Number(calc.entry));
    const outputText = result === null ? '—' : fmt.format(result);
    for (const [target,value] of [[sourceAmount,inputText],[destAmount,outputText]]) {
      target.textContent = value;
      target.dataset.size = value.length > 16 ? 'xs' : value.length > 12 ? 'sm' : 'lg';
    }
    const visual = Object.keys(ops).find(x => ops[x] === calc.op);
    const expression = visual
      ? fmt.format(calc.lhs) + ' ' + visual + (calc.waiting ? '' : ' ' + (calc.isPercent ? fmt.format(Number(calc.entry) * 100) + '%' : fmt.format(Number(calc.entry)))) : '';
    const issue = calc.error || (calc.op && !calc.waiting && amount === null ? '請檢查運算數值或折扣' :
      !rate ? '尚未設定匯率，請點下方設定。' : result === null ? '換算結果超過可顯示範圍。' : '');
    status.textContent = issue || expression;
    status.classList.toggle('avfx-status-problem',Boolean(issue));
    openRate.textContent = rate ? '固定匯率：1 ' + code + ' ＝ ' + rateFmt.format(rate) + ' TWD · 修改'
      : '設定固定匯率｜' + code + ' → TWD';
  }
  selector.addEventListener('change',() => {
    if (!foreignCodes.includes(selector.value)) return;
    settings.currency = selector.value;
    saveExchangeSettings(settings);
    closeRate();update();
  });
  function reverseDirection() {
    const previous = convertExchange(calculatorValue(calc),settings.rates[settings.currency],settings.reverse);
    if (previous !== null) calc = {...newCalculator(),entry:String(previous),fresh:true};
    else if (calc.error) calc = newCalculator();
    else calc = {...newCalculator(),entry:String(calculatorValue(calc) ?? Number(calc.entry)),fresh:true};
    settings.reverse = !settings.reverse;
    saveExchangeSettings(settings);update();
  }
  openRate.addEventListener('click',() => {
    const code=settings.currency, rate=settings.rates[code];
    rateLabel.textContent='1 '+code+' 等於多少 TWD？';
    rateInput.value=rate == null ? '' : rate.toFixed(12).replace(/\.?0+$/, '');
    formNote.textContent='';
    rateDialog.showModal();
    rateInput.focus({preventScroll:true});
  });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const rate = parseExchangeRate(rateInput.value);
    if (rate === null) {
      formNote.textContent='請輸入大於零的有效匯率（最多 12 位小數）。';
      rateInput.focus({preventScroll:true});return;
    }
    settings.rates[settings.currency]=rate;
    const saved=saveExchangeSettings(settings);
    update();
    if (saved) closeRate();
    else formNote.textContent='此裝置無法保存設定，匯率僅於本次使用。';
  });
  function press(key) {
    if(key==='⇅'){reverseDirection();return;}
    calc=pressCalculator(calc,key);update();
  }
  for(const [key,label] of keys) {
    const mode = key === '=' ? 'avfx-equals' : key === '⇅' ? 'avfx-swap' : Object.hasOwn(ops,key) || key === '%' ? 'avfx-op' : key === '⌫' ? 'avfx-clear' : '';
    const content=key==='⌫'?[node('span',{},key),node('small',{},'長按清除')]:[key];
    const b=node('button',{type:'button',class:mode,'aria-label':label,'data-avfx-key':key},...content);
    if(key==='⇅') swap=b;
    if(key==='⌫'){
      let timer,suppressClick=false;
      const cancelHold=()=>clearTimeout(timer);
      b.addEventListener('pointerdown',e=>{
        if(!e.isPrimary||e.button!==0)return;
        cancelHold();suppressClick=false;
        b.setPointerCapture?.(e.pointerId);
        timer=setTimeout(()=>{
          if(!b.isConnected)return;
          suppressClick=true;press('AC');
        },520);
      });
      for(const event of ['pointerup','pointercancel','lostpointercapture','blur'])b.addEventListener(event,cancelHold);
      b.addEventListener('contextmenu',e=>e.preventDefault());
      b.addEventListener('click',()=>{
        if(suppressClick){suppressClick=false;return;}
        press('⌫');
      });
    } else b.addEventListener('click',()=>press(key));
    pad.append(b);
  }
  section.addEventListener('keydown', e => {
    if(rateDialog.open||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;
    const key=keymap[e.key] ?? e.key;
    if(e.key==='Enter'&&e.target.tagName==='BUTTON')return;
    if(key==='AC'||keys.some(([x])=>x===key)){e.preventDefault();press(key);}
  });
  update();
  return section;
}
