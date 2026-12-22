const f1=v=>v.toFixed(1);
function yDot(s,x,y,r,o={}){const a=o.rot||0,sx=o.sx||1,sy=o.sy||1,c=Math.cos(a),n=Math.sin(a),k=.552,P=(u,v)=>{const p=u*r*sx,q=v*r*sy;return`${f1(x+p*c-q*n)} ${f1(y+p*n+q*c)}`};const d=`M${P(0,-1)}C${P(k,-1)} ${P(1,-k)} ${P(1,0)}C${P(1,k)} ${P(k,1)} ${P(0,1)}C${P(-k,1)} ${P(-1,k)} ${P(-1,0)}C${P(-1,-k)} ${P(-k,-1)} ${P(.08,-1.02)}`;s.er(d+'Z');s.rub(d+'Z','yel',{a:1,ang:-52,gap:Math.max(1.6,r*.09),w:Math.max(2.4,r*.12)});s.rub(d+'Z','yel',{a:.8,ang:28,gap:Math.max(2,r*.14),w:Math.max(2.4,r*.12)});
 const sh=`M${P(.94,.1)}C${P(.9,.6)} ${P(.5,1)} ${P(0,.98)}C${P(-.4,.96)} ${P(-.7,.8)} ${P(-.86,.46)}C${P(-.4,.8)} ${P(.4,.76)} ${P(.94,.1)}Z`;if(r>16)s.rub(sh,'org',{a:.55,ang:-52,gap:2.6});s.ln(d,{w:Math.min(2.4,1.4+r*.02),i:.03,o:.05,re:r>20?1.4:0,wob:.7})}
// лист в пространстве: четыре угла, изгиб, строки
function sheet(s,x,y,w,h,rot,o={}){const c=Math.cos(rot),n=Math.sin(rot),fx=o.fx??1,sk=o.sk||0,bd=o.bend||0;const P=(u,v)=>{const p=u*w/2*fx+v*h/2*sk,q=v*h/2+bd*h*(1-u*u)*-.5;return[x+p*c-q*n,y+p*n+q*c]},T=p=>`${f1(p[0])} ${f1(p[1])}`,row=(v,a=-1,b=1,m=8)=>{const Q=[];for(let i=0;i<=m;i++)Q.push(P(a+(b-a)*i/m,v));return Q};const top=cr(row(-1)),bot=cr(row(1)),lw=o.w||1.9;
 if(o.er!==0)s.er(top+'L'+cr(row(1).reverse()).slice(1)+'Z');
 if(o.sh){const u=o.shu??-.2;s.rub(cr(row(-1,-1,u))+'L'+cr(row(1,-1,u-.25).reverse()).slice(1)+'Z',o.sh,{a:o.sa||.42,ang:-60+rot*40});s.ln(`M${T(P(u,-1))}L${T(P(u-.25,1))}`,{k:o.sh==='vio'?'blue':'cyan',w:1.6,a:.8,i:.1,o:.2})}
 const e=()=>(s.r()-.5)*7;s.ln(top,{w:lw,i:.03,o:.05,re:o.re??1});s.ln(`M${T(P(1,-1))}L${T(P(1,1))}`,{w:lw,i:.03,o:.05});s.ln(bot,{w:lw,i:.05,o:.03});s.ln(`M${T(P(-1,1))}L${T(P(-1,-1.02))}`,{w:lw,i:.03,o:.05});
 const R=o.rows??0;for(let i=0;i<R;i++){const v=-.7+1.4*i/Math.max(1,R-1),end=i%4===3?.05+s.r()*.3:.6+s.r()*.2;scrib(s,u=>P(-.74+(end+.74)*u,v),Math.max(5,Math.round((end+.74)*w*Math.abs(fx)/2/Math.max(9,h*.05))),h*(o.rh||.022),{w:o.rw||1.4})}
 return P}
// строка почерка: слова из разных букв с наклоном и связками
function scrib(s,F,n,h,o={}){const p0=F(0),p1=F(1),D=Math.hypot(p1[0]-p0[0],p1[1]-p0[1]),ux=(p1[0]-p0[0])/D,uy=(p1[1]-p0[1])/D,sl=.34;let x=0,d='',L=2+Math.floor(s.r()*7),st=1;
 const pt=(a,b)=>{const q=F(Math.min(1,Math.max(0,a/D))),e=a-Math.min(D,Math.max(0,a));return`${f1(q[0]+ux*(e-b*sl)-uy*b)} ${f1(q[1]+uy*(e-b*sl)+ux*b)}`};
 while(x<D-h*2){const H=h*(.86+.3*s.r()),w=h*(.62+.4*s.r()),y=(s.r()-.5)*h*.16;if(st){d+=`M${pt(x,y-H*.3)}`;st=0}const t=s.r();
  if(t<.3)d+=`C${pt(x+w*.3,y-H*1.15)} ${pt(x+w*.5,y-H*.9)} ${pt(x+w*.42,y)}C${pt(x+w*.6,y+H*.12)} ${pt(x+w*.85,y-H*.1)} ${pt(x+w,y-H*.42)}`; // и, н
  else if(t<.5)d+=`C${pt(x+w*.7,y-H*.5)} ${pt(x+w*.75,y-H*1.1)} ${pt(x+w*.4,y-H)}C${pt(x-w*.05,y-H*.8)} ${pt(x+w*.05,y+H*.15)} ${pt(x+w*.5,y)}C${pt(x+w*.7,y)} ${pt(x+w*.9,y-H*.2)} ${pt(x+w,y-H*.36)}`; // е, с
  else if(t<.66)d+=`C${pt(x+w*.1,y-H*.95)} ${pt(x+w*.5,y-H*1.15)} ${pt(x+w*.62,y-H*.9)}C${pt(x+w*.1,y-H*1.1)} ${pt(x+w*.02,y+H*.1)} ${pt(x+w*.4,y)}C${pt(x+w*.62,y-H*.1)} ${pt(x+w*.66,y-H*.6)} ${pt(x+w*.64,y-H*.86)}L${pt(x+w*.66,y-H*.1)}L${pt(x+w,y-H*.36)}`; // а, о
  else if(t<.78)d+=`L${pt(x+w*.4,y-H*2)}C${pt(x+w*.5,y-H*2.4)} ${pt(x+w*.25,y-H*2.3)} ${pt(x+w*.28,y-H*.5)}C${pt(x+w*.3,y+H*.1)} ${pt(x+w*.7,y)} ${pt(x+w,y-H*.4)}`; // в, б, л
  else if(t<.88)d+=`L${pt(x+w*.2,y-H*.9)}C${pt(x+w*.2,y)} ${pt(x+w*.5,y)} ${pt(x+w*.66,y-H*.9)}C${pt(x+w*.6,y+H*.8)} ${pt(x+w*.3,y+H*1.5)} ${pt(x+w*.1,y+H*1.1)}C${pt(x,y+H*.7)} ${pt(x+w*.7,y+H*.1)} ${pt(x+w,y-H*.4)}`; // у, д
  else d+=`L${pt(x+w*.16,y-H*.95)}L${pt(x+w*.2,y)}C${pt(x+w*.3,y-H*1.1)} ${pt(x+w*.6,y-H*1.1)} ${pt(x+w*.58,y)}C${pt(x+w*.7,y-H*1.1)} ${pt(x+w*1.05,y-H*1.1)} ${pt(x+w,y)}`; // т, м
  x+=w*1.02;if(--L<=0){st=1;x+=h*(.9+s.r()*.5);L=2+Math.floor(s.r()*7)}}
 s.ln(d,{w:1.5,a:.78,i:.02,o:.05,wob:.35,...o})}
// ── Кат 1: ночь, голова клонится к стопке билетов ──
function cut1(s,k){const Q=[[.17,.3,0],[.22,.62,8],[.3,.95,22],[.31,1,24]][k];head(s,{sad:1,tilt:Q[0],lid:Q[1],mouth:0,sc:.98,dx:-250,dy:20+Q[2],wind:.1+k*.14,gust:.5,lift:-.02});s.M=null;
 // стопка
 const live=s.r;s.r=rng(101); const X=1130,W=520;s.er(`M${X-8} ${430}L${X+W+20} 430L${X+W+20} 1100L${X-8} 1100Z`);let y=1100;const top=k<2?430:436;const r=rng(77);const N=44,st=(1100-top)/N;for(let i=0;i<N;i++){y-=st*(.7+r()*.6);if(y<top)break;const o=(r()-.5)*26,b=(r()-.5)*5,L=X+o,R=X+W+o*.6;s.er(`M${L-30} ${y-1}L${L-30} ${y-60}L${R+30} ${y-60}L${R+30} ${y-1}Z`);{const z=r(),g=t=>[L+(R-L)*t,y+b*.6*t+Math.sin(t*5+i)*b*.3],p0=z<.22?g(.16+r()*.3):g(0),p1=z>.7?g(.5+r()*.4):g(1);s.ln(`M${f1(p0[0])} ${f1(p0[1])}Q${f1((p0[0]+p1[0])/2)} ${f1((p0[1]+p1[1])/2+b*.6)} ${f1(p1[0])} ${f1(p1[1])}`,{w:1.6,i:z<.22?.4:.03,o:z>.7?.5:.05,a:.85})}s.ln(`M${L} ${y}L${L-1} ${y+st}`,{w:1.6,i:.05,o:.1});s.ln(`M${R} ${y+b*.6}L${R-1} ${y+st}`,{w:1.6,i:.05,o:.1});if([4,9,10,17,25,26,33].includes(i)){const e=W*(.3+.5*r());s.rub(`M${L+6} ${y+1}L${L+e} ${y+1}L${L+e-18} ${y+st}L${L+4} ${y+st}Z`,i%4?'cyan':'vio',{a:.5,ang:-66})}
  if([3,7,16,18,29,37].includes(i)){const q=14+r()*46;s.er(`M${R-4} ${y}L${R+q} ${y+7}L${R+q-10} ${y+13}L${R-4} ${y+8}Z`);s.lns([`M${R-6} ${y}L${R+q} ${y+7}`,`M${R+q} ${y+7}L${R+q-10} ${y+13}`,`M${R+q-10} ${y+13}L${R-4} ${y+9}`],{w:1.6,i:.04,o:.08})}}
 const ty=y;s.rub(`M${X+4} ${ty+20}L${X+90} ${ty+20}L${X+66} 1080L${X-6} 1080Z`,'cyan',{a:.34,ang:-64});s.ln(`M${X+92} ${ty+16}C${X+80} ${ty+260} ${X+78} ${ty+460} ${X+66} 1080`,{k:'cyan',w:1.7,a:.8,i:.1,o:.3});
 // верхний лист в перспективе
 const A=[X-10,ty+4],B=[X+W+6,ty-2],C_=[X+W+96,ty-86],D=[X+104,ty-82],T=(u,v)=>{const p=[A[0]+(B[0]-A[0])*u,A[1]+(B[1]-A[1])*u],q=[D[0]+(C_[0]-D[0])*u,D[1]+(C_[1]-D[1])*u];return[p[0]+(q[0]-p[0])*v,p[1]+(q[1]-p[1])*v]},J=p=>p.map(f1).join(' ');s.er(`M${J(A)}L${J(B)}L${J(C_)}L${J(D)}Z`);s.lns([`M${J(A)}L${J(B)}`,`M${J(B)}L${J(C_)}`,`M${J(C_)}L${J(D)}`,`M${J(D)}L${J(A)}`],{w:1.9,i:.03,o:.05,re:1.2});s.lns([`M${J(B)}L${f1(B[0])} ${f1(B[1]+14)}`,`M${f1(B[0])} ${f1(B[1]+12)}L${f1(C_[0])} ${f1(C_[1]+12)}`,`M${J(C_)}L${f1(C_[0])} ${f1(C_[1]+12)}`],{w:1.6});
 for(let i=0;i<4;i++)scrib(s,u=>T(.1+(i===3?.4:.72)*u,.8-i*.19),i===3?13:23,8-i*.4,{w:1.4});
 // бирка на стопке
 const by=ty+150;s.er(`M${X+150} ${by}L${X+404} ${by-6}L${X+408} ${by+84}L${X+152} ${by+90}Z`);s.lns([`M${X+150} ${by}L${X+404} ${by-6}`,`M${X+404} ${by-6}L${X+408} ${by+84}`,`M${X+408} ${by+84}L${X+152} ${by+90}`,`M${X+152} ${by+90}L${X+150} ${by}`],{w:1.9,i:.03,o:.05,re:1.2});hand(s,'БИЛЕТЫ',X+176,by+22,42,{w:2.3,rot:-.02});
 s.r=live; // падающий лист
 if(k>=2){const z=k===2?[1700,250,.5,.7]:[1756,520,-.35,.5];sheet(s,z[0],z[1],190,250,z[2],{fx:z[3],bend:.12,rows:7,sh:'cyan',w:1.8});s.lns([`M${z[0]-90} ${z[1]-210}C${z[0]-60} ${z[1]-180} ${z[0]-56} ${z[1]-160} ${z[0]-60} ${z[1]-140}`,`M${z[0]+30} ${z[1]-220}C${z[0]+44} ${z[1]-190} ${z[0]+40} ${z[1]-168} ${z[0]+30} ${z[1]-150}`],{w:1.6,a:.7,i:.5,o:.3})}
 marks(s,{x:1100,y:130,keys:[k+1],on:0,gap:80,end:0,chart:[[0,.3,.56,.8,1],[0,.3,.56,.8,1],[0,.5,.8,1],0][k]})}
// ── Кат 2: «С чего начать?», точка отрывается ──
function cut2(s,k){s.M=null;const live=s.r;s.r=rng(202);const r=-.07,c=Math.cos(r),n=Math.sin(r),P=(x,y)=>[960+(x-960)*c-(y-560)*n,560+(x-960)*n+(y-560)*c],J=p=>p.map(f1).join(' ');
 // линейки и строки выше
 for(let i=0;i<8;i++){const y=150+i*150;s.ln(`M${J(P(-60,y))}L${J(P(1990,y))}`,{k:'cyan',w:1.5,a:.55,i:.02,o:.02,wob:.4})}s.ln(`M${J(P(250,-60))}L${J(P(250,1200))}`,{k:'mag',w:1.6,a:.6,i:.02,o:.02});
 for(let i=0;i<3;i++)scrib(s,u=>P(300+(i===2?760:1420)*u,146+i*150),0,46,{w:2.6,a:.82,wob:.7});
 // надпись
 const by=640;const o0=P(300,by-124);const w=hand(s,'С ЧЕГО НАЧАТЬ',o0[0],o0[1],158,{rot:r,w:6.4,a:.9,wob:1.5,re:3.4,wd:.9,sl:-.12});const qx=300+w+36,q0=P(qx,by-150);hand(s,'?',q0[0],q0[1],200,{rot:r,w:7,a:.92,wob:1.4,re:3.2});
 s.r=live;const dp=P(qx+54,by+12);
 if(k===0){ring(s,dp[0],dp[1],11,{w:5});ring(s,dp[0],dp[1],6,{w:6});}
 if(k===1){yDot(s,dp[0],dp[1],22)}
 if(k===2){yDot(s,dp[0],dp[1]+10,32,{sx:1.36,sy:.66,rot:r});for(let i=0;i<7;i++){const a=3.5+i*.42;s.ln(`M${dp[0]+Math.cos(a)*58} ${dp[1]+8+Math.sin(a)*44}L${dp[0]+Math.cos(a)*(86+14*(i%2))} ${dp[1]+8+Math.sin(a)*(70+12*(i%2))}`,{w:2.2,i:.05,o:.6})}}
 if(k>=3){const u=k===3?[70,-190,34,.72,1.42]:[176,-520,40,.84,1.24],x=dp[0]+u[0],y=dp[1]+u[1],a=Math.atan2(u[1],u[0])+1.57;for(let i=-3;i<=3;i++){const o=i*10.5+(s.r()-.5)*8,z=s.r()*.45;s.ln(`M${dp[0]+o*.3+u[0]*z*.5} ${dp[1]-14+u[1]*z}C${dp[0]+o*.6+u[0]*(.2+z*.4)} ${dp[1]+u[1]*(.35+z*.4)} ${x+o-u[0]*.16} ${y+120} ${x+o*1.15-8} ${y+56+Math.abs(i)*8}`,{w:2.2,k:i%3===1?'blue':'ink',a:.8,i:.6,o:.12,m0:.02})}yDot(s,x,y,u[2],{sx:u[3],sy:u[4],rot:a});
  for(const[a1,l]of[[2.7,46],[3.5,34],[.4,44],[-.3,34],[1.3,28]])s.ln(`M${dp[0]+Math.cos(a1)*26} ${dp[1]+8+Math.sin(a1)*13}L${dp[0]+Math.cos(a1)*(26+l)} ${dp[1]+8+Math.sin(a1)*(13+l*.4)}`,{w:2,i:.05,o:.6})}
 // ластик и стружка: живые мелочи
 marks(s,{cel:'B',x:1440,y:760,keys:[k+1],on:0,gap:80,end:0,chart:k<2?0:[0,.12,.3,1]})}
// ── Кат 3: глаз раскрывается, в зрачке точка ──
function cut3(s,k){const L=[1.3,.6,-.4,-.28][k];s.ws=.46;head(s,{nobody:1,sad:k<2?1:0,mouth:0,lid:L,tilt:-.03,sc:3.1,dx:-176,dy:430,wind:[0,.12,.3,.36][k],gust:k>1?1.3:.4,lift:[0,.01,.05,.045][k]});
 // лучи радужки и отражение
 const cx=1064,cy=553;for(let i=0;i<30;i++){const a=.2+i*.21,x0=cx+Math.cos(a)*21,y0=cy+Math.sin(a)*58,q=.62+.14*s.r(),x1=cx+Math.cos(a)*21*q,y1=cy+Math.sin(a)*58*q;if(y0<506+Math.max(0,L)*34||x0<1040)continue;s.ln(`M${x0} ${y0}L${x1} ${y1}`,{k:i%3?'blue':'cyan',w:2.2,a:.7,i:.03,o:.7})}
 if(k>=2){yDot(s,1070,547,k===2?8:10.5,{sx:.8,sy:1.06});s.ln(`M1066 ${k===2?536:533}Q1072 ${k===2?533:529} 1077 ${k===2?538:536}`,{k:'mag',w:1.6,i:.1,o:.3})}
 s.ws=0;s.M=null;marks(s,{x:1610,y:560,keys:[1,2,3,4],on:k,gap:66,chart:0,end:0})}
// ── Кат 4: удар, листы летят на камеру ──
function cut4(s,k){s.M=null;const cx=900,cy=590,u=(k+1)/6,e=1-Math.pow(1-u,2.2),r=rng(43),live=s.r;
 // линии скорости: пучками, разной силы
 for(let g=0;g<30;g++){const a0=r()*6.283,n=1+Math.floor(r()*5),b0=(300+r()*330)*(.8+.5*e),k_=g%8===3?'mag':g%5===1?'blue':'ink';for(let j=0;j<n;j++){const a=a0+(j-n/2)*.017*(1+r()),b=b0+r()*120,w=1.4+r()*4.2;s.ln(`M${cx+Math.cos(a)*1400} ${cy+Math.sin(a)*1100}L${cx+Math.cos(a)*b*1.3} ${cy+Math.sin(a)*b*.9}`,{k:k_,w,a:.85,i:.01,o:.9,m1:.02,wob:.3})}}
 // вспышка: рваный контур, внутри бумага
 const star=(R,q,n,ph)=>{const P=[];for(let i=0;i<n*2;i++){const a=i/(n*2)*6.283+ph+(r()-.5)*.09,m=i%2?q*(.86+.28*r()):R*(.55+.75*r());P.push([cx+Math.cos(a)*m*1.32,cy+Math.sin(a)*m*.92])}return P},poly=P=>'M'+P.map(p=>f1(p[0])+' '+f1(p[1])).join('L')+'Z';
 const g=k<4?.55+.75*e:1.2,S1=star(370*g,205*g,17,.2),S2=star(230*g,130*g,14,.5);s.er(poly(S1));if(k<5){s.rub(poly(S1),'yel',{a:k<3?.5:.3,ang:-58,gap:4.4,w:3.4});for(let i=0;i<S1.length;i++){const p=S1[i],q=S1[(i+1)%S1.length];s.ln(`M${f1(p[0])} ${f1(p[1])}L${f1(q[0])} ${f1(q[1])}`,{w:2.4,i:.12,o:.12,m0:.2,m1:.2})}s.er(poly(S2));for(let i=0;i<S2.length;i++){const p=S2[i],q=S2[(i+1)%S2.length];s.ln(`M${f1(p[0])} ${f1(p[1])}L${f1(q[0])} ${f1(q[1])}`,{k:'org',w:2.1,i:.15,o:.15,m0:.2,m1:.2})}}
 // листы: чем дальше от центра, тем ближе к камере
 const L=[];const N=15;for(let i=0;i<N;i++){const a=i*2.399+.4,z=(.16+((i*37)%N)/N*.95);const d=z*e*1.12+.12;L.push({a,d,i})}L.sort((p,q)=>p.d-q.d);const free=(x,y,r)=>x+r<1540||y+r<850||x-r>1860;
 for(const{a,d,i}of L){const D=d*760,x=cx+Math.cos(a)*D*1.35,y=cy+Math.sin(a)*D*.86,z=.32+d*1.75;if(!free(x,y,118*z))continue;const dir=i%2?1:-1,ph=i*1.9+u*2.6*dir,fx=.3+.7*Math.abs(Math.cos(ph)),ro=a*.6+i*.8+u*1.1*dir;s.r=rng(500+i);sheet(s,x,y,176*z,236*z,ro,{fx,sk:.28*Math.sin(ph),bend:.2*Math.sin(i*2.3+u*4.4),rows:z<.7?5:8,rh:.03,rw:1.1+z*.5,sh:fx<.72?(i%3?'cyan':'vio'):null,shu:-.15,sa:.4,w:1.4+z*.75,re:1});s.r=live;
  if(z>1){const c=Math.cos(a),n=Math.sin(a);for(let j=-1;j<=1;j++)s.ln(`M${x-c*150*z+n*j*52*z} ${y-n*120*z-c*j*52*z}L${x-c*(210+50*r())*z+n*j*46*z} ${y-n*(170+40*r())*z-c*j*46*z}`,{w:1.8,i:.1,o:.7,a:.8})}}
 // точка
 const Y=cy-[0,20,60,110,170,240][k],R=[70,58,54,52,50,48][k];if(k>1)for(let i=-2;i<=2;i++)s.ln(`M${cx+i*17} ${cy+70-Math.abs(i)*16}C${cx+i*18} ${cy+20} ${cx+i*20} ${Y+130} ${cx+i*21} ${Y+R+22+Math.abs(i)*9}`,{k:i%2?'blue':'ink',w:2,a:.8,i:.5,o:.15});yDot(s,cx,Y,R,k===0?{sx:1.3,sy:.7}:{sx:k<4?.88:.96,sy:k<4?1.16:1.04});
 marks(s,{cel:'C',x:1600,y:890,keys:[k+1],on:0,end:0,chart:0})}
// ── Кат 5: листы лежат рядом в глубину стола, точка скачет к экзамену ──
const PR=(X,Y,Z)=>[700+1500*(X-.02)/Z,130+1500*(.62-Y)/Z]; // камера над столом
function cut5(s,k){s.M=null;const live=s.r,step=Math.floor(k/2),land=k%2===1,J=p=>f1(p[0])+' '+f1(p[1]);
 // дни по дуге: от ближнего левого угла к дальнему правому
 const D=[];for(let i=0;i<6;i++){const t=i/5;D.push({X:-.36+1.02*Math.pow(t,1.12)*1.02,Z:1.06+1.75*Math.pow(t,1.08),r:[-.16,-.05,-.12,.03,-.07,.02][i]})}
 D[5].k=1.42;D[5].X+=.27;D[5].Z+=.02;const q=(d,u,v,h=0)=>{const w=.2*(d.k||1),l=.27*(d.k||1),c=Math.cos(d.r),n=Math.sin(d.r),a=u*w,b=v*l;return PR(d.X+a*c+b*n,h,d.Z-a*n+b*c)};
 s.r=rng(505);
 // край стола и фактура
 s.ln('M-20 352L1940 330',{w:2,i:.01,o:.01,re:1.6});s.ln('M-20 366L1940 343',{k:'blue',w:1.4,a:.6,i:.05,o:.05});for(const[x0,y0,x1,y1]of[[60,420,420,414],[1180,372,1660,366],[1500,700,1880,712],[1320,940,1700,962],[1240,560,1420,562]])s.ln(`M${x0} ${y0}C${x0+(x1-x0)*.3} ${y0-5} ${x0+(x1-x0)*.7} ${y1+5} ${x1} ${y1}`,{w:1.3,a:.5,i:.3,o:.5});
 // кружка и карандаш: живой стол
 const mug='M150 214C152 196 300 192 306 212L298 366C292 392 168 394 160 368Z';s.er(mug);s.lns(['M150 214C152 196 300 192 306 212C304 232 156 236 150 214','M150 216C152 270 156 320 160 368C168 394 292 392 298 366C302 310 304 262 306 214','M306 240C354 232 362 318 300 326','M305 256C336 252 342 306 302 312'],{w:2,i:.04,o:.08,re:1.4});s.rub('M152 226C190 236 200 236 206 236C200 290 202 340 212 386C180 386 162 378 160 368C156 320 153 270 152 226Z','cyan',{a:.42});s.ln('M206 236C200 290 202 340 212 386',{k:'cyan',w:1.7,a:.85});s.lns(['M196 176C184 150 214 136 200 104','M246 172C234 146 264 128 248 92'],{w:1.6,a:.7,i:.3,o:.5});
 s.r=live;
 for(let i=5;i>=0;i--){const d=D[i],last=i===5,hit=land&&i===step,z=1/d.Z;s.r=rng(520+i);const h=hit?-.004:0,Q=(u,v)=>q(d,u,v,h),e=(A,B,n=6)=>{const R=[];for(let j=0;j<=n;j++){const t=j/n,p=Q(A[0]+(B[0]-A[0])*t,A[1]+(B[1]-A[1])*t);p[1]-=Math.sin(Math.PI*t)*(hit?-7:5)*z*(A[1]===B[1]?1:.2);R.push(p)}return cr(R)};
  const top=e([-1,1],[1,1]),bot=e([-1,-1],[1,-1]);s.er(`M${J(Q(-1.02,1.02))}L${J(Q(1.02,1.02))}L${J(Q(1.02,-1.03))}L${J(Q(-1.02,-1.03))}Z`);
  s.rub(`M${J(Q(-1,-1))}L${J(Q(-1,1))}L${J(Q(-.8,1))}L${J(Q(-.86,-1))}Z`,i%2?'cyan':'vio',{a:.4});
  s.ln(top,{w:1.3+z,i:.03,o:.04});s.ln(e([1,1],[1,-1]),{w:1.3+z,i:.03,o:.04});s.ln(bot,{w:1.5+z,i:.03,o:.04,re:1.4});s.ln(e([-1,-1],[-1,1]),{w:1.3+z,i:.03,o:.04});const b0=Q(-1,-1),b1=Q(1,-1);s.ln(`M${f1(b0[0]+4)} ${f1(b0[1]+7*z)}L${f1(b1[0]+5*z)} ${f1(b1[1]+7*z)}`,{k:'blue',w:1.5,a:.7,i:.05,o:.1});
  // цифра лежит в плоскости листа
  const G=(t,u0,v0,hh,w,o={})=>{let X=0;for(const ch of t){const g=GL[LAT[ch]||ch];let mx=0;const d2=g.replace(/(-?[\d.]+) (-?[\d.]+)/g,(_,a,b)=>{mx=Math.max(mx,+a);return J(Q(u0+(X+ +a)*w,v0-b*hh))});s.ln(d2,{w:2+2.2*z,i:.04,o:.12,a:.9,wob:.8,re:1.4,...o});X+=mx+.22}};
  if(last)G('ЭКЗАМЕН',-.78,.02,.62,.262,{w:3});else{G(String(i+1),-.66,.84,.62,.42);for(let j=0;j<5;j++)scrib(s,u=>Q((j===0?-.06:-.7)+((j===4?.1:.72)-(j===0?-.06:-.7))*u,[.5,.02,-.24,-.5,-.76][j]),0,17*z,{w:1+.8*z,wob:.4})}
  s.r=rng(540+i);if(i<step||hit){const c0=last?Q(.5,-.6):Q(.2,-.42),c1=last?Q(.62,-.84):Q(.38,-.8),c2=last?Q(1.02,-.1):Q(.96,.24);s.ln(`M${J(c0)}Q${f1((c0[0]+c1[0])/2+6*z)} ${f1((c0[1]+c1[1])/2-4*z)} ${J(c1)}C${f1(c1[0]+22*z)} ${f1(c1[1]-46*z)} ${f1(c2[0]-46*z)} ${f1(c2[1]+34*z)} ${J(c2)}`,{k:'red',w:3+4.4*z,a:.9,i:.05,o:.22,re:2})}
  s.r=live}
 // карандаш на столе поверх
 s.r=rng(560);s.er('M1290 800L1712 868L1706 902L1284 834Z');s.lns(['M1330 806L1700 866C1716 870 1712 900 1696 900L1326 838','M1330 806L1262 806L1326 838','M1328 818L1702 879','M1282 806L1288 816','M1660 860C1650 872 1652 884 1656 894','M1640 857C1630 869 1632 881 1636 891'],{w:2,i:.03,o:.06,re:1.2});s.rub('M1328 820L1700 881L1696 900L1326 838Z','cyan',{a:.45,ang:-30});s.ln('M1300 850L1690 914',{k:'blue',w:1.5,a:.6,i:.1,o:.3});s.r=live;
 // дуги движения с засечками
 const pt=(i,t)=>{const a=D[i-1],b=D[i];return PR(a.X+(b.X-a.X)*t,.05+.2*4*t*(1-t),a.Z+(b.Z-a.Z)*t)};
 for(let i=1;i<=Math.min(step,5);i++){const R=[];for(let j=0;j<=12;j++)R.push(pt(i,j/12));s.ln(cr(R),{k:'blue',w:1.7,a:.66,i:.05,o:.05,re:1.2});for(const t of[.1,.24,.5,.76,.9]){const p=pt(i,t);s.ln(`M${p[0]-1} ${p[1]-8}L${p[0]+1} ${p[1]+8}`,{k:'blue',w:1.5,a:.7})}}
 let p,sx=1,sy=1,ro=0,z;if(land){const d=D[step];z=1/d.Z;const c0=step===5?q(d,.1,.5):null;p=c0?[c0[0],c0[1]-16]:PR(d.X,.03,d.Z);sx=1.28;sy=.74}else if(step===0){z=1;p=[430,250];sx=.84;sy=1.2;ro=.42}else{p=pt(step,.56);z=2/(D[step-1].Z+D[step].Z);sx=.88;sy=1.14;ro=.6}
 const R=62*z;if(land){const c=step===5?q(D[5],.1,.5):PR(D[step].X,0,D[step].Z);s.rub(`M${c[0]-R*1.3} ${c[1]+4}C${c[0]-R} ${c[1]-R*.3} ${c[0]+R} ${c[1]-R*.3} ${c[0]+R*1.3} ${c[1]+4}C${c[0]+R} ${c[1]+R*.36} ${c[0]-R} ${c[1]+R*.36} ${c[0]-R*1.3} ${c[1]+4}Z`,'blue',{a:.4,ang:-10})}
 yDot(s,p[0],p[1],R,{sx,sy,rot:ro});if(land)for(const[a,l]of[[-.25,34],[-.62,28],[3.39,34],[3.76,28]])s.ln(`M${p[0]+Math.cos(a)*R*1.6} ${p[1]+Math.sin(a)*R*1.2}L${p[0]+Math.cos(a)*(R*1.6+l*z*1.4)} ${p[1]+Math.sin(a)*(R*1.2+l*z*1.4)}`,{w:2.1,i:.05,o:.6});
 marks(s,{cel:'D',x:1660,y:560,keys:[k+1],on:0,end:0,chart:0})}
// ── Кат 6: отвечает вслух ──
const TALK=[[0,-.05,0],[.5,-.08,0],[1,-.11,0],[.5,-.11,0],[1,-.12,-.1],[.5,-.12,0],[1,-.13,-.1],[0,-.12,.75],[.5,-.13,0],[1,-.14,-.1]];
function cut6(s,k){const q=TALK[k];head(s,{mouth:q[0],tilt:q[1],lid:q[2],wind:k*.13,lift:.05+.05*Math.min(1,k/3),gust:1.1,dx:-90});s.M=null;
 // голос: столбики записи, растут по мере ответа
 const n=Math.min(26,4+k*3),r=rng(9);for(let i=0;i<26;i++){const e=Math.pow(Math.abs(Math.sin(i*.52+.4)),.7)*(.55+.45*Math.sin(i*2.3)**2),h=(12+128*e)*(i<n?1:0);const x=1250+i*22;if(i<n)s.ln(`M${x} ${700-h/2+(r()-.5)*4}L${x+2} ${700+h/2}`,{k:'blue',w:5,a:.8,i:.04,o:.08,wob:.8});else s.ln(`M${x} 697L${x+1} 703`,{k:'cyan',w:3,a:.6})}
 yDot(s,1250+n*22+22,700,20+3*Math.sin(k*2.1));
 marks(s,{x:1450,y:200,keys:k<5?[1,2,3,4,5]:[6,7,8,9,10],on:k%5,gap:60,end:0,chart:0})}
// ── Кат 7: точка прыгает по буквам и встаёт в конец слова ──
// контур буквы → отдельные движения руки: рвём на углах, концы чуть перелетают
function strokes(d){const t=d.match(/[MLHVCQZ]|-?[\d.]+/g);let i=0,c=null,x=0,y=0,sx=0,sy=0,out=[],S=[];const n=()=>+t[i++],isC=v=>/[A-Z]/.test(v);const push=p=>{S.push({a:[x,y],p,e:p[p.length-1]});[x,y]=p[p.length-1]};const end=()=>{if(S.length)out.push(S);S=[]};
 while(i<t.length){if(isC(t[i]))c=t[i++];if(c==='M'){end();x=sx=n();y=sy=n();c='L'}else if(c==='L')push([[n(),n()]]);else if(c==='H')push([[n(),y]]);else if(c==='V')push([[x,n()]]);else if(c==='C')push([[n(),n()],[n(),n()],[n(),n()]]);else if(c==='Q'){const q=[n(),n()],e=[n(),n()];push([[x+(q[0]-x)*2/3,y+(q[1]-y)*2/3],[e[0]+(q[0]-e[0])*2/3,e[1]+(q[1]-e[1])*2/3],e])}else if(c==='Z'){if(Math.hypot(x-sx,y-sy)>1)push([[sx,sy]]);end();c='M'}}end();
 const R=[];for(const C of out){const dir=(p,q)=>Math.atan2(q[1]-p[1],q[0]-p[0]),N=C.length,brk=C.map((g,j)=>{const h=C[(j+N-1)%N],pa=h.p.length>1?h.p[1]:h.a,A=dir(pa,h.e),B=dir(g.a,g.p[0]);let D=Math.abs(A-B);if(D>Math.PI)D=2*Math.PI-D;return D>.42});let st=brk.indexOf(true);if(st<0){R.push({g:C,loop:1});continue}let cur=[];for(let j=0;j<N;j++){const g=C[(st+j)%N];if(brk[(st+j)%N]&&cur.length){R.push({g:cur});cur=[]}cur.push(g)}R.push({g:cur})}return R}
function letter(s,d,o={}){for(const{g,loop}of strokes(d)){const j=v=>(s.r()-.5)*v,A=g[0].a,Z=g[g.length-1],b=g[0].p[0],pz=Z.p.length>1?Z.p[1]:Z.a,u=(p,q)=>{const l=Math.hypot(q[0]-p[0],q[1]-p[1])||1;return[(q[0]-p[0])/l,(q[1]-p[1])/l]},ua=u(A,b),uz=u(pz,Z.e),e0=loop?0:2+s.r()*7,e1=loop?0:3+s.r()*9,dx=j(1.6),dy=j(1.6);let q=`M${f1(A[0]-ua[0]*e0+dx)} ${f1(A[1]-ua[1]*e0+dy)}`;for(const h of g){const P=h.p.map((p,i2)=>i2===h.p.length-1?[p[0]+j(1.4),p[1]+j(1.4)]:p);q+=(P.length>1?'C':'L')+P.map(p=>f1(p[0]+dx)+' '+f1(p[1]+dy)).join(' ')}if(!loop)q+=`L${f1(Z.e[0]+uz[0]*e1+dx)} ${f1(Z.e[1]+uz[1]*e1+dy)}`;s.ln(q,{w:2.7,i:.04,o:.06,wob:1.3,m0:.3,m1:.25,re:2.4,...o})}}
const W7=9;function cut7(s,k){s.M=null;const live=s.r,S=s.S,X0=960-(LOGOW+104)/2,Y0=700;s.r=rng(690);
 s.lns([`M${X0-150} ${Y0}L${X0+LOGOW+270} ${Y0-3}`,`M${X0-120} ${Y0-221}L${X0+LOGOW+230} ${Y0-224}`,`M${X0-150} ${Y0-297}L${X0+LOGOW+230} ${Y0-300}`],{k:'cyan',w:1.5,a:.6,i:.05,o:.1});for(const[x,h]of[[X0+30,340],[X0+354,330],[X0+LOGOW,320]])s.ln(`M${x+16} ${Y0-h}L${x-14} ${Y0+46}`,{k:'cyan',w:1.4,a:.45,i:.1,o:.2});
 // буквы пружинят, когда точка на них падает: [буква, осадка]
 const hit={1:[0,.94],2:[0,1.03],4:[3,.93],5:[3,1.03]}[k];
 LOGO.forEach((d,i)=>{const q=hit&&hit[0]===i?hit[1]:1;s.r=rng(700+i);s.M=[S,0,0,S*q,X0*S,Y0*S];letter(s,d,{k:'blue',w:1.9,a:.6,wob:3,re:2});if(i<[0,1,2,3,4,4,5,5,5][k]){s.r=rng(720+i+(q!==1?k*9:0));letter(s,d)}});s.M=null;s.r=live;
 const mx=X0+316,dx_=X0+BX[3][1]-36,ex=X0+LOGOW+54,ey=Y0-41,T=Y0-297-41;
 const B=[[mx-150,T-190,.84,1.24,.5],[mx,T+30,1.34,.7,0],[(mx+dx_)/2-20,T-168,.96,1.05,.3],[dx_-70,T-92,.86,1.2,-.42],[dx_,T+32,1.32,.72,0],[(dx_+ex)/2+30,T-60,.94,1.08,.5],[ex-14,ey-150,.82,1.26,-.12],[ex,ey+12,1.3,.72,0],[ex,ey,1,1,0]][k];
 const arc=(a,b,h)=>`M${a[0]} ${a[1]}C${a[0]+(b[0]-a[0])*.28} ${a[1]-h} ${b[0]-(b[0]-a[0])*.28} ${b[1]-h} ${b[0]} ${b[1]}`,tick=(a,b,h)=>[.14,.3,.5,.7,.86].map(t=>{const y=a[1]+(b[1]-a[1])*t*t*(3-2*t)-h*3*t*(1-t),q=1-t,x=q*q*q*a[0]+3*q*q*t*(a[0]+(b[0]-a[0])*.28)+3*q*t*t*(b[0]-(b[0]-a[0])*.28)+t*t*t*b[0],yy=q*q*q*a[1]+3*q*q*t*(a[1]-h)+3*q*t*t*(b[1]-h)+t*t*t*b[1];return`M${f1(x-1)} ${f1(yy-8)}L${f1(x+1)} ${f1(yy+8)}`});
 s.r=rng(760);if(k>1){const a=[mx,T],b=[dx_,T];s.ln(arc(a,b,230),{k:'blue',w:1.6,a:.6,i:.05,o:.05,re:1.2});s.lns(tick(a,b,230),{k:'blue',w:1.5,a:.65})}if(k>4){const a=[dx_,T],b=[ex,ey];s.ln(arc(a,b,190),{k:'blue',w:1.6,a:.6,i:.05,o:.05,re:1.2});s.lns(tick(a,b,190),{k:'blue',w:1.5,a:.65})}s.r=live;
 if(k===0||k===3||k===6){const a=k===0?[-.55,-1]:k===3?[-.7,-1]:[-.12,-1],l=Math.hypot(...a),n=[-a[1]/l,a[0]/l];for(let i=-1;i<=1;i++)s.ln(`M${B[0]+a[0]/l*66+n[0]*i*20} ${B[1]+a[1]/l*66+n[1]*i*20}L${B[0]+a[0]/l*(130+20*s.r())+n[0]*i*20} ${B[1]+a[1]/l*(130+20*s.r())+n[1]*i*20}`,{w:2,i:.1,o:.6,a:.8})}
 yDot(s,B[0],B[1],41,{sx:B[2],sy:B[3],rot:B[4]});if(k===1||k===4||k===7)s.lns([`M${B[0]-70} ${B[1]+6}L${B[0]-108} ${B[1]-10}`,`M${B[0]-58} ${B[1]-18}L${B[0]-86} ${B[1]-44}`,`M${B[0]+70} ${B[1]+6}L${B[0]+108} ${B[1]-10}`,`M${B[0]+58} ${B[1]-18}L${B[0]+86} ${B[1]-44}`],{w:2,i:.05,o:.6});
 marks(s,{x:1500,y:888,keys:[k+1],on:0,end:k===8?1:0,chart:0})}
// хронометраж: [кат, рисунок, кадров при 24 к/с]
const X=[[1,0,14],[1,1,7],[1,2,12],[1,3,9],[2,0,20],[2,1,6],[2,2,4],[2,3,3],[2,4,4],[3,0,5],[3,1,3],[3,2,3],[3,3,13],[4,0,2],[4,1,2],[4,2,3],[4,3,3],[4,4,4],[4,5,5],[5,0,3],[5,1,4],[5,2,3],[5,3,4],[5,4,3],[5,5,4],[5,6,3],[5,7,4],[5,8,3],[5,9,4],[5,10,3],[5,11,12],[6,0,8],[6,1,3],[6,2,5],[6,3,3],[6,4,5],[6,5,3],[6,6,5],[6,7,4],[6,8,3],[6,9,10],[7,0,3],[7,1,3],[7,2,4],[7,3,2],[7,4,3],[7,5,4],[7,6,2],[7,7,3],[7,8,40]];
const CUT={1:cut1,2:cut2,3:cut3,4:cut4,5:cut5,6:cut6,7:cut7};
