import test from 'node:test';
import assert from 'node:assert/strict';
import {minor,split, balances,simplify,csvCell} from '../web/ledger.js';
test('minor unit conversion never rounds user input',()=>{assert.equal(minor('123.40','INR'),12340);assert.equal(minor('123','JPY'),123);assert.throws(()=>minor('1.2','JPY'));assert.throws(()=>minor('2e3','INR'));});
test('equal split allocates remainder in stable member order',()=>{assert.deepEqual(split(100,['a','b','c'],'Equal',{},'INR'),{a:34,b:33,c:33});});
test('percent cleans reserve and verifies sum',()=>{assert.deepEqual(split(19,['a','b'],'Percent',{a:'50',b:'50'},'INR'),{a:10,b:9});assert.throws(()=>split(800,['a','b'],'Percent',{a:'70',b:'40'},'INR'));});
test('exact & shares methods preserve the pot',()=>{assert.deepEqual(split(901,['a','b'],'Exact',{a:'2.00',b:'7.01'},'INR'),{a:200,b:701});assert.deepEqual(split(999999999999,['a','b'],'Shares',{a:'10',b:'2.50'},'INR'),{a:799999999999,b:200000000000});});
test('settling as suggested reduces both sides to zero',()=>{const members=[{id:'a'},{id:'b'},{id:'c'}];const entries=[{kind:'expense',payer:'a',amount:1200,shares:{a:300,b:600,c:300}},{kind:'settlement',payer:'b',recipient:'a',amount:300}];const net=balances(members,entries);assert.deepEqual(net,{a:600,b:-300,c:-300});const next=simplify(net).map(x=>({kind:'settlement',payer:x.from,recipient:x.to,amount:x.amount}));assert.deepEqual(balances(members,[...entries,...next]),{a:0,b:0,c:0});});
test('CSV protects formulas and quotes fields',()=>{assert.equal(csvCell('=1+1'),String.fromCharCode(34,39)+'=1+1'+String.fromCharCode(34));assert.equal(csvCell('one, '+String.fromCharCode(34)+'two'+String.fromCharCode(34)),'"one, ""two"""');});
