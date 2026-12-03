const upiID=/^[a-z0-9][a-z0-9._-]{1,99}@[a-z0-9][a-z0-9.-]{1,39}$/i;
export function upiPaymentURI(id,name,amount){
 if(typeof id!=='string'||!upiID.test(id))throw Error('Enter a valid UPI ID like name@bank.');
 const fields=[['pa',id],['pn',String(name||'Evenly member').trim().slice(0,60)||'Evenly member'],['cu','INR']];
 if(amount!=null){
  if(!Number.isSafeInteger(amount)||amount<1)throw Error('Invalid payment amount.');
  fields.push(['am',(amount/100).toFixed(2)]);
 }
 return 'upi://pay?'+fields.map(([k,v])=>k+'='+encodeURIComponent(v)).join('&');
}
