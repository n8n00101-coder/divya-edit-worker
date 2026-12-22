import { assembleGreen, greenListText, PLUG } from './codepuzzle.mjs';
let pass=0, fail=0; const t=(n,c)=>{c?pass++:fail++; if(!c)console.log('FAIL',n)};
const good={name:'shop-app',in:['order'],out:['app'],status:'ready',test:'x',version:1,edge:{plug:PLUG,error:'wall'}};
const wrong={...good,name:'wrong-block',edge:{plug:'vere-plug',error:'wall'}};
// anni green -> ready
let r=await assembleGreen([{name:'Shop part',block:good,check:()=>true},{name:'Game part',block:good,check:()=>true}]);
t('all green ready', r.ready && r.steps.every(s=>s.ok));
// deliberate wrong block -> red gate stop, next part check avvakudadhu
let reached=false;
r=await assembleGreen([{name:'Shop part',block:good,check:()=>true},{name:'Wrong part',block:wrong,check:()=>true},{name:'Game part',block:good,check:()=>{reached=true;return true}}]);
t('wrong block red', !r.ready && r.red==='Wrong part');
t('stop at red, next not checked', !reached && r.steps.length===2);
// check fail -> red
r=await assembleGreen([{name:'Data part',check:()=>false}]);
t('check fail red', !r.ready && r.red==='Data part');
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
