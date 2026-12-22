import { assembleGreen, greenListText, PLUG } from './codepuzzle.mjs';
let pass=0, fail=0; const t=(n,c)=>{c?pass++:fail++; if(!c)console.log('FAIL',n)};
const good={name:'shop-app',in:['order'],out:['app'],status:'ready',test:'x',version:1,edge:{plug:PLUG,error:'wall'}};
const wrong={...good,name:'wrong-block',edge:{plug:'vere-plug',error:'wall'}};
const ev=(s)=>({ok:true,evidence:s});
// anni green + evidence + workflow -> ready
let r=await assembleGreen(
  [{name:'Shop part',block:good,check:()=>ev('shop checklist pass')},{name:'Game part',block:good,check:()=>ev('game checklist pass')}],
  {plan:['Shop part','Game part'],workflowCheck:()=>ev('open->action->result pass')});
t('all green ready', r.ready && r.steps.every(s=>s.ok && s.evidence));
// deliberate wrong block -> red stop
let reached=false;
r=await assembleGreen([{name:'Shop part',block:good,check:()=>ev('ok')},{name:'Wrong part',block:wrong,check:()=>ev('ok')},{name:'Game part',block:good,check:()=>{reached=true;return ev('ok')}}]);
t('wrong block red', !r.ready && r.red==='Wrong part');
t('stop at red, next not checked', !reached);
// FAKE GREEN: bare true, evidence ledhu -> red
r=await assembleGreen([{name:'Shop part',block:good,check:()=>true}]);
t('fake green bare true red', !r.ready && r.red==='Shop part');
// FAKE GREEN: broken block green claim -> red (check fail)
r=await assembleGreen([{name:'Broken part',block:good,check:()=>({ok:false,evidence:'checklist fail'})}]);
t('broken block red', !r.ready);
// NO CACHED GREEN: mundhu green, kottha block add chesaka mundhu block break -> red, ready ledhu
let broken=false;
r=await assembleGreen([
  {name:'Shop part',block:good,check:()=>broken?{ok:false,evidence:'regression fail'}:ev('shop ok')},
  {name:'Game part',block:good,check:()=>{broken=true;return ev('game ok')}}]);
t('regression mundhu green ippudu red', !r.ready && r.red==='Shop part' && r.steps[0].ok===false);
// check counts: regression valla mundhu check multiple times run avvali
let count=0;
r=await assembleGreen([
  {name:'A part',check:()=>{count++;return ev('a')}}, {name:'B part',check:()=>ev('b')}, {name:'C part',check:()=>ev('c')}]);
t('no cached green recheck count>=3', r.ready && count>=3);
// workflow order tappu -> red, checks start kaavu
let ran=false;
r=await assembleGreen([{name:'Game part',check:()=>{ran=true;return ev('x')}},{name:'Shop part',check:()=>ev('y')}],
  {plan:['Shop part','Game part']});
t('workflow order red', !r.ready && r.red==='Workflow part' && !ran);
// final workflow end-to-end fail -> red ready ledhu
r=await assembleGreen([{name:'Shop part',check:()=>ev('ok')}],
  {plan:['Shop part'],workflowCheck:()=>({ok:false,evidence:'open->action fail'})});
t('final workflow fail red', !r.ready && r.red==='Workflow part');
// workflow evidence lekunda green ledhu
r=await assembleGreen([{name:'Shop part',check:()=>ev('ok')}],{workflowCheck:()=>({ok:true})});
t('workflow no evidence red', !r.ready);
// throw -> red, leak ledhu
r=await assembleGreen([{name:'Boom part',check:()=>{throw new Error('secret stack')}}]);
t('throw red no leak', !r.ready && !JSON.stringify(r).includes('secret'));
// empty -> ready kaadhu
r=await assembleGreen([]);
t('empty not ready', !r.ready);
// green list text
t('green list', greenListText([{name:'A',ok:true},{name:'B',ok:false}])==='🟢 A\n🔴 B');
console.log(`greengate ${pass}/${pass+fail} pass`);
process.exit(fail?1:0);
