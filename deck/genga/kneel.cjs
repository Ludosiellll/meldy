// node kneel.cjs <out.png> : студент с точкой для низа главной (home3/kneel.webp) — рисунок 18 сцены 7 вдвое крупнее, без бланка,
// пола и пыли; точка нарисована ровным кругом поверх кисти, как в логотипе.
const go=require('./shot.cjs'),fs=require('fs');(async()=>{const{b,p}=await go(['pen.js','fig.js','low.js','props.js','hands.js','head.js','ink.js','logo.js','logo2.js','close.js','cuts.js','throw.js','sil.js'],3840,2160);
const u=await p.evaluate(()=>{const K=18,R=17,PAPER=253,X=430,Y=1116,W=832,H=694,cv=document.getElementById('c'),x=cv.getContext('2d',{willReadFrequently:true});MAN='S';let at=null;dot=(s,q)=>{at=q};
const s=new Pen(x,1920,1080);x.setTransform(2,0,0,2,0,0);x.fillRect(0,0,1920,1080);s.d=K;CN=6;CUTS[6][0](s,K/FPS);
const disc=(r,c)=>{x.beginPath();x.arc(at[0]+4,at[1]-10,r,0,7);x.fillStyle=c;x.fill()};disc(R,'#fefefd');disc(R-2.2,'#fecd2a');
const im=x.getImageData(X,Y,W,H),d=im.data,g=i=>(d[i]+d[i+1]+d[i+2])/3,clear=i=>{d[i]=d[i+1]=d[i+2]=PAPER};
for(let y=0;y<H;y++){let n=0;for(let i=y*W*4;i<(y+1)*W*4;i+=4)if(g(i)>190&&g(i)<250)n++;for(let q=0;q<W;q++){const i=(y*W+q)*4,v=g(i);
if((n>300&&v>190&&v<250)||(q>580&&y>574)||Math.min(d[i],d[i+1],d[i+2])>=250)clear(i)}}
const o=document.createElement('canvas');o.width=W;o.height=H;o.getContext('2d').putImageData(im,0,0);return o.toDataURL('image/png')});
fs.writeFileSync(process.argv[2],Buffer.from(u.split(',')[1],'base64'));await b.close()})();
