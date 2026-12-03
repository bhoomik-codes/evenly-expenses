import { encode } from 'uqr';

// Keep the invite token in the browser. The four white modules on each side
// are the QR quiet zone, not decorative padding.
export function drawInviteQR(canvas, link) {
 const {data}=encode(link,{ecc:'M',border:0});
 const quiet=4, px=10, width=(data.length+quiet*2)*px;
 canvas.width=canvas.height=width;
 const ctx=canvas.getContext('2d');
 if(!ctx)throw Error('Canvas is unavailable.');
 ctx.fillStyle='#fff';
 ctx.fillRect(0,0,width,width);
 ctx.fillStyle='#000';
 for(const [y,row] of data.entries())for(const [x,dark] of row.entries())
  if(dark)ctx.fillRect((x+quiet)*px,(y+quiet)*px,px,px);
}
