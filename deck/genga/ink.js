// ——— Другая манера. MAN: 'T' тушь и белое худи, 'S' сплошной силуэт, 'L' тонкая угловатая линия, '' — прежняя.
let MAN='';const INK='#17181c',PAPER='#fefefd',HK=.86;
// угловатый контур: редкие вершины, рука чуть промахивается; каждые два рисунка промах другой
function angl(s,P,st,j,id){const Q=resamp(P.concat([P[0]]),st),o=[],b=Math.floor(s.d/2);Q.pop();for(let i=0;i<Q.length;i++){const k=id*7.3+i*1.7;o.push([Q[i][0]+(hash(k)-.5)*2*j+(hash(k+b*3.1)-.5)*j*.5,Q[i][1]+(hash(k+.7)-.5)*2*j+(hash(k+.7+b*3.1)-.5)*j*.5])}return o}
function rough(P,id,a=1){const Q=resamp(P.concat([P[0]]),3);return Q.map((p,i)=>{const n=V.r(V.n(V.s(Q[(i+1)%Q.length],Q[Math.max(0,i-1)])));return V.a(p,V.m(n,a*(.75*n1(i/11,id)+.4*n1(i/2.3,id+3)+(hash(id+Math.floor(i/5)*3.3)>.93?.9*n1(i/1.3,id+9):0))))})}
function fillInk(s,P,id,c=INK){s.path(rough(P,id));s.c.fillStyle=c;s.c.fill()}
function halo(s,P,w){s.path(P);s.c.save();s.c.lineJoin='round';s.c.strokeStyle=PAPER;s.c.lineWidth=w;s.c.stroke();s.c.restore()}
function rib(s,P,w,{i=.1,o=.4,id=1,raw=0,c=INK,m=.15,tip=0}={}){const Q=resamp(raw?P:crv(P),2),n=Q.length;if(n<3)return;const A=[],B=[];for(let k=0;k<n;k++){const u=k/(n-1),N=V.r(V.n(V.s(Q[Math.min(n-1,k+1)],Q[Math.max(0,k-1)]))),e=tip?Math.pow(1-u,.75)*lerp(.75,1,sm(u/.2)):lerp(m,1,sm(u/Math.max(.01,i)))*lerp(m,1,sm((1-u)/Math.max(.01,o))),pr=tip?1:.82+.3*n1(k/26,id+.4),h=Math.max(.35,w/2*e*pr);A.push(V.a(Q[k],V.m(N,h+.35*n1(k/2.1,id))));B.push(V.a(Q[k],V.m(N,-h+.35*n1(k/2.7,id+5))))}s.path(A.concat(B.reverse()));s.c.fillStyle=c;s.c.fill()}
// мазок кистью: тело из волосков, к концу кисть сохнет и рвётся
function bl(s,P,w,{i=.08,o=.4,id=1,dry=.35,raw=0,c=INK,m=.1}={}){if(w<8.5&&dry<1)return rib(s,P,w,{i,o,id,raw,c,m});const Q=resamp(raw?P:crv(P),2.4),n=Q.length;if(n<3)return;const g=s.c,B=Math.max(2,Math.round(w/1.5));g.save();g.strokeStyle=c;g.lineCap='round';g.lineJoin='round';
  const nr=Q.map((p,k)=>V.r(V.n(V.s(Q[Math.min(n-1,k+1)],Q[Math.max(0,k-1)]))));
  for(let b=0;b<B;b++){const r=B==1?0:b/(B-1)*2-1,h=hash(id*3.7+b*1.9),h2=hash(id*1.3+b*5.1),u0=i*Math.abs(r)*(.4+h*.8),u1=1-o*(.15*h2+Math.abs(r)*(.35+.6*h));let on=0;g.beginPath();
    for(let k=0;k<n;k++){const u=k/(n-1);const e=Math.min(1,lerp(m,1,sm(u/Math.max(.01,i)))*1,lerp(m,1,sm((1-u)/Math.max(.01,o)))),pr=.78+.34*n1(k/22,id+.4),of=r*w/2*e*pr;const gap=dry*sm((u-.25)/.75)*1.25>.32+.68*hash(Math.floor(k/7+h*9)*2.3+b*7.7+id);
      if(u<u0||u>u1||gap){on=0;continue}const p=V.a(Q[k],V.m(nr[k],of));on?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]);on=1}
    g.lineWidth=1.9*(w<5?.55+w*.09:1);g.stroke()}g.restore()}
const solid=()=>MAN=='S';
// белый зазор вдоль рукава или штанины: у плеча и бедра его нет, форма сливается с телом
function gapLine(s,q,w,id,k0=.2,k1=.26){const Q=resamp(crv(q.out).concat(crv(q.in2).reverse(),crv(q.in1).reverse()),3),n=Q.length;rib(s,Q.slice(Math.floor(n*k0/2),Math.floor(n*(1-k1/2))),w,{raw:1,id:id+.2,c:PAPER,i:.09,o:.12,m:0})}
const disc=(p,r)=>{const P=[];for(let i=0;i<16;i++){const a=i/16*6.283;P.push([p[0]+Math.cos(a)*r,p[1]+Math.sin(a)*r])}return P};
const LW=()=>MAN=='L';
function edge(s,P,w,id,o={}){if(LW()){const A=resamp(crv(P),15*(s.fs||1));A.forEach((p,i)=>{if(i&&i<A.length-1){A[i]=[p[0]+(hash(id+i*1.3)-.5)*2.6,p[1]+(hash(id+i*2.9)-.5)*2.6]}});s.ln(A,{w:1.75,i:.04,o:.1,m0:.6,m1:.3,brk:0,id,raw:1,...o})}else (o.rb||s.rb?rib:bl)(s,P,w,{id,dry:.25,o:.22,m:.35,...o})}
const _arm=drawArm,_leg=drawLeg,_tor=drawTorso,_hood=drawHood,_col=collar,_head=drawHead2,_shoe=shoe,_kist=kist;
kist=function(s,w,d,N,S,id,far,k,ball){if(!MAN)return _kist(s,w,d,N,S,id,far,k,ball);
  if(solid()){if(k=='0')return;const q=p=>[w[0]+(d[0]*p[0]+N[0]*p[1])*S,w[1]+(d[1]*p[0]+N[1]*p[1])*S],L=P=>P.map(q),pc=[];if(typeof k=='string'){const B=[];KD[k].c.forEach(c=>B.push(...crv(L(c))));pc.push(B)}else{const P=kmix(k.g||0,k.h||0);for(const c of'prm')pc.push(crv(L(P[c])));pc.push(crv(L(P.f)).concat(crv(L(P.t))))}
    pc.forEach(p=>halo(s,p,(far?2.6:4)*S));pc.forEach((p,i)=>{if(i==pc.length-1&&ball)ball(q(BALL));fillInk(s,p,id+i)});return}
  const h=s.hatch;s.hatch=()=>{};const lw=s.lw;s.lw=LW()?.85:1.55;_kist(s,w,d,N,S,id,far,k,ball);s.lw=lw;s.hatch=h};
shoe=function(s,a,f,S,id,far){if(!MAN)return _shoe(s,a,f,S,id,far);const c=Math.cos(f*D2),n=Math.sin(f*D2),q=(x,y)=>[a[0]+S*(x*c-y*n),a[1]+S*(x*n+y*c)],m=P=>P.map(p=>q(p[0],p[1]+30));
  const an=[q(-15,-20),q(-14,4),q(11,4),q(13,-20)],body=crv(m(SH_U)).concat(crv(m(SOLE)),crv(m(SH_T)).reverse());
  if(solid()){halo(s,body,4*S);fillInk(s,an,id);fillInk(s,body,id+1);bl(s,m([[-30,6],[0,8],[34,7],[58,7]]),2.4*S,{id:id+2,c:PAPER,dry:.3});return}
  s.wipe(an);s.wipe(body);edge(s,[an[0],an[1]],2.6*S,id);edge(s,[an[3],an[2]],2.6*S,id+1);
  edge(s,m([[4,-36],...SH_T.slice(1)]),3.2*S,id+2);edge(s,m([[-29,-35],...SH_U.slice(1)]),3.4*S,id+3);edge(s,m([[-29,-35],[-12,-30],[5,-37]]),2.4*S,id+4);
  if(LW()){edge(s,m(SOLE),2,id+5);edge(s,m([[-31,4],[10,5],[62,4]]),2,id+6)}else fillInk(s,crv(m([[-33,5],[-4,8],[28,7],[64,5],[62,15],[26,17],[-31,17]]),1),id+5);
  for(let i=0;i<3;i++)edge(s,m([[9+i*8,-31+i*6],[2+i*8,-23+i*6.5]]),2.2*S,id+7+i)};
drawLeg=function(s,L,S,id,far,rs){if(!MAN)return _leg(s,L,S,id,far,rs);const r=rs||[34*S,22*S,24*S],q=limb(L.h,L.k,L.a,r,.08),{ip,N1,N2,d1,d2,bend}=q;s.fs=S;shoe(s,L.a,L.f,S*(L.fs||1)*.94,id+40,far);
  const P=angl(s,q.poly,27*S,2.6*S,id),c=(u,v)=>V.a(V.mix(L.k,L.a,u),V.m(N2,lerp(r[1],r[2],u)*v)),t=(u,v)=>V.a(V.mix(L.h,L.k,u),V.m(N1,lerp(r[0],r[1],u)*v));
  if(LW()){s.wipe(P);edge(s,q.out,2,id+1);edge(s,[...q.in1,V.a(ip,V.a(V.m(d1,9*S),V.m(N1,-9*S)))],2,id+2);edge(s,q.in2,2,id+3);edge(s,[q.out[4],V.a(V.mix(q.out[4],q.in2[2],.5),V.m(d2,5*S)),q.in2[2]],2,id+4);
    edge(s,[c(.02,.8),c(.12,.1),c(.06,-.5)],2,id+5);edge(s,[c(.7,.95),c(.82,.2),c(.8,-.4)],2,id+6);edge(s,[c(.88,-.9),c(.8,-.3)],2,id+7);if(bend>.15)edge(s,[t(.86,.9),t(.78,.1),t(.84,-.4)],2,id+8);return q}
  if(solid())gapLine(s,q,(far?5:7)*S,id,.16,.2);else if(!far)halo(s,P,7*S);fillInk(s,P,id);if(solid())fillInk(s,disc(L.h,r[0]*.97),id+.5);
  if(!far||solid()){const W=far?1.6*S:2.8*S;bl(s,[c(.02,.86),c(.1,.2),c(.02,-.45)],W,{id:id+5,c:PAPER,dry:.5,o:.6});bl(s,[c(.68,.9),c(.8,.25),c(.76,-.5)],W*.9,{id:id+6,c:PAPER,dry:.5,o:.6});if(bend>.15)bl(s,[t(.9,.9),t(.8,.1),t(.86,-.4)],W,{id:id+7,c:PAPER,dry:.5,o:.6});
    if(!far)bl(s,[t(.18,-.62),t(.55,-.66),t(.95,-.6)],4.6*S,{id:id+8,c:PAPER,dry:1.15,o:.5})}
  return q};
drawArm=function(s,A,S,id,far,rs){if(!MAN)return _arm(s,A,S,id,far,rs);const r=rs||[23*S,18*S,15*S],q=limb(A.s,A.e,A.w,r,.1),{ip,N1,N2,d1,d2,bend}=q,hn=handOf(A,far);s.fs=S;kist(s,A.w,hn.d,hn.N,S*.94,id+30,far,hn.h.k,hn.h.ball);
  const P=angl(s,q.poly,25*S,2.2*S,id),w0=V.a(A.w,V.m(N2,-r[2])),w1=V.a(A.w,V.m(N2,r[2])),y0=V.a(w0,V.m(d2,-12*S)),y1=V.a(w1,V.m(d2,-12*S)),el=[V.a(ip,V.m(d2,5*S)),V.a(A.e,V.a(V.m(d2,6*S),V.m(N2,-2*S))),V.a(A.e,V.a(V.m(d2,2*S),V.m(N2,-11*S)))],e2=[V.a(ip,V.m(d1,-6*S)),V.a(A.e,V.a(V.m(d1,-10*S),V.m(N1,-1*S))),V.a(A.e,V.a(V.m(d1,-17*S),V.m(N1,-9*S)))];
  if(!LW()&&(far||solid())){if(solid())gapLine(s,q,(far?4.5:7)*S,id,.3,.36);else if(!far)halo(s,P,7*S);fillInk(s,P,id);if(solid())fillInk(s,disc(A.s,r[0]*.98),id+.5);bl(s,[y0,V.a(V.mix(y0,y1,.5),V.m(d2,3*S)),y1],2.4*S,{id:id+8,c:PAPER,dry:.2,o:.3});bl(s,el,2*S,{id:id+9,c:PAPER,dry:.5,o:.6});return}
  if(!LW())halo(s,P,4*S);s.wipe(P);const cap=[V.a(A.s,V.m(N1,r[0])),V.a(A.s,V.a(V.m(N1,r[0]*.4),V.m(d1,-8*S))),V.a(A.s,V.a(V.m(N1,-r[0]*.5),V.m(d1,-8*S))),V.a(A.s,V.m(N1,-r[0]))];if(A.seam>.1){s.wipe(crv(cap));edge(s,cap,2.4*S,id+20)}
  edge(s,q.out,4.4*S,id+2);edge(s,[...q.in1,V.a(ip,V.a(V.m(d1,8*S),V.m(N1,-9*S)))],3.8*S,id+3);edge(s,q.in2,3.6*S,id+4);
  if(LW()){edge(s,el,2,id+5);edge(s,e2,2,id+6)}else{bl(s,el,6.5*S,{id:id+5,i:.02,o:.9,dry:.2});bl(s,e2,5*S,{id:id+6,i:.02,o:.9,dry:.2});const g=V.a(V.mix(A.e,A.w,.55),V.m(N2,-r[2]*.95));bl(s,[g,V.a(g,V.a(V.m(d2,8*S),V.m(N2,9*S))),V.a(g,V.a(V.m(d2,12*S),V.m(N2,19*S)))],4*S,{id:id+7,i:.02,o:.9,dry:.3})}
  edge(s,[w0,V.a(A.w,V.m(d2,4*S)),w1],3.4*S,id+8);edge(s,[y0,V.a(V.mix(y0,y1,.5),V.m(d2,3*S)),y1],2.6*S,id+9);if(!LW())for(let i=1;i<4;i++)bl(s,[V.mix(w0,w1,i/4),V.mix(y0,y1,i/4)],1.7*S,{id:id+10+i})};
drawTorso=function(s,J,S,id,fl=0){if(!MAN)return _tor(s,J,S,id,fl);const{hip,ch,up,fw}=J,q=(x,y)=>V.a(hip,V.a(V.m(fw,(x+(J.bow||0)*Math.sin(Math.PI*cl(y/165)))*S),V.m(up,y*S)));s.fs=S;
  const back=[q(-20,166),q(-40,148),q(-46,104),q(-41,58),q(-46,14+fl*6),q(-52-fl*10,-16+fl*8)],front=[q(22,160),q(33,138),q(37,98),q(33,52),q(38,12),q(37,-20)],hem=[back[5],q(-26,-24+fl*4),q(6,-26),q(37,-20)];const P=angl(s,crv(back).concat(crv(hem),crv(front).reverse()),30*S,2.4*S,id);
  if(solid()){halo(s,P,6*S);fillInk(s,P,id);bl(s,[q(-48,-4+fl*5),q(-10,-12),q(36,-6)],2.6*S,{id:id+5,c:PAPER,dry:.4,o:.3});bl(s,[q(35,46),q(14,34),q(0,12)],2.8*S,{id:id+6,c:PAPER,dry:.5,o:.7});bl(s,[q(33,90),q(18,70),q(10,50)],2.2*S,{id:id+7,c:PAPER,dry:.6,o:.7});return}
  s.wipe(P);if(!LW()){fillInk(s,crv([q(-20,160),q(-39,146),q(-45,104),q(-40,58),q(-45,14+fl*6),q(-50-fl*9,-12+fl*8),q(-40,-14+fl*6),q(-34,18),q(-31,52),q(-35,92),q(-26,134)],1),id+20);bl(s,[q(-30,120),q(-24,80),q(-30,44),q(-26,10)],13*S,{id:id+21,dry:1.2,o:.5,i:.15})}
  edge(s,back,4.4*S,id+2);edge(s,front,4*S,id+3);edge(s,hem,4*S,id+4);edge(s,[q(-46-fl*8,-2+fl*7),q(-24,-9+fl*4),q(8,-12),q(37,-6)],2.6*S,id+5);
  if(LW()){edge(s,[q(35,46),q(14,34),q(0,12)],2,id+6);edge(s,[q(-42,46),q(-22,34),q(-12,38)],2,id+7);edge(s,[q(34,78),q(18,62)],2,id+8)}else{for(let i=0;i<6;i++){const x=lerp(-30,33,i/5);bl(s,[q(x,-10),q(x-1,-22)],1.8*S,{id:id+10+i})}bl(s,[q(35,46),q(14,34),q(-2,8)],6.4*S,{id:id+6,i:.02,o:.9,dry:.3});bl(s,[q(35,84),q(18,66),q(10,44)],4.6*S,{id:id+7,i:.02,o:.9,dry:.3});bl(s,[q(37,14),q(20,8),q(6,-6)],4*S,{id:id+8,i:.02,o:.9,dry:.3})}};
drawHood=function(s,J,S,id,fl,col){if(!MAN)return _hood(s,J,S,id,fl,col);const{ch,up,fw}=J,q=(x,y)=>V.a(ch,V.a(V.m(fw,x*S),V.m(up,y*S)));const P=[q(26,0),q(6,15),q(-20,17+fl*5),q(-48-fl*8,6+fl*12),q(-57-fl*12,-14+fl*14),q(-42,-28+fl*6),q(-14,-24),q(14,-19),q(29,-12)],B=crv(P,1);s.fs=S;
  if(solid()){halo(s,B,5*S);fillInk(s,B,id);return}s.wipe(B);edge(s,P.slice(1,8),4.2*S,id+1);if(LW())edge(s,[q(-20,12),q(-40,1+fl*8),q(-42,-12+fl*6)],2,id+4);else bl(s,[q(-14,11),q(-38,2+fl*8),q(-44,-13+fl*6)],7*S,{id:id+4,i:.1,o:.7,dry:.6})};
collar=function(s,J,S,id,sw=0){if(!MAN)return _col(s,J,S,id,sw);if(solid())return;const{ch,up,fw}=J,q=(x,y)=>V.a(ch,V.a(V.m(fw,x*S),V.m(up,y*S)));const rim=[q(-19,13),q(-6,2),q(10,-2),q(24,5)],bot=[q(-30,-9),q(-14,-17),q(10,-18),q(29,-7)];s.wipe(crv(rim).concat(crv(bot).reverse()));edge(s,rim,3.4*S,id+1);edge(s,[rim[3],q(31,-1),bot[3]],3.2*S,id+2);edge(s,bot,2.8*S,id+3)};
// голова: маленькая, глаз спрятан под чёлкой, от лица — нос, рот и челюсть
const FP={nose:[[33.4,-18],[31.4,-9.4],[33.8,-1.6],[38.6,5.4]],nu:[[38.6,5.4],[37.6,8.6],[33.4,10.4]],lip:[[33.4,10.4],[33.2,13.4],[34.8,16]],chin:[[33.8,18.2],[31.9,22.6],[33,27.6],[30.6,33.4],[24.4,35.6]],jaw:[[24.4,35.6],[10,30.4],[-2,22],[-8,10.4]]};
drawHead2=function(s,J,S,id,o={}){if(!MAN)return _head(s,J,S,id,o);const c0=J.neck,a=(J.ha||0)*D2,c=Math.cos(a),n=Math.sin(a),K=S*HK,q=(x,y)=>[c0[0]+K*((x+6)*c-(y-34)*n),c0[1]+K*((x+6)*n+(y-34)*c)],m=P=>P.map(p=>q(p[0],p[1])),w=o.w||[0,0],mo=cl(o.mo||0),T=(x,y,k)=>{const p=q(x,y);return[p[0]+w[0]*k*S*20+(hash(x*3.1+Math.floor(s.d/2)*1.7)-.5)*k*S*2.4,p[1]+w[1]*k*S*20]};s.fs=S;
  const nb=V.a(J.ch,V.m(J.fw,19*S)),nk=V.a(J.ch,V.m(J.fw,-15*S)),nP=[q(17,30),V.a(V.mix(q(14,34),nb,.5),V.m(J.fw,-3*S)),nb,nk,q(-22,6)],op=mo*3.6;
  const F=[[30,-42],[33.6,-30],...FP.nose,...FP.nu.slice(1),...FP.lip.slice(1)],ch=FP.chin.map(([x,y],i)=>[x-op*.2,y+op*(i<4?1:.8)]),jw=FP.jaw.map(([x,y],i)=>[x,y+op*[.8,.5,.2,0][i]]),face=crv(m(F)).concat(mo>.2?[q(27,18)]:[],crv(m(ch)),crv(m(jw)),[q(-14,-6),q(-12,-44)]);
  if(solid()){fillInk(s,nP,id);fillInk(s,[q(-13,-12),q(-2,10),q(-6,26),q(-24,26),q(-31,2)],id+.5);halo(s,face,4*S);fillInk(s,face,id+1)}
  else{s.wipe(nP);edge(s,[q(14,33),V.a(V.mix(q(14,34),nb,.5),V.m(J.fw,-3*S)),nb],3*S,id+2);if(!LW())fillInk(s,[q(22,36),q(8,31),q(-4,22),q(-13,10),V.mix(q(-16,12),nk,.75),V.mix(q(0,30),nk,.35),V.mix(q(16,33),nb,.42)],id+3);else edge(s,[q(-18,12),nk],2,id+3);collar(s,J,S,id+110);s.wipe(face);s.rb=1;
    edge(s,m([...FP.nose.slice(1),...FP.nu.slice(1)]),2.9*S,id+4,{i:.45,o:.35});edge(s,m(FP.lip),2*S,id+6);edge(s,m(ch),3.2*S,id+7,{i:.2,o:.1});edge(s,m(jw),3.6*S,id+8,{i:.05,o:.5});
    if(mo>.2){const M=[[34.8,18],[30,18.8],[24.4,15.6]],N=[[24.4,15.6],[27,20.4+op*.6],[33.6,19.6+op]];if(!LW())fillInk(s,crv(m(M)).concat(crv(m(N))),id+9);else{edge(s,m(M),2,id+9);edge(s,m(N),2,id+10)}edge(s,m([[23.4,13.6],[22.6,16],[23.6,18.6]]),1.6*S,id+17)}else edge(s,m([[34.6,19.6],[30,20.4],[25.4,18.8]]),1.9*S,id+9,{i:.05,o:.6});
    if(LW()){edge(s,m([[31.6,-4.4],[27,-6.4],[19.6,-3.6]]),2,id+11);if((o.bl==null?1:o.bl)>.3){edge(s,m([[28.6,-5.4],[29.2,-2],[28.4,.8]]),2.4,id+12);edge(s,m([[25,-5],[25.2,-1.4],[26.6,1]]),1.6,id+13)}edge(s,m([[32.6,-12.8],[27,-14.8],[18.6,-11.6]]),2,id+14)}
    else{const op2=(o.bl==null?1:o.bl)>.3;if(op2){fillInk(s,crv(m([[31.8,-4.6],[29.4,-7.4],[24.6,-7.6],[18.2,-3.2],[23.6,-5.2],[28.6,-4.8]]),1),id+11);fillInk(s,crv(m([[30.4,-5.6],[30.6,-1.6],[28.4,1.4],[26,-.4],[25.6,-5.8]]),1),id+12);s.path(crv(m([[29.6,-3.8],[29,-2.4],[27.9,-3],[28.4,-4.4]]),1));s.c.fillStyle=PAPER;s.c.fill()}else rib(s,m([[31.6,-1.8],[26,-.4],[19,-2.6]]),2.8*S,{id:id+11});
      rib(s,m([[33,-12.4],[27.6,-15.2],[17.6,-12]]),4.2*S,{id:id+14,i:.2,o:.75,m:.1})}
    const E=m([[-3,-7],[-8,-11],[-13.4,-8],[-13,0],[-8,8],[-4.6,5]]);s.wipe(crv(E));edge(s,E,2.8*S,id+15);edge(s,m([[-6,-5],[-9.6,-4],[-7.4,2]]),2*S,id+16);s.rb=0}
  // волосы: масса и пряди кистью; у каждой пряди свой изгиб
  const cap=[[30,-36],[27,-51],[10,-62],[-12,-64],[-32,-55],[-43,-37],[-43,-17],[-35,-1],[-24,5],[-17,-3],[-14,-12],[-5,-13],[0,-6],[6,-17],[17,-21],[30,-24]].map(p=>T(p[0],p[1],.05));
  const St=[[[10,-48],[36,-48],[39,-24],17,.5],[[12,-44],[31,-38],[30,-17],14,.4],[[6,-46],[24,-36],[21,-13],15,.4],[[0,-44],[14,-32],[9,-6],15,.35],[[-4,-42],[6,-26],[1,9],11,.35],[[-18,-34],[-23,-8],[-20,15],17,.35],[[-26,-34],[-36,-8],[-33,13],18,.45],[[-28,-40],[-47,-20],[-49,-2],18,.6],[[-24,-48],[-50,-42],[-57,-24],18,.75],[[-16,-52],[-40,-61],[-53,-49],17,.75],[[-2,-52],[-22,-70],[-41,-66],17,.7],[[12,-50],[6,-71],[-14,-74],17,.5],[[18,-48],[27,-65],[12,-72],15,.5]];
  const tp=St.map(([A,B,C,W,k])=>[T(...A,0),T(...B,k*.5),T(...C,k)]);
  if(LW()){s.wipe(crv(cap,1));const W=tp.map((p,i)=>{const Q=resamp(crv(p),4),w=St[i][3]*S*.5,A=[],B=[];Q.forEach((z,k)=>{const u=k/(Q.length-1),N=V.r(V.n(V.s(Q[Math.min(Q.length-1,k+1)],Q[Math.max(0,k-1)]))),h=w*Math.pow(1-u,.8);A.push(V.a(z,V.m(N,h)));B.push(V.a(z,V.m(N,-h)))});return[A,B]});for(const i of[5,6,7,8,9,10,11,12,4,3,2,1,0]){const[A,B]=W[i],f=k=>k.slice(Math.floor(k.length*.42));s.wipe(A.concat(B.slice().reverse()));s.ln(f(A),{raw:1,w:1.8,i:.2,o:.05,m0:.2,brk:0,id:id+30+i});s.ln(f(B),{raw:1,w:1.8,i:.2,o:.05,m0:.2,brk:0,id:id+50+i})}for(const i of[1,2,3,6,7,9])s.ln([tp[i][0],V.mix(V.mix(tp[i][0],tp[i][1],.6),tp[i][2],.2)],{w:1.4,i:.3,o:.5,m0:0,m1:0,brk:0,id:id+60+i});return}
  if(solid())halo(s,crv(cap,1),3*S);fillInk(s,crv(cap,1),id+20);tp.forEach((p,i)=>rib(s,p,St[i][3]*S*HK,{id:id+30+i,tip:1}));
  for(const[A,B,C,W]of[[[8,-54],[21,-44],[25,-27],2.6],[[-2,-54],[9,-42],[12,-26],1.8],[[-17,-52],[-29,-36],[-31,-12],2.8],[[-25,-50],[-39,-34],[-42,-14],1.8]])rib(s,[T(...A,0),T(...B,.05),T(...C,.1)],W*S,{id:id+50+A[0],c:PAPER,i:.5,o:.5,m:0})};
// сухой мазок вслед движению
function wake(s,P,v,w,id){const L=V.l(v);if(L<4)return;const d=V.m(v,-1/L);P=V.a(P,V.m(d,22));bl(s,[P,V.a(P,V.m(d,L*.5)),V.a(P,V.a(V.m(d,L),[0,L*.06]))],w,{id,dry:1.3,i:.02,o:.6})}
// буква кистью: мазки слева направо внутри контура
function inkLetter(s,G,p,id,rt){const c=s.c,all=[].concat(...G),xs=all.map(q=>q[0]),ys=all.map(q=>q[1]),x0=Math.min(...xs)-6,x1=Math.max(...xs)+6,y0=Math.min(...ys)-6,y1=Math.max(...ys)+6;c.save();c.beginPath();G.forEach((g,j)=>{rough(g,id+j,.9).forEach((q,i)=>c[i?'lineTo':'moveTo'](q[0],q[1]));c.closePath()});c.clip('evenodd');
  const n=MAN=='S'?4:9,h=(y1-y0)/n;for(let i=0;i<n;i++){const u=cl(p*1.9-i/n*.9);if(u<=0)continue;const y=y0+h*(i+.5),r=rt?!(i%2):i%2,A=r?x1:x0,B=lerp(A,r?x0:x1,eo(u));if(Math.abs(B-A)<8)continue;bl(s,[[A,y+4],[(A+B)/2,y-3],[B,y+2]],h*1.55,{id:id+i,dry:MAN=='S'?.8*(1-ss(u,.55,1)):u<1?1:.35*(1-ss(p,.9,1)),i:.01,o:u<1?.3:.02,m:.9})}
  if(p>=1){c.fillStyle=INK;c.fillRect(x0,y0,x1-x0,y1-y0);if(MAN!='S')for(let i=0;i<2;i++)bl(s,[[lerp(x0,x1,.3+.4*hash(id+i)),lerp(y0,y1,.2+.6*hash(id*2+i))],[x1,lerp(y0,y1,.16+.6*hash(id*2+i))]],5,{id:id+30+i,c:PAPER,dry:1.25,i:.4,o:.3})}c.restore()}

const _form=form;form=function(s,o){if(!MAN)return _form(s,o);const c=s.c;c.save();c.globalCompositeOperation='multiply';_form(s,o);c.restore()};
