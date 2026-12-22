const {chromium}=require('playwright');const fs=require('fs'),path=require('path');
module.exports=async(files,W=1920,H=1080)=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:400,height:300}});p.on('pageerror',e=>console.log('ERR',e.message));p.on('console',m=>console.log(m.text()));
await p.setContent(`<canvas id=c width=${W} height=${H}></canvas>`);for(const f of files)await p.addScriptTag({content:fs.readFileSync(path.join(__dirname,f),'utf8')});return{b,p}};
