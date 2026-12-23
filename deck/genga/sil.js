// ——— Фильм силуэтом: чёрное, белое и жёлтая точка. Загружается последним.
C.w=[254,254,253];const YEL='#ffce2b',SIL=()=>MAN=='S';
const _pl=Pen.prototype.ln,_ph=Pen.prototype.hatch,_pt=Pen.prototype.tint;
Pen.prototype.hatch=function(...a){if(!SIL())return _ph.apply(this,a)};
Pen.prototype.tint=function(P,k,a){if(SIL()&&k=='c')return;_pt.call(this,P,k,a)};
// любая линия становится мазком: синих нет, красные чёрные, 'w' процарапана белым, 'y' жёлтая
Pen.prototype.ln=function(P,o={}){if(!SIL()||this.plain)return _pl.call(this,P,o);const{k='k',w=1.8,i=.12,o:e=.2,raw=0,close=0,id=1,part,dk=1}=o;if(k=='b'||P.length<2)return;
  let Q=raw?P.slice():crv(P,close);if(close)Q.push(Q[0]);Q=resamp(Q);if(part!=null){if(part<=.01)return;Q=Q.slice(0,Math.max(3,Math.ceil(Q.length*part)))}
  rib(this,Q,Math.max(2.3,w*this.lw*1.6*lerp(.6,1,dk)),{raw:1,i,o:e,id,m:.2,c:k=='w'?PAPER:k=='y'?YEL:INK})};
const _fm=form,_kn=keyNo;form=function(s,o){s.plain=1;_fm(s,o);s.plain=0};keyNo=function(...a){a[0].plain=1;_kn(...a);a[0].plain=0};
const blk=(s,P,id,h=5)=>{if(h)halo(s,P,h);fillInk(s,P,id)},wl=(s,P,w,id,o={})=>rib(s,P,w,{id,c:PAPER,i:.15,o:.45,m:.1,...o});
// мебель
const _bm=beam;beam=function(s,P,id,o={}){if(!SIL())return _bm(s,P,id,o);blk(s,resamp([...P,P[0]],6),id,4)};
// лист: лицо белое, оборот чёрный — при повороте мигает
sheetSil=function(s,g,E,poly,back,o){const{lw=1.6,id=900,txt=3,tile}=o;if(tile){blk(s,poly,id,5);return}
  if(back&&o.dk){blk(s,poly,id,2+lw*1.6);return}halo(s,poly,2+lw*2.4);s.wipe(poly);const w=1.2+lw*1.25;E.forEach((e,i)=>rib(s,e,w,{raw:1,id:id+i,i:.03,o:.03,m:.7}));
  if(back)return;if(txt===4)rib(s,[g(.2,.48),g(.36,.76),g(.58,.44),g(.84,.16)],w*1.9,{raw:1,id:id+5,i:.1,o:.3,m:.3});else if(txt===5){rib(s,[g(.2,.2),g(.2,.8),g(.84,.8)],w*.8,{raw:1,id:id+5});rib(s,[g(.24,.7),g(.42,.52),g(.56,.62),g(.8,.24)],w*1.1,{raw:1,id:id+6})}
  else if(txt)for(let i=0;i<txt;i++){const v=.24+i*.52/Math.max(1,txt-1),q=[];for(let j=0;j<=6;j++)q.push(g(lerp(.16,i==txt-1?.55:.84-.1*hash(id+i),j/6),v));rib(s,q,w*.95,{raw:1,id:id+5+i,i:.05,o:.15,m:.5})}};
// пачка в стопке: белая с жирной кромкой, изредка чёрная папка
const stackSil=(s,x,y,w,h,id,dark)=>{const P=[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];if(dark){fillInk(s,resamp([...P,P[0]],6),id);return}s.wipe(P);rib(s,[[x-1,y+1.2],[x+w*.5,y+.4],[x+w+1,y+1.2]],2.9,{id,i:.02,o:.02,m:.8});rib(s,[[x+1,y],[x+1,y+h]],2.4,{raw:1,id:id+.3,i:.02,o:.02,m:.8});rib(s,[[x+w-1,y],[x+w-1,y+h]],2.4,{raw:1,id:id+.6,i:.02,o:.02,m:.8})};
// та же пачка в воздухе: повёрнута на r вокруг середины
const chunk=(s,x,y,w,h,r,id,dark)=>{s.c.save();s.c.translate(x,y);s.c.rotate(r);halo(s,[[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]],7);stackSil(s,-w/2,-h/2,w,h,id,dark);if(!dark)rib(s,[[-w/2-1,h/2-1],[0,h/2-.4],[w/2+1,h/2-1]],2.9,{id:id+.8,i:.02,o:.02,m:.8});s.c.restore()};
// точка: жёлтый хвост без обводки, у самого конца распадается на волоски
const _dt=dot;dot=function(s,p,r,q=1,a=0,tail){if(!SIL())return _dt(s,p,r,q,a,tail);const c=Math.cos(a),n=Math.sin(a),P=[];for(let i=0;i<26;i++){const t=i/26*6.2832,x=Math.cos(t)*r*q,y=Math.sin(t)*r/Math.sqrt(q);P.push([p[0]+x*c-y*n,p[1]+x*n+y*c])}
  if(tail&&tail.length>2){const Q=resamp(crv(tail,0,6),4),N=Q.length;if(N>4){const A=[],B=[];for(let i=0;i<N;i++){const u=i/(N-1),d=V.r(V.n(V.s(Q[Math.min(N-1,i+1)],Q[Math.max(0,i-1)]))),w=r*.86*Math.pow(u,1.15);A.push(V.a(Q[i],V.m(d,w)));B.push(V.a(Q[i],V.m(d,-w)))}s.path(A.concat(B.reverse()));s.c.fillStyle=YEL;s.c.fill()}}
  halo(s,P,4);s.path(P);s.c.fillStyle=YEL;s.c.fill();rib(s,[...P,P[0],P[1]],2.2+r*.07,{raw:1,id:882,i:.01,o:.01,m:.9})};
// пыль: короткие сухие мазки от подошв и пара брызг, гаснут за треть секунды
const _pf=puff;puff=function(s,x,y,r,k,id){if(!SIL())return _pf(s,x,y,r,k,id);const u=(1-k)/.42;if(u<=0||u>=1)return;const h=n=>hash(id*1.7+n),d=h(1)>.5?1:-1,L=(34+r*2.2)*(1-u*.45),Y=y+6-14*u*h(2);
  if(h(9)>.4)bl(s,[[x-d*L*.5,Y+3],[x,Y-L*.05],[x+d*L*.5,Y-L*.16]],Math.max(2.2,(3+r*.24)*(1-u)),{id,i:.12,o:.75,dry:1});else for(let i=0;i<2;i++){const q=(2.2+3.4*h(i+3))*(1-u);if(q<1)continue;const D=[],X=x+(h(i+5)-.5)*60,Z=Y-30*h(i+7)*(1+u);for(let j=0;j<9;j++){const t=j/8*6.283;D.push([X+Math.cos(t)*q*1.3,Z+Math.sin(t)*q])}fillInk(s,D,id+i)}};
// ——— большая нога
const _so=sock;sock=function(s,q3,pr,id,far){if(!SIL())return _so(s,q3,pr,id,far);const d=V3.n(V3.s(q3.a,q3.k)),e=V3.n(V3.x(d,[0,0,1])),R=(o,r)=>{const P=[];for(let i=0;i<14;i++){const t=i/14*6.2832;P.push(pr(V3.a(V3.a(q3.a,V3.m(d,o)),V3.a(V3.m([0,0,1],r*Math.cos(t)),V3.m(e,r*Math.sin(t))))))}return P};
  const h=resamp((h=>[...h,h[0]])(hull([...R(-14,17),...R(20,16)])),5),z=pr(q3.a)[2];s.wipe(h);rib(s,h,2.6*Math.sqrt(z)+.6,{raw:1,id,i:.01,o:.01,m:.9});for(const o of[2,8,14])rib(s,R(o,16.5).slice(0,8),1.7*Math.sqrt(z),{id:id+o,i:.1,o:.1,m:.4})};
const _lt=legTube;legTube=function(s,L,S,id,far,r,q3,pr){if(!SIL())return _lt(s,L,S,id,far,r,q3,pr);const q=limb(L.h,L.k,L.a,r,.08),{N1,N2,bend}=q,W=2.6*Math.sqrt(S)+.6;
  const ax=V3.n(V3.s(q3.a,q3.k)),z=[0,0,1],e=V3.n(V3.x(ax,z)),el=[];for(let i=0;i<24;i++){const t=i/24*6.2832;el.push(pr(V3.a(q3.a,V3.a(V3.m(z,33*Math.cos(t)),V3.m(e,33*Math.sin(t))))))}
  const open=V3.d(V3.s(pr.pos,q3.a),ax)>0,all=outline([q.poly,hull(el)]);halo(s,hull(el),W*2.4);gapLine(s,q,W*2.6,id,.17,.2);fillInk(s,all,id);fillInk(s,disc(L.h,r[0]*.97),id+.5);
  const c=(u,v)=>V.a(V.mix(L.k,L.a,u),V.m(N2,lerp(r[1],r[2],u)*v)),t=(u,v)=>V.a(V.mix(L.h,L.k,u),V.m(N1,lerp(r[0],r[1],u)*v));
  if(open)rib(s,[...el,el[0],el[1]],W*1.15,{raw:1,c:PAPER,id:id+9,i:.01,o:.01,m:.8});
  wl(s,[c(.7,.9),c(.79,.35),c(.88,-.2)],W*1.7,id+11,{i:.03,o:.85});wl(s,[c(.84,-.9),c(.78,-.45),c(.83,.1)],W*1.3,id+12,{i:.03,o:.85});
  const kd=ss(bend,.12,.3),ku=.05+(.17+.1*bend)*kd;wl(s,[c(ku,.9),c(ku+.06,.3),c(ku+.03,-.25)],W*1.7,id+6,{i:.03,o:.85});if(bend>.2)wl(s,[t(.6,.92),t(.54,.35),t(.58,-.1)],W*1.4,id+7,{i:.03,o:.85});
  if(!far)wl(s,[t(.2,-.6),t(.55,-.66),t(.92,-.6)],W*1.5,id+8,{i:.3,o:.6})};
// подол поверх бедра, пока нога не поднята к груди
hemOver=(s,J,S,id,ang)=>{const k=1-ss(ang,26,56);if(k<=0)return;const{hip,up,fw}=J,q=(x,y)=>V.a(hip,V.a(V.m(fw,x*S),V.m(up,y*S)));rib(s,[q(-50,-19),q(-26,-27),q(6,-29),q(36,-23)],5.5*S*k,{id:id+1,c:PAPER,i:.1,o:.1});
  fillInk(s,[...crv([q(-41,24),q(-46,8),q(-51,-16)]),...crv([q(-51,-16),q(-26,-24),q(6,-26),q(37,-20)]),q(37,0),q(33,24)],id);bl(s,[q(-47,-4),q(-10,-12),q(36,-6)],2.6*S*k,{id:id+5,c:PAPER,dry:.4,o:.3})};
shoeSil=function(s,{g,up,sole,bot,under,RG,fc,w3,Z,F,U,z,id}){const W=2.6*Math.sqrt(z)+.6,L=(P,w,n,o)=>wl(s,P,w,id+n,{i:.06,o:.12,m:.4,...o});
  const upper=()=>{blk(s,up,id,W*2.2);const vis=(q)=>{const P=[];for(let i=0;i<=12;i++){const t=i/12*Math.PI,y=Math.pow(Math.sin(t),.75),n=V3.a(V3.m(Z,Math.cos(t)),V3.a(V3.m(U,Math.sin(t)),V3.m(F,.35))),p=[q[0],10+(q[2]-10)*y,q[3]*Math.cos(t)];if(fc(w3(...p),n))P.push(g(...p))}return P};
      const c1=vis([48,26,19.5,22.5]);if(c1.length>3)L(c1,W*1.05,14);for(let i=0;i<4;i++){const x=9+i*8.5,h=44-i*4.6;L([g(x,h-3,10-i*.6),g(x+1.5,h+2.5,0),g(x,h-3,-10+i*.6)],W*1.25,17+i)}
      L([g(6,47,0),g(12,54,12),g(20,45,15),g(9,46,2)],W,24);L([g(6,47,0),g(12,55,-11),g(21,46,-14),g(9,46,-2)],W,25)};
  const under_=()=>{blk(s,sole,id+2,W*2.2);if(under){L([...bot,bot[0]].map(p=>V.mix(p,V.m(bot.reduce((a,b)=>V.a(a,b),[0,0]),1/bot.length),.12)),W,30,{i:.02,o:.02});for(let i=0;i<6;i++){const x=lerp(-20,56,i/5),w=lerp(9,14,Math.sin(i/5*3.1));L([g(x,0,w),g(x+4,0,0),g(x,0,-w)],W*1.3,31+i)}}};
  if(under){upper();under_()}else{under_();upper()}
  for(const k of[1,-1])if(fc(w3(10,6,k*24),V3.m(Z,k)))L(SECS.map(q=>g(q[0],10.2,q[1]*1.02*k)),W*1.25,38,{i:.05,o:.05})};
// ——— крупный план
function bigHead(s,c0,K,ang,o){const a=ang*D2,c=Math.cos(a),n=Math.sin(a),q=(x,y)=>[c0[0]+K*(x*c-y*n),c0[1]+K*(x*n+y*c)],m=P=>P.map(p=>q(p[0],p[1])),mo=o.mo||0,e=o.e,op=mo*3.4;
  const T=(x,y,k,i)=>{const p=q(x,y),h=o.hair(i,k);return[p[0]+h[0],p[1]+h[1]]};
  const F=[[30,-42],[33.6,-30],...FP.nose,...FP.nu.slice(1),...FP.lip.slice(1)],ch=FP.chin.map(([x,y],i)=>[x-op*.2,y+op*(i<4?1:.8)]),jw=FP.jaw.map(([x,y],i)=>[x,y+op*[.8,.5,.2,0][i]]);
  const face=crv(m(F)).concat(mo>.2?[q(27,18)]:[],crv(m(ch)),crv(m(jw)),[q(-14,-6),q(-12,-44)]);
  blk(s,crv([q(17,28),q(10,46),q(12,70),q(6,100)]).concat([q(-64,100),q(-34,44),q(-22,8)]),8001,9);fillInk(s,[q(-10,-20),q(2,8),q(4,40),q(-34,52),q(-44,8),q(-40,-24)],8001.5);blk(s,face,8002,9);
  // глаз
  if(e<.15){wl(s,m([[32,1.2],[28.4,3.4],[23.4,3.2],[18.4,-.6]]),11,8011,{i:.12,o:.35,m:.25});for(const[x,y,u,v]of[[20.4,1.4,17.6,4.6],[23.6,3.2,21.8,7],[27.4,3.4,27,7.2]])wl(s,m([[x,y],[(x+u)/2+.3,(y+v)/2],[u,v]]),5.4,8012+x,{i:.02,o:.8})}
  else{const L=(y,z)=>lerp(z,y,e),pu=o.pu;wl(s,m([[32,L(-3.4,1.2)],[29,L(-7.4,3.2)],[24,L(-6.8,3)],[17.6,L(-1.2,-.6)]]),12,8011,{i:.12,o:.4,m:.25});
    if(e>.35){const x=27+pu[0],y=-2.8+pu[1]*.5;rib(s,m([[x+.2,L(y-3,2)],[x+.6,L(y,2.4)],[x+.1,L(y+3.6,3)]]),12*e,{id:8013,c:PAPER,i:.05,o:.3,m:.75})}}
  const bu=o.br||0;wl(s,m([[34.4,-14.6-bu],[28.4,-18.4-bu*1.3],[18.4,-14.4-bu*.6]]),10.5,8026,{i:.2,o:.75});
  // рот и ноздря
  if(mo>.12){const M=[[34.8,18],[30,18.8],[24.4,15.4]],N=[[24.4,15.4],[27,20.2+op*.8],[33.8,19.6+op]];s.path(crv(m(M)).concat(crv(m(N))));s.c.fillStyle=PAPER;s.c.fill()}else{const sl=o.sl||0;wl(s,m([[34,17.2],[30,18-sl*.2],[26.4,16.6-sl*1.1]]),6,8009,{o:.6,i:.1})}
  // волосы: белый зазор по внешнему краю, внутри белые просветы
  const cap=crv([[30,-36],[27,-51],[10,-62],[-12,-64],[-32,-55],[-43,-37],[-43,-17],[-35,-1],[-24,5],[-17,-3],[-14,-12],[-5,-13],[0,-6],[6,-17],[17,-21],[30,-24]].map((p,i)=>T(p[0],p[1],.04,i)),1);
  const St=[[[10,-48],[36,-48],[39,-24],17,.5],[[12,-44],[31,-38],[31,-15],14,.4],[[6,-46],[24,-36],[21,-11],15,.4],[[0,-44],[14,-32],[9,-4],15,.35],[[-4,-42],[6,-26],[1,11],11,.35],[[-18,-34],[-23,-8],[-20,17],17,.35],[[-26,-34],[-36,-8],[-33,15],18,.45],[[-28,-40],[-47,-20],[-49,0],18,.6],[[-24,-48],[-50,-42],[-57,-22],18,.75],[[-16,-52],[-40,-61],[-54,-47],17,.75],[[-2,-52],[-22,-70],[-42,-65],17,.7],[[12,-50],[6,-71],[-15,-74],17,.5],[[18,-48],[27,-65],[12,-73],15,.5]];
  const tp=St.map(([A,B,D,W,k],i)=>[[T(...A,0,i),T(...B,k*.5,i),T(...D,k,i)],W*K]);
  halo(s,cap,12);tp.forEach(([p,W],i)=>rib(s,p,W+13,{id:8030+i,tip:1,c:PAPER}));fillInk(s,cap,8020);tp.forEach(([p,W],i)=>rib(s,p,W,{id:8030+i,tip:1}));
  [[[8,-54],[21,-44],[25,-25],2.2,0],[[-2,-54],[9,-42],[12,-23],1.5,1],[[-9,-52],[-2,-38],[-1,-18],1.1,2],[[-17,-52],[-29,-36],[-31,-10],2.4,3],[[-25,-50],[-39,-34],[-42,-12],1.6,4]].forEach(([A,B,D,W,i])=>rib(s,[T(...A,0,i),T(...B,.12,i),T(...D,.3,i)],W*K,{id:8050+i,c:PAPER,i:.5,o:.5,m:0}));
  // ухо
  const E=m([[-3,-7],[-8,-11],[-13.4,-8],[-13,0],[-8,8],[-4.6,5],[-3.4,-1]]);{const e=crv(E,1),o=e.reduce((a,p)=>V.a(a,p),[0,0]).map(v=>v/e.length);fillInk(s,e.map(p=>V.mix(o,p,1.55)),8059)}blk(s,crv(E,1),8060,14);wl(s,m([[-5.4,-5],[-9.8,-5.4],[-9.6,1],[-6.8,3.4]]),6,8061,{i:.1,o:.5});return q}
function cutHS(s,t){const K=5.05,hit=.34,u=t-hit;const wake=ss(t,.62,.80),look=ss(t,.86,1.12),lift=ss(t,.80,1.16),br=Math.sin(t*3.2)*4*(1-wake);
  const kick=u>0?Math.exp(-u*9)*Math.sin(Math.min(u,.6)*24)*14:0,ang=lerp(30,-8,lift)+kick*.18-(lift>.98?Math.sin((t-1.16)*9)*.6*Math.exp(-(t-1.16)*4):0),c0=[lerp(880,846,lift),lerp(652,590,lift)+br+kick*.9];
  const hv=(i,k)=>{const p=i*.9,a=u>0?Math.exp(-u*5.2)*Math.sin(u*26-p*.35)*k:0,g=Math.sin(t*2.4+p)*2*k,lf=k*(ss(t,.80,1.0)-ss(t,1.0,1.3));return[a*22+g-lf*20,-Math.abs(a)*18+lf*34+(u>0&&u<.12?-k*18*Math.sin(u/.12*3.14):0)]};
  const by=br*.6,sq=lift*10;
  blk(s,crv([[-80,700],[120,600],[330,566+by],[470,590+by],[600,690+by]]).concat([[620,1100],[-80,1100]]),8201,0);
  const hd=[[180,660],[300,566],[470,536+by],[610,600+by],[700,730],[660,860],[420,900],[200,820]];blk(s,crv(hd,1),8204,10);wl(s,[[332,640],[470,628+by],[566,712]],12,8205,{i:.3,o:.7});
  bigHead(s,c0,K,ang,{e:t<.62?0:wake*(1-.96*Math.exp(-Math.pow((t-1.4)/.06,2))),mo:0,sl:ss(t,1.0,1.24),br:ss(t,.52,.8)*2.6,pu:[lerp(-.8,.7,look),lerp(1,-1.8,look)],hair:hv});
  const TY=1018,sk=(y,h,x,id,dk)=>{const P=[[x,y],[2100,y],[2100,y+h],[x,y+h]];if(dk)return blk(s,resamp([...P,P[0]],8),id,8);s.wipe(P);rib(s,[[x-3,y+3],[2100,y+3]],11,{id,i:.01,o:.01,m:.9});rib(s,[[x+3,y],[x+3,y+h]],10,{raw:1,id:id+.3,i:.01,o:.01,m:.9})};
  still(s,()=>{for(let i=0;i<17;i++)sk(TY-64*(i+1),64,1716+(hash(i*3.1)-.5)*96,8400+i,i%5==2||i%7==3);blk(s,[[1180,TY],[2000,TY-2],[2000,TY+62],[1180,TY+62]],8420,0)});
  {const a=(3-lift*2)*D2,d=[Math.cos(a),Math.sin(a)],N=V.r(d),h=(x,y)=>[1446+(d[0]*x+N[0]*y)*4.7,926+(d[1]*x+N[1]*y)*4.7],H=P=>P.map(p=>h(...p));
    blk(s,crv(H([[-14,-11],[2,-12],[16,-15],[29,-14],[39,-9.4],[48,-3],[56,5],[61,12.6],[60.4,17.4],[55.6,18.6],[47,16.4],[36,15],[22,16.6],[6,14],[-14,13]]),1),8230,9);
    wl(s,H([[57.6,16.4],[50,9.6],[42.6,3.6],[37,.4]]),7,8241,{i:.03,o:.7});wl(s,H([[49,16.4],[42,11.4],[35.6,8]]),5.5,8242,{i:.03,o:.75});
    blk(s,crv(H([[4,3],[16,6],[27,10.4],[36.4,15],[39,18.4],[35.6,20],[26,18.8],[12,16.6],[2,14]]),1),8232,8)}
  const T=[[-60,905],[180,812],[430,770+sq],[700,792+sq],[980,824+sq],[1240,842],[1450,850]],sl=crv(T).concat([[1462,1010],[1300,1092],[1240,1110],[-60,1110]]);blk(s,sl,8210,11);
  [[[596,790],[566,850],[590,960]],[[664,798],[640,842],[668,884]],[[742,806],[700,880],[708,1000]],[[1196,848],[1150,900],[1160,972]],[[236,808],[300,868],[286,1010]],[[120,850],[158,884],[164,930]]].forEach((p,i)=>wl(s,p.map(a=>[a[0],a[1]+sq*.5]),[14,8,11,12,15,7][i],8213+i,{i:.03,o:.92}));
  wl(s,[[1404,850],[1422,924],[1410,1036]],8,8221,{i:.05,o:.05,m:.6});for(let i=1;i<7;i++)wl(s,[[lerp(1418,1418,i/7),lerp(856,1024,i/7)],[lerp(1452,1458,i/7),lerp(854,1012,i/7)]],4.5,8222+i,{i:.1,o:.2,m:.5});
  const hitP=(()=>{const a=30*D2,y=-80;return[880-K*y*Math.sin(a)-70,652+K*y*Math.cos(a)-22]})(),dp=T=>T<hit?[hitP[0]-110*(1-T/hit),lerp(-260,hitP[1],Math.pow(cl(T/hit),1.5))]:[hitP[0]+(T-hit)*640,hitP[1]-1500*(T-hit)+1100*(T-hit)*(T-hit)];
  const p=dp(t),v=V.s(dp(t+.02),dp(t-.02)),near=Math.abs(t-hit)<.032,tl=[];if(t<hit||u>.05)for(let i=8;i>=0;i--){const z=t-i*.014;if(t<hit||z>hit)tl.push(dp(z))}
  if(u>0&&u<.26){const w=u/.26;for(let i=0;i<9;i++){const g=Math.PI*(1.02+i/8*.98)+.45,r0=58+70*eo(w),r1=r0+62*(1-w);rib(s,[[hitP[0]+Math.cos(g)*r0,hitP[1]+30+Math.sin(g)*r0],[hitP[0]+Math.cos(g)*r1,hitP[1]+30+Math.sin(g)*r1]],9*(1-.6*w),{id:8300+i,tip:1})}}
  if(p[1]>-300&&u<.6)dot(s,p,33,near?1.5:1+Math.min(.35,V.l(v)/300),near?.35:Math.atan2(v[1],v[0]),tl.length>3?tl:null);
  form(s,{});keyNo(s,[0,.2,.34,.42,.62,.72,.8,.96,1.12].filter(k=>t>=k).length)}
CUTS[1]=[(s,t)=>SIL()?cutHS(s,t):cutH(s,t),1.75];
