'use strict';
const session=createSession();
const by=id=>document.getElementById(id);
const stage=by('stage'), nav=by('nav'), dlg=document.querySelector('dialog');
by('help').onclick=()=>dlg.showModal();by('close').onclick=()=>dlg.close();
const escapeText=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const hint=t=>t?`<p class="notice">${escapeText(t)}</p>`:'';
const line=(key,value)=>`<div class="line"><dt>${key}</dt><dd>${escapeText(value)}</dd></div>`;
function button(label,fn,kind='',parent=by('actions')){
 const b=document.createElement('button'); b.type='button';b.innerText=label;b.className=kind;
 b.onclick=fn;parent.appendChild(b);
}
function page(step,title,content,back,quit=true){
 stage.innerHTML=`<div class="kicker">${step}</div><h1 tabindex="-1">${title}</h1>${content}<div class="stack" id="actions"></div>`;
 nav.replaceChildren();
 if(back)button('返回',back,'link',nav);
 if(quit)button(session.saved?'放弃修改':'取消办理',()=>abort(()=>{restore()}),'link danger',nav);
 document.querySelector('h1').focus({preventScroll:true});window.scrollTo(0,0);
}
function restore(){session.resume();if(session.saved)card();else start()}
function abort(done){
 if(window.confirm(session.saved?'放弃这次修改？原预约保持不变。':'取消本次办理？还没有提交预约。'))done();
}
const example='下周三去和安医院内科复诊，可以改期。女儿陪我，提醒我出发，告诉女儿，我坐公交。';
function start(value='',warning=''){
 page('第 1 步　说说您的安排','您想什么时候复诊？',hint(warning)+
 `<label for="words">输入您的想法，或点下方示例</label>
 <textarea id="words" rows="3" maxlength="250" placeholder="例如，下周三想去复诊。">${escapeText(value)}</textarea>`,
 session.saved?restore:null,!!session.saved);
 button('下一步',()=>understand(by('words').value.trim()),'primary');
 button('试一试示例',()=>{by('words').value=example;by('words').focus()});
 button('一步步选择',()=>askNext());
 by('actions').insertAdjacentHTML('afterend','<p class="note">练习日期为 2026 年 12 月 29 日至 31 日。请勿输入真实个人信息。</p>');
}
function understand(text){
 const r=parse(text);
 if(r.stop==='urgent'){
   session.clearDraft();
   page('紧急提示','请立即联系当地急救服务','<p class="notice">请让身边的人帮您寻求线下帮助。已停止本次办理。</p>',null,false);
   return;
 }
 if(r.stop==='medical'){
   page('服务范围','请向医生或医疗机构咨询','<p>这里只能帮您安排复诊，无法诊断、解读检查结果或指导用药。</p>',restore,false);
   return;
 }
 if(!r.intent&&!Object.keys(r.data).length)return start(text,'还没看懂您的安排。您可以点“一步步选择”。');
 session.edit(r.data);askNext();
}
function overview(d){
 return [d.hospital,d.department,C.dates[d.day]].filter(Boolean).join('　');
}
function askNext(){
 const i=fields.findIndex(([k])=>session.draft[k]===undefined);
 if(i<0)slots();else ask(i);
}
function ask(i,editing=false,warning=''){
 const [key,q,opts]=fields[i];
 const prev=()=>editing?modify():i?ask(i-1):start();
 page('第 2 步　补全安排',q,hint(warning)+`<p class="note">${overview(session.draft)||'请选择一项，也可以在下方输入。'}</p>`,prev);
 opts.forEach((label,j)=>button(label,()=>{
  const v=key==='day'?j:['flex','remind','accompany'].includes(key)?!j:label;
  session.edit({[key]:v});askNext();
 }));
 by('actions').insertAdjacentHTML('afterend','<details><summary>用文字补充</summary><textarea id="more" maxlength="250" rows="2" aria-label="补充内容"></textarea><div id="send"></div></details>');
 button('补充信息',()=>{
  const text=by('more').value.trim(),r=parse(text);
  if(r.stop)return understand(text);
  if(!Object.keys(r.data).length)return ask(i,editing,'没有匹配到选项，请按上方问题选择。');
  session.edit(r.data);askNext();
 },'primary',by('send'));
}
function slots(warn=''){
 const d=session.draft,a=Tools.query(d),empty=!C.slots[d.day].length;
 page('第 3 步　选择时间',empty?'当天暂时没有号':'请选择复诊时间',
 `<p>${overview(d)}</p>`+hint(warn||(empty?(d.flex?'其他日期有号，请您自己选。':'您只看当天。可以修改日期，或取消办理。'):'')),()=>ask(7));
 a.forEach(s=>button(C.dates[s.day]+' '+s.time,()=>{
  const code=session.select(s);
  if(code==='BUSY')return slots(s.time+' 与社区活动冲突，请选其他时间。');
  if(code!=='REVIEW')return slots('这个时段不可用，请重新选择。');
  review();
 }));
 button('修改安排',modify,'link');
}
function modify(){
 page('修改安排','您想改哪一项？','<p class="note">修改后，请重新选择时间并确认。</p>',()=>slots());
 button('医院、科室或日期',()=>group([0,1,2,3]));
 button('陪同、提醒或通知',()=>group([4,5,6]));
 button('出行方式',()=>ask(7,true));
}
function group(ids){
 page('修改安排','请选择要改的内容','',modify);
 const names=['医院','科室','日期','是否接受其他日期','家属陪同','日程提醒','通知对象'];
 ids.forEach(i=>button(names[i],()=>ask(i,true)));
}
function summary(p,done){
 const d=p.d,when=C.dates[p.s.day]+' '+p.s.time;
 const reminder=done?(p.reminders.length?'已建 '+p.reminders.map(r=>r.at).join('、'):'未创建'):(d.remind?'将创建出发、复诊提醒':'不创建');
 const who=d.contact==='不通知'?'不通知':done?(p.failed?'发送失败，未送达':'已通知'+p.message.to):'将通知'+d.contact;
 return `<div class="hero">${when}</div><dl>`+
 line('医院科室',d.hospital+' '+d.department)+line('建议出发',p.depart+' 从'+d.address+'坐'+d.mode.replace('打车','出租车'))+
 line('准备材料',p.materials)+line('家属陪同',d.accompany?'需要陪同':'自己去')+
 line('日程提醒',reminder)+line('家属通知',who)+'</dl>';
}
function review(){
 const p=session.plan,changing=!!session.saved;
 const effect=(changing?'新安排会替换原预约和提醒。':'确认后才会提交模拟预约。')+
 (p.d.contact==='不通知'?'不会发送消息。':'仅发送时间和陪同需求。');
 page('第 4 步　还没有提交',changing?'请核对修改后的安排':'请核对复诊安排',summary(p,false)+`<p>${effect}</p>`,()=>slots());
 button(changing?'确认修改并执行以上安排':'确认预约并执行以上安排',()=>{
  const result=session.commit(p.v,true);
  if(['DONE','PARTIAL'].includes(result))card();else slots('安排已变，请重新选择。');
 },'primary');
 button('修改安排',modify);
}
function card(){
 const p=session.saved;
 page('办理结果　仅本次练习有效','模拟预约成功',summary(p,true)+hint(p.failed?'预约和提醒状态见上方。重发只会补发通知。':''),null,false);
 if(p.failed)button('核对后重发',()=>resend(p),'primary');
 button('修改预约',()=>{session.resume();modify()});
 button('取消预约',()=>cancelScreen(p),'danger');
}
function resend(p){
 page('重发通知','只向'+p.d.contact+'重发消息？',summary(p,true)+'<p>只发送时间和陪同需求，不会重复预约。</p>',card,false);
 button('确认重发',()=>{session.retry(p.v,true);card()},'primary');
}
function cancelScreen(p){
 page('取消预约','确定要取消这次预约吗？',summary(p,true)+'<p class="notice">将移除这次预约和提醒。已发消息无法撤回，请自行告诉家人。</p>',card,false);
 button('确认取消预约',()=>{
   if(session.cancel(p.v,true)!=='CANCELLED')return restore();
   page('办理结果','已取消模拟预约','<p>原预约和提醒已移除。</p>',null,false);button('重新办理',restore,'primary');
 },'danger');
 button('保留原预约',card);
}
start();
