const go=require('./shot.cjs'),fs=require('fs');(async()=>{const W=2480,H=1500,{b,p}=await go(['pen.js','fig.js','low.js','props.js','hands.js','head.js','logo.js','logo2.js','close.js','cuts.js','throw.js'],W,H);
const u=await p.evaluate(([W,H])=>{const s=new Pen(document.getElementById('c').getContext('2d'),W,H),c=s.c;const cw=W/4;[['O','Сейчас'],['A','1. Спокойный профиль'],['B','2. Дерзкий, короткие вихры'],['C','3. Вполоборота, видно оба глаза']].forEach(([v,n],i)=>{HEAD=v;const x0=i*cw;c.save();c.beginPath();c.rect(x0+20,90,cw-40,H-110);c.clip();
 const fig=(x,y,S,ha,o,full)=>{const pz={by:0,lean:4,head:0,R:{t:5,k:7,f:0},L:{t:-6,k:4,f:0},aR:{u:-2,e:16},aL:{u:4,e:16}},P=joints(pz,[x,y+190*S],S);P.ha=ha;P.aR.hd={k:'D'};if(full){drawArm(s,P.aL,S,500,1);drawLeg(s,P.L,S,100,1);drawLeg(s,P.R,S,200,0)}drawTorso(s,P,S,300,0);drawHood(s,P,S,340,0);drawHead2(s,P,S,360,o);if(full)drawArm(s,P.aR,S,560,0)};
 c.save();c.beginPath();c.rect(x0+20,90,cw-40,760);c.clip();fig(x0+cw*.46,640,4.1,-4,{});c.restore();
 c.save();c.beginPath();c.rect(x0+20,880,cw*.56,H-900);c.clip();fig(x0+cw*.27,1210,2.3,-7,{mo:.7,br:1});c.restore();
 fig(x0+cw*.76,1035,.86,-4,{mo:.4},1);c.restore();
 c.fillStyle='#23262c';c.font='500 32px Onest, Arial';c.fillText(n,x0+40,62);if(i){c.fillStyle='#d9dde0';c.fillRect(x0,30,2,H-60)}});return document.getElementById('c').toDataURL()},[W,H]);
fs.writeFileSync('out/lica.png',Buffer.from(u.split(',')[1],'base64'));await b.close()})();
