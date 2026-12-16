import test from 'node:test';
import assert from 'node:assert/strict';
import {calculatorValue,convertExchange,EXCHANGE_CURRENCIES,EXCHANGE_STORAGE_KEY,
  loadExchangeSettings,newCalculator,parseExchangeRate,pressCalculator,saveExchangeSettings} from '../av-exchange.js';
const press = (keys,state=newCalculator()) => keys.reduce(pressCalculator,state);
const sequence = (...keys) => press(keys.flatMap(k=>typeof k==='number'?[...String(k)]:[k]));
test('九種幣別、給定匯率雙向換算與八折範例',() => {
  assert.equal(Object.keys(EXCHANGE_CURRENCIES).length,9);
  assert.equal(convertExchange(12800,0.21),2688);
  assert.equal(convertExchange(2100,0.21,true),10000);
  assert.equal(convertExchange(8000,0.21),1680);
  assert.equal(calculatorValue(sequence(10000,'折扣',80,'=')),8000);
  assert.equal(calculatorValue(sequence(10000,'折扣',80,'%','=')),8000);
});
test('四則、連續運算、百分比、小數、折扣',() => {
  assert.equal(calculatorValue(sequence(12,'+',8,'×',3,'−',4,'÷',7,'=')),8);
  assert.equal(calculatorValue(sequence(200,'+',10,'%','=')),220);
  assert.equal(calculatorValue(sequence(200,'−',10,'%','=')),180);
  assert.equal(calculatorValue(sequence(200,'×',10,'%','=')),20);
  assert.equal(calculatorValue(sequence(10,'%')),0.1);
  assert.equal(calculatorValue(sequence(0,'.',1,'+',0,'.',2,'=')),0.3);
  assert.equal(calculatorValue(sequence(100,'折扣',0,'=')),0);
});
test('同步預覽、無效匯率、除零、無效折扣、數字過長',() => {
  assert.equal(calculatorValue(sequence(5,'×',2)),10);
  assert.equal(calculatorValue(sequence(1,'÷',0)),null);
  assert.equal(sequence(1,'÷',0,'=').error,'不能除以零');
  assert.equal(sequence(10,'折扣',101,'=').error,'折扣請輸入 0 到 100');
  for(const bad of ['',0,-1,'NaN','Infinity','-0.1','1e3','1,5','0.0000000000001',1000001]) assert.equal(parseExchangeRate(bad),null);
  assert.equal(parseExchangeRate('０．２１'),0.21);
  assert.equal(convertExchange(1,null),null);
  assert.equal(convertExchange(1e14,1000),null);
  assert.equal(calculatorValue(sequence(99999999999999,9)),99999999999999);
});
test('退格、清除、操作符替換及錯誤後可重新輸入',() => {
  assert.equal(calculatorValue(sequence(100,'⌫')),10);
  assert.equal(calculatorValue(sequence(100,'AC')),0);
  assert.equal(calculatorValue(sequence(4,'×','+',3,'=')),7);
  assert.equal(calculatorValue(sequence(1,'÷',0,'=',5)),5);
  assert.equal(calculatorValue(sequence(4,'+',3,'=',1)),1);
});
test('固定匯率、幣別與方向以獨立 key 儲存，重新載入維持',() => {
  const map = new Map([['unrelated-file','preserved']]);
  const storage = {getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
  assert.deepEqual(loadExchangeSettings(storage),{currency:'JPY',reverse:false,rates:{}});
  assert.equal(saveExchangeSettings({currency:'KRW',reverse:true,rates:{JPY:0.21,KRW:0.023,HKD:0.000000000001}},storage),true);
  assert.deepEqual(loadExchangeSettings(storage),{currency:'KRW',reverse:true,rates:{JPY:0.21,KRW:0.023,HKD:0.000000000001}});
  assert.equal(map.get('unrelated-file'),'preserved');
  map.set(EXCHANGE_STORAGE_KEY,'{"currency":"BAD","reverse":true,"rates":{"JPY":"0","USD":"31.5"}}');
  assert.deepEqual(loadExchangeSettings(storage),{currency:'JPY',reverse:true,rates:{USD:31.5}});
  const blocked = {getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}};
  assert.deepEqual(loadExchangeSettings(blocked),{currency:'JPY',reverse:false,rates:{}});
  assert.equal(saveExchangeSettings({},blocked),false);
});
