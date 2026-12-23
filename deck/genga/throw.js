// ——— 7. Приземление, бросок через плечо, слово
let HEADMAIN='A',HEADEND='C',HSM=1;
// u — плечо, e — предплечье от плеча (0 вниз, 90 вперёд, минус назад), us — ракурс плеча, bow — прогиб корпуса
const THROW=(X,G,S)=>[[0,{hx:X-36,hy:300,lean:16,head:2,bow:0,us:1,fs:1,Rt:20,Rk:30,Rf:10,Lt:36,Lk:44,Lf:4,Lu:118,Le:34,Ru:-88,Re:30}],
 [.32,{hx:X,hy:G-262*S,lean:18,head:6,Rt:16,Rk:24,Rf:0,Lt:34,Lk:42,Lf:0},x=>x*x*.45+x*.55],[.46,{hy:G-150*S,lean:48,head:-10,Rt:88,Rk:118,Rf:0,Lt:52,Lk:108,Lf:34,Lu:46,Le:40,Ru:-70,Re:30},eo],[.8,{hy:G-158*S,lean:43,head:-14}],
 // встал, мяч у груди в двух руках
 [1.26,{hy:G-327*S,hx:X+6,lean:4,head:-3,Rt:7,Rk:9,Rf:0,Lt:-7,Lk:5,Lf:0,Lu:20,Le:104,Ru:14,Re:112}],[1.42,{hy:G-318*S,lean:8,Lu:24,Le:100,Ru:18,Re:108}],
 // замах: колено вверх, вес назад, рука уходит вниз и за спину
 [1.66,{hy:G-326*S,hx:X-8,lean:-7,bow:6,Lt:74,Lk:88,Lf:14,Ru:-30,Re:22,Lu:46,Le:66},'sp'],[1.84,{hy:G-323*S,hx:X-8,lean:-15,head:2,bow:11,Lt:82,Lk:80,Lf:8,Ru:-82,Re:-30,us:.9,Lu:74,Le:26},'sp'],
 // шаг: таз уходит вперёд, рука остаётся сзади, кисть за головой
 [1.99,{hy:G-307*S,hx:X+42,lean:-16,head:0,bow:16,Lt:48,Lk:18,Lf:-18,Ru:-106,Re:-62,us:1,Lu:88,Le:8},'sp'],[2.10,{hy:G-290*S,hx:X+82,lean:-10,bow:17,Ru:-122,Re:-58,Lu:80,Le:14},'sp'],
 // хлёст: локоть, потом кисть
 [2.17,{hx:X+100,lean:5,head:-2,bow:12,Ru:-170,Re:16,us:.85,Lu:52,Le:58},'sp'],[2.22,{hx:X+108,lean:14,bow:4,Ru:-212,Re:34,us:.94,Lu:26,Le:62},'sp'],[2.27,{hx:X+114,lean:23,bow:-3,Ru:-234,Re:10,us:1,Lu:-4,Le:52},'sp'],
 [2.35,{hx:X+122,hy:G-284*S,lean:35,head:0,bow:-12,Ru:-288,Re:6,Lu:-54,Le:24},'sp'],[2.52,{hx:X+130,hy:G-278*S,lean:44,head:-8,bow:-18,Ru:-338,Re:18,Lu:-98,Le:8},'sp'],[2.70,{hx:X+134,hy:G-280*S,lean:42,head:-12,Ru:-344,Re:24,Lu:-94,Le:10}],
 // приставил ногу и выпрямился
 [3.12,{hx:X+181,hy:G-326*S,lean:5,head:-6,bow:0,Ru:-357,Re:16,Lu:2,Le:12,Rt:7,Rk:9,Lt:-7,Lk:5,Lf:0}],[3.4,{hy:G-328*S,lean:3,head:-6,Ru:-362,Re:15,Lu:0,Le:12}],
 // точка встала: присел, вскинул кулак, дёрнул локоть вниз, рука в карман
 [3.58,{hy:G-312*S,lean:11,head:0,Rt:18,Rk:30,Lt:4,Lk:24,Ru:-356,Re:20,Lu:30,Le:92},ei],[3.67,{Lu:62,Le:104},x=>x],[3.76,{hy:G-331*S,lean:-5,head:-20,bow:8,Rt:4,Rk:3,Lt:-8,Lk:2,Ru:-370,Re:18,Lu:178,Le:4},eo],[3.96,{hy:G-330*S,Lu:181}],
 [4.1,{hy:G-318*S,lean:8,head:-6,bow:-2,Rt:16,Rk:24,Lt:2,Lk:18,Ru:-356,Re:20,Lu:24,Le:116},ei],[4.22,{hy:G-322*S,lean:5,Lu:30,Le:110}],[4.54,{hy:G-323*S,lean:4,Lu:28,Le:110}],
 [5,{hy:G-328*S,lean:-1,head:-3,bow:4,Rt:7,Rk:9,Lt:-7,Lk:5,Ru:-364,Re:16,Lu:-3,Le:12},sm],[6,{}]];
function cutE2(s,t){const G=905,S=.9,X=322;const K=THROW(X,G,S),TR=2.27;
  const q=kf(t,K);if(t>4.9){const a=ss(t,4.9,5.3);q.lean+=.6*a*Math.sin((t-3.3)*2.4);q.head+=1*a*Math.sin((t-3.3)*2.1)}
  const jk=t>.36?Math.exp(-(t-.36)*9)*Math.sin((t-.36)*55)*9:0;
  still(s,()=>s.ln([[150,G+3],[620,G+1],[1200,G+2],[1770,G+4]],{w:1.7,id:3900}));
  // слово: контуры букв рисуются следом за точкой
  const k=.8,LX=700,LY=G-12,L=(p)=>[LX+p[0]*k,LY+p[1]*k];
  const land=[2.38,2.58,2.77,2.95,3.12],TE=3.42,WX=LOGO_B.map(b=>L([(b[0]+b[2])/2,b[1]])),DR=39,end=L([LOGOW+44,-DR]);
  LOGO_P.forEach((g,i)=>{const a=land[i]+(i?-.01:.08),p=seg(t,a,a+.42);if(p<=0)return;const sq=t>land[i]?Math.exp(-(t-land[i])*7)*Math.cos((t-land[i])*26)*.07:0,b=LOGO_B[i],m=P=>P.map(([x,y])=>L([x+(x-(b[0]+b[2])/2)*sq,y*(1-sq)]));
    if(MAN=='T'||MAN=='S'){inkLetter(s,g.map(m),p,4000+i*40,i==0);return}
    g.forEach((c,j)=>{const P=m(c);if(j==0&&p>=1)0;s.ln([...P,P[0]],{raw:1,w:3,i:.02,o:.04,tr:1.1,part:eo(p),id:4000+i*20+j});});
    const f=MAN?0:ss(t,a+.42,a+.8);if(f>0){const cc=s.c,pt=(dx,dy)=>g.forEach(c=>{m(c).forEach((q,n)=>cc[n?'lineTo':'moveTo'](q[0]+dx,q[1]+dy));cc.closePath()});const x0=L([b[0],0])[0]-9,x1=L([b[2],0])[0]+9,y0=L([0,b[1]])[1]-9,y1=L([0,b[3]])[1]+9,X1=lerp(x0,x1,f);cc.save();cc.beginPath();pt(0,0);cc.clip('evenodd');cc.beginPath();cc.rect(x0-40,y0-40,x1-x0+80,y1-y0+80);pt(-15,-9);cc.clip('evenodd');s.hatch([[x0,y0],[X1,y0],[X1,y1],[x0,y1]],'c',{ang:-60,gap:9,w:7,a:.7,id:4200+i*40});cc.restore();cc.save();cc.beginPath();pt(0,0);cc.clip('evenodd');cc.beginPath();cc.rect(x0,y0,X1-x0,y1-y0);cc.clip();g.forEach((c,j)=>s.ln([...m(c),m(c)[0]].map(p=>[p[0]-15,p[1]-9]),{raw:1,k:'b',w:1.7,i:.02,o:.02,brk:0,id:4300+i*20+j}));s.c.restore()}});
  // пыль
  if(t>.36)for(let i=0;i<12;i++){const u=(t-.36-.02*(i%3))/.95;if(u<=0||u>1)continue;const d=i%2?1:-1,h=hash(i*2.9),x=X+20+d*(40+(170+220*h)*eo(u)),y=G-10-(20+60*h)*eo(u)*u-8*h;puff(s,x,y,(16+34*h)*(.5+.9*eo(u)),1-u,3920+i*9)}
  if(t>.36&&t<.7){const u=seg(t,.36,.7);for(let i=0;i<9;i++){const a=Math.PI*(1+(i+.5)/9),r=120+150*eo(u),e=r+90*(1-u);s.ln([[X+20+Math.cos(a)*r*1.4,G-6+Math.sin(a)*r*.62],[X+20+Math.cos(a)*e*1.4,G-6+Math.sin(a)*e*.62]],{w:2.4*(1-.6*u),id:3980+i})}}
  if(MAN=='S'&&t<1.5)for(let i=0;i<16;i++){const x0=60+i*118+70*hash(i*2.2),y0=80+640*hash(i*3.9),u=Math.max(0,t-.36),g=x0<X?-1:1,x=x0+g*(620*hash(i)+520)*(1-Math.exp(-u*3.2))*1.5+g*950*u*u,y=y0+300*Math.min(t,.36)-330*(1-Math.exp(-u*4))+430*u*u;if(x<-140||x>2060||y>G-30||(t<.4&&Math.abs(x-X)<190))continue;sheet(s,x,y,84+26*hash(i*6.1),108+34*hash(i*6.1),{dk:i%3==0,rx:t*(2.4+2*hash(i))+i,ry:t*(1.8+2*hash(i+.2))+i*1.3,rz:t*(hash(i+.7)-.5)*2+i,b:.22,bp:t*5+i,id:3300+i*12,lw:1.7,txt:TXT(i)})}
  const vy=t<.36?1:0,cr=ss(t,.3,.44)*(1-ss(t,.85,1.3)),gw=ss(t,.26,.33),A0=G-43*S+3,B0=G-43*S;
  // стопы: дальняя поднимается с коленом, шагает вперёд и встаёт; ближняя отрывает пятку и приставляется
  const lift=ss(t,1.44,1.62)*(1-ss(t,1.84,2.06)),pl=t<1.7?0:1,st=ss(t,2.72,3.12),he=ss(t,2.12,2.42);
  const fL=pl?[X+183*S,B0-30*S*(1-ss(t,1.96,2.08)),lerp(-24,0,ss(t,2.02,2.12)),1-lift]:[X+lerp(4,-58,cr)*S,B0-22*S*cr,46*cr,gw*(1-lift)];
  const fR=[X+lerp(22+14*he,201,st)*S,A0-(30*he*(1-st)+34*Math.sin(Math.PI*st))*S,lerp(52*he,0,ss(t,2.78,3.12)),gw];
  const hand=T=>{const z=kf(T,K),j=joints(pose(z),[z.hx,z.hy],S);const h=handOf(j.aR,0);return V.a(j.aR.w,V.a(V.m(h.d,BALL[0]*S),V.m(h.N,BALL[1]*S)))},neck=T=>{const z=kf(T,K);return joints(pose(z),[z.hx,z.hy],S).neck};
  const nv=V.m(V.s(neck(t),neck(Math.max(0,t-.07))),-.022),wind=t<.36?[-.05,-1]:t<.75?[.05,.9*Math.exp(-(t-.36)*6)]:[cl(nv[0],-1,1)-.05-.1*Math.sin(t*1.7)*ss(t,3.3,3.8),cl(nv[1],-.8,.8)+.04];
  s.d=t>5?500+Math.floor(s.d/4):s.d;
  const own=t>=1.4,gone=t>=TR,db=p=>dot(s,p,13,1,0,null),open=ss(t,TR-.02,TR+.05);
  const turn=t>4.16,bk=(t>4.08&&t<4.26)||(t>5.3&&t<5.42);HEAD=turn&&HEADEND&&!MAN?HEADEND:HEADMAIN;
  const mo=t>TR-.06&&t<2.62?.9:t>=2.62&&t<3.9?.45*(1-ss(t,3.3,3.9)):turn?.55*ss(t,4.3,4.5)*HSM:0,br=t>1.3&&t<2.6?-2.2*ss(t,1.3,1.5)*(1-ss(t,2.4,2.6)):t>2.6?1.2:1;
  // взмах: след кисти и мяча по дуге
  const fan=()=>{if(t<2.2||t>(MAN=='S'?2.3:2.46))return;if(MAN=='S'){if(t>=TR)return;const P=[];for(let i=8;i>=0;i--)P.push(hand(Math.max(2.1,t-.08*i/8)));if(V.l(V.s(P[0],P[8]))>24)dot(s,P[8],12,1,0,P);return}if(MAN=='T'){const P=[];for(let i=0;i<=10;i++)P.push(hand(Math.max(2.1,t-.085*i/10)));if(V.l(V.s(P[0],P[10]))<20)return;for(const[k,w]of[[0,15],[9,6],[-11,4]])bl(s,P.map((p,i)=>V.a(p,V.m(V.n(V.s(p,neck(t))),k*(1-i/14)-8))),w,{id:3961+k,dry:k?1.05:.95,i:.12,o:.8,m:.2});return}for(const[o,w,l]of[[0,2.2,.085],[-13,1.5,.07],[12,1.3,.06],[-25,1.1,.05]]){const P=[];for(let i=0;i<=8;i++){const T=Math.max(2.02,t-.018-l*i/8),h=hand(T),c=neck(T),n=V.n(V.s(h,c));P.push(V.a(h,V.m(n,o)))}s.ln(P,{w,i:.05,o:.8,m0:.5,m1:0,dk:.75,brk:0,id:3960+o})}};
  const J=man(s,[q.hx,q.hy],S,q,{fR,fL,
    seam:ss(t,1.6,1.75)*(1-ss(t,2.6,2.8)),
    hdR:own&&t<2.62?{k:{g:1-open,h:ss(t,2.34,2.56)},ball:gone?null:db}:{k:'D'},hdL:t>3.44&&t<4.86?{k:'B'}:{k:{g:t<1.4?1:1-ss(t,1.42,1.6),h:t<1.4?0:t<2.14?ss(t,1.5,1.7)*.45:.45+.55*ss(t,2.2,2.8)},ball:own?null:db},
    w:wind,h:t*.5,hf:vy?.8:.18,fl:vy?.7:cl(Math.abs(nv[0]),0,.5)+.05,face:{mo,br,bl:bk?.05:1},pre:fan});HEAD=HEADMAIN;
  // точка из руки по буквам в конец слова
  const hop=(a,b,h,u)=>[lerp(a[0],b[0],u),lerp(a[1],b[1],u)-4*h*u*(1-u)],hw=[0,0];const R=DR*k;
  const rel=hand(TR);
  const pts=[[TR,rel],...land.map((a,i)=>[a,[WX[i][0],WX[i][1]-R*.8]]),[TE,end]];const dp=T=>{if(T<TR)return null;for(let i=1;i<pts.length;i++)if(T<pts[i][0]){const a=pts[i-1],b=pts[i];return hop(a[1],b[1],MAN=='S'?[0,6,128,92,74,60,96][i]:i==1?26:i==pts.length-1?150:64,seg(T,a[0],b[0]))}const v=T-TE;return[end[0],end[1]-Math.abs(Math.sin(Math.min(v,.5)/.5*Math.PI*2))*26*Math.exp(-v*7)]};
  let p=t<TR?hw:dp(t),r=t<TR?13:lerp(13,R,ss(t,TR,3.4));const v=t>TR?V.s(dp(t+.015),dp(Math.max(TR,t-.015))):[0,0],hit=pts.slice(1).some(a=>Math.abs(t-a[0])<.03),tl=[];if(t>TR+.02&&t<TE)for(let i=8;i>=0;i--){const z=Math.max(TR,t-i*.016),lb=pts.reduce((a,q)=>q[0]<=t?q[0]:a,TR);if(z>=lb)tl.push(dp(z))}
  if(t>=TR)dot(s,p,r,hit?1.35:1+Math.min(.28,V.l(v)/160),hit?0:Math.atan2(v[1],v[0]),tl.length>3?tl:null);
  if(t>TE&&t<TE+.38){const u=seg(t,TE,TE+.38);for(let i=0;i<7;i++){const a=-.2-i/6*2.7,r0=R*1.5+30*eo(u),r1=r0+26*(1-u);s.ln([[end[0]+Math.cos(a)*r0,end[1]+Math.sin(a)*r0],[end[0]+Math.cos(a)*r1,end[1]+Math.sin(a)*r1]],{k:'r',w:2.6*(1-.6*u),id:3990+i})}}
  form(s,{cut:5,time:'5+0'});keyNo(s,K.filter(k=>t>=k[0]).length+land.filter(a=>t>=a).length)}
CUTS[6]=[cutE2,5.6];
