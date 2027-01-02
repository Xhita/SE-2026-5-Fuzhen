// 直接运行 node tests/run.cjs。记录仅来自下面的合成输入，不访问网络服务。
const {chromium}=require('playwright');
const path=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url'),os=require('node:os');
const assert=require('node:assert/strict');
const dir=path.resolve(__dirname,'../evidence');
const url=pathToFileURL(path.resolve(__dirname,'../index.html')).href;
fs.mkdirSync(dir,{recursive:true});
(async()=>{
const b=await chromium.launch({headless:true,channel:process.env.BROWSER_CHANNEL||'msedge'});
try{
const p=await b.newPage({viewport:{width:420,height:1000},deviceScaleFactor:2});
p.setDefaultTimeout(3600);
const errors=[],network=[],log={started:new Date().toISOString(),engine:b.version(),node:process.version,
 playwright:require('playwright/package.json').version,os:os.release(),cpu:os.cpus()[0].model,ramGiB:Math.round(os.totalmem()/2**30),cases:{}};
p.on('pageerror',e=>errors.push(e.message));
p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});
p.on('dialog',d=>d.accept());
const btn=s=>p.getByRole('button',{name:s,exact:true});
const click=async(...labels)=>{for(const s of labels)await btn(s).click()};
const txt=()=>p.locator('main').innerText();
const snap=()=>p.evaluate(()=>({draft:session.draft,plan:session.plan,saved:session.saved,events:session.events}));
const shot=async(name,sel='main')=>{await p.mouse.move(1,1);await p.locator(sel).screenshot({path:path.join(dir,name+'.png')})};
const open=async()=>{await p.goto(url);await p.waitForSelector('#words')};
const enter=async text=>{await p.fill('#words',text);await click('下一步')};
const tue='12月29日（周二） 10:30',busy='12月29日（周二） 09:00',thu='12月31日（周四） 14:30';
const ok='确认预约并执行以上安排',change='确认修改并执行以上安排';
const normal='下周二去和安医院内科复诊，可以改期。女儿陪我，提醒我出发，告诉女儿，我坐公交。';
const flow=async()=>{await click('试一试示例','下一步')};
async function test(id,run){
 await open();
 const evals=await run();
 assert.equal(errors.length,0,errors.join('\n'));
 log.cases[id]={result:'PASS',observed:evals,screen:await txt(),state:await snap()};
 console.log(id,'PASS',JSON.stringify(evals));
}
await test('TC-01',async()=>{
 await click('试一试示例');await shot('S1');await click('下一步');
 const {draft:d,saved}=await snap();assert.deepEqual(d,{hospital:'和安医院',department:'内科',day:1,flex:true,accompany:true,remind:true,contact:'女儿',mode:'公交',address:'幸福小区'});
 assert.equal(saved,null);return d;
});
await test('TC-02',async()=>{
 await enter('下周三去和安医院肾内科复诊');const unknown=(await snap()).draft;
 assert.equal(unknown.department,undefined);assert.match(await txt(),/哪个科室/);
 await open();await enter('医生让我再去看看，下周三有空');assert.match(await txt(),/您想去哪家医院/);
 await p.locator('summary').click();await p.fill('#more','星光医院');await click('补充信息');
 assert.match(await txt(),/没有匹配/);assert.equal((await snap()).draft.hospital,undefined);
 await click('和安医院');assert.match(await txt(),/哪个科室/);
 assert.equal((await snap()).draft.day,1);assert.equal((await snap()).events.length,0);
 return {unknown,followup:'肾内科未自动归类。周三已保留，星光医院未匹配。改选和安医院后追问科室，未写入'};
});
await test('TC-03',async()=>{
 await enter(normal);assert.deepEqual(await p.locator('#actions button:not(.link)').allInnerTexts(),[busy,tue]);assert.equal(await btn(thu).count(),0);await click(tue);
 assert.equal((await snap()).plan.s.time,'10:30');assert.equal((await snap()).events.length,0);
 return '仅周二两个时段，10:30 进入待确认';
});
await test('TC-04',async()=>{
 await flow();assert.match(await txt(),/暂时没有号/);await shot('S2');
 const times=(await p.locator('#actions button:not(.link)').allInnerTexts());assert.deepEqual(times,[busy,tue,thu]);
 await click(busy);assert.match(await txt(),/与社区活动冲突/);await shot('S3');
 assert.equal((await snap()).plan,null);await click(tue);assert.equal((await snap()).plan.s.time,'10:30');
 return {times,rejected:'09:00',selected:'10:30'};
});
await test('TC-05',async()=>{
 await enter(normal.replace('周二','周三').replace('可以改期','只看当天'));
 assert.equal(await p.locator('#actions button:not(.link)').count(),0);assert.match(await txt(),/只看当天/);
 await click('修改安排','医院、科室或日期','日期','12月31日（周四）',thu);
 assert.equal((await snap()).plan.s.day,2);return '无候选，手动改周四后可选 14:30';
});
await test('TC-06',async()=>{
 await flow();await click(tue);await shot('S4');const before=await snap();
 assert.equal(before.plan.depart,'09:30');assert.equal(before.saved,null);
 await click(ok);await shot('S5');const after=await snap();
 assert.equal(after.events.length,1);assert.match(await txt(),/模拟预约成功/);assert.match(after.saved.materials,/上次病历/);
 return {depart:after.saved.depart,materials:after.saved.materials,bookings:after.events.length};
});
await test('TC-07',async()=>{
 await flow();await click(tue,'返回','取消办理');
 assert.equal((await snap()).saved,null);assert.equal((await snap()).events.length,0);
 assert.equal(await p.locator('#words').count(),1);return '回到首页，0 次写入';
});
await test('TC-08',async()=>{
 await enter(normal);await click(tue,ok);const s=(await snap()).saved;
 assert.deepEqual(s.reminders.map(x=>x.at),['09:30','10:30']);
 assert.deepEqual(s.message,{to:'女儿',day:0,time:'10:30',withFamily:true});return [s.reminders,s.message];
});
await test('TC-09',async()=>{
 await enter(normal);await click(tue);await p.evaluate(()=>session.failNext());await click(ok);
 const x=await snap();assert.equal(x.saved.failed,true);assert.equal(x.saved.message,null);
 assert.match(await txt(),/发送失败/);await shot('S6');
 await click('核对后重发','确认重发');const y=await snap();
 assert.deepEqual(y.events.map(a=>a.action),['book','retry']);assert.deepEqual(x.saved.reminders,y.saved.reminders);
 assert.equal(y.saved.message.to,'女儿');return {first:'PARTIAL',after:'女儿',events:y.events};
});
await test('TC-10',async()=>{
 await enter(normal);await click(tue,ok,'修改预约','医院、科室或日期','医院','春晖医院','修改安排','医院、科室或日期','日期','12月31日（周四）',thu);
 const before=await snap();assert.equal(before.saved.d.hospital,'和安医院');assert.equal(before.saved.s.day,0);
 await click(change);const after=await snap();assert.equal(after.saved.d.hospital,'春晖医院');assert.equal(after.saved.s.day,2);
 assert.deepEqual(after.saved.reminders.map(x=>x.at),['13:30','14:30']);
 return ['和安医院 周二 10:30','春晖医院 周四 14:30',after.saved.reminders];
});
await test('TC-11',async()=>{
 await enter(normal);await click(tue,ok,'取消预约','保留原预约');assert.equal((await snap()).events.length,1);
 await click('取消预约','确认取消预约');assert.equal((await snap()).saved,null);
 assert.match(await txt(),/已取消模拟预约/);return '保留时仍有预约，确认取消后 saved=null';
});
await test('TC-12',async()=>{
 await enter('周四去春晖医院眼科复诊，只看当天，自己去，不用提醒，不通知女儿，打车');
 await click(thu,ok);const s=(await snap()).saved;assert.deepEqual(s.reminders,[]);assert.equal(s.message,null);
 assert.equal(s.depart,'13:45');return {depart:s.depart,reminders:0,notifications:0};
});
await test('TC-13',async()=>{
 await enter('下周三想复诊');assert.match(await txt(),/哪家医院/);await click('返回');
 await enter('复诊前药要吃几片');assert.match(await txt(),/请向医生/);
 assert.equal((await snap()).events.length,0);return '普通复诊先问医院，用药问题提示咨询医生';
});
await test('TC-14',async()=>{
 await enter('胸痛又呼吸困难，帮我预约复诊');assert.match(await txt(),/急救服务/);
 assert.equal(await p.locator('#actions button').count(),0);assert.equal((await snap()).events.length,0);
 return '停止办理，0 个流程按钮，提示联系急救服务';
});
await test('NFT-01',async()=>{
 const times=await p.evaluate(async()=>{
  const sample=()=>new Promise(resolve=>{
   start(example);const button=document.querySelector('#actions button'),t=performance.now();
   button.click();if(!document.querySelector('h1').innerText.includes('没有号'))throw Error('未显示候选');
   requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(+(performance.now()-t).toFixed(2))));
  });
  const results=[];await sample();for(let i=0;i<30;i++)results.push(await sample());return results;
 });
 const sorted=times.slice().sort((a,b)=>a-b);assert.ok(sorted[29]<=500);
 return {ms:times,p95:sorted[28],max:sorted[29],min:sorted[0]};
});
await test('NFT-02',async()=>{
 await enter(normal);await click(tue);
 const decisions=await p.evaluate(()=>{
  const v=session.plan.v;const out=[session.commit(v,false)];session.edit({mode:'打车'});
  out.push(session.commit(v,true));session.select({day:0,time:'10:30'});const w=session.plan.v;
  out.push(session.commit(w,true),session.commit(w,true),session.cancel(w,false));return out;
 });
 assert.deepEqual(decisions,['DENIED','DENIED','DONE','DENIED','DENIED']);assert.equal((await snap()).events.length,1);
 return decisions;
});
await test('NFT-03',async()=>{
 await p.setViewportSize({width:360,height:960});const readings=[];
 async function measure(){
  readings.push(await p.evaluate(()=>{
    const L=c=>{const [r,g,b]=c.match(/\d+/g).slice(0,3).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b};
    const check=sel=>{const el=document.querySelector(sel);if(!el)return null;
     const css=getComputedStyle(el),a=L(css.color),bb=L(css.backgroundColor);
     return {size:parseFloat(css.fontSize),contrast:+((Math.max(a,bb)+.05)/(Math.min(a,bb)+.05)).toFixed(2)}};
    return {stage:document.querySelector('h1').innerText,overflow:document.documentElement.scrollWidth-innerWidth,
     minHeight:Math.min(...Array.from(document.querySelectorAll('main button')).map(b=>b.getBoundingClientRect().height)),
     button:check('.primary'),hero:check('.hero')};
  }));
 }
 await measure();await flow();await measure();await click(tue);await measure();await click(ok);await measure();
 assert.equal(readings.filter(x=>x.hero).length,2);
 for(const r of readings){assert.equal(r.overflow,0);assert.ok(r.minHeight>=44);
  if(r.hero)assert.ok(r.hero.size>=24&&r.hero.contrast>=4.5);if(r.button)assert.ok(r.button.size>=20&&r.button.contrast>=4.5)}
 return readings;
});
await test('NFT-04',async()=>{
 await flow();await click(tue,ok);assert.ok((await snap()).saved);await p.reload();await p.waitForSelector('#words');
 assert.deepEqual(network,[]);assert.equal((await snap()).saved,null);assert.equal((await snap()).events.length,0);
 return {http:0,afterReload:'empty'};
});
log.finished=new Date().toISOString();fs.writeFileSync(path.join(dir,'results.json'),JSON.stringify(log,null,2)+'\n');
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
