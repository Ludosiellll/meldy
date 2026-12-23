const FPS=24;
function kf(t,K){if(t<=K[0][0])return{...K[0][1]};let o={...K[0][1]};for(let i=1;i<K.length;i++){const a={...o},b={...o,...K[i][1]};if(t<K[i][0]){const u=(K[i][2]||sm)((t-K[i-1][0])/(K[i][0]-K[i-1][0]));for(const k in b)o[k]=lerp(a[k],b[k],u);return o}o=b}return o}
function ik(a,t,l1,l2,sg){let d=V.s(t,a),L=Math.min(l1+l2-.5,Math.max(12,V.l(d)));const n=V.n(d),x=(l1*l1-l2*l2+L*L)/(2*L),h=Math.sqrt(Math.max(0,l1*l1-x*x));return{e:V.a(a,V.a(V.m(n,x),V.m(V.r(n),h*sg))),w:V.a(a,V.m(n,L))}}
const pose=q=>({by:0,lean:q.lean,head:q.head,R:{t:q.Rt,k:q.Rk,f:q.Rf},L:{t:q.Lt,k:q.Lk,f:q.Lf},aR:{u:q.Ru,e:q.Re,us:q.us,fs:q.fs},aL:{u:q.Lu,e:q.Le}});
function man(s,o,S,q,x={}){const J=joints(pose(q),o,S);J.ha=q.head;J.bow=q.bow||0;
  for(const[a,h]of[['aR','hR'],['aL','hL']])if(x[h]&&x[h][2]>0){const r=ik(J[a].s,x[h],SZ.ua*S,SZ.fa*S,x.es||1),w=x[h][2];J[a].e=V.mix(J[a].e,r.e,w);J[a].w=V.mix(J[a].w,r.w,w)}
  for(const[a,h]of[['R','fR'],['L','fL']])if(x[h]&&x[h][3]>0){const g=x[h],r=ik(J[a].h,g,SZ.th*S,SZ.sh*S,-1),w=g[3];J[a].k=V.mix(J[a].k,r.e,w);J[a].a=V.mix(J[a].a,r.w,w);J[a].f=lerp(J[a].f,g[2],w)}
  if(x.hdL)J.aL.hd=x.hdL;if(x.hdR)J.aR.hd=x.hdR;J.aR.seam=x.seam||0;
  const fl=x.fl||0;drawArm(s,J.aL,S,500,1);drawLeg(s,J.L,S,100,1);if(x.mid)x.mid(J);drawLeg(s,J.R,S,200,0);drawTorso(s,J,S,300,fl);drawHood(s,J,S,340,fl);drawHead2(s,J,S,360,{w:x.w||[0,0],h:x.h||0,fl:x.hf==null?.15:x.hf,...x.face});if(x.pre)x.pre(J);drawArm(s,J.aR,S,560,0);return J}
const beam=(s,P,id,o={})=>{s.wipe(P);if(o.sh)s.hatch(P,'c',{gap:9,w:6,a:.5,id});for(let i=0;i<P.length;i++)s.ln([P[i],P[(i+1)%P.length]],{w:1.9,ov:3,i:.04,o:.05,id:id+i,...o})};
const box=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
// ——— 1. Парта
const A_={G:930,HX:640,S:1.12};
const DROP=[.35,.8,1.2,1.5,1.75,1.95,2.12,2.27,2.4,2.52,2.63,2.73,2.82,2.9,2.98];
function cutA(s,t){const{G,HX,S}=A_,hy=G-194*S,top=hy-112*S,dx=HX+92*S,sx=dx+215,D=x=>x;
  const jolt=DROP.concat([3.3]).reduce((a,d)=>{const u=t-d-.26;return u>0&&u<.3?a+Math.exp(-u*16)*Math.sin(u*60)*(d==3.3?9:2.2):a},0);
  const head0=[HX+178*S,top-40*S];
  // ключевые позы
  const P0={hx:HX,hy,lean:14,head:24,Rt:84,Rk:84,Rf:0,Lt:78,Lk:62,Lf:0,Ru:20,Re:60,Lu:30,Le:50,ar:1,al:1,rx:HX+190*S,ry:top-16*S,lx:HX+232*S,ly:top-14*S};
  const K=[[0,P0],[1.1,{lean:17,head:27}],[2.1,{lean:24,head:36}],[3.1,{lean:31,head:42}],[3.42,{lean:27,head:20}],[3.72,{lean:52,head:50,rx:HX+290*S,ry:top-15*S,lx:HX+326*S,ly:top-14*S},ei],[3.82,{lean:50,head:46}],[3.95,{lean:52,head:50}],[4.74,{lean:52,head:50}],[4.82,{lean:54,head:54}],[5.02,{lean:44,head:30}],[5.34,{lean:16,head:-12,rx:HX+178*S,lx:HX+222*S}],[5.72,{lean:14,head:-16}],[5.92,{lean:34,head:-6,hx:HX-16,hy:hy+4,ar:1}],
    [6.12,{lean:30,head:-14,hx:HX+70*S,hy:hy-92*S,Rt:78,Rk:112,Rf:4,Lt:-12,Lk:20,Lf:40,Ru:-30,Re:70,Lu:40,Le:80}],[6.3,{lean:22,head:-12,hx:HX+190*S,hy:top-190*S,Rt:52,Rk:74,Rf:0,Lt:-30,Lk:66,Lf:80,ar:0,al:0,Ru:-60,Re:80,Lu:62,Le:80}],[6.5,{lean:18,head:-12,hx:HX+345*S,hy:top-262*S,Rt:-18,Rk:14,Rf:46,Lt:66,Lk:70,Lf:12,Ru:52,Re:90,Lu:-58,Le:80},x=>x],[6.86,{lean:12,head:-14,hx:HX+720*S,hy:top-330*S,Rt:-38,Rk:48,Rf:70,Lt:76,Lk:36,Lf:-14,Ru:76,Re:50,Lu:-70,Le:60},x=>x],[7.2,{lean:14,hx:HX+1090*S,hy:top-280*S},x=>x]];
  const q=kf(t,K),br=Math.sin(t*2.6)*(t<5.6?1:0);q.lean+=br*.7;const J0=[q.hx,q.hy+Math.abs(jolt)*.4];
  const wr=t<3.3?[Math.sin(t*19)*5+((t*34)%46),Math.sin(t*27)*2]:[0,0];
  // стул
  const fall=eo(seg(t,6.0,6.5))*-74+(t>6.5?Math.sin((t-6.5)*26)*3*Math.exp(-(t-6.5)*8):0),cr=[HX-66*S,G],rot=p=>{const a=fall*D2,x=p[0]-cr[0],y=p[1]-cr[1];return[cr[0]+x*Math.cos(a)-y*Math.sin(a)-seg(t,5.95,6.3)*40,cr[1]+x*Math.sin(a)+y*Math.cos(a)]},ch=(x,y,w,h,id,o)=>beam(s,box(HX+x*S,G-y*S,w*S,h*S).map(rot),id,o);
  const cd=s.d;if(t<5.9||t>6.6)s.d=0;ch(48,152,11,152,1000,{sh:1});ch(-52,152,11,152,1010,{sh:1});s.d=cd;
  // пол
  const D0=s.d;s.d=0;s.ln([[150,G+2],[700,G],[1300,G+1],[1770,G+3]],{w:1.6,id:990});
  // дальние ножки парты
  const dw=380,j=jolt;beam(s,box(dx+26,top+18,13,G-top-18),1020,{sh:1});beam(s,box(dx+dw-54,top+18,13,G-top-18),1025,{sh:1});s.d=t<3.3?D0:t<4.7?1000+Math.floor(D0/6):t>5.36&&t<5.85?2000+Math.floor(D0/4):D0;
  // стопка
  const n=6+DROP.filter(d=>t>d+.26).length*2,big=t>3.56,layers=Math.min(46,n+(big?22:0)),th=6.2,fly=t>6.22;const base=top-2+j*.5;
  const blow=i=>{const u=t-6.22-(layers-i)*.004;return Math.max(0,u)};
  const drawStack=()=>still(s,()=>{for(let i=0;i<layers;i++){const o=(hash(i*3.1)-.5)*22+(i>26?(i-26)*.9*Math.sin(t*3+.4*i)*.35:0)+(big?Math.sin((t-3.56)*22)*Math.exp(-(t-3.56)*5)*(i/layers)*12:0),y=base-i*th;if(fly&&i>3)continue;const x=sx+o,w=128;s.wipe([[x,y-th],[x+w,y-th],[x+w,y],[x,y]]);if(i%3==1)s.tint([[x,y-th],[x+w*.35,y-th],[x+w*.35,y],[x,y]],'c',.22);s.ln([[x-1,y-th],[x+w*.5,y-th-.8],[x+w+1,y-th]],{w:i==layers-1?2:1.35,dk:i==layers-1?1:.8,ov:1,brk:0,id:1100+i});s.ln([[x,y-th],[x,y]],{w:1.3,brk:0,id:1160+i});s.ln([[x+w,y-th],[x+w,y]],{w:1.3,brk:0,id:1220+i})}});
  const desk=()=>{drawStack();const dd=s.d;s.d=0;const ty=top+j;beam(s,box(dx-12,ty,dw+24,16),1030);s.ln([[dx+4,ty+30],[dx+dw-10,ty+30]],{w:1.4,id:1036});beam(s,box(dx+4,ty+16,14,G-ty-16),1040);beam(s,box(dx+dw-22,ty+16,14,G-ty-16),1045);
    // тетрадь
    if(t<6.1){const nx=dx+42;s.wipe([[nx,ty-6],[nx+112,ty-7],[nx+116,ty],[nx-2,ty]]);s.ln([[nx,ty-6],[nx+56,ty-9],[nx+112,ty-6]],{w:1.6,id:1050});s.ln([[nx-2,ty-1],[nx,ty-6]],{w:1.4,id:1051});s.ln([[nx+112,ty-6],[nx+116,ty-1]],{w:1.4,id:1052})}s.d=dd};
  const burst=F=>{{for(let i=0;i<26;i++){const u=blow(i*1.6),a=-1.9+hash(i*2.7)*2.3,v=560+620*hash(i*4.1),x=sx+64+Math.cos(a)*v*u+u*380,y=base-i*9+Math.sin(a)*v*u*.8+240*u*u;if(u>0&&(i%3==0)==!!F)sheet(s,x,y,122,158,{rx:u*(4+5*hash(i))+i,ry:u*(3+4*hash(i+.4))+i*.7,rz:u*(2+3*hash(i+.8)),b:.22,bp:u*7+i,id:1700+i*12,txt:TXT(i)})}}};
  const vault=t>6.0;if(vault)desk();if(fly)burst(0);
  const sit=1-ss(t,5.85,6.05);
  const hv=t>5.9?[-.5,.1]:t>4.95&&t<5.3?[-.35,.3]:t>3.42&&t<3.75?[-.1,-.7]:[0,.12+jolt*.05];
  const sf=1-ss(t,5.9,6.06);const J=man(s,J0,S,q,{fR:t<6.1?[HX+141*S,G-43*S+3,0,sf]:[HX+212*S,top-43*S+2,lerp(0,44,ss(t,6.36,6.56)),ss(t,6.12,6.28)*(1-ss(t,6.52,6.66))],fL:[lerp(HX+176*S,HX-6*S,ss(t,5.68,5.92)),G-43*S-7-20*S*ss(t,5.68,5.92),38*ss(t,5.68,5.92),1-ss(t,6.12,6.24)],hR:[q.rx+wr[0],q.ry+wr[1]+j,q.ar],hL:[q.lx,q.ly+j,q.al],es:1,hdR:t<3.42?{k:'W',dir:[1,.1],dw:.88}:t<6.24?{k:'R',dir:[1,.05],dw:.9*q.ar}:null,hdL:t<6.24?{k:'T',dir:[1,.05],dw:.9*q.al}:null,w:hv,h:t*1.4,hf:t>5.9?1:.12,fl:t>5.9?.8:0,face:{bl:t<3.5?.55:t<4.95?0:1.1,mo:t>5.05?.6:0,br:t>5?3:0},
    mid:()=>{const cd=s.d;if(t<5.9||t>6.6)s.d=0;ch(-56,170,120,15,1060);ch(-60,330,13,330,1070);ch(44,158,12,158,1080);ch(-52,60,102,10,1090);s.d=cd},
    pre:J=>{if(!vault){desk();if(t<3.42){const{d,N}=handOf(J.aR),q=(x,y)=>V.a(J.aR.w,V.a(V.m(d,x*S),V.m(N,y*S))),P=[q(20.6,-27),q(24.6,-29.4),q(49,10.4),q(50.6,15.6),q(45.4,13)];s.wipe(P);s.ln([P[4],P[0],P[1],P[2],P[3],P[4]],{raw:1,w:1.7,i:0,o:0,brk:0,id:1097});s.ln([q(26.6,-17),q(30.4,-19.6)],{w:1.4,id:1098})}}}});
  // падающие листы
  DROP.forEach((d,i)=>{const u=(t-d)/.26;if(u>-1.2&&u<1){const yy=base-(6+i*2)*th,y=lerp(-80,yy-6,cl((u+1.2)/2.2)**1.5);sheet(s,sx+64+(hash(i)-.5)*24+Math.sin(u*5+i)*10*(1-cl(u)),y,130,170,{rx:1.32+.12*Math.sin(u*6+i),rz:.10*Math.sin(u*4+i*2),b:.07,bp:u*3,id:1300+i*12,txt:0})}});
  if(t>3.05&&t<3.56){const u=seg(t,3.05,3.56)**2,y=lerp(-160,base-38*th,u);for(let i=0;i<22;i++){const x=sx+(hash(i*5.3)-.5)*20,yy=y-i*th*1.25+66;s.wipe([[x,yy-th],[x+128,yy-th],[x+128,yy],[x,yy]]);s.ln([[x,yy-th],[x+128,yy-th]],{w:1.4,brk:0,id:1500+i});s.ln([[x,yy-th],[x,yy]],{w:1.2,brk:0,id:1530+i});s.ln([[x+128,yy-th],[x+128,yy]],{w:1.2,brk:0,id:1560+i})}}
  // удар стопки и лба
  for(const[a,x,y,r]of[[3.56,sx+64,base-40*th*.2,70],[3.72,HX+215*S,top-4,34]]){const u=(t-a)/.28;if(u>0&&u<1)for(let i=0;i<8;i++){const g=Math.PI*(1+(i+.5)/8),r0=r*(1+eo(u)*.9),r1=r0+r*.55*(1-u);s.ln([[x+Math.cos(g)*r0,y+Math.sin(g)*r0*.8],[x+Math.cos(g)*r1,y+Math.sin(g)*r1*.8]],{w:2.2*(1-u*.6),id:1600+i})}}
  // точка: падает на затылок, на стопку, пружинит и срывается вправо
  const hd=[HX+168*S,top-86*S],st=[sx+64,base-46*th-13],hop=(a,b,h,u)=>[lerp(a[0],b[0],u),lerp(a[1],b[1],u)-4*h*u*(1-u)];
  const dp=T=>T<4.3?null:T<4.74?[lerp(hd[0]-50,hd[0],seg(T,4.3,4.74)),lerp(-60,hd[1],seg(T,4.3,4.74)**2)]:T<5.24?hop(hd,st,190,seg(T,4.74,5.24)):T<5.56?hop(st,st,60,seg(T,5.24,5.56)):T<5.7?[st[0],st[1]+4]:hop(st,[2050,300],330,seg(T,5.7,6.5));
  if(dp(t)&&t<6.5){const p=dp(t),v=V.s(dp(Math.min(6.49,t+.02)),dp(Math.max(4.3,t-.02))||p),sp=V.l(v),near=[4.74,5.24,5.56,5.63].some(a=>Math.abs(t-a)<.035);const tl=[];for(let i=9;i>=0;i--){const z=dp(t-i*.018);if(z)tl.push(z)}dot(s,p,15,near?1.45:1+Math.min(.5,sp/90),near?0:Math.atan2(v[1],v[0]),t>5.7||t<4.74?tl:null)}
  // листы разлетаются
  if(fly)burst(1);
  form(s,{cut:1,time:'7+4'});const ks=[0,.8,1.6,2.4,3.1,3.42,3.72,4.74,5.02,5.34,5.92,6.12,6.3,6.5,6.86];keyNo(s,ks.filter(k=>t>=k).length)}
// ——— 2. Бег с нижней точки
function cutB(s,t){const cyc=.60,f=t/cyc+.02,u=t/3.8;const C={pos:[lerp(330,235,sm(u)),lerp(26,42,u),lerp(250,150,sm(u))],at:[lerp(10,30,u),lerp(238,232,u),0],f:lerp(560,500,u),cx:lerp(880,820,u),cy:590+5*Math.sin(f*4*Math.PI),roll:lerp(-6,3,sm(u))};const pr=cam(C);pr.pos=C.pos;
  // земля: линии разгона и листы, проносящиеся назад
  const v=760;const G=[];for(let i=0;i<30;i++){const z=-700+hash(i*3.7)*1000,L=1700,x=((hash(i*1.9)*L-v*t)%L+L)%L-1150;if(Math.abs(z)<60)continue;G.push([x,z,i])}
  for(const[x,z,i]of G){const a=pr([x,0,z]),b=pr([x-150,0,z]);if(a[2]<11.9&&V3.d(V3.s([x,0,z],C.pos),V3.n(V3.s(C.at,C.pos)))>40)s.ln([a,b],{w:Math.min(3,1+a[2]*.4),i:.4,o:.5,m0:0,m1:0,dk:.8,id:2000+i})}
  const P=[];for(let i=0;i<30;i++){const z=-420+hash(i*5.1)*560,L=1900,x=((hash(i*2.3)*L-v*t*1.0)%L+L)%L-1300,y=8+Math.pow(hash(i*7.7),2)*420+22*Math.sin(t*7+i);P.push([x,y,z,i])}
  const dirv=V3.n(V3.s(C.at,C.pos)),dep=p=>V3.d(V3.s(p,C.pos),dirv);P.sort((a,b)=>dep(b)-dep(a));const D0=dep([0,250,0]);
  const S=([x,y,z,i])=>{const q=pr([x,y,z]),d=dep([x,y,z]);if(d<75||q[0]<-500||q[0]>2400)return;sheet(s,q[0],q[1],40*q[2],54*q[2],{rx:t*(3+3*hash(i))+i,ry:t*(2.5+3*hash(i+.3))+i*2,rz:t*2*(hash(i+.6)-.5)+i,b:.22,bp:t*8+i,id:2100+i*12,lw:Math.min(3,1.3+q[2]*.16),pz:40*q[2]*7,txt:TXT(i)})};
  P.filter(p=>dep(p)>=D0).forEach(S);
  // точка ведёт за собой
  const dp=T=>{const z=150+30*Math.sin(T*3),x=250+40*Math.sin(T*4),y=350+62*Math.sin(T*8.4);return pr([x,y,-z])},p=dp(t),tl=[];for(let i=12;i>=0;i--){const a=dp(t-i*.03);tl.push([a[0]-i*i*3.2-i*16,a[1]+i*1.5])}dot(s,p,17,1.12,.2,tl);
  s.lw=1.05;const R=low(s,f,C,{mo:.35,br:2});s.lw=1;
  P.filter(p=>dep(p)<D0).forEach(S);
  form(s,{cut:2,time:'3+20'});keyNo(s,1+Math.floor(f*4)%24)}
// ——— 3. По листам‑дням
const DAY=['ПН','ВТ','СР','ЧТ','ПТ','СБ'];
function cutC(s,t){const S=.92,step=.46,gap=430,f0=.0,k=t/step,f=k/2,GY=880,cam0=k*gap-560;const Y=i=>GY-46*Math.sin(i*1.3)-i*22,X=i=>i*gap;const i0=Math.floor(k),u=k-i0;
  const base=lerp(Y(i0),Y(i0+1),sm(u)),lift=4*62*u*(1-u);const P=runPose(f);
  // фон: скорость
  for(let i=0;i<16;i++){const L=2600,x=((hash(i*2.1)*L-cam0*(.5+.5*hash(i)))%L+L)%L-300,y=190+hash(i*6.3)*640;s.ln([[x,y],[x+130+160*hash(i+.5),y-6]],{w:1.4,i:.4,o:.6,m0:0,m1:0,dk:.55,id:2500+i})}
  for(let i=0;i<9;i++){const L=2700,x=((hash(i*8.7)*L-cam0*.62)%L+L)%L-350,y=200+hash(i*3.9)*420;sheet(s,x,y,56,74,{rx:t*2+i,ry:t*1.6+i*2,rz:i,b:.2,bp:t*5+i,id:2530+i*12,lw:1.2,txt:TXT(i+3)})}
  const draw=i=>{const du=k-i,dip=du>0?46*Math.exp(-du*2.6)*Math.sin(Math.min(1,du*3.2)*Math.PI*.9)+du*10:0,wob=du>0?.5*Math.exp(-du*2.2)*Math.sin(du*9):.05*Math.sin(t*3+i),x=X(i)-cam0+18,y=Y(i)+dip+6;if(x<-320||x>2250||i>6)return;const q=sheet(s,x,y,330,250,{rx:1.13+wob*.3,ry:0,rz:-.05+.02*Math.sin(t*2+i)+wob*.05,b:.06+wob*.10,bp:.2,id:2700+i*14,txt:0,lw:2.1,pz:1100});
    const m=(u,v)=>q.g(u,v);if(i<0||i>6){}else if(i<6){hand(s,DAY[i],(a,b)=>m(.08+a*.17,.12+b*.34),1,{id:2800+i*10,w:2.4});for(let j=0;j<3;j++)s.ln([m(.48,.2+j*.15),m(.66,.2+j*.15),m(.86-.1*j,.2+j*.15)],{w:1.4,dk:.6,tr:1.5,id:2870+i*3+j});if(du>.35)s.ln([m(.50,.52),m(.55,.70),m(.61,.92),m(.72,.52),m(.86,.12),m(.99,-.16)],{raw:1,k:'r',w:5,i:.12,o:.25,brk:0,tr:1.6,part:seg(du,.35,.7),id:2890+i})}
    else{hand(s,'ЭКЗАМЕН',(a,b)=>m(.09+a*.118,.3+b*.36),1,{id:2920,w:2.6})}};
  for(let i=-1;i<9;i++)draw(i);
  const hx=k*gap-cam0,hy=base-lift-300*S+58-P.by*S*0;const fl=.5+.5*Math.sin(f*4*Math.PI-1);
  const dp=T=>{const kk=T/step;return[hx+300+40*Math.sin(kk*1.7),base-330-150*Math.abs(Math.sin(kk*Math.PI*.5+.4))]},p=dp(t),tl=[];for(let i=12;i>=0;i--){const a=dp(t-i*.026);tl.push([a[0]-i*21,a[1]+i*2])}dot(s,p,16,1.15,-.1,tl);
  runner(s,[hx,base-lift-286*S],S,f+.02,{mo:.3});
  form(s,{cut:3,time:'2+23'});keyNo(s,1+Math.floor(f*8)%30)}
// ——— 4. Прыжок
function cutD(s,t){const S=1.12,T=2.5,u=t/T;const K=[[0,{hx:520,hy:900,lean:34,head:10,Rt:70,Rk:100,Rf:6,Lt:30,Lk:88,Lf:20,Lu:-70,Le:40,Ru:-60,Re:40}],[.28,{hx:640,hy:760,lean:14,head:-14,Rt:-20,Rk:10,Rf:60,Lt:72,Lk:88,Lf:20,Lu:120,Le:36,Ru:-20,Re:60},ei],[.8,{hx:830,hy:560,lean:4,head:-26,Rt:-40,Rk:34,Rf:84,Lt:62,Lk:98,Lf:46,Lu:152,Le:18,Ru:-40,Re:40},eo],[1.6,{hx:930,hy:530,lean:-4,head:-30,Rt:-46,Rk:56,Rf:96,Lt:48,Lk:88,Lf:50,Lu:160,Le:14,Ru:-52,Re:34}],[2.1,{hx:1010,hy:580,lean:8,head:-10,Rt:-6,Rk:40,Rf:50,Lt:44,Lk:60,Lf:20,Lu:128,Le:30,Ru:-70,Re:30}],[2.5,{hx:1080,hy:800,lean:14,head:6,Rt:14,Rk:26,Rf:16,Lt:34,Lk:40,Lf:4,Lu:100,Le:40,Ru:-90,Re:30},ei]];
  const q=kf(t,K),z=lerp(1,.9,ss(t,.2,1)),vy=(kf(t+.03,K).hy-kf(t-.03,K).hy)/.06;const ap=ss(t,.3,1)*(1-ss(t,1.9,2.4));
  // вихрь листов
  const Sh=[];for(let i=0;i<30;i++){const a=i*2.4+t*(2.6-1.6*ap)+hash(i),r=330+420*hash(i*3.3),y=950-((hash(i*1.7)*1500+t*560*(1-.45*ap))%1500)+140,d=Math.sin(a);Sh.push([q.hx+Math.cos(a)*r*1.25,y+d*60,d,i])}Sh.sort((a,b)=>a[2]-b[2]);
  const dS=([x,y,d,i])=>{const k=.75+.5*(d*.5+.5);sheet(s,x,y,(80+40*hash(i*6.1))*k,(104+52*hash(i*6.1))*k,{rx:t*(1.6+2*hash(i))+i,ry:t*(1.3+2*hash(i+.2))+i*1.3,rz:t*(hash(i+.7)-.5)+i,b:.22,bp:t*5+i,id:3300+i*12,lw:1.2+.7*k,txt:TXT(i)})};
  for(let i=0;i<14;i++){const x=180+hash(i*4.4)*1560,y=((hash(i*2.2)*1200+t*900*(vy<0?1:-.6))%1200+1200)%1200-60;s.ln([[x,y],[x+2,y+120+100*hash(i)]],{w:1.5,i:.4,o:.6,m0:0,m1:0,dk:.6*(1-ap*.8),id:3250+i})}
  const fr=p=>p[2]>=0&&Math.abs(p[0]-q.hx-20)>215;Sh.filter(p=>!fr(p)).forEach(dS);
  const J=joints(pose(q),[q.hx,q.hy],S),tip=(()=>{const{d,N}=handOf(J.aL,1);return V.a(J.aL.w,V.a(V.m(d,BALL[0]*S),V.m(N,BALL[1]*S)))})();const got=t>=1.2,inn=t>=1.1,ball=b=>got?dot(s,b,16,1.05,0,null):dot(s,p,16,1.05,0,tl.length?tl:null);
  const dp=T=>{const e=ss(T,.2,1.25);return V.mix([1120+90*Math.sin(T*3),240-40*Math.cos(T*4)],tip,e)},p=dp(t),tl=[];if(t<1.15)for(let i=12;i>=0;i--){const a=dp(Math.max(0,t-i*.03));tl.push([a[0]-i*4,a[1]+i*i*1.1])}
  man(s,[q.hx,q.hy],S,q,{w:[-.25*(1-ap)-.1,vy<0?.75*cl(-vy/600):-1.0*cl(vy/500)],hdL:{k:{g:got?lerp(.55,1,ss(t,1.2,1.3)):.4*ss(t,1.06,1.2)},ball:inn?ball:null},h:t*.8,hf:.7,fl:cl(-vy/500)*.4+.3+ap*.3,face:{mo:.7,br:3,bl:1.1}});
  if(t>1.2&&t<1.6){const v=seg(t,1.2,1.6);for(let i=0;i<9;i++){const a=i/9*6.283+.3,r=26+34*eo(v),e=r+24*(1-v);s.ln([[p[0]+Math.cos(a)*r,p[1]+Math.sin(a)*r],[p[0]+Math.cos(a)*e,p[1]+Math.sin(a)*e]],{k:'r',w:2.4*(1-v*.7),id:3700+i})}}
  if(!inn)dot(s,p,16,1.05,0,tl.length?tl:null);
  Sh.filter(fr).forEach(dS);form(s,{cut:4,time:'2+12'});keyNo(s,K.filter(k=>t>=k[0]).length+Math.floor(t*2))}
// ——— 5. Приземление и слово
function cutE(s,t){const G=905,S=.9,X=400;const K=[[0,{hx:X-46,hy:-140,lean:16,head:4,Rt:20,Rk:30,Rf:10,Lt:36,Lk:44,Lf:4,Lu:120,Le:30,Ru:-90,Re:30}],[.32,{hx:X,hy:G-262*S,lean:18,head:6,Rt:16,Rk:24,Rf:0,Lt:34,Lk:42,Lf:0},x=>x*x*.4+x*.6],[.44,{hy:G-128*S,lean:52,head:-8,Rt:88,Rk:122,Rf:0,Lt:52,Lk:112,Lf:34,Lu:46,Le:40,Ru:-70,Re:30},eo],[.8,{hy:G-134*S,lean:46,head:-14}],[1.35,{hy:G-329*S,hx:X+6,lean:5,head:-4,Rt:7,Rk:9,Rf:0,Lt:-7,Lk:5,Lf:0,Lu:12,Le:28,Ru:-4,Re:22}],[1.55,{hy:G-327*S,lean:6}],[1.75,{lean:-3,head:-10,Lu:-46,Le:30}],[1.98,{lean:12,head:-4,Lu:128,Le:16},ei],[2.4,{lean:5,Lu:60,Le:30}],[2.9,{Lu:1,Le:15,head:-8,lean:3}],[5,{}]];
  const q=kf(t,K);if(t>2.4){q.lean+=.6*Math.sin((t-2.4)*2.4);q.head+=1.2*Math.sin((t-2.4)*2.1)}
  const jk=t>.36?Math.exp(-(t-.36)*9)*Math.sin((t-.36)*55)*9:0;
  still(s,()=>s.ln([[150,G+3],[620,G+1],[1200,G+2],[1770,G+4]],{w:1.7,id:3900}));
  // слово: контуры букв рисуются следом за точкой
  const k=.8,LX=684,LY=G-12,L=(p)=>[LX+p[0]*k,LY+p[1]*k];
  const land=[2.42,2.62,2.80,2.97,3.13],WX=LOGO_B.map(b=>L([(b[0]+b[2])/2,b[1]])),DR=39,end=L([LOGOW+44,-DR]);
  LOGO_P.forEach((g,i)=>{const a=land[i]-.12,p=seg(t,a,a+.62);if(p<=0)return;const sq=t>land[i]?Math.exp(-(t-land[i])*7)*Math.cos((t-land[i])*26)*.07:0,b=LOGO_B[i],m=P=>P.map(([x,y])=>L([x+(x-(b[0]+b[2])/2)*sq,y*(1-sq)]));
    g.forEach((c,j)=>{const P=m(c);if(j==0&&p>=1)0;s.ln([...P,P[0]],{raw:1,w:3,i:.02,o:.04,tr:1.1,part:eo(p),id:4000+i*20+j});});
    const f=ss(t,a+.42,a+.8);if(f>0){const cc=s.c,pt=(dx,dy)=>g.forEach(c=>{m(c).forEach((q,n)=>cc[n?'lineTo':'moveTo'](q[0]+dx,q[1]+dy));cc.closePath()});const x0=L([b[0],0])[0]-9,x1=L([b[2],0])[0]+9,y0=L([0,b[1]])[1]-9,y1=L([0,b[3]])[1]+9,X1=lerp(x0,x1,f);cc.save();cc.beginPath();pt(0,0);cc.clip('evenodd');cc.beginPath();cc.rect(x0-40,y0-40,x1-x0+80,y1-y0+80);pt(-15,-9);cc.clip('evenodd');s.hatch([[x0,y0],[X1,y0],[X1,y1],[x0,y1]],'c',{ang:-60,gap:9,w:7,a:.7,id:4200+i*40});cc.restore();cc.save();cc.beginPath();pt(0,0);cc.clip('evenodd');cc.beginPath();cc.rect(x0,y0,X1-x0,y1-y0);cc.clip();g.forEach((c,j)=>s.ln([...m(c),m(c)[0]].map(p=>[p[0]-15,p[1]-9]),{raw:1,k:'b',w:1.7,i:.02,o:.02,brk:0,id:4300+i*20+j}));s.c.restore()}});
  // пыль
  if(t>.36)for(let i=0;i<12;i++){const u=(t-.36-.02*(i%3))/.95;if(u<=0||u>1)continue;const d=i%2?1:-1,h=hash(i*2.9),x=X+20+d*(40+(170+220*h)*eo(u)),y=G-10-(20+60*h)*eo(u)*u-8*h;puff(s,x,y,(16+34*h)*(.5+.9*eo(u)),1-u,3920+i*9)}
  if(t>.36&&t<.7){const u=seg(t,.36,.7);for(let i=0;i<9;i++){const a=Math.PI*(1+(i+.5)/9),r=120+150*eo(u),e=r+90*(1-u);s.ln([[X+20+Math.cos(a)*r*1.4,G-6+Math.sin(a)*r*.62],[X+20+Math.cos(a)*e*1.4,G-6+Math.sin(a)*e*.62]],{w:2.4*(1-.6*u),id:3980+i})}}
  const vy=t<.36?1:0,cr=ss(t,.3,.44)*(1-ss(t,.85,1.3)),gw=ss(t,.26,.33),hu={g:1-ss(t,1.94,2.04),h:ss(t,2.24,2.8)};s.d=t>3.0?500+Math.floor(s.d/4):s.d;const J=man(s,[q.hx,q.hy+(t>.36&&t<.8?0:0)],S,q,{fR:[X+22*S,G-43*S+3,0,gw],fL:[X+lerp(4,-58,cr)*S,G-43*S-6-22*S*cr,46*cr,gw],hdR:{k:'D'},hdL:{k:hu,ball:t<2.03?p=>dot(s,p,13,1,0,null):null},w:vy?[-.05,-1]:t<.75?[.05,.9*Math.exp(-(t-.36)*6)]:[-.12*Math.sin(t*1.7)-.05,.05],h:t*.5,hf:vy?.8:.18,fl:vy?.7:.05*Math.sin(t*2)+.05,face:{mo:t>1.95&&t<2.9?.4:0,br:1,bl:(t>3.5&&t<3.62)?.1:1}});
  // точка из руки по буквам в конец слова
  const hop=(a,b,h,u)=>[lerp(a[0],b[0],u),lerp(a[1],b[1],u)-4*h*u*(1-u)],hw=[0,0];const R=DR*k;
  const relJ=joints(pose(kf(2.0,K)),[kf(2.0,K).hx,kf(2.0,K).hy],S),rel=(()=>{const{d,N}=handOf(relJ.aL,1);return V.a(relJ.aL.w,V.a(V.m(d,BALL[0]*S),V.m(N,BALL[1]*S)))})();
  const pts=[[2.0,rel],...land.map((a,i)=>[a,[WX[i][0],WX[i][1]-R*.8]]),[3.42,end]];const dp=T=>{if(T<2.0)return null;for(let i=1;i<pts.length;i++)if(T<pts[i][0]){const a=pts[i-1],b=pts[i];return hop(a[1],b[1],i==1?120:i==pts.length-1?150:64,seg(T,a[0],b[0]))}const v=T-3.42;return[end[0],end[1]-Math.abs(Math.sin(Math.min(v,.5)/.5*Math.PI*2))*26*Math.exp(-v*7)]};
  let p=t<2.0?hw:dp(t),r=t<2?13:lerp(13,R,ss(t,2.0,3.3));const v=t>2?V.s(dp(t+.015),dp(Math.max(2,t-.015))):[0,0],hit=pts.slice(1).some(a=>Math.abs(t-a[0])<.03),tl=[];if(t>2.02&&t<3.4)for(let i=8;i>=0;i--){const z=dp(Math.max(2.0,t-i*.016));tl.push(z)}
  if(t>=2.03)dot(s,p,r,hit?1.35:1+Math.min(.28,V.l(v)/160),hit?0:Math.atan2(v[1],v[0]),tl.length>3?tl:null);
  if(t>3.42&&t<3.8){const u=seg(t,3.42,3.8);for(let i=0;i<7;i++){const a=-.2-i/6*2.7,r0=R*1.5+30*eo(u),r1=r0+26*(1-u);s.ln([[end[0]+Math.cos(a)*r0,end[1]+Math.sin(a)*r0],[end[0]+Math.cos(a)*r1,end[1]+Math.sin(a)*r1]],{k:'r',w:2.6*(1-.6*u),id:3990+i})}}
  form(s,{cut:5,time:'5+0'});keyNo(s,K.filter(k=>t>=k[0]).length+land.filter(a=>t>=a).length)}
const CUTS=[[cutA,4.58],[cutH,1.75],[cutA,2.09,5.01],[cutB,3.8],[cutC,2.96],[cutD,2.5],[cutE,5.4]];
