// ——— 7. Приземление, бросок через плечо, слово
let HEADMAIN='A',HEADEND='C',HSM=1;
// u — плечо, e — предплечье от плеча (0 вниз, 90 вперёд, минус назад), us — ракурс плеча, bow — прогиб корпуса
const THROW=(X,G,S)=>[[0,{hx:X-46,hy:-140,lean:16,head:4,bow:0,us:1,fs:1,Rt:20,Rk:30,Rf:10,Lt:36,Lk:44,Lf:4,Lu:120,Le:30,Ru:-90,Re:30}],
 [.32,{hx:X,hy:G-262*S,lean:18,head:6,Rt:16,Rk:24,Rf:0,Lt:34,Lk:42,Lf:0},x=>x*x*.4+x*.6],[.44,{hy:G-128*S,lean:52,head:-8,Rt:88,Rk:122,Rf:0,Lt:52,Lk:112,Lf:34,Lu:46,Le:40,Ru:-70,Re:30},eo],[.8,{hy:G-134*S,lean:46,head:-14}],
 // встал, мяч у груди в двух руках
 [1.26,{hy:G-327*S,hx:X+6,lean:4,head:-3,Rt:7,Rk:9,Rf:0,Lt:-7,Lk:5,Lf:0,Lu:20,Le:104,Ru:14,Re:112}],[1.42,{hy:G-320*S,lean:7,Lu:24,Le:100,Ru:18,Re:108}],
 // замах: колено вверх, вес назад, рука уходит вниз и за спину
 [1.62,{hy:G-326*S,hx:X-6,lean:-6,bow:6,Lt:74,Lk:88,Lf:14,Ru:-28,Re:26,Lu:44,Le:70}],[1.80,{hy:G-324*S,hx:X-12,lean:-15,head:2,bow:10,Lt:84,Lk:84,Lf:12,Ru:-80,Re:-34,us:.86,Lu:70,Le:30}],
 // шаг: таз уходит вперёд, рука остаётся сзади, кисть за головой
 [1.98,{hy:G-306*S,hx:X+44,lean:-16,head:0,bow:15,Lt:46,Lk:16,Lf:-20,Ru:-104,Re:-66,us:1,Lu:88,Le:6}],[2.10,{hy:G-290*S,hx:X+82,lean:-9,bow:17,Ru:-116,Re:-56,Lu:80,Le:14},x=>x],
 // хлёст: локоть, потом кисть
 [2.17,{hx:X+100,lean:6,head:-2,bow:12,Ru:-172,Re:42,us:.62,Lu:50,Le:62},x=>x],[2.22,{hx:X+108,lean:15,bow:4,Ru:-222,Re:52,us:.92,Lu:28,Le:80},x=>x],[2.27,{hx:X+114,lean:23,bow:-3,Ru:-232,Re:12,us:1},x=>x],
 [2.35,{hx:X+122,hy:G-284*S,lean:35,head:0,bow:-12,Ru:-288,Re:6,Lu:-6,Le:62},x=>x],[2.50,{hx:X+130,hy:G-278*S,lean:44,head:-6,bow:-19,Ru:-338,Re:20,Lu:-38,Le:46},eo],[2.70,{hx:X+134,hy:G-280*S,lean:42,head:-10,Ru:-344,Re:24}],
 // приставил ногу и выпрямился
 [3.16,{hx:X+181,hy:G-326*S,lean:5,head:-6,bow:0,Ru:-357,Re:16,Lu:4,Le:16,Rt:7,Rk:9,Lt:-7,Lk:5,Lf:0}],[3.4,{hy:G-328*S,lean:3,head:-6,Ru:-362,Re:15,Lu:1,Le:15}],[6,{}]];
function cutE2(s,t){const G=905,S=.9,X=322;const K=THROW(X,G,S),TR=2.27;
  const q=kf(t,K);if(t>3.3){const a=ss(t,3.3,3.8);q.lean+=.6*a*Math.sin((t-3.3)*2.4);q.head+=1*a*Math.sin((t-3.3)*2.1)}
  const jk=t>.36?Math.exp(-(t-.36)*9)*Math.sin((t-.36)*55)*9:0;
  still(s,()=>s.ln([[150,G+3],[620,G+1],[1200,G+2],[1770,G+4]],{w:1.7,id:3900}));
  // слово: контуры букв рисуются следом за точкой
  const k=.8,LX=684,LY=G-12,L=(p)=>[LX+p[0]*k,LY+p[1]*k];
  const land=[2.52,2.73,2.92,3.10,3.27],TE=3.57,WX=LOGO_B.map(b=>L([(b[0]+b[2])/2,b[1]])),DR=39,end=L([LOGOW+44,-DR]);
  LOGO_P.forEach((g,i)=>{const a=land[i]-.12,p=seg(t,a,a+.62);if(p<=0)return;const sq=t>land[i]?Math.exp(-(t-land[i])*7)*Math.cos((t-land[i])*26)*.07:0,b=LOGO_B[i],m=P=>P.map(([x,y])=>L([x+(x-(b[0]+b[2])/2)*sq,y*(1-sq)]));
    if(MAN=='T'||MAN=='S'){inkLetter(s,g.map(m),p,4000+i*40);return}
    g.forEach((c,j)=>{const P=m(c);if(j==0&&p>=1)0;s.ln([...P,P[0]],{raw:1,w:3,i:.02,o:.04,tr:1.1,part:eo(p),id:4000+i*20+j});});
    const f=MAN?0:ss(t,a+.42,a+.8);if(f>0){const cc=s.c,pt=(dx,dy)=>g.forEach(c=>{m(c).forEach((q,n)=>cc[n?'lineTo':'moveTo'](q[0]+dx,q[1]+dy));cc.closePath()});const x0=L([b[0],0])[0]-9,x1=L([b[2],0])[0]+9,y0=L([0,b[1]])[1]-9,y1=L([0,b[3]])[1]+9,X1=lerp(x0,x1,f);cc.save();cc.beginPath();pt(0,0);cc.clip('evenodd');cc.beginPath();cc.rect(x0-40,y0-40,x1-x0+80,y1-y0+80);pt(-15,-9);cc.clip('evenodd');s.hatch([[x0,y0],[X1,y0],[X1,y1],[x0,y1]],'c',{ang:-60,gap:9,w:7,a:.7,id:4200+i*40});cc.restore();cc.save();cc.beginPath();pt(0,0);cc.clip('evenodd');cc.beginPath();cc.rect(x0,y0,X1-x0,y1-y0);cc.clip();g.forEach((c,j)=>s.ln([...m(c),m(c)[0]].map(p=>[p[0]-15,p[1]-9]),{raw:1,k:'b',w:1.7,i:.02,o:.02,brk:0,id:4300+i*20+j}));s.c.restore()}});
  // пыль
  if(t>.36)for(let i=0;i<12;i++){const u=(t-.36-.02*(i%3))/.95;if(u<=0||u>1)continue;const d=i%2?1:-1,h=hash(i*2.9),x=X+20+d*(40+(170+220*h)*eo(u)),y=G-10-(20+60*h)*eo(u)*u-8*h;puff(s,x,y,(16+34*h)*(.5+.9*eo(u)),1-u,3920+i*9)}
  if(t>.36&&t<.7){const u=seg(t,.36,.7);for(let i=0;i<9;i++){const a=Math.PI*(1+(i+.5)/9),r=120+150*eo(u),e=r+90*(1-u);s.ln([[X+20+Math.cos(a)*r*1.4,G-6+Math.sin(a)*r*.62],[X+20+Math.cos(a)*e*1.4,G-6+Math.sin(a)*e*.62]],{w:2.4*(1-.6*u),id:3980+i})}}
  const vy=t<.36?1:0,cr=ss(t,.3,.44)*(1-ss(t,.85,1.3)),gw=ss(t,.26,.33),A0=G-43*S+3,B0=G-43*S-6;
  // стопы: дальняя поднимается с коленом, шагает вперёд и встаёт; ближняя отрывает пятку и приставляется
  const lift=ss(t,1.44,1.62)*(1-ss(t,1.84,2.06)),pl=t<1.7?0:1,st=ss(t,2.72,3.12),he=ss(t,2.12,2.42);
  const fL=pl?[X+183*S,B0-30*S*(1-ss(t,1.96,2.08)),lerp(-24,0,ss(t,2.02,2.12)),1-lift]:[X+lerp(4,-58,cr)*S,B0-22*S*cr,46*cr,gw*(1-lift)];
  const fR=[X+lerp(22+14*he,201,st)*S,A0-(30*he*(1-st)+34*Math.sin(Math.PI*st))*S,lerp(52*he,0,ss(t,2.78,3.12)),gw];
  const hand=T=>{const z=kf(T,K),j=joints(pose(z),[z.hx,z.hy],S);const h=handOf(j.aR,0);return V.a(j.aR.w,V.a(V.m(h.d,BALL[0]*S),V.m(h.N,BALL[1]*S)))},neck=T=>{const z=kf(T,K);return joints(pose(z),[z.hx,z.hy],S).neck};
  const nv=V.m(V.s(neck(t),neck(Math.max(0,t-.07))),-.022),wind=t<.36?[-.05,-1]:t<.75?[.05,.9*Math.exp(-(t-.36)*6)]:[cl(nv[0],-1,1)-.05-.1*Math.sin(t*1.7)*ss(t,3.3,3.8),cl(nv[1],-.8,.8)+.04];
  s.d=t>3.7?500+Math.floor(s.d/4):s.d;
  const own=t>=1.4,gone=t>=TR,db=p=>dot(s,p,13,1,0,null),open=ss(t,TR-.02,TR+.05);
  const turn=t>4.16,bk=(t>4.08&&t<4.26)||(t>5.3&&t<5.42);HEAD=turn&&HEADEND&&!MAN?HEADEND:HEADMAIN;
  const mo=t>TR-.06&&t<2.62?.9:t>=2.62&&t<3.9?.45*(1-ss(t,3.3,3.9)):turn?.55*ss(t,4.3,4.5)*HSM:0,br=t>1.3&&t<2.6?-2.2*ss(t,1.3,1.5)*(1-ss(t,2.4,2.6)):t>2.6?1.2:1;
  // взмах: след кисти и мяча по дуге
  const fan=()=>{if(t<2.23||t>2.46)return;if(MAN=='T'||MAN=='S'){const P=[];for(let i=0;i<=10;i++)P.push(hand(Math.max(2.06,t-.02-.085*i/10)));if(V.l(V.s(P[0],P[10]))<20)return;for(const[k,w]of[[0,15],[9,6],[-11,4]])bl(s,P.map((p,i)=>V.a(p,V.m(V.n(V.s(p,neck(t))),k*(1-i/14)-8))),w,{id:3961+k,dry:k?1.05:.95,i:.12,o:.8,m:.2});return}for(const[o,w,l]of[[0,2.2,.085],[-13,1.5,.07],[12,1.3,.06],[-25,1.1,.05]]){const P=[];for(let i=0;i<=8;i++){const T=Math.max(2.02,t-.018-l*i/8),h=hand(T),c=neck(T),n=V.n(V.s(h,c));P.push(V.a(h,V.m(n,o)))}s.ln(P,{w,i:.05,o:.8,m0:.5,m1:0,dk:.75,brk:0,id:3960+o})}};
  const J=man(s,[q.hx,q.hy],S,q,{fR,fL,
    seam:ss(t,1.6,1.75)*(1-ss(t,2.6,2.8)),
    hdR:own&&t<2.62?{k:{g:1-open,h:ss(t,2.34,2.56)},ball:gone?null:db}:{k:'D'},hdL:{k:{g:t<1.4?1:1-ss(t,1.42,1.6),h:t<1.4?0:t<2.14?ss(t,1.5,1.7)*.45:.45+.55*ss(t,2.2,2.8)},ball:own?null:db},
    w:wind,h:t*.5,hf:vy?.8:.18,fl:vy?.7:cl(Math.abs(nv[0]),0,.5)+.05,face:{mo,br,bl:bk?.05:1},pre:fan});HEAD=HEADMAIN;
  // точка из руки по буквам в конец слова
  const hop=(a,b,h,u)=>[lerp(a[0],b[0],u),lerp(a[1],b[1],u)-4*h*u*(1-u)],hw=[0,0];const R=DR*k;
  const rel=hand(TR);
  const pts=[[TR,rel],...land.map((a,i)=>[a,[WX[i][0],WX[i][1]-R*.8]]),[TE,end]];const dp=T=>{if(T<TR)return null;for(let i=1;i<pts.length;i++)if(T<pts[i][0]){const a=pts[i-1],b=pts[i];return hop(a[1],b[1],i==1?26:i==pts.length-1?150:64,seg(T,a[0],b[0]))}const v=T-TE;return[end[0],end[1]-Math.abs(Math.sin(Math.min(v,.5)/.5*Math.PI*2))*26*Math.exp(-v*7)]};
  let p=t<TR?hw:dp(t),r=t<TR?13:lerp(13,R,ss(t,TR,3.4));const v=t>TR?V.s(dp(t+.015),dp(Math.max(TR,t-.015))):[0,0],hit=pts.slice(1).some(a=>Math.abs(t-a[0])<.03),tl=[];if(t>TR+.02&&t<TE)for(let i=8;i>=0;i--){const z=dp(Math.max(TR,t-i*.016));tl.push(z)}
  if(t>=TR)dot(s,p,r,hit?1.35:1+Math.min(.28,V.l(v)/160),hit?0:Math.atan2(v[1],v[0]),tl.length>3?tl:null);
  if(t>TE&&t<TE+.38){const u=seg(t,TE,TE+.38);for(let i=0;i<7;i++){const a=-.2-i/6*2.7,r0=R*1.5+30*eo(u),r1=r0+26*(1-u);s.ln([[end[0]+Math.cos(a)*r0,end[1]+Math.sin(a)*r0],[end[0]+Math.cos(a)*r1,end[1]+Math.sin(a)*r1]],{k:'r',w:2.6*(1-.6*u),id:3990+i})}}
  form(s,{cut:5,time:'5+0'});keyNo(s,K.filter(k=>t>=k[0]).length+land.filter(a=>t>=a).length)}
CUTS[6]=[cutE2,5.6];
