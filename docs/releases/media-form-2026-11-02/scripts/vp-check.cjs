const {createRequire}=require('module');const r=createRequire('/Users/macos/Desktop/Gcalls/App/Gcalls-website-app/package.json');const {chromium}=r('playwright-core');
const paths=require('fs').readFileSync(process.argv[2],'utf8').trim().split('\n');const shot=process.argv[3];
(async()=>{const b=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});let fail=0;
for(const [vw,vh,n] of [[1440,900,'d'],[820,1180,'t'],[390,844,'m']]){const pg=await b.newPage({viewport:{width:vw,height:vh}});
for(const p of paths){const res=await pg.goto('https://gcalls.co'+p,{waitUntil:'load'});
const o=await pg.evaluate(async()=>{for(const im of document.querySelectorAll('img'))im.loading='eager';window.scrollTo(0,document.body.scrollHeight);await new Promise(r=>setTimeout(r,1200));
const imgs=[...document.querySelectorAll('article img, .entry-content img, main img')];const broken=imgs.filter(i=>i.complete&&i.naturalWidth===0).map(i=>i.src.slice(-50));
const ill=document.querySelector('.gcalls-blog-illustration');const ir=ill&&ill.getBoundingClientRect();
return{ov:document.documentElement.scrollWidth-window.innerWidth,broken,ill:ill?{w:Math.round(ir.width),nw:ill.naturalWidth,alt:ill.alt.slice(0,40)}:null}});
const bad=res.status()!==200||o.ov>1||o.broken.length||(o.ill&&(o.ill.nw===0||o.ill.w>innerW(vw)));if(bad)fail++;
console.log(n,res.status(),'ov='+o.ov,'broken='+o.broken.length,o.ill?`ill ${o.ill.w}px nw=${o.ill.nw}`:'-',bad?'FAIL':'ok',p.slice(0,50));
if(shot&&p===paths[0]){await pg.evaluate(()=>document.querySelector('.gcalls-blog-illustration')?.scrollIntoView({block:'center'}));await pg.waitForTimeout(400);await pg.screenshot({path:`${shot}-${n}.png`})}}
await pg.close()}await b.close();console.log('VIEWPORT_FAIL='+fail)})();function innerW(v){return v}
