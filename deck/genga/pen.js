// Линия аниматора: нажим меняет и толщину, и темноту; рука слегка дрожит; концы то срываются, то заходят дальше.
const K_='#23262c',C={k:[24,28,33],b:[52,150,234],c:[170,224,236],r:[214,48,72],y:[255,200,30],g:[168,172,176]};
function mul(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const lerp=(a,b,t)=>a+(b-a)*t,cl=(x,a=0,b=1)=>x<a?a:x>b?b:x,sm=x=>{x=cl(x);return x*x*(3-2*x)},seg=(t,a,b)=>cl((t-a)/(b-a)),ss=(t,a,b)=>sm(seg(t,a,b));
const eo=x=>1-Math.pow(1-cl(x),3),ei=x=>Math.pow(cl(x),2.4),LP=(A,B,t)=>A.map((p,i)=>p.map((v,j)=>lerp(v,B[i][j],t)));
const V={a:(p,q)=>[p[0]+q[0],p[1]+q[1]],s:(p,q)=>[p[0]-q[0],p[1]-q[1]],m:(p,k)=>[p[0]*k,p[1]*k],l:p=>Math.hypot(p[0],p[1]),n:p=>{const d=Math.hypot(p[0],p[1])||1;return[p[0]/d,p[1]/d]},r:p=>[-p[1],p[0]],mix:(p,q,t)=>[lerp(p[0],q[0],t),lerp(p[1],q[1],t)]};
function hash(n){let x=Math.sin(n*127.1+11.7)*43758.5453;return x-Math.floor(x)}
function n1(x,s){const i=Math.floor(x),f=x-i,u=f*f*(3-2*f);return lerp(hash(i+s*57.3),hash(i+1+s*57.3),u)*2-1}
function crv(P,close,n=12){const o=[],N=P.length;if(N<3&&!close){for(let i=0;i<=n;i++)o.push(V.mix(P[0],P[N-1],i/n));return o}
  const g=i=>close?P[(i+N)%N]:i<0?[2*P[0][0]-P[1][0],2*P[0][1]-P[1][1]]:i>=N?[2*P[N-1][0]-P[N-2][0],2*P[N-1][1]-P[N-2][1]]:P[i],M=close?N:N-1;
  for(let i=0;i<M;i++){const a=g(i-1),b=g(i),c=g(i+1),d=g(i+2),k=(p,q)=>Math.max(1e-3,Math.pow((p[0]-q[0])**2+(p[1]-q[1])**2,.25)),t0=0,t1=k(a,b),t2=t1+k(b,c),t3=t2+k(c,d);
    for(let j=0;j<n;j++){const t=lerp(t1,t2,j/n),L=(p,q,u,v)=>[(v-t)/(v-u)*p[0]+(t-u)/(v-u)*q[0],(v-t)/(v-u)*p[1]+(t-u)/(v-u)*q[1]],A=L(a,b,t0,t1),B=L(b,c,t1,t2),D=L(c,d,t2,t3),E=L(A,B,t0,t2),F=L(B,D,t1,t3);o.push(L(E,F,t1,t2))}}
  if(!close)o.push(P[N-1]);return o}
function resamp(Q,st=2.6){const o=[Q[0]];let r=st;for(let i=1;i<Q.length;i++){let a=Q[i-1],b=Q[i],d=V.l(V.s(b,a));while(d>=r){a=V.mix(a,b,r/d);o.push(a);d=V.l(V.s(b,a));r=st}r-=d}o.push(Q[Q.length-1]);return o}
class Pen{
  constructor(c,w,h){this.c=c;this.W=w;this.H=h;this.d=0;this.id=0;this.lw=1;c.setTransform(1,0,0,1,0,0);c.globalCompositeOperation='source-over';c.fillStyle='#fefefd';c.fillRect(0,0,w,h)}
  path(P){const c=this.c;c.beginPath();P.forEach((p,i)=>i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]));c.closePath()}
  wipe(P){this.path(P);this.c.fillStyle='#fefefd';this.c.fill()}
  tint(P,k,a=.4){const q=C[k];this.path(P);this.c.fillStyle=`rgba(${q[0]},${q[1]},${q[2]},${a})`;this.c.fill()}
  clip(P,f){const c=this.c;c.save();this.path(P);c.clip();f();c.restore()}
  // w толщина, i/o доля сужения концов, ov — заход за концы, dk темнота 0..1, id — постоянный номер линии
  ln(P,{k='k',w=1.8,i=.12,o=.2,m0=.35,m1=.15,ov=0,dk=1,raw=0,close=0,tr=1,id,part,brk=1}={}){
    if(P.length<2)return;let Q=raw?P.slice():crv(P,close);if(close)Q.push(Q[0]);Q=resamp(Q);if(part!=null){if(part<=.01)return;Q=Q.slice(0,Math.max(3,Math.ceil(Q.length*part)))}
    const s=id==null?++this.id:id,h=hash(s*3.3);
    if(ov&&Q.length>3){const a=V.n(V.s(Q[0],Q[2])),b=V.n(V.s(Q[Q.length-1],Q[Q.length-3])),e=ov*(.6+.8*h);Q.unshift(V.a(Q[0],V.m(a,e)));Q.push(V.a(Q[Q.length-1],V.m(b,e*(1.3-h))))}
    const n=Q.length;if(n<2)return;const T=(n-1)*2.6,col=C[k],c=this.c;w*=this.lw*(k=='b'?1.4:1.08);const A=[],B=[],G=[];
    for(let j=0;j<n;j++){const u=j/(n-1),L=j*2.6,a=Q[Math.max(0,j-1)],b=Q[Math.min(n-1,j+1)],t=V.n(V.s(b,a)),N=V.r(t);
      const wob=tr*this.lw**.5*(.55*n1(L/46,s)+.22*n1(L/13,s+.5)+.34*n1(L/60,s+this.d*7.7));const pr=.80+.30*n1(L/64,s+2.2)+.16*n1(L/17,s+4.1)+.10*n1(L/40,s+this.d*3.1);
      let e=1;if(i)e*=lerp(m0,1,sm(u/i));if(o)e*=lerp(m1,1,sm((1-u)/o));const wd=w*cl(pr,.45,1.35)*e/2;const p=V.a(Q[j],V.m(N,wob));A.push([p[0]+N[0]*wd,p[1]+N[1]*wd]);B.push([p[0]-N[0]*wd,p[1]-N[1]*wd]);G.push(dk*cl(.74+.5*(pr-.55),.36,1)*lerp(.75,1,e))}
    c.save();c.globalCompositeOperation='darken';for(let j=0;j<n-1;j+=3){const z=Math.min(n-1,j+4),g=G[j];const v=col.map(x=>Math.round(254-(254-x)*g));c.fillStyle=`rgb(${v[0]},${v[1]},${v[2]})`;c.beginPath();c.moveTo(A[j][0],A[j][1]);for(let q=j+1;q<=z;q++)c.lineTo(A[q][0],A[q][1]);for(let q=z;q>=j;q--)c.lineTo(B[q][0],B[q][1]);c.closePath();c.fill()}c.restore();
    // повторный проход рукой на длинных линиях
    if(brk&&k=='k'&&T>120&&h>.45){const a0=Math.floor(n*(.1+.5*hash(s+9))),a1=Math.min(n-1,a0+Math.floor(n*(.18+.2*hash(s+5)))),D=(h-.72)*5;const q=[];for(let j=a0;j<=a1;j+=2){const t=V.n(V.s(Q[Math.min(n-1,j+1)],Q[Math.max(0,j-1)]));q.push(V.a(Q[j],V.m(V.r(t),D*(1-(j-a0)/(a1-a0+1)))))}if(q.length>3)this.ln(q,{raw:1,w:w*.62/this.lw,i:.4,o:.4,m0:0,m1:0,dk:dk*.7,id:s+.31,brk:0})}
  }
  // лёгкая цветная штриховка внутри контура
  hatch(P,k,{ang=-62,gap=9,w=6,a=.55,id=1}={}){this.clip(P,()=>{const xs=P.map(p=>p[0]),ys=P.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys),r=ang*Math.PI/180,d=[Math.cos(r),Math.sin(r)],N=[-d[1],d[0]],cx=(x0+x1)/2,cy=(y0+y1)/2,R=Math.hypot(x1-x0,y1-y0)/2+10;this.tint(P,k,Math.min(.24,a*.3));const c=this.c;c.save();const q=C[k];gap*=2.1;for(let t=-R,i=0;t<R;t+=gap*(.55+.9*hash(id+i)),i++){if(hash(id*2.7+i*1.3)<.22)continue;const m=(hash(id*3+i)-.5)*R*1.1,e=R*(.25+.55*hash(id*5+i));c.strokeStyle=`rgba(${q[0]},${q[1]},${q[2]},${.24+.26*hash(id+i*2.3)})`;c.lineWidth=Math.max(2,w*(.3+.55*hash(id*7+i)));c.lineCap='round';c.beginPath();c.moveTo(cx+N[0]*t+d[0]*(m-e),cy+N[1]*t+d[1]*(m-e));c.quadraticCurveTo(cx+N[0]*(t+5*hash(i))+d[0]*m,cy+N[1]*(t+5*hash(i))+d[1]*m,cx+N[0]*t+d[0]*(m+e),cy+N[1]*t+d[1]*(m+e));c.stroke()}c.restore()})}
}
