// Нижняя точка: камера у самой земли впереди бегущего. Суставы в пространстве, рисунок — на плоскости.
function cam(o){const f=V3.n(V3.s(o.at,o.pos)),r=V3.n(V3.x(f,[0,1,0])),u=V3.x(r,f),R=(o.roll||0)*D2,cr=Math.cos(R),sr=Math.sin(R);return p=>{const d=V3.s(p,o.pos),z=Math.max(12,V3.d(d,f)),k=o.f/z,x=V3.d(d,r)*k,y=-V3.d(d,u)*k;return[o.cx+x*cr-y*sr,o.cy+x*sr+y*cr,k]}}
const V3={s:(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],a:(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],m:(a,k)=>[a[0]*k,a[1]*k,a[2]*k],d:(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],x:(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],n:a=>{const d=Math.hypot(...a)||1;return[a[0]/d,a[1]/d,a[2]/d]}};
function hull(P){P=P.map(p=>[p[0],p[1]]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const h=[],cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);for(const p of P){while(h.length>1&&cr(h[h.length-2],h[h.length-1],p)<=0)h.pop();h.push(p)}const l=h.length+1;for(let i=P.length-2;i>=0;i--){const p=P[i];while(h.length>=l&&cr(h[h.length-2],h[h.length-1],p)<=0)h.pop();h.push(p)}h.pop();return h}
// общий контур нескольких пятен (обвод по маске)
let _m;function outline(polys,st=2){let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const P of polys)for(const p of P){x0=Math.min(x0,p[0]);x1=Math.max(x1,p[0]);y0=Math.min(y0,p[1]);y1=Math.max(y1,p[1])}
  x0-=6;y0-=6;const k=Math.min(1/st,900/(x1-x0+12),900/(y1-y0+12)),w=Math.ceil((x1-x0+12)*k)+2,h=Math.ceil((y1-y0+12)*k)+2;_m=_m||document.createElement('canvas');_m.width=w;_m.height=h;const c=_m.getContext('2d',{willReadFrequently:true});c.fillStyle='#000';for(const P of polys){c.beginPath();P.forEach((p,i)=>c[i?'lineTo':'moveTo']((p[0]-x0)*k,(p[1]-y0)*k));c.closePath();c.fill()}
  const D=c.getImageData(0,0,w,h).data,on=(x,y)=>x>=0&&y>=0&&x<w&&y<h&&D[(y*w+x)*4+3]>127;let sx=-1,sy=-1;for(let y=0;y<h&&sx<0;y++)for(let x=0;x<w;x++)if(on(x,y)){sx=x;sy=y;break}if(sx<0)return[];
  const N8=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]],o=[];let x=sx,y=sy,d=6;for(let g=0;g<9000;g++){o.push([x0+(x+.5)/k,y0+(y+.5)/k]);let ok=0;for(let i=0;i<8;i++){const q=(d+6+i)%8,a=x+N8[q][0],b=y+N8[q][1];if(on(a,b)){x=a;y=b;d=q;ok=1;break}}if(!ok||(x==sx&&y==sy))break}
  const n=o.length,r=[];for(let i=0;i<n;i+=2){let a=0,b=0;for(let j=-3;j<=3;j++){const p=o[(i+j+n)%n];a+=p[0];b+=p[1]}r.push([a/7,b/7])}return r}
// обвод замкнутого контура руками: рвём на углах, каждый кусок отдельной линией
function inkLoop(s,P,o={}){const n=P.length;if(n<8)return;const ang=i=>{const k=4,a=V.n(V.s(P[i],P[(i-k+n)%n])),b=V.n(V.s(P[(i+k)%n],P[i]));return a[0]*b[0]+a[1]*b[1]};const cs=[];for(let i=0;i<n;i++){const v=ang(i);if(v<.62){let m=1;for(let j=-5;j<=5;j++)if(ang((i+j+n)%n)<v-1e-6)m=0;if(m&&(!cs.length||i-cs[cs.length-1]>6))cs.push(i)}}
  if(cs.length<2){const t=Math.floor(n*.13);cs.length=0;cs.push(t,Math.floor(t+n*.42),Math.floor(t+n*.75))}
  cs.forEach((a,i)=>{const b=i+1<cs.length?cs[i+1]:cs[0]+n,Q=[];for(let j=a;j<=b;j+=2)Q.push(P[j%n]);if((b-a)%2)Q.push(P[b%n]);if(Q.length>2)s.ln(Q,{raw:1,w:2,i:.08,o:.08,ov:2,...o,id:(o.id||0)+i})})}
function rnd(P){let Q=resamp([...P,P[0]].map(p=>[p[0],p[1]]),7);const n=Q.length-1,o=[];for(let i=0;i<n;i++){let a=0,b=0,w=0;for(let j=-3;j<=3;j++){const p=Q[(i+j+n)%n],k=4-Math.abs(j);a+=p[0]*k;b+=p[1]*k;w+=k}o.push([a/w,b/w])}return resamp([...o,o[0]],3.2).slice(0,-1)}
// кед в объёме: сечения вдоль стопы
const SEC=[[-34,13,42,14],[-27,18,49,17],[-8,20,51,19],[10,22,43,20],[28,25,33,22],[46,26,28,23],[61,22,28,20],[71,19,25,15]];
const SECS=(()=>{const o=[];for(let i=0;i<SEC.length-1;i++)for(let j=0;j<3;j++){const g=k=>SEC[Math.max(0,Math.min(SEC.length-1,k))],t=j/3,a=g(i-1),b=g(i),c=g(i+1),d=g(i+2);o.push(b.map((_,q)=>.5*(2*b[q]+(c[q]-a[q])*t+(2*a[q]-5*b[q]+4*c[q]-d[q])*t*t+(3*b[q]-a[q]-3*c[q]+d[q])*t*t*t)))}o.push(SEC[SEC.length-1],[77.5,13,21,10]);return o})(); // x, полуширина подошвы, высота верха, полуширина верха низом
function shoe3(s,A,F,U,Z,k,pr,id,far,anH){ // A щиколотка; F вперёд по стопе; U вверх; Z вбок; k размер
  const sp=x=>x>36?Math.pow((x-36)/38,2)*7:x<-20?Math.pow((-20-x)/14,2)*4:0;const g=(x,y,z)=>pr(V3.a(A,V3.a(V3.m(F,x*k),V3.a(V3.m(U,(y+sp(x)-46)*k),V3.m(Z,z*k)))));
  const loop=y=>{const o=[];for(const q of SECS)o.push([q[0],q[1]*(y>1?.96:1.03)]);const P=[];o.forEach(([x,w])=>P.push(g(x,y,w)));o.slice().reverse().forEach(([x,w])=>P.push(g(x,y,-w)));return P};
  const bot=loop(0),mid=loop(10.5),sole=rnd(hull([...bot,...mid]));
  const ring=q=>{const P=[];for(let i=0;i<=12;i++){const t=i/12*Math.PI;P.push(g(q[0],10+(q[2]-10)*Math.pow(Math.sin(t),.75),q[3]*Math.cos(t)*(q[0]<0?.92:1)))}return P};
  const RG=SECS.map(ring),pc=[];for(let i=0;i<RG.length-1;i++)pc.push(hull([...RG[i],...RG[i+1]]));const up=outline([...pc]);
  const eye=pr.pos,fc=(p3,n3)=>V3.d(V3.s(eye,p3),n3)>0,w3=(x,y,z)=>V3.a(A,V3.a(V3.m(F,x*k),V3.a(V3.m(U,(y-46)*k),V3.m(Z,z*k))));
  const under=V3.d(V3.s(eye,w3(10,0,0)),V3.m(U,-1))>0; // видим подошву
  const drawUp=()=>{s.wipe(up);if(far)s.hatch(up,'c',{gap:14,w:9,a:.8,id});inkLoop(s,up,{w:2.3,id:id+1});
    // видимая часть сечений: носок, шнуровка
    const vis=(q,a=0,b=12)=>{const P=[];for(let i=a;i<=b;i++){const t=i/12*Math.PI,y=Math.pow(Math.sin(t),.75),n=V3.a(V3.m(Z,Math.cos(t)),V3.a(V3.m(U,Math.sin(t)),V3.m(F,.35)));const p=[q[0],10+(q[2]-10)*y,q[3]*Math.cos(t)];if(fc(w3(...p),n))P.push(g(...p))}return P};
    const c1=vis([48,26,19.5,22.5]);if(c1.length>3){s.ln(c1,{w:1.8,ov:1,id:id+14});s.ln(vis([45,26,21,22.5]),{w:1.2,dk:.8,id:id+15})}
    for(let i=0;i<4;i++){const x=9+i*8.5,h=44-i*4.6,a=g(x,h-3,10-i*.6),m=g(x+1.5,h+2.5,0),b=g(x,h-3,-10+i*.6);s.ln([a,m,b],{w:1.7,ov:1,id:id+17+i});}
    s.ln([g(4,47,11),g(20,38,10.5),g(40,29,9)],{w:1.5,id:id+22});s.ln([g(4,47,-11),g(20,38,-10.5),g(40,29,-9)],{w:1.5,id:id+23});
    // бант
    s.ln([g(6,47,0),g(12,54,12),g(20,45,15),g(9,46,2)],{w:1.4,id:id+24});s.ln([g(6,47,0),g(12,55,-11),g(21,46,-14),g(9,46,-2)],{w:1.4,id:id+25});s.ln([g(7,47,1),g(18,42,9),g(24,35,16)],{w:1.3,id:id+26});
    for(const z of[1,-1])if(fc(w3(-10,28,z*20),V3.m(Z,z))){s.ln([g(-33,30,z*13),g(-16,30,z*19),g(2,24,z*21),g(10,14,z*23)],{w:1.4,dk:.85,id:id+27});s.ln([g(-20,44,z*17),g(-10,36,z*19.5),g(4,38,z*17)],{w:1.3,dk:.85,id:id+28})}};
  const drawSole=()=>{s.wipe(sole);if(under){s.hatch(bot.map(p=>[p[0],p[1]]),'c',{gap:15,w:10,a:.95,id:id+2});s.ln([...bot,bot[0]],{w:1.9,i:.02,o:.02,id:id+30});
      for(let i=0;i<6;i++){const x=lerp(-22,58,i/5),w=lerp(12,18,Math.sin(i/5*3.1));s.ln([g(x,0,w),g(x+4,0,0),g(x,0,-w)],{w:1.4,dk:.8,id:id+31+i})}}else s.hatch(sole,'c',{gap:15,w:9,a:.6,id:id+2});
    for(const z of[1,-1])if(fc(w3(10,6,z*24),V3.m(Z,z)))s.ln(SECS.map(q=>g(q[0],7.6,q[1]*1.02*z)),{w:1.3,dk:.85,i:.1,o:.15,id:id+38});
    inkLoop(s,sole,{w:2.4,id:id+40})};
  if(MAN=='S'){shoeSil(s,{g,up,sole,bot,under,RG,fc,w3,Z,F,U,z:pr(A)[2],id});return}
  if(under){drawUp();drawSole()}else{drawSole();drawUp();}
}
function low(s,f,C,o={}){ // f фаза, C камера
  const pr=cam(C);pr.pos=C.pos;const P=runPose(f),L1=(a,l)=>[Math.sin(a*D2)*l,-Math.cos(a*D2)*l,0];
  const hip=[0,300+P.by*1.1,0],tw=Math.sin((f+.06)*2*Math.PI);
  const leg=(q,z)=>{const h=V3.a(hip,[z>0?-6*tw:6*tw,0,z]),k=V3.a(h,L1(q.t,SZ.th)),a=V3.a(k,L1(q.t-q.k,SZ.sh)),r=q.f*D2,F=[Math.cos(r),-Math.sin(r),z>0?.30:.06],U=[Math.sin(r),Math.cos(r),0];return{h,k,a,F:V3.n(F),U}};
  const up=[Math.sin(P.lean*D2*1.3),Math.cos(P.lean*D2*1.3),0],ch=V3.a(hip,V3.m(up,SZ.to));
  const arm=(q,z)=>{const sh=V3.a(ch,[z>0?16*tw:-16*tw,-14,z]),a1=(q.u>0?q.u*.46:q.u*.9)-6,ef=lerp(.52,.76,ss(q.u,-60,10)),e=V3.a(sh,V3.a(L1(a1,SZ.ua),[0,0,z*.35])),w=V3.a(e,V3.a(L1(a1+q.e*ef,SZ.fa),[0,0,-z*.45]));return{s:sh,e,w}};
  const R=leg(P.R,17),L=leg(P.L,-17),aR=arm(P.aR,38),aL=arm(P.aL,-38);
  const J2=q=>{const o={};for(const k in q)if(Array.isArray(q[k])&&k!='F'&&k!='U')o[k]=pr(q[k]);return o};
  const dl=(q,id,far)=>{const j=J2(q),kk=1.12;const sh=()=>shoe3(s,V3.a(q.a,V3.m(V3.n(V3.s(q.a,q.k)),13)),q.F,q.U,V3.n(V3.s([0,0,1],V3.m(q.F,q.F[2]))),kk*1.05,pr,id+60,far);const rs=[37*j.h[2],27*j.k[2],33*j.a[2]];
    const S=(j.k[2]+j.a[2])/2;sh();sock(s,q,pr,id+50,far);legTube(s,j,S,id,far,rs,q,pr)};
  const t=pr(ch),h2=pr(hip),St=(t[2]+h2[2])/2;
  const Jt={hip:h2,ch:t,up:V.n(V.s(t,h2)),ha:P.head+P.lean*.2+(o.ha||0)};Jt.fw=[-Jt.up[1],Jt.up[0]];Jt.neck=V.a(t,V.m(V.n(V.a(Jt.up,V.m(Jt.fw,.35))),SZ.nk*t[2]));
  const da=(q,id,far)=>{const j=J2(q);drawArm(s,j,j.e[2],id,far,[24*j.s[2],20*j.e[2],18*j.w[2]])};
  const lw=s.lw;const dR=pr(R.a)[2],dL=pr(L.a)[2];
  s.lw=.8;da(aL,500,1);s.lw=1;dl(L,100,1);const fl=.5+.5*Math.sin(f*4*Math.PI-1);
  const upper=()=>{s.lw=.8;drawTorso(s,Jt,St*.98,300,fl);drawHood(s,Jt,t[2],340,fl,1);drawHead2(s,Jt,t[2]*.98,360,{w:[-.6,-.1-.2*fl],h:f,...o});collar(s,Jt,t[2]*.98,460,Math.sin(f*4*Math.PI));if(MAN!='S')da(aR,560,0);s.lw=1};
  if(MAN=='S'){upper();dl(R,200,0);hemOver(s,Jt,St*.98,P.R.t);s.lw=.8;da(aR,560,0);s.lw=lw;return{pr,R,L,hip}}
  const front=dR>St*1.05;if(front){upper();dl(R,200,0)}else{dl(R,200,0);upper()}s.lw=lw;return{pr,R,L,hip}}
function sock(s,q3,pr,id,far){const d=V3.n(V3.s(q3.a,q3.k)),e=V3.n(V3.x(d,[0,0,1])),R=(o,r)=>{const P=[];for(let i=0;i<14;i++){const t=i/14*6.2832;P.push(pr(V3.a(V3.a(q3.a,V3.m(d,o)),V3.a(V3.m([0,0,1],r*Math.cos(t)),V3.m(e,r*Math.sin(t))))))}return P};const a=R(-14,17),b=R(20,16),h=hull([...a,...b]);s.wipe(h);if(far)s.hatch(h,'c',{gap:12,w:8,a:.6,id});inkLoop(s,resamp([...h,h[0]].map(p=>[p[0],p[1]]),4),{w:1.9,id:id+1})}
let hemOver;
function legTube(s,L,S,id,far,r,q3,pr){const q=limb(L.h,L.k,L.a,r,.08),{ip,N1,N2,d1,d2,bend}=q;s.wipe(q.poly);
  // раструб штанины — эллипс в пространстве
  const ax=V3.n(V3.s(q3.a,q3.k)),z=[0,0,1],e=V3.n(V3.x(ax,z)),el=[];for(let i=0;i<20;i++){const t=i/20*6.2832;el.push(pr(V3.a(q3.a,V3.a(V3.m(z,33*Math.cos(t)),V3.m(e,33*Math.sin(t))))))}
  const open=V3.d(V3.s(pr.pos,q3.a),ax)>0;
  const all=outline([q.poly,hull(el)]);s.wipe(all);
  if(far)s.hatch(all,'c',{ang:-60,gap:13,w:9,a:.85,id});else{const m=[V.a(V.mix(L.h,L.k,.3),V.m(N1,r[0]*.05)),V.a(V.mix(L.h,L.k,.8),V.m(N1,r[1]*.35)),V.a(L.k,V.m(N2,-r[1]*.15)),V.a(V.mix(L.k,L.a,.28),V.m(N2,r[1]*.5)),V.a(V.mix(L.k,L.a,.6),V.m(N2,r[2]*.02)),V.a(L.a,V.m(N2,r[2]*.35))];s.hatch(crv(m).concat(crv(q.in2).reverse(),crv(q.in1).reverse()),'c',{ang:-58,gap:13,w:9,a:.75,id});const kb=bend>.2;s.ln(kb?[m[0],V.mix(m[0],m[1],.6),V.mix(m[1],m[2],.25)]:m.slice(0,3),{k:'b',w:1.6,o:kb?.4:.2,m1:0,id:id+1});s.ln(kb?[V.mix(m[2],m[3],.45),...m.slice(3)]:m.slice(2),{k:'b',w:1.6,i:kb?.2:.12,m0:kb?0:.35,ov:kb?0:3,id:id+2})}
  s.ln(q.out,{w:2.3,i:.05,o:.04,id:id+3});const f1=V.a(ip,V.a(V.m(d1,12*S*(.4+bend)),V.m(N1,-9*S*(1+bend))));s.ln([...q.in1,f1],{w:2.2,i:.05,o:.3,m1:0,id:id+4});s.ln(q.in2,{w:2.2,i:.04,o:.04,id:id+5});
  if(open)s.clip(el.map(p=>[p[0],p[1]]),()=>s.hatch(hull(el),'c',{gap:10,w:8,a:1.1,id:id+9}));
  s.ln([...el,el[0],el[1]],{w:2.1,i:.02,o:.02,id:id+9});
  const c=(u,v)=>V.a(V.mix(L.k,L.a,u),V.m(N2,lerp(r[1],r[2],u)*v)),t=(u,v)=>V.a(V.mix(L.h,L.k,u),V.m(N1,lerp(r[0],r[1],u)*v));
  s.ln([c(.72,.98),c(.79,.35),c(.9,-.1)],{w:1.6,o:.6,m1:0,id:id+11});s.ln([c(.86,-.98),c(.8,-.5),c(.84,.1)],{w:1.5,o:.6,m1:0,id:id+12});const kd=ss(bend,.12,.3),ku=.05+(.17+.1*bend)*kd;s.ln([c(ku,.95),c(ku+.06,.35),c(ku+.04,-.1)],{w:1.6,o:.6,m1:0,id:id+6});s.ln([c(.1,-.85),c(0,-.5),t(.9,-.45)],{w:1.4,i:.4,o:.5,m0:0,m1:0,id:id+8});s.ln([c(ku+.13,1),c(ku+.22,.5),c(ku+.25,.1)],{w:1.4,o:.6,m1:0,dk:.85,id:id+13});if(bend>.2)s.ln([t(.72-.12*kd,.98),t(.66-.12*kd,.4),t(.69-.12*kd,0)],{w:1.6,o:.6,m1:0,id:id+7});s.ln([t(.12,.8),t(.2,.1),t(.12,-.5)],{w:1.5,o:.6,m1:0,id:id+14});
  s.ln([c(.35,-.72),c(.5,-.66),c(.68,-.72)],{w:1.1,dk:.7,i:.4,o:.4,id:id+15})}
