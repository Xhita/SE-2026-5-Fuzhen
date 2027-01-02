'use strict';
// 固定演示周。所有名称、地址、联系人与号源均为虚构。
const Catalog = {
  hospitals:['和安医院','春晖医院'], departments:['内科','眼科'],
  dates:['12月29日（周二）','12月30日（周三）','12月31日（周四）'],
  slots:[['09:00','10:30'],[],['14:30']], contacts:['女儿','儿子'],
  address:'幸福小区', minutes:{公交:40,打车:25}, buffer:20,
  busy:[{day:0,from:'08:45',to:'09:30',title:'社区活动'}]
};
const C=Catalog;
const fields=[
  ['hospital','您想去哪家医院？',C.hospitals],['department','您要看哪个科室？',C.departments],
  ['day','您想哪天复诊？',C.dates],['flex','当天没号，可以看看其他日期吗？',['可以','只看当天']],
  ['accompany','需要家人陪您去吗？',['需要陪同','自己去']],
  ['remind','需要复诊和出发提醒吗？',['需要提醒','不用提醒']],
  ['contact','需要把安排告诉谁？',['不通知',...C.contacts]],
  ['mode','从幸福小区怎么出发？',['公交','打车']]
];
const materials='身份证、医保卡、上次病历和检查单';
function parse(text){
  if(/喘不上气|呼吸困难|昏迷|胸痛|胸口剧痛|意识不清|大出血|急救|晕倒/.test(text))return {stop:'urgent'};
  if(/剂量|吃几|服几|几片|吃什么药|吃啥药|用药|开药|换药|停药|诊断|什么病|化验|解读|报告.*意思|治疗方案|怎么治|检查结果|推荐.*药|药量/.test(text))return {stop:'medical'};
  const data={};
  const unique=(k,a)=>{const hits=a.filter(v=>text.includes(v));if(hits.length===1)data[k]=hits[0]};
  unique('hospital',C.hospitals);unique('department',C.departments);
  // 仅识别明确独立的科室名。不能把“肾内科”按子串归入“内科”。
  if(data.department){
    const prefix=text.slice(0,text.indexOf(data.department));
    if(!/(^|医院|复诊|复查|挂|看|去|到|选|约|的|是|在|[，。 、：,\s])$/.test(prefix)||
       /内科门诊部|内科以外|眼科以外/.test(text))delete data.department;
  }
  const days=[/下周二|周二|星期二|12月29[日号]?/,/下周三|周三|星期三|12月30[日号]?/,/下周四|周四|星期四|12月31[日号]?/];
  const matched=days.map((r,i)=>r.test(text)?i:-1).filter(i=>i>=0);
  if(matched.length===1 && !/这周|上周|下下周|本周/.test(text))data.day=matched[0];
  if(/只看当天|不换日期|不能改期/.test(text))data.flex=false;
  else if(/可以改期|可以换天|其他日期也行/.test(text))data.flex=true;
  if(/自己去|不用陪|不需要陪|不陪同/.test(text))data.accompany=false;
  else if(/陪我|需要陪同|来陪/.test(text))data.accompany=true;
  if(/不.{0,2}提醒|别提醒/.test(text))data.remind=false;
  else if(/提醒我|需要提醒/.test(text))data.remind=true;
  if(/不.{0,2}通知|别告诉|不要告诉|不用告诉/.test(text))data.contact='不通知';
  else if(/通知|告诉|发给/.test(text))unique('contact',C.contacts);
  unique('mode',Object.keys(C.minutes));
  return {intent:/复诊|复查|再去看看|挂号|再看|约号|再去医院/.test(text),data};
}
const clock=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
const fmt=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
const Tools={
  query(d){
    if(!C.hospitals.includes(d.hospital)||!C.departments.includes(d.department)||!C.slots[d.day])return [];
    const list=C.slots[d.day].length||!d.flex?[d.day]:[0,2];
    return list.flatMap(day=>C.slots[day].map(time=>({day,time})));
  },
  conflict(s){return C.busy.find(b=>b.day===s.day && clock(s.time)<clock(b.to) && clock(s.time)+30>clock(b.from))},
  route(d,s){
    if(!Object.hasOwn(C.minutes,d.mode)||d.address!==C.address)throw Error('BAD_ROUTE');
    return fmt(clock(s.time)-C.minutes[d.mode]-C.buffer);
  },
  calendar(plan){return plan.d.remind?[plan.depart,plan.s.time].map(at=>({day:plan.s.day,at})):[]},
  notify(plan,fail){
    if(plan.d.contact==='不通知')return null;
    if(fail)throw Error('SEND_FAILED');
    return {to:plan.d.contact,day:plan.s.day,time:plan.s.time,withFamily:plan.d.accompany};
  }
};
function blank(){return {address:C.address}}
function createSession(){
 let draft=blank(),plan=null,saved=null,events=[],version=0,fail=false;
 function edit(changes){
   draft={...draft,...changes};plan=null;version++;
 }
 function resume(){draft=saved?{...saved.d,day:saved.s.day}:blank();plan=null;version++}
 function select(s){
   if(fields.some(([k])=>draft[k]===undefined))return 'MISSING';
   if(!Tools.query(draft).some(t=>t.day===s.day&&t.time===s.time))return 'NO_SLOT';
   if(Tools.conflict(s))return 'BUSY';
   plan={v:++version,d:{...draft},s:{...s},depart:Tools.route(draft,s),materials};
   return 'REVIEW';
 }
 function commit(v,yes){
   if(!yes||!plan||v!==plan.v)return 'DENIED';
   if(Tools.conflict(plan.s))return 'BUSY';
   const entry={...plan,reminders:Tools.calendar(plan),message:null};
   try{entry.message=Tools.notify(plan,fail)}
   catch(e){if(e.message!=='SEND_FAILED')throw e;fail=false;entry.failed=true}
   events.push({action:saved?'change':'book',v});
   saved=entry;plan=null;return entry.failed?'PARTIAL':'DONE';
 }
 function retry(v,yes){
   if(!yes||!saved?.failed||v!==saved.v)return 'DENIED';
   saved.message=Tools.notify(saved,false);saved.failed=false;
   events.push({action:'retry',v});return 'DONE';
 }
 function cancel(v,yes){
   if(!yes||!saved||saved.v!==v)return 'DENIED';
   events.push({action:'cancel',v});saved=null;resume();return 'CANCELLED';
 }
 function clearDraft(){draft=blank();plan=null;version++}
 return {edit,select,commit,retry,cancel,resume,clearDraft,failNext:()=>{fail=true},
   get draft(){return structuredClone(draft)},get plan(){return structuredClone(plan)},
   get saved(){return structuredClone(saved)},get events(){return structuredClone(events)}};
}
