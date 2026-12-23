const FPS=24;
function kfp(K){const F={};K.forEach(([,o])=>{for(const k in o)F[k]=1});for(const k in F){let v=K.find(q=>k in q[1])[1][k];F[k]={v:K.map(q=>v=k in q[1]?q[1][k]:v),m:[]};F[k].m=K.map((q,i)=>{if(!i||i>K.length-2||q[2]!='sp'||K[i+1][2]!='sp')return 0;const h0=q[0]-K[i-1][0],h1=K[i+1][0]-q[0],a=(F[k].v[i]-F[k].v[i-1])/h0,b=(F[k].v[i+1]-F[k].v[i])/h1;return a*b<=0?0:3*(h0+h1)/((2*h1+h0)/a+(h1+2*h0)/b)})}return F}
// ключевые позы; 'sp' — гладкая кривая через соседние ключи, без остановки на каждом
function kf(t,K){if(t<=K[0][0])return{...K[0][1]};{let i=1;while(i<K.length&&t>=K[i][0])i++;if(i<K.length&&K[i][2]=='sp'){const F=K.F||(K.F=kfp(K)),h=K[i][0]-K[i-1][0],u=(t-K[i-1][0])/h,u2=u*u,u3=u2*u,o={};for(const k in F){const{v,m}=F[k];o[k]=(2*u3-3*u2+1)*v[i-1]+(u3-2*u2+u)*h*m[i-1]+(-2*u3+3*u2)*v[i]+(u3-u2)*h*m[i]}return o}}let o={...K[0][1]};for(let i=1;i<K.length;i++){const a={...o},b={...o,...K[i][1]};if(t<K[i][0]){const u=(K[i][2]||sm)((t-K[i-1][0])/(K[i][0]-K[i-1][0]));for(const k in b)o[k]=lerp(a[k],b[k],u);return o}o=b}return o}
function ik(a,t,l1,l2,sg){let d=V.s(t,a),L=Math.min(l1+l2-.5,Math.max(12,V.l(d)));const n=V.n(d),x=(l1*l1-l2*l2+L*L)/(2*L),h=Math.sqrt(Math.max(0,l1*l1-x*x));return{e:V.a(a,V.a(V.m(n,x),V.m(V.r(n),h*sg))),w:V.a(a,V.m(n,L))}}
const pose=q=>({by:0,lean:q.lean,head:q.head,R:{t:q.Rt,k:q.Rk,f:q.Rf},L:{t:q.Lt,k:q.Lk,f:q.Lf},aR:{u:q.Ru,e:q.Re,us:q.us,fs:q.fs},aL:{u:q.Lu,e:q.Le}});
function man(s,o,S,q,x={}){const J=joints(pose(q),o,S);J.ha=q.head;J.bow=q.bow||0;
  for(const[a,h]of[['aR','hR'],['aL','hL']])if(x[h]&&x[h][2]>0){const r=ik(J[a].s,x[h],SZ.ua*S,SZ.fa*S,x.es||1),w=x[h][2];J[a].e=V.mix(J[a].e,r.e,w);J[a].w=V.mix(J[a].w,r.w,w);if(x.ty!=null)J[a].e=[J[a].e[0],lerp(J[a].e[1],Math.min(J[a].e[1],x.ty),w)]}
  for(const[a,h]of[['R','fR'],['L','fL']])if(x[h]&&x[h][3]>0){const g=x[h],r=ik(J[a].h,g,SZ.th*S,SZ.sh*S,-1),w=g[3];J[a].k=V.mix(J[a].k,r.e,w);J[a].a=V.mix(J[a].a,r.w,w);J[a].f=lerp(J[a].f,g[2],w)}
  if(x.hdL)J.aL.hd=x.hdL;if(x.hdR)J.aR.hd=x.hdR;J.aR.seam=x.seam||0;
  const fl=x.fl||0;drawArm(s,J.aL,S,500,1);drawLeg(s,J.L,S,100,1);if(x.mid)x.mid(J);drawLeg(s,J.R,S,200,0);drawTorso(s,J,S,300,fl);drawHood(s,J,S,340,fl);drawHead2(s,J,S,360,{w:x.w||[0,0],h:x.h||0,fl:x.hf==null?.15:x.hf,...x.face});if(x.pre)x.pre(J);drawArm(s,J.aR,S,560,0);return J}
let beam=(s,P,id,o={})=>{s.wipe(P);if(o.sh)s.hatch(P,'c',{gap:9,w:6,a:.5,id});for(let i=0;i<P.length;i++)s.ln([P[i],P[(i+1)%P.length]],{w:1.9,ov:3,i:.04,o:.05,id:id+i,...o})};
const box=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
// ——— 1. Парта
const A_={G:930,HX:640,S:1.12};
const DROP=[.35,.8,1.2,1.5,1.75,1.95,2.12,2.27,2.4,2.52,2.63,2.73,2.82,2.9,2.98];
function cutA(s,t){const{G,HX,S}=A_,hy=G-194*S,top=hy-90*S,dx=HX+124*S,sx=dx+214,D=x=>x;
  const jolt=DROP.concat([3.3]).reduce((a,d)=>{const u=t-d-.26;return u>0&&u<.3?a+Math.exp(-u*16)*Math.sin(u*60)*(d==3.3?9:2.2):a},0);
  const head0=[HX+178*S,top-40*S];
  // ключевые позы
  const P0={hx:HX,hy,lean:14,head:24,Rt:84,Rk:84,Rf:0,Lt:78,Lk:62,Lf:0,Ru:20,Re:60,Lu:30,Le:50,ar:1,al:1,rx:HX+190*S,ry:top-16*S,lx:HX+232*S,ly:top-14*S};
  const K=[[0,P0],[1.1,{lean:17,head:27}],[2.1,{lean:24,head:36}],[3.1,{lean:31,head:42}],[3.42,{lean:27,head:20}],[3.72,{lean:45,head:52,rx:HX+286*S,ry:top-15*S,lx:HX+322*S,ly:top-14*S},ei],[3.82,{lean:43,head:48}],[3.95,{lean:45,head:52}],[4.9,{lean:45,head:52}],[5,{lean:27,head:-8}],[5.34,{lean:16,head:-14,rx:HX+196*S,lx:HX+236*S}],[5.72,{lean:14,head:-16}],[5.92,{lean:36,head:-10,hx:HX-14,hy:hy+4,ar:1}],
    [6.12,{lean:33,head:-14,hx:HX+70*S,hy:hy-116*S,Rt:78,Rk:112,Rf:4,Lt:-12,Lk:20,Lf:40,Ru:-30,Re:70,Lu:40,Le:80},'sp'],[6.3,{lean:24,head:-12,hx:HX+196*S,hy:top-176*S,Rt:52,Rk:74,Rf:0,Lt:-30,Lk:66,Lf:80,ar:0,al:0,Ru:-60,Re:80,Lu:62,Le:80},'sp'],[6.4,{lean:21,head:-12,hx:HX+272*S,hy:top-214*S,Rt:20,Rk:46,Rf:20,Lt:14,Lk:114,Lf:46,ar:0,al:0,Ru:0,Re:88,Lu:4,Le:82},'sp'],[6.5,{lean:18,head:-12,hx:HX+350*S,hy:top-240*S,Rt:-18,Rk:14,Rf:46,Lt:68,Lk:80,Lf:10,Ru:52,Re:90,Lu:-58,Le:80},'sp'],[6.86,{lean:12,head:-14,hx:HX+700*S,hy:top-300*S,Rt:-38,Rk:48,Rf:70,Lt:76,Lk:36,Lf:-14,Ru:76,Re:50,Lu:-70,Le:60},'sp'],[7.2,{lean:14,hx:HX+1060*S,hy:top-262*S},'sp']];const cx=170*ss(t,6.2,7),cy=165*ss(t,6.12,6.62);s.c.save();s.c.translate(-cx,cy);
  const q=kf(t,K),br=Math.sin(t*2.6)*(t<5.6?1:0);q.lean+=br*.7;const J0=[q.hx,q.hy+Math.abs(jolt)*.4];
  const lc=(t*.74)%1,bk=lc>.78,wr=t<3.3?[Math.sin(t*19)*(bk?0:4.5)+34*(bk?1-sm((lc-.78)/.22):lc/.78),bk?-9*Math.sin(Math.PI*(lc-.78)/.22):Math.sin(t*27)*2]:[0,0];
  // стул
  const fall=t<6.38?-90*Math.pow(seg(t,5.96,6.38),1.7):-90+7*Math.abs(Math.sin((t-6.38)*15))*Math.exp(-(t-6.38)*9),cr=[HX-66*S,G],rot=p=>{const a=fall*D2,x=p[0]-cr[0],y=p[1]-cr[1];return[cr[0]+x*Math.cos(a)-y*Math.sin(a)-seg(t,5.95,6.3)*40,cr[1]+x*Math.sin(a)+y*Math.cos(a)]},ch=(x,y,w,h,id,o)=>beam(s,box(HX+x*S,G-y*S,w*S,h*S).map(rot),id,o);
  const cd=s.d;if(t<5.9||t>6.6)s.d=0;ch(48,152,11,152,1000,{sh:1});ch(-52,152,11,152,1010,{sh:1});s.d=cd;
  // пол
  const D0=s.d;s.d=0;s.ln([[-200,G+2],[700,G],[1300,G+1],[2300,G+3]],{w:1.6,id:990});
  // дальние ножки парты
  const dw=380,j=jolt;beam(s,box(dx+26,top+18,13,G-top-18),1020,{sh:1});beam(s,box(dx+dw-54,top+18,13,G-top-18),1025,{sh:1});s.d=t<3.3?D0:t<4.7?1000+Math.floor(D0/6):t>5.36&&t<5.85?2000+Math.floor(D0/4):D0;
  // стопка
  const n=6+DROP.filter(d=>t>d+.26).length*2,big=t>3.56,layers=n+(big?12:0),th=6.2,T1=6.29,fly=t>T1;const base=top-2+j*.5;
  const blow=i=>{const u=t-T1-(layers-i)*.005;return Math.max(0,u)},lay=i=>({x:sx+(hash(i*3.1)-.5)*26+3*hash(i)+(i>26?(i-26)*.315*Math.sin(t*3+.4*i):0),w:122+10*hash(i*1.3),dk:i%12==5||i%12==9});
  const drawStack=()=>still(s,()=>{if(MAN=='S'){for(let i=1;i<layers+1;i+=2){const{x,w,dk}=lay(i),y=base-(i-1)*th;if(fly&&i>3&&blow(i)>0)continue;stackSil(s,x+(big?Math.sin((t-3.56)*22)*Math.exp(-(t-3.56)*5)*(i/layers)*12:0)+(fly&&i>3?(t-T1)*160:0),y-2*th,w,2*th,i,dk)}return}for(let i=0;i<layers;i++){const o=(hash(i*3.1)-.5)*22+(i>26?(i-26)*.9*Math.sin(t*3+.4*i)*.35:0)+(big?Math.sin((t-3.56)*22)*Math.exp(-(t-3.56)*5)*(i/layers)*12:0),y=base-i*th;if(fly&&i>3)continue;const x=sx+o,w=128;s.wipe([[x,y-th],[x+w,y-th],[x+w,y],[x,y]]);if(i%3==1)s.tint([[x,y-th],[x+w*.35,y-th],[x+w*.35,y],[x,y]],'c',.22);s.ln([[x-1,y-th],[x+w*.5,y-th-.8],[x+w+1,y-th]],{w:i==layers-1?2:1.35,dk:i==layers-1?1:.8,ov:1,brk:0,id:1100+i});s.ln([[x,y-th],[x,y]],{w:1.3,brk:0,id:1160+i});s.ln([[x+w,y-th],[x+w,y]],{w:1.3,brk:0,id:1220+i})}});
  const desk=()=>{drawStack();const dd=s.d;s.d=0;const ty=top+j;beam(s,box(dx-12,ty,dw+24,16),1030);s.ln([[dx+4,ty+30],[dx+dw-10,ty+30]],{w:1.4,id:1036});beam(s,box(dx+4,ty+16,14,G-ty-16),1040);beam(s,box(dx+dw-22,ty+16,14,G-ty-16),1045);
    // тетрадь
    if(t<6.1){const nx=dx+42;s.wipe([[nx,ty-6],[nx+112,ty-7],[nx+116,ty],[nx-2,ty]]);s.ln([[nx,ty-6],[nx+56,ty-9],[nx+112,ty-6]],{w:1.6,id:1050});s.ln([[nx-2,ty-1],[nx,ty-6]],{w:1.4,id:1051});s.ln([[nx+112,ty-6],[nx+116,ty-1]],{w:1.4,id:1052})}s.d=dd};
  const burst=F=>{if(!F)for(let i=5;i<layers;i+=2){const u=blow(i);if(u<=0||(i>>1)%2)continue;const{x,w,dk}=lay(i),a=-1.15+hash(i*3.3)*1.2,v=620+520*hash(i*5.1);chunk(s,x+w/2+Math.cos(a)*v*u+30,base-i*th+Math.sin(a)*v*u*.9+620*u*u,w,2*th,(2.2+5*hash(i*1.9))*u*(hash(i)>.5?1:-1),i,dk)}{for(let i=0;i<26;i++){const u=blow(i*1.6),a=-1.9+hash(i*2.7)*2.3,v=560+620*hash(i*4.1),x=sx+64+Math.cos(a)*v*u+u*380,y=base-i*9+Math.sin(a)*v*u*.8+240*u*u;if(u>0&&!F)sheet(s,x,y,118,150,{dk:i%3==1&&i<22,rx:u*(4+5*hash(i))+i,ry:u*(3+4*hash(i+.4))+i*.7,rz:u*(2+3*hash(i+.8)),b:.22,bp:u*7+i,id:1700+i*12,txt:TXT(i)})}}};
  const vault=t>6.04;if(vault)desk();if(fly)burst(0);
  const sit=1-ss(t,5.85,6.05);
  const hv=t>5.9?[-.5,.1]:t>4.95&&t<5.3?[-.35,.3]:(z=>[-.1*z,lerp(.12+jolt*.05,-.7,z)])(ss(t,3.42,3.6)*(1-ss(t,3.72,3.86)));
  const vf=(()=>{const pb=ss(t,5.72,5.92),A=[HX+lerp(141,56,pb)*S,G-43*S+3-16*S*Math.sin(Math.PI*pb)],M=[HX+52*S,top-30*S],B=[HX+206*S,top-43*S+2-20*S*ss(t,6.38,6.56)],u=sm(seg(t,6.0,6.22)),v=1-u;return[v*v*A[0]+2*u*v*M[0]+u*u*B[0],v*v*A[1]+2*u*v*M[1]+u*u*B[1],26*Math.sin(Math.PI*u)+lerp(0,44,ss(t,6.38,6.56)),1-ss(t,6.54,6.68)]})();const sf=1;const J=man(s,J0,S,q,{ty:top-15*S,fR:vf,fL:[lerp(HX+176*S,HX-6*S,ss(t,5.68,5.92)),G-43*S-7-20*S*ss(t,5.68,5.92),38*ss(t,5.68,5.92),1-ss(t,6.16,6.3)],hR:[q.rx+wr[0],q.ry+wr[1]+j,q.ar],hL:[q.lx,q.ly+j,q.al],es:1,hdR:t<4.9?{k:'W',dir:[1,.1],dw:.88}:t<6.24?{k:'R',dir:[1,.05],dw:.9*q.ar}:null,hdL:t<6.24?{k:'T',dir:[1,.05],dw:.9*q.al}:null,w:hv,h:t*1.4,hf:t>5.9?1:.12,fl:t>5.9?.8:0,face:{bl:t<3.5?.55:t<4.95?0:1.1,mo:t>5.05?.6:0,br:t>5?3:0},
    mid:()=>{const cd=s.d;if(t>5.55&&t<6.04){s.d=0;beam(s,box(dx+26,top+18,13,G-top-18),1020,{sh:1})}if(t<5.9||t>6.6)s.d=0;ch(-56,170,120,15,1060);ch(-60,330,13,330,1070);ch(44,158,12,158,1080);ch(-52,60,102,10,1090);s.d=cd},
    pre:J=>{if(!vault){desk();if(t<4.9){const{d,N}=handOf(J.aR),q=(x,y)=>V.a(J.aR.w,V.a(V.m(d,x*S),V.m(N,y*S))),P=[q(20.6,-27),q(24.6,-29.4),q(49,10.4),q(50.6,15.6),q(45.4,13)];s.wipe(P);s.ln([P[4],P[0],P[1],P[2],P[3],P[4]],{raw:1,w:1.7,i:0,o:0,brk:0,id:1097});s.ln([q(26.6,-17),q(30.4,-19.6)],{w:1.4,id:1098})}}}});
  // падающие листы
  DROP.forEach((d,i)=>{const u=(t-d)/.26;if(MAN=='S'){if(u>-1.2&&u<1){const p=cl((u+1.2)/2.2),L=7+2*i,{x,w,dk}=lay(L),r=1-p;chunk(s,x+w/2+(hash(i*4.7)-.5)*150*r,lerp(-70,base-(L-.0)*th,Math.pow(p,1.5)),w,2*th,(hash(i*2.3)-.5)*1.5*r*(1+.4*Math.sin(p*7)),L,dk)}return}if(u>-1.2&&u<1){const yy=base-(6+i*2)*th,y=lerp(-80,yy-6,cl((u+1.2)/2.2)**1.5);sheet(s,sx+64+(hash(i)-.5)*24+Math.sin(u*5+i)*10*(1-cl(u)),y,130,170,{rx:1.32+.12*Math.sin(u*6+i),rz:.10*Math.sin(u*4+i*2),b:.07,bp:u*3,id:1300+i*12,txt:0})}});
  if(t>3.05&&t<3.56){const u=seg(t,3.05,3.56)**2,y=lerp(-160,base-38*th,u);if(MAN=='S'){const Y=lerp(-30,base-36*th,u),g=1-u;for(let i=0;i<6;i++){const L=37+2*i,{x,w,dk}=lay(L);stackSil(s,x+(hash(L)-.5)*26*g,Y-(i+1)*2*th-i*3*g,w,2*th,L,dk)}}else for(let i=0;i<22;i++){const x=sx+(hash(i*5.3)-.5)*20,yy=y-i*th*1.25+66;s.wipe([[x,yy-th],[x+128,yy-th],[x+128,yy],[x,yy]]);s.ln([[x,yy-th],[x+128,yy-th]],{w:1.4,brk:0,id:1500+i});s.ln([[x,yy-th],[x,yy]],{w:1.2,brk:0,id:1530+i});s.ln([[x+128,yy-th],[x+128,yy]],{w:1.2,brk:0,id:1560+i})}}
  // удар стопки и лба
  for(const[a,x,y,r]of[[3.56,sx+64,base-36*th,84],[3.72,HX+215*S,top-4,34]]){const u=(t-a)/.28;if(u>0&&u<1)for(let i=0;i<8;i++){if(a==3.56&&i>1&&i<6)continue;const g=Math.PI*(1+(i+.5)/8),r0=r*(1+eo(u)*.9),r1=r0+r*.55*(1-u);s.ln([[x+Math.cos(g)*r0,y+Math.sin(g)*r0*.8],[x+Math.cos(g)*r1,y+Math.sin(g)*r1*.8]],{w:2.2*(1-u*.6),id:1600+i})}}
  // точка: падает на затылок, на стопку, пружинит и срывается вправо
  const hd=[HX+168*S,top-86*S],st=[sx+64,base-48*th-13],hop=(a,b,h,u)=>[lerp(a[0],b[0],u),lerp(a[1],b[1],u)-4*h*u*(1-u)];
  const dp=T=>T<4.3?null:T<4.74?[lerp(hd[0]-50,hd[0],seg(T,4.3,4.74)),lerp(-60,hd[1],seg(T,4.3,4.74)**2)]:T<5.17?[st[0]-60*(5.17-T)/.16,lerp(-40,st[1],Math.pow(seg(T,4.97,5.17),1.6))]:T<5.47?hop(st,st,70,seg(T,5.17,5.47)):T<5.67?hop(st,st,26,seg(T,5.47,5.67)):T<5.74?[st[0],st[1]+5]:hop(st,[2150,150],250,seg(T,5.74,6.95));
  if(dp(t)&&t<6.95){const p=dp(t),v=V.s(dp(Math.min(6.94,t+.02)),dp(Math.max(4.3,t-.02))||p),sp=V.l(v),near=[4.74,5.17,5.47,5.67,5.71].some(a=>Math.abs(t-a)<.035);const tl=[];for(let i=9;i>=0;i--){const z=dp(t-i*.018);if(z)tl.push(z)}dot(s,p,15,near?1.45:1+Math.min(.5,sp/90),near?0:Math.atan2(v[1],v[0]),t>5.8||t<5.15?tl:null)}
  // листы разлетаются
  if(fly)burst(1);s.c.restore();
  form(s,{cut:1,time:'7+4'});const ks=[0,.8,1.6,2.4,3.1,3.42,3.72,4.74,5.02,5.34,5.92,6.12,6.3,6.5,6.86];keyNo(s,ks.filter(k=>t>=k).length)}
// ——— 2. Бег с нижней точки
let BB=null;const CB=(u,f)=>({pos:[lerp(330,284,sm(u)),lerp(26,38,u),lerp(250,204,sm(u))],at:[lerp(10,30,u),lerp(238,232,u),0],f:lerp(560,500,u),cx:lerp(880,820,u),cy:lerp(585,530,sm(u))+5*Math.sin(f*4*Math.PI),roll:lerp(-6,3,sm(u))});
function cutB(s,t){const cyc=.66,f=t/cyc+.02,u=t/3.8,C=CB(u,f);const pr=cam(C);pr.pos=C.pos;
  const bad4=i=>{if(!BB){BB=new Set();for(let k=0;k<30;k++)for(let T=0;T<3.8;T+=.04){const p=cam(CB(T/3.8,T/cyc+.02)),z=-420+hash(k*5.1)*560,L=1900,x=((hash(k*2.3)*L-760*T)%L+L)%L-1300,y=8+Math.pow(hash(k*7.7),2)*420+22*Math.sin(T*7+k),a=p([x,y,z]),h=p([72,500,0]);if(a[2]<13&&Math.hypot(a[0]-h[0]-40,a[1]-h[1])<150+20*a[2]){BB.add(k);break}}}return BB.has(i)};
  // земля: линии разгона и листы, проносящиеся назад
  const v=760;const G=[];for(let i=0;i<30;i++){const z=-700+hash(i*3.7)*1000,L=1700,x=((hash(i*1.9)*L-v*t)%L+L)%L-1150;if(Math.abs(z)<60)continue;G.push([x,z,i])}
  for(const[x,z,i]of G){const a=pr([x,0,z]),b=pr([x-150,0,z]);if(a[2]<11.9&&V3.d(V3.s([x,0,z],C.pos),V3.n(V3.s(C.at,C.pos)))>40)s.ln([a,b],{w:Math.min(3,1+a[2]*.4),i:.4,o:.5,m0:0,m1:0,dk:.8,id:2000+i})}
  const P=[];for(let i=0;i<30;i++){const z=-420+hash(i*5.1)*560,L=1900,x=((hash(i*2.3)*L-v*t*1.0)%L+L)%L-1300,y=8+Math.pow(hash(i*7.7),2)*420+22*Math.sin(t*7+i);if(bad4(i))continue;P.push([x,y,z,i])}
  const dirv=V3.n(V3.s(C.at,C.pos)),dep=p=>V3.d(V3.s(p,C.pos),dirv);P.sort((a,b)=>dep(b)-dep(a));const D0=dep([0,250,0]);
  const HXs=pr([0,300,0])[0],FRT=p=>dep(p)<D0&&Math.abs(pr([p[0],p[1],p[2]])[0]-HXs)>470;const S=([x,y,z,i])=>{const q=pr([x,y,z]),d=dep([x,y,z]);if(d<75||q[0]<-500||q[0]>2400)return;sheet(s,q[0],q[1],40*q[2],54*q[2],{dk:i%3==0,rx:t*(3+3*hash(i))+i,ry:t*(2.5+3*hash(i+.3))+i*2,rz:t*2*(hash(i+.6)-.5)+i,b:.22,bp:t*8+i,id:2100+i*12,lw:Math.min(3,1.3+q[2]*.16),pz:40*q[2]*7,txt:TXT(i)})};
  P.filter(p=>!FRT(p)).forEach(S);
  // точка ведёт за собой
  const dp=T=>{const z=150+30*Math.sin(T*3),x=330+36*Math.sin(T*4),y=372+58*Math.sin(T*8.4);return pr([x,y,-z])},p=dp(t),tl=[];for(let i=6;i>=0;i--){const a=dp(t-i*.02);tl.push([a[0]-i*20,a[1]+i*1.5])}dot(s,p,17,1.12,.2,tl);
  s.lw=1.05;const R=low(s,f,C,{mo:.35,br:2});s.lw=1;
  P.filter(FRT).forEach(S);
  form(s,{cut:2,time:'3+20'});keyNo(s,1+Math.floor(f*4)%24)}
// ——— 3. По листам‑дням
const DAY=['ПН','ВТ','СР','ЧТ','ПТ','СБ'];
function cutC(s,t){const S=.92,step=.46,gap=430,T6=step*6,GY=880,Y=i=>GY-46*Math.sin(i*1.3)-i*22,X=i=>i*gap;
  // после «СБ» он встаёт на «ЭКЗАМЕН» двумя ногами и приседает перед прыжком
  const run=t<T6,e=Math.max(0,t-T6),k=run?t/step:6+.16*(1-Math.exp(-e*13)),f=k/2,cam0=k*gap-560,i0=Math.floor(k),u=k-i0,P=runPose(f);
  const base=run?lerp(Y(i0),Y(i0+1),sm(u)):Y(6),lift=run?4*62*u*(1-u):0;
  // фон: мазки скорости, на экзамене они кончаются
  const sp=1-ss(e,0,.2);if(sp>.05)for(let i=0;i<8;i++){const L=2700,x=((hash(i*2.1)*L-cam0*(.6+.5*hash(i)))%L+L)%L-350,y=[128,182,612,652,704,748,156,680][i]+hash(i*6.3)*22;bl(s,[[x,y],[x+120+150*hash(i+.5),y-3],[x+260+260*hash(i+.5),y-7]],(4+7*hash(i*3.1))*sp,{i:.02,o:.7,dry:1.15,id:2500+i})}
  for(let i=0;i<8;i++){const L=2700,x=((hash(i*8.7)*L-cam0*.62)%L+L)%L-350,y=34+hash(i*3.9)*78;sheet(s,x,y,62,80,{dk:i%2==0,rx:t*2+i,ry:t*1.6+i*2,rz:i,b:.2,bp:t*5+i,id:2530+i*12,lw:1.5,txt:TXT(i+3)})}
  // точка скачет впереди него на лист дальше, с «ЭКЗАМЕНА» уходит вверх
  const bal=T=>{const kk=(T<T6?T/step:6+(T-T6)/step*.8)+1.15,j=Math.floor(kk),v=kk-j;if(kk<6)return[kk*gap,lerp(Y(j),Y(j+1),v)-20-4*205*v*(1-v)];const w=kk-6;return[6*gap+w*330,Y(6)-20-(500*w-112*w*w)]},scr=p=>[p[0]-cam0+18,p[1]];
  const kb=(run?t/step:6+e/step*.8)+1.15;
  const draw=i=>{if(i<0||i>6)return;const EX=i==6,du=k-i,dip=(q,a)=>q>0?a*Math.exp(-q*2.6)*Math.sin(Math.min(1,q*3.2)*Math.PI*.9):0,D=(du>0?dip(run?du:du+e/step,46)+(run?du*10:0):0)+dip(kb-i,14),wob=du>0?.5*Math.exp(-(run?du:du+e/step)*2.2)*Math.sin((run?du:du+e/step)*9):.05*Math.sin(t*3+i),x=X(i)-cam0+18,y=Y(i)+D+6;if(x<-380||x>2300)return;
    const g=sheet(s,x,y,EX?450:330,EX?290:250,{rx:1.13+wob*.3,ry:0,rz:-.05+.02*Math.sin(t*2+i)+wob*.05,b:.06+wob*.10,bp:.2,id:2700+i*14,txt:0,lw:2.1,pz:1100,tile:1}).g;dayMarks(s,g,i,i<6?seg(run?du:du+e/step,.35,.7):seg(e,.14,.34),2800+i*30)};
  for(let i=0;i<7;i++)draw(i);
  const hx=k*gap-cam0,p=scr(bal(t)),tl=[],kl=Math.floor(kb);for(let i=6;i>=0;i--){const T=t-i*.018,kk=(T<T6?T/step:6+(T-T6)/step*.8)+1.15;if(kk<Math.min(6,kl))continue;const a=scr(bal(T));tl.push([a[0]-(run?i*9:0),a[1]])}const vb=kb-kl,near=kb<6.1&&(vb<.07||vb>.95);dot(s,p,16,near?1.4:1.12,near?0:V.l(V.s(p,tl[0]||p))>4?Math.atan2(p[1]-tl[0][1],p[0]-tl[0][0]):0,tl.length>3?tl:null);
  if(run)runner(s,[hx,base-lift-286*S],S,f+.02,{mo:.3});
  else{const y0=Y(6)-286*S+10*S,bd=e=>Math.exp(-e/step*2.6)*Math.sin(Math.min(1,e/step*3.2)*Math.PI*.9)*46,K=[[0,{hx:0,hy:0,lean:17,head:-6,Rt:38,Rk:20,Rf:-12,Lt:-20,Lk:86,Lf:92,Ru:-33,Re:96,Lu:17,Le:80}],[.12,{hx:44,hy:44,lean:24,head:-10,Rt:60,Rk:62,Rf:0,Lt:26,Lk:92,Lf:40,Ru:-20,Re:80,Lu:22,Le:74},'sp'],[.26,{hx:70,hy:92,lean:36,head:-20,Rt:74,Rk:100,Lt:62,Lk:96,Lf:0,Ru:-52,Re:36,Lu:-46,Le:34},'sp'],[.42,{hx:74,hy:118,lean:42,head:-30,Ru:-86,Re:24,Lu:-78,Le:24},'sp'],[.7,{hy:120,lean:43}]],q=kf(e,K),sy=Y(6)+bd(e)+6;
    man(s,[hx+q.hx,y0+q.hy+bd(e)*.6],S,q,{fR:[hx+118,sy-43*S-4,0,ss(e,0,.05)],fL:[lerp(hx-60,hx+66,ss(e,.02,.2)),sy-43*S-10-46*Math.sin(Math.PI*seg(e,.02,.2)),lerp(80,0,ss(e,.05,.2)),ss(e,.02,.12)],w:[-.4*(1-ss(e,0,.3)),.5*Math.exp(-e*7)],h:t,hf:.3,fl:.4})}
  form(s,{cut:3,time:'2+23'});keyNo(s,1+Math.floor(Math.min(k,6)*4)%30+(run?0:Math.floor(e*8)))}
// подпись дня, строчки и жёлтая галочка на чёрном листе; m — точка на листе
function dayMarks(s,g,i,p,id){const W={w:8,k:'w',i:.02,o:.04},TK={raw:1,k:'y',i:.1,o:.22,part:p};if(i<6){hand(s,DAY[i],(a,b)=>g(.09+a*.19,.24+b*.46),1,{id,...W});for(let j=0;j<3;j++)s.ln([g(.54,.28+j*.18),g(.72,.28+j*.18),g(.90-.12*j,.28+j*.18)],{w:3.4,k:'w',id:id+20+j});if(p>0)s.ln([g(.50,.52),g(.55,.70),g(.61,.92),g(.72,.52),g(.86,.12),g(.99,-.16)],{...TK,w:13,id:id+25})}
  else{const K=[0,1.0,1.86,2.76,3.76,4.92,5.92];[...'ЭКЗАМЕН'].forEach((c,j)=>hand(s,c,(a,b)=>g(.06+(a+K[j])*.108,.42+b*.42),1,{id:id+j*4,...W,w:8.5}));if(p>0)s.ln([g(.66,.56),g(.71,.78),g(.765,1.02),g(.86,.52),g(.97,.02),g(1.08,-.34)],{...TK,w:18,id:id+29})}}
// ——— 4. Прыжок
function cutD(s,t){const S=1.12,T0=.2,TA=1.164,g2=224,yA=594,hyT=T=>T<T0?lerp(772,802,ss(T,0,.09))-seg(T,.1,T0)*lerp(0,8,1):T<.34?lerp(794,yA+g2*(.34-TA)**2,ei2(seg(T,T0,.34))):yA+g2*(T-TA)**2+(T>1.75?1000*(T-1.75)**2:0);
  const K=[[0,{hx:610,lean:42,head:-30,Rt:74,Rk:100,Rf:0,Lt:62,Lk:96,Lf:0,Lu:-78,Le:24,Ru:-86,Re:24}],[.1,{hx:606,lean:47,head:-34,Lu:-92,Ru:-98},'sp'],[.22,{hx:640,lean:26,head:-26,Rt:20,Rk:26,Rf:30,Lt:22,Lk:20,Lf:30,Lu:-20,Le:50,Ru:-40,Re:40},'sp'],[.36,{hx:694,lean:12,head:-24,Rt:-18,Rk:12,Rf:62,Lt:50,Lk:62,Lf:28,Lu:58,Le:76,Ru:-14,Re:62},'sp'],[.72,{hx:792,lean:5,head:-28,Rt:-38,Rk:34,Rf:84,Lt:66,Lk:98,Lf:44,Lu:92,Le:62,Ru:-34,Re:52},'sp'],[.98,{hx:858,lean:1,head:-31,Rt:-44,Rk:50,Rf:92,Lt:58,Lk:96,Lf:48,Lu:150,Le:26,Ru:-46,Re:40},'sp'],[1.14,{hx:896,lean:-4,head:-32,Lu:169,Le:6,Ru:-54,Re:34},'sp'],[1.3,{hx:930,lean:-1,head:-30,Rt:-44,Rk:56,Rf:94,Lt:50,Lk:90,Lf:50,Lu:160,Le:26,Ru:-50,Re:34},'sp'],[1.7,{hx:1000,lean:3,head:-20,Rt:-28,Rk:50,Rf:74,Lt:46,Lk:74,Lf:34,Lu:150,Le:30,Ru:-62,Re:32},'sp'],[2.5,{hx:1110,lean:14,head:4,Rt:14,Rk:26,Rf:16,Lt:34,Lk:42,Lf:4,Lu:112,Le:36,Ru:-88,Re:30},'sp'],[3,{}]];
  const q=kf(t,K);q.hy=hyT(t);const vy=(hyT(t+.02)-hyT(t-.02))/.04,ap=1-cl(Math.abs(t-TA)/.8),at=T=>{const z=kf(T,K);return[z.hx,hyT(T)]};
  // вихрь листов: за фигурой; у поднятой руки листов нет
  const TIP=[1010,176],pos=(i,T)=>{const A=ss(T,.3,1),a=i*2.4+T*(2.6-1.6*A)+hash(i),r=330+420*hash(i*3.3),y=950-((hash(i*1.7)*1500+T*560*(1-.45*A)+.8*Math.max(0,T>TA?hyT(T)-yA:0))%1500)+140,d=Math.sin(a);return[kf(T,K).hx+Math.cos(a)*r*1.25,y+d*60,d,i]};
  const bad=JB||(JB=Array.from({length:40},(_,i)=>{for(let T=.7;T<1.75;T+=.05){const p=pos(i,T);if(Math.hypot(p[0]-TIP[0]+60,p[1]-TIP[1])<210)return 1}for(let T=.8;T<2.1;T+=.05){const p=pos(i,T);if(Math.hypot(p[0]-kf(T,K).hx-50,p[1]-hyT(T)+205*S)<175)return 1}return 0}));
  const Sh=[];for(let i=0;i<40;i++)if(!bad[i])Sh.push(pos(i,t));Sh.sort((a,b)=>a[2]-b[2]);
  const near=JF||(JF=Array.from({length:40},(_,i)=>{for(let T=.5;T<2.2;T+=.04){const p=pos(i,T),X=kf(T,K).hx,Y=hyT(T);if(Math.hypot(p[0]-X+240,p[1]-Y-105)<190||Math.hypot(p[0]-X-73,p[1]-Y-250)<190||Math.hypot(p[0]-X+90,p[1]-Y-30)<170)return 1}return 0}));
  const dS=([x,y,d,i])=>{const k=.75+.5*(d*.5+.5);sheet(s,x,y,(80+40*hash(i*6.1))*k,(104+52*hash(i*6.1))*k,{dk:i%2==0&&!near[i],rx:t*(1.6+2*hash(i))+i,ry:t*(1.3+2*hash(i+.2))+i*1.3,rz:t*(hash(i+.7)-.5)+i,b:.22,bp:t*5+i,id:3300+i*12,lw:1.2+.7*k,txt:TXT(i)})};
  const sv=cl(Math.abs(vy)/420);for(let i=0;i<7;i++){const x=150+i*255+90*hash(i*4.4),y=((hash(i*2.2)*1400-hyT(t)*2.6)%1400+1400)%1400-200;if(sv>.12)bl(s,[[x,y],[x+3,y+120],[x+2,y+190+160*hash(i)]],(3.5+6*hash(i*3.7))*sv,{i:.03,o:.7,dry:1.15,id:3250+i})}
  Sh.filter(p=>p[2]<.75||Math.abs(p[0]-q.hx)<430).forEach(dS);
  // лист «ЭКЗАМЕН» под ногами: прогибается на толчке и уходит вниз
  const ly=994+ss(t,0,.1)*16*(1-ss(t,.1,.2))+(t>T0?(t-T0)*1500+900*(t-T0)**2:0)+(t>T0?Math.sin((t-T0)*40)*14*Math.exp(-(t-T0)*8):0);if(ly<1500){const g=sheet(s,640,ly,548,350,{rx:1.13+(t>T0?.12*Math.sin((t-T0)*22):0),ry:0,rz:-.05,b:.06+(t>T0?.1*Math.sin((t-T0)*26):0),bp:.2,id:2784,txt:0,pz:1100,tile:1}).g;dayMarks(s,g,6,1,2980)}
  const got=t>=1.17,inn=t>=1.09,dp=T=>{const u=T/1.17,y=lerp(168,0,u)-330*u*(1-u)*1.02+TIP[1]*u;return[lerp(1250,TIP[0],1-(1-u)**1.25),lerp(150,TIP[1],u)-4*46*u*(1-u)*1.2]},gw=ss(t,1.04,1.17);
  const J0=joints(pose(q),[q.hx,q.hy],S),tip=(()=>{const{d,N}=handOf(J0.aL,1);return V.a(J0.aL.w,V.a(V.m(d,BALL[0]*S),V.m(N,BALL[1]*S)))})(),p=V.mix(dp(Math.min(t,1.17)),tip,gw),tl=[];if(!got)for(let i=6;i>=0;i--)tl.push(V.mix(dp(Math.max(-.1,t-i*.03)),tip,gw*(1-i/7)));
  const ball=b=>got?dot(s,b,16,1.05,0,null):dot(s,p,16,1.05,0,tl);
  const gr=t<.2?ss(t,-1,0):0;
  man(s,[q.hx,q.hy],S,q,{fR:[690,ly-43*S-10,0,1-ss(t,.2,.25)],fL:[628,ly-43*S-18,0,1-ss(t,.2,.25)],w:[-.25*(1-ap)-.1,vy<0?.75*cl(-vy/500):-1.0*cl(vy/500)],hdL:{k:{g:got?lerp(.55,1,ss(t,1.17,1.26)):.35*ss(t,1.0,1.17)},ball:inn?ball:null},h:t*.8,hf:.7,fl:cl(-vy/500)*.4+.3+ap*.3,face:{mo:.7,br:3,bl:1.1}});
  if(t>1.17&&t<1.5){const v=seg(t,1.17,1.5);for(let i=0;i<9;i++){const a=i/9*6.283+.3,r=30+38*eo(v),e=r+30*(1-v);rib(s,[[tip[0]+Math.cos(a)*r,tip[1]+Math.sin(a)*r],[tip[0]+Math.cos(a)*e,tip[1]+Math.sin(a)*e]],6*(1-v*.7),{id:3700+i,tip:1})}}
  if(!inn)dot(s,p,16,1.05,0,tl);
  Sh.filter(p=>p[2]>=.75&&Math.abs(p[0]-q.hx)>=430).forEach(dS);form(s,{cut:4,time:'2+12'});keyNo(s,K.filter(k=>t>=k[0]).length+Math.floor(t*2))}
let JB=null,JF=null;const ei2=x=>x*x*(3-2*x)*.5+x*.5;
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
const CUTS=[[cutA,4.58],[cutH,1.75],[cutA,2.09,5.01],[cutB,3.8],[cutC,3.34],[cutD,2.5],[cutE,5.4]];
