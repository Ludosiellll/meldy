// Фигура в профиль, лицом вправо. Суставы считаются из углов позы, контур одежды рисуется поверх.
const D2=Math.PI/180;
function per(K,f){f=((f%1)+1)%1;const n=K.length;let i=0;while(i<n-1&&K[i+1][0]<=f)i++;const g=j=>{const q=((j%n)+n)%n;return[K[q][0]+Math.floor(j/n),K[q][1]]};const a=g(i-1),b=g(i),c=g(i+1),d=g(i+2),h=c[0]-b[0],u=(f-b[0])/h,m1=(c[1]-a[1])/(c[0]-a[0])*h,m2=(d[1]-b[1])/(d[0]-b[0])*h,u2=u*u,u3=u2*u;return(2*u3-3*u2+1)*b[1]+(u3-2*u2+u)*m1+(-2*u3+3*u2)*c[1]+(u3-u2)*m2}
const RT=[[0,40],[.1,27],[.22,0],[.35,-30],[.45,-36],[.58,-8],[.72,38],[.85,66],[.95,54]],RK=[[0,18],[.1,44],[.22,30],[.35,14],[.45,56],[.58,112],[.72,118],[.85,78],[.95,30]],RF=[[0,-16],[.1,0],[.22,6],[.35,58],[.45,86],[.58,104],[.72,64],[.85,14],[.95,-12]],RB=[[0,-6],[.12,-24],[.3,2],[.44,16],[.5,-6],[.62,-24],[.8,2],[.94,16]];
function runPose(f){const leg=p=>({t:per(RT,p),k:per(RK,p),f:per(RF,p)});const a=Math.sin((f+.06)*2*Math.PI);
  return{by:per(RB,f),lean:15+3*Math.sin(f*4*Math.PI+1),R:leg(f),L:leg(f+.5),aR:{u:-8-52*a,e:88+18*a},aL:{u:-8+52*a,e:88-18*a},head:-6-3*Math.sin(f*4*Math.PI),hf:f}}
const SZ={th:142,sh:146,to:160,ua:96,fa:92,nk:26};
function joints(P,o,S){ // o — таз на экране
  const dir=(a)=>[Math.sin(a*D2),Math.cos(a*D2)],pt=(p,a,l)=>V.a(p,V.m(dir(a),l*S));const hip=V.a(o,[0,-P.by*S]);
  const ch=[hip[0]+Math.sin(P.lean*D2)*SZ.to*S,hip[1]-Math.cos(P.lean*D2)*SZ.to*S];
  const leg=(q,dx)=>{const h=V.a(hip,[dx*S,0]),k=pt(h,q.t,SZ.th),a=pt(k,q.t-q.k,SZ.sh);return{h,k,a,f:q.f}};
  const up=V.n(V.s(ch,hip)),fw=[-up[1],up[0]];
  const arm=(q,dx)=>{const s=V.a(ch,V.a(V.m(up,-14*S),V.m(fw,dx*S))),e=pt(s,q.u+P.lean*.2,SZ.ua),w=pt(e,q.u+q.e+P.lean*.2,SZ.fa);return{s,e,w}};
  return{hip,ch,up,fw,R:leg(P.R,-4),L:leg(P.L,5),aR:arm(P.aR,-4),aL:arm(P.aL,8),neck:V.a(ch,V.m(V.n(V.a(V.m(up,1),V.m(fw,.35))),SZ.nk*S)),ha:P.head+P.lean*.6}}
// труба ткани с изломом в суставе; r — полуширины в трёх точках; возвращает контуры
function limb(A,B,D,r,bulge=.12){const d1=V.n(V.s(B,A)),d2=V.n(V.s(D,B)),x=d1[0]*d2[1]-d1[1]*d2[0],sd=x>0?1:-1; // sd: сторона внутреннего угла = +нормаль*sd
  const N1=V.m(V.r(d1),sd),N2=V.m(V.r(d2),sd),bend=Math.acos(cl(d1[0]*d2[0]+d1[1]*d2[1],-1,1))/Math.PI; // 0..1
  const l1=V.l(V.s(B,A)),l2=V.l(V.s(D,B));const Nm=V.n(V.a(N1,N2));
  // внешняя сторона — одна дуга через сустав
  const out=[V.a(A,V.m(N1,-r[0])),V.a(V.mix(A,B,.5),V.m(N1,-lerp(r[0],r[1],.5)*(1+bulge))),V.a(B,V.m(Nm,-r[1]*(1+.25*bend))),V.a(V.mix(B,D,.45),V.m(N2,-lerp(r[1],r[2],.45)*(1+bulge*.7))),V.a(D,V.m(N2,-r[2]))];
  // внутренняя — две линии, верхняя заходит складкой под нижнюю
  const ip=V.a(B,V.m(Nm,r[1]*(.92-.5*bend)));
  const in1=[V.a(A,V.m(N1,r[0])),V.a(V.mix(A,B,.5),V.m(N1,lerp(r[0],r[1],.5)*(1+bulge*.6))),ip];
  const in2=[ip,V.a(V.mix(B,D,.42),V.m(N2,lerp(r[1],r[2],.42)*(1+bulge*(1.2+bend)))),V.a(D,V.m(N2,r[2]))];
  return{out,in1,in2,ip,N1,N2,d1,d2,sd,bend,l1,l2,poly:crv(out).concat(crv(in2).reverse(),crv(in1).reverse())}}
function drawLeg(s,L,S,id,far,rs){const r=rs||[36*S,24*S,28*S],q=limb(L.h,L.k,L.a,r),{ip,N1,N2,d1,d2,bend}=q;
  // носок и кроссовок раньше штанины
  shoe(s,L.a,L.f,S*(L.fs||1),id+40,far);
  s.wipe(q.poly);const back=q.sd>0?1:1;
  if(far)s.hatch(q.poly,'c',{ang:-60,gap:10*S,w:7*S,a:.6,id});else{ // граница тени по задней стороне
    const o=crv(q.in1),i2=crv(q.in2),m1=V.a(V.mix(L.h,L.k,.35),V.m(N1,r[0]*.1)),m2=V.a(V.mix(L.h,L.k,.82),V.m(N1,r[1]*.28)),m3=V.a(L.k,V.m(N2,-r[1]*.12)),m4=V.a(V.mix(L.k,L.a,.3),V.m(N2,r[1]*.42)),m5=V.a(V.mix(L.k,L.a,.62),V.m(N2,r[2]*.12)),m6=V.a(L.a,V.m(N2,r[2]*.3));
    const sb=[m1,m2,m3,m4,m5,m6],reg=crv(sb).concat(crv(q.in2).reverse(),crv(q.in1).reverse());s.hatch(reg,'c',{ang:-58,gap:10*S,w:7*S,a:.55,id});s.ln([m1,m2,m3],{k:'b',w:1.5,id:id+1});s.ln([m3,m4,m5,m6],{k:'b',w:1.5,ov:3,id:id+2})}
  s.ln(q.out,{w:2.2,i:.06,o:.05,ov:3*S,id:id+3});
  // внутренняя линия бедра уходит складкой внутрь
  const f1=V.a(ip,V.a(V.m(d1,14*S*(.4+bend)),V.m(N1,-9*S*(1+bend))));s.ln([...q.in1,f1],{w:2.1,i:.06,o:.35,m1:0,id:id+4});s.ln(q.in2,{w:2.1,i:.05,o:.05,ov:2*S,id:id+5});
  if(bend>.12){const a=V.a(ip,V.m(d2,9*S)),b=V.a(a,V.a(V.m(N2,-15*S),V.m(d2,-7*S*bend)));s.ln([a,V.a(V.mix(a,b,.5),V.m(d2,4*S)),b],{w:1.6,o:.5,m1:0,id:id+6});if(bend>.35){const c=V.a(ip,V.m(d1,-14*S)),e=V.a(c,V.a(V.m(N1,-19*S),V.m(d1,9*S)));s.ln([c,V.a(V.mix(c,e,.5),V.m(d1,-3*S)),e],{w:1.6,o:.5,m1:0,id:id+7})}}
  // натяжение на колене и у низа
  const kn=V.a(L.k,V.m(V.n(V.a(N1,N2)),-r[1]*.78));s.ln([V.a(kn,V.m(d1,-20*S)),V.a(kn,V.a(V.m(d1,-3*S),V.m(N1,7*S))),V.a(kn,V.a(V.m(d2,16*S),V.m(N1,3*S)))],{w:1.4,i:.4,o:.5,m0:0,m1:0,dk:.8,id:id+8});
  // манжета
  const h0=q.out[4],h1=q.in2[2],hm=V.a(V.mix(h0,h1,.5),V.m(d2,7*S));s.ln([h0,hm,h1],{w:2,i:.08,o:.08,ov:2,id:id+9});const u0=V.a(h0,V.m(d2,-13*S)),u1=V.a(h1,V.m(d2,-13*S));s.ln([V.a(u0,V.m(N2,3*S)),V.a(V.mix(u0,u1,.45),V.m(d2,4*S)),V.mix(u0,u1,.7)],{w:1.2,o:.5,m1:0,dk:.75,id:id+10});
  s.ln([V.a(V.mix(L.k,L.a,.7),V.m(N2,r[2]*.95)),V.a(V.mix(L.k,L.a,.78),V.m(N2,r[2]*.3)),V.a(V.mix(L.k,L.a,.9),V.m(N2,-r[2]*.05))],{w:1.5,o:.6,m1:0,id:id+11});
  return q}
// кроссовок в профиль: угол f, 0 — подошва лежит, + носок вниз
const SH_U=[[-30,-34],[-33,-16],[-31,-2],[-30,4]],SH_T=[[4,-36],[14,-24],[32,-14],[52,-8],[62,1],[62,5]],SOLE=[[-32,3],[-34,9],[-31,15],[-4,16],[26,15],[52,14],[64,9],[63,3]];
function shoe(s,a,f,S,id,far){const c=Math.cos(f*D2),n=Math.sin(f*D2),q=(x,y)=>[a[0]+S*(x*c-y*n),a[1]+S*(x*n+y*c+0)],off=[0,30],m=P=>P.map(p=>q(p[0]+off[0],p[1]+off[1]));
  // щиколотка
  const an=[q(-19,-16),q(-17,2),q(14,2),q(17,-16)];s.wipe(an);s.ln([q(-19,-18),q(-18,0)],{w:1.8,id});s.ln([q(16,-18),q(13,-2)],{w:1.8,id:id+1});
  const body=crv(m(SH_U)).concat(crv(m(SOLE)),crv(m(SH_T)).reverse());s.wipe(body);if(far)s.hatch(body,'c',{gap:9*S,w:6*S,a:.6,id});else s.hatch(crv(m([[-30,2],[0,-2],[30,0],[60,3],[60,12],[-30,13]]),1),'c',{gap:9*S,w:5*S,a:.4,id});
  s.ln(m([[-29,-35],[-12,-30],[5,-37]]),{w:2,ov:2,id:id+2});s.ln(m(SH_U),{w:2.1,o:.05,id:id+3});s.ln(m(SH_T),{w:2.2,i:.05,o:.1,id:id+4});
  s.ln(m([[-32,2],[-4,3],[28,2],[63,3]]),{w:1.7,ov:2,id:id+5});s.ln(m(SOLE),{w:2.3,i:.04,o:.04,id:id+6});
  s.ln(m([[34,-13],[37,-4],[35,2]]),{w:1.4,o:.4,id:id+7});for(let i=0;i<3;i++)s.ln(m([[7+i*7.5,-31+i*6],[1+i*8,-24+i*6.5]]),{w:1.5,id:id+8+i});s.ln(m([[-8,-29],[0,-14],[14,-4],[30,1]]),{w:1.3,i:.3,o:.4,dk:.8,id:id+11});
  s.ln(m([[5,-36],[-3,-44],[-9,-37],[4,-35],[14,-45],[17,-36],[6,-34]]),{w:1.3,i:.2,o:.2,id:id+12})}
function drawArm(s,A,S,id,far,rs){const r=rs||[24*S,20*S,17*S],q=limb(A.s,A.e,A.w,r,.1),{ip,N1,N2,d1,d2,bend}=q;(A.hd?palm(s,A.w,d2,A.hd.s?V.m(N2,A.hd.s):N2,S,id+30,far,A.hd):fist(s,A.w,d2,N2,S,id+30,far));s.wipe(q.poly);
  if(far)s.hatch(q.poly,'c',{gap:9*S,w:6*S,a:.6,id});else{const m=[V.a(A.s,V.m(N1,r[0]*.2)),V.a(V.mix(A.s,A.e,.6),V.m(N1,r[1]*.05)),V.a(A.e,V.m(N1,-r[1]*.15)),V.a(V.mix(A.e,A.w,.4),V.m(N2,r[1]*.3)),V.a(A.w,V.m(N2,r[2]*.25))];s.hatch(crv(m).concat(crv(q.in2).reverse(),crv(q.in1).reverse()),'c',{gap:9*S,w:6*S,a:.5,id});s.ln(m,{k:'b',w:1.4,id:id+1})}
  s.ln(q.out,{w:2.1,i:.1,o:.05,id:id+2});const f1=V.a(ip,V.a(V.m(d1,10*S),V.m(N1,-9*S)));s.ln([...q.in1,f1],{w:2,i:.1,o:.4,m1:0,id:id+3});s.ln(q.in2,{w:2,i:.05,o:.05,id:id+4});
  const a=V.a(ip,V.m(d2,8*S)),b=V.a(a,V.a(V.m(N2,-13*S),V.m(d2,-4*S)));s.ln([a,V.a(V.mix(a,b,.5),V.m(d2,3*S)),b],{w:1.5,o:.5,m1:0,id:id+5});const c=V.a(ip,V.m(d1,-11*S)),e=V.a(c,V.a(V.m(N1,-15*S),V.m(d1,7*S)));s.ln([c,V.a(V.mix(c,e,.5),V.m(d1,-3*S)),e],{w:1.5,o:.5,m1:0,id:id+6});
  const w0=V.a(A.w,V.m(N2,-r[2])),w1=V.a(A.w,V.m(N2,r[2]));s.ln([w0,V.a(A.w,V.m(d2,5*S)),w1],{w:1.9,ov:1,id:id+7});const y0=V.a(w0,V.m(d2,-13*S)),y1=V.a(w1,V.m(d2,-13*S));s.ln([y0,V.a(V.mix(y0,y1,.5),V.m(d2,3*S)),y1],{w:1.5,id:id+8});for(let i=1;i<4;i++)s.ln([V.mix(w0,w1,i/4),V.mix(y0,y1,i/4)],{w:1,dk:.7,id:id+9+i})}
function fist(s,w,d,N,S,id,far){const q=(x,y)=>V.a(w,V.a(V.m(d,x*S),V.m(N,y*S)));const P=[q(2,-12),q(12,-16),q(26,-14),q(34,-4),q(33,8),q(24,15),q(10,13),q(2,11)],B=crv(P);s.wipe(B);if(far)s.hatch(B,'c',{gap:8*S,w:5*S,a:.55,id});s.ln(P,{w:2,id});s.ln([q(33,-3),q(22,-2),q(20,3)],{w:1.4,o:.4,id:id+1});s.ln([q(33,4),q(23,5)],{w:1.4,o:.4,id:id+2});s.ln([q(12,12),q(20,6),q(28,8),q(29,13)],{w:1.6,o:.3,id:id+3})}
// раскрытая ладонь: u=1 пальцы вытянуты, 0 — сжаты; ball рисуется между ладонью и пальцами
function palm(s,w,d,N,S,id,far,o){const u=o.u,q=(x,y)=>V.a(w,V.a(V.m(d,x*S),V.m(N,y*S))),R=(a,b,x,y)=>[x+a[0]*b,y+a[1]*b];
  const fg=(x,y,a,l,r,j)=>{const k=(1-u)*1.5,A=[Math.cos(a),Math.sin(a)],B=[Math.cos(a+k*.8),Math.sin(a+k*.8)],D=[Math.cos(a+k*1.7),Math.sin(a+k*1.7)],p1=R(A,l*.46,x,y),p2=R(B,l*.32,...p1),p3=R(D,l*.26,...p2),n=v=>[-v[1],v[0]];
    const P=[R(n(A),-r,x,y),R(n(B),-r*.98,...p1),R(n(D),-r*.9,...p2),R(D,r*.55,...R(n(D),-r*.5,...p3)),R(D,r*.55,...R(n(D),r*.5,...p3)),R(n(D),r*.9,...p2),R(n(B),r*.98,...p1),R(n(A),r,x,y)].map(p=>q(...p)),L=crv(P);s.wipe(L);if(far)s.hatch(L,'c',{gap:8*S,w:5*S,a:.45,id:id+j});s.ln(P,{w:1.8,i:.04,o:.06,id:id+j});if(u>.5)s.ln([q(...R(n(B),-r*.7,...p1)),q(...R(n(B),r*.4,...p1))],{w:1.1,dk:.7,id:id+j+.5})};
  const F=[[25,-11,-.26,19,3.5],[28,-4,-.09,24,3.7],[28,3.4,.08,25,3.8],[25,10.5,.24,22,3.7]];
  F.slice(0,2).forEach((a,i)=>fg(...a,i+1));
  const P=[q(0,-12),q(12,-15),q(26,-14),q(31,-2),q(29,12),q(16,15),q(2,12)],B=crv(P);s.wipe(B);if(far)s.hatch(B,'c',{gap:8*S,w:5*S,a:.45,id});s.ln(P.slice(0,3),{w:2,i:.05,o:.3,id:id+7});s.ln(P.slice(4),{w:2,i:.3,o:.05,id:id+8});
  if(o.ball)o.ball(q(lerp(33,37,u),3));F.slice(2).forEach((a,i)=>fg(...a,i+3));fg(9,11,.78+(1-u)*-.5,26,4.4,6);s.ln([q(8,-2),q(15,3),q(17,10)],{w:1.3,o:.4,id:id+9})}
function drawTorso(s,J,S,id,fl=0){const{hip,ch,up,fw}=J,q=(x,y)=>V.a(hip,V.a(V.m(fw,x*S),V.m(up,y*S))); // x вперёд, y вверх
  const back=[q(-26,168),q(-44,146),q(-50,104),q(-46,58),q(-50,16+fl*6),q(-55-fl*10,-14+fl*8)],front=[q(24,160),q(36,136),q(40,96),q(37,50),q(42,12),q(40,-20)],hem=[back[5],q(-30,-22+fl*4),q(4,-26),q(40,-20)];
  const poly=crv(back).concat(crv(hem),crv(front).reverse());s.wipe(poly);const sb=[q(-14,150),q(-18,110),q(-6,70),q(-20,40),q(-12,6),q(-18,-24)];s.hatch(crv(sb).concat(crv(back).reverse()),'c',{gap:11*S,w:8*S,a:.5,id});s.ln(sb,{k:'b',w:1.5,id:id+1});
  s.ln(back,{w:2.3,i:.08,o:.06,id:id+2});s.ln(front,{w:2.2,i:.1,o:.06,id:id+3});s.ln(hem,{w:2.1,ov:2,id:id+4});s.ln([V.a(back[5],V.m(up,15*S)),q(-28,-7+fl*4),q(6,-11),q(41,-5)],{w:1.7,id:id+5});for(let i=0;i<9;i++){const x=lerp(-46-fl*7,36,i/8);s.ln([q(x,-7+(i<3?fl*5:0)),q(x-1,-20+(i<3?fl*5:0))],{w:1,dk:.7,id:id+6+i})}
  s.ln([q(38,44),q(16,34),q(2,14)],{w:1.6,o:.6,m1:0,id:id+16});s.ln([q(-46,40),q(-26,30),q(-14,36)],{w:1.6,o:.6,m1:0,id:id+17});s.ln([q(39,70),q(22,58),q(14,46)],{w:1.4,o:.6,m1:0,id:id+18})}
function drawHood(s,J,S,id,fl,col){const{ch,up,fw}=J,q=(x,y)=>V.a(ch,V.a(V.m(fw,x*S),V.m(up,y*S)));const P=[q(30,2),q(8,18),q(-24,20+fl*5),q(-56-fl*8,8+fl*12),q(-66-fl*12,-14+fl*14),q(-48,-30+fl*6),q(-18,-26),q(14,-20),q(32,-14)],B=crv(P,1);s.wipe(B);s.hatch(crv([q(-10,-2),q(-40,-4+fl*8),q(-62-fl*8,-10+fl*12),q(-46,-28+fl*6),q(-18,-24),q(12,-18)],1),'c',{gap:10*S,w:7*S,a:.5,id});s.ln(P.slice(1,7),{w:2.2,id:id+1});if(!col){s.ln(P.slice(6),{w:2,ov:2,id:id+2});s.ln([q(30,2),q(8,18)],{w:2,id:id+3})}s.ln([q(-22,14),q(-44,2+fl*8),q(-46,-14+fl*6)],{w:1.6,o:.5,m1:0,id:id+4});s.ln([q(4,8),q(-14,-2),q(-20,-14)],{w:1.5,o:.5,m1:0,id:id+5})}
// ворот капюшона вокруг шеи и шнурки: рисуется поверх шеи
function collar(s,J,S,id,sw=0){const{ch,up,fw}=J,q=(x,y)=>V.a(ch,V.a(V.m(fw,x*S),V.m(up,y*S)));
  const rim=[q(-22,12),q(-8,1),q(10,-3),q(27,5)],bot=[q(-34,-10),q(-16,-19),q(10,-20),q(31,-7)];s.wipe(crv(rim).concat(crv([rim[3],q(33,0),bot[3]]),crv(bot).reverse()));
  s.hatch(crv([q(-22,12),q(-12,3),q(-2,0)]).concat(crv([q(-4,-19),q(-18,-18),q(-34,-10)])),'c',{gap:9*S,w:6*S,a:.5,id});
  s.ln(rim,{w:1.9,i:.1,o:.1,id:id+1});s.ln([rim[3],q(33,0),bot[3]],{w:2,i:.1,o:.1,id:id+2});s.ln(bot,{w:2.1,i:.3,o:.05,m0:.2,id:id+3});
  for(const[x,y,l,i]of[[15,-19,34,4],[25,-13,29,7]]){const e=q(x+2+sw*7,y-l);s.ln([q(x,y),q(x+3+sw*2,y-l*.5),e],{w:1.6,i:.1,o:.1,id:id+i});s.ln([e,V.a(e,V.m(up,-6*S))],{w:3.2,i:.1,o:.1,id:id+i+1})}}
// голова в профиль
const HP=[[32,-44],[36.5,-31],[36.5,-17],[34.5,-8],[42.5,3.5],[36.5,8.5],[37.6,13],[35.4,17],[36.6,22],[33,31],[25,36],[7,31],[-8,20]];
function drawHead2(s,J,S,id,o={}){const c0=J.neck,a=(J.ha||0)*D2,c=Math.cos(a),n=Math.sin(a),K=S*1.02,q=(x,y)=>[c0[0]+K*((x+6)*c-(y-34)*n),c0[1]+K*((x+6)*n+(y-34)*c)],m=P=>P.map(p=>q(p[0],p[1])),w=o.w||[0,0],h=o.h||0;
  // шея
  const nb=V.a(J.ch,V.m(J.fw,22*S)),nk=V.a(J.ch,V.m(J.fw,-14*S));s.wipe([q(20,30),nb,nk,q(-16,22)]);s.hatch([q(20,30),nb,nk,q(-16,22)],'c',{gap:8*S,w:6*S,a:.6,id});s.ln([q(16,34),V.a(V.mix(q(16,34),nb,.55),V.m(J.fw,-3*S)),nb],{w:1.9,id:id+1});
  const P=m(HP),F=crv(P);s.wipe(F.concat([q(-10,-40)]));
  s.ln(P.slice(0,4),{w:2,i:.3,m0:0,id:id+2});s.ln(P.slice(3,6),{w:2,i:.1,o:.2,id:id+3});
  const mo=o.mo||0;s.ln([P[5],P[6],q(37,17)],{w:1.7,id:id+4});s.ln([q(35.5,18.5+mo*5),P[8],P[9],P[10],P[11],P[12]].map((p,i)=>i?p:p),{w:2.1,i:.1,o:.2,id:id+5});
  if(mo>.2){s.ln([q(37,16.4),q(30,17),q(22.5,14)],{w:1.8,id:id+6});s.ln([q(22.5,14),q(26.5,20+mo*4),q(35,19+mo*5)],{w:1.7,id:id+6.5})}else s.ln([q(36.5,17.5),q(28,18.6),q(24,17.2)],{w:1.8,o:.3,id:id+6});
  // глаз
  const bl=o.bl==null?1:o.bl;s.ln([q(31,-4-2*bl),q(28.5,-7-3.4*bl),q(23,-7-3.6*bl),q(17.5,-4.5-1.4*bl)],{w:2.7,i:.15,o:.45,id:id+7});if(bl>.2){s.ln([q(28.6,-6-3*bl),q(29.4,-2.5),q(27.4,2)],{w:1.4,id:id+8});s.ln([q(24.6,-7-3*bl),q(23.6,-2.5),q(25.2,2)],{w:1.4,id:id+9});s.ln([q(26.8,-6),q(27,-1)],{w:2.4*bl,id:id+10});s.ln([q(28,3),q(22,3.2)],{w:1.1,o:.4,dk:.8,id:id+11})}
  s.ln([q(34,-17-(o.br||0)),q(27,-19.5-(o.br||0)),q(17,-15.5)],{w:1.8,o:.5,id:id+12});
  // волосы: мягкая шапка, короткие вихры, концы отстают по w
  const T=(x,y,k)=>{const p=q(x,y);return[p[0]+w[0]*k*S*26+Math.sin(h*6.283*2+x*.09+y*.05)*k*S*3.4*(o.fl==null?1:o.fl),p[1]+w[1]*k*S*26+Math.cos(h*6.283*2+x*.07)*k*S*2.6*(o.fl==null?1:o.fl)]};
  const H=[[35,-38,.05],[38.5,-25,.5],[33,-31,.1],[32,-18,.55],[25,-30,.1],[21,-14,.6],[13,-26,.1],[11,-7,.5],[3,-14,.1],[1,6,.4],[-6,2,.15],[-9,17,.5],[-17,8,.2],[-25,23,.8],[-29,8,.3],[-40,14,.9],[-39,-4,.3],[-50,-4,1],[-46,-20,.25],[-55,-27,.8],[-46,-37,.12],[-40,-55,.06],[-37,-62,.5],[-26,-62,.06],[-4,-68,.05],[4,-74,.45],[11,-65,.05],[28,-55,.05]].map(p=>T(...p));
  const TI=new Set([1,3,5,7,9,11,13,15,17,19,22,25]);const HL=[];for(let i=0;i<H.length;i++){const p=H[i],r=H[(i+1)%H.length],mx=V.mix(p,r,.5),d=V.s(r,p),N=V.r(V.n(d)),k=(TI.has((i+1)%H.length)?.10:TI.has(i)?-.13:-.14)*V.l(d);HL.push([p,V.a(mx,V.m(N,k)),r])}
  const poly=[];HL.forEach(g=>poly.push(...crv(g,0,6)));s.wipe(poly);
s.clip(poly,()=>{const e=[T(-10,-76,0),T(-19,-56,0),T(-23,-36,.02),T(-18,-16,.05),T(-23,8,.1),T(-20,30,.3)];s.hatch(crv(e).concat([T(-80,40,.5),T(-90,-90,.2)]),'c',{ang:-78,gap:9*S,w:6*S,a:.5,id:id+3});s.ln(e,{k:'b',w:1.6,i:.1,o:.1,brk:0,id:id+4})});
  HL.forEach((g,i)=>s.ln(g,{w:1.8,i:TI.has(i)?.08:.2,o:TI.has(i)?.25:.1,m0:TI.has(i)?.5:.3,m1:TI.has(i)?.2:.5,ov:TI.has(i)?0:1.2*S,id:id+20+i}));
  for(const[A,i]of[[[[2,-58,0],[14,-46,0],[19,-30,.1]],0],[[[-8,-56,0],[2,-40,0],[7,-24,.1]],1],[[[-16,-52,0],[-30,-34,.1],[-36,-16,.3]],2],[[[-6,-50,0],[-14,-26,.05],[-14,-4,.2]],3],[[[14,-56,0],[26,-46,0],[31,-34,.1]],4]])s.ln(A.map(p=>T(...p)),{w:1.5,i:.4,o:.5,m0:0,m1:0,dk:.85,id:id+60+i});
  (S>1.8?[[-12,-55,3,-.5],[3,-60,4,.05],[18,-54,3,.5]]:[[2,-59,3,.05],[17,-54,2,.5]]).forEach(([x,y,n,l],g)=>{for(let i=0;i<n;i++)s.ln([T(x+i*3.6,y+i*l*2,0),T(x+i*3.6+l*8-1.5,y+i*l*2+7+3*hash(g*4+i),0)],{k:'r',w:1.3,i:.1,o:.4,brk:0,id:id+70+g*5+i})});
  // ухо
  const E=[q(-4,-9),q(-12,-11),q(-14,-1),q(-8,8),q(-3,5)];s.wipe(crv(E));s.ln(E,{w:1.8,id:id+66});s.ln([q(-6,-6),q(-10,-4),q(-7,2)],{w:1.3,id:id+67})}
function runner(s,o,S,f,x={}){const P=runPose(f),J=joints(P,o,S);const fl=.5+.5*Math.sin(f*4*Math.PI-1);
  drawArm(s,J.aL,S,500,1);drawLeg(s,J.L,S,100,1);drawLeg(s,J.R,S,200,0);drawTorso(s,J,S,300,fl);drawHood(s,J,S,340,fl);drawHead2(s,J,S,360,{w:[-.55,.05-.25*fl],h:f,mo:x.mo||0,bl:x.bl});drawArm(s,J.aR,S,560,0);return J}
