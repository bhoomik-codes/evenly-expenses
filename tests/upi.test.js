import {test} from 'node:test';
import assert from 'node:assert/strict';
import {upiPaymentURI} from '../web/upi.js';

test('UPI handoff encodes the payee and the exact INR amount without extra parameters',()=>{
 const uri=new URL(upiPaymentURI('person@bank','Dev & Friends',12345));
 assert.equal(uri.protocol,'upi:');
 assert.equal(uri.hostname,'pay');
 assert.deepEqual(Object.fromEntries(uri.searchParams),{pa:'person@bank',pn:'Dev & Friends',cu:'INR',am:'123.45'});
});
test('reusable QR has no amount and payment input is constrained',()=>{
 assert.equal(new URL(upiPaymentURI('person@bank','Andre')).searchParams.has('am'),false);
 for(const bad of ['person@','https://evil.test','name@bank&am=500.00'])assert.throws(()=>upiPaymentURI(bad,'Andre'));
 for(const bad of [0,-1,0.5,'1200'])assert.throws(()=>upiPaymentURI('person@bank','Andre',bad));
});
