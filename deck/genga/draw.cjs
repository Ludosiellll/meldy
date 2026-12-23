// node draw.cjs <папка> <часть> <частей> [сцена[:кадр[,кадр…]]] [шаг]
const go=require('./shot.cjs'),fs=require('fs'),path=require('path');(async()=>{const[,,out,pt,ps,sel,step]=process.argv;const{b,p}=await go(['pen.js','fig.js','low.js','props.js','hands.js','head.js','ink.js','logo.js','logo2.js','close.js','cuts.js','throw.js','sil.js'],1920,1080);
await p.evaluate(m=>{MAN=m},process.env.MAN??'S');const N=await p.evaluate(()=>CUTS.map(c=>Math.round(c[1]*FPS)));let L=[];let g=0;N.forEach((n,c)=>{for(let k=0;k<n;k++)L.push([c,k,g++])});
if(sel){const[c,ks]=sel.split(':');L=L.filter(a=>a[0]==c-1&&(!ks||ks.split(',').includes(String(a[1]))))}if(step)L=L.filter((a,i)=>i%+step==0);L=L.filter((_,i)=>i%ps==pt);fs.mkdirSync(out,{recursive:true});
for(const[c,k,n]of L){const u=await p.evaluate(([c,k])=>{const s=new Pen(document.getElementById('c').getContext('2d'),1920,1080);s.d=k;CN=c;CUTS[c][0](s,k/FPS+(CUTS[c][2]||0));return document.getElementById('c').toDataURL('image/png')},[c,k]);fs.writeFileSync(path.join(out,sel?`c${c+1}_${String(k).padStart(3,'0')}.png`:`f${String(n).padStart(4,'0')}.png`),Buffer.from(u.split(',')[1],'base64'))}
await b.close()})();
