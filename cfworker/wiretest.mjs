import { createControlWire, validateDress, sealBlock, verifySeal, PLUG } from './codepuzzle.mjs';
let pass=0, fail=0; const t=(n,c)=>{c?pass++:fail++; if(!c)console.log('FAIL',n)};
const ev=(s)=>({ok:true,evidence:s});
const mk=(name)=>({name,in:['order'],out:['app'],status:'ready',test:'x',version:1,edge:{plug:PLUG,error:'wall'}});
const names=['Shop part','Snake game part','Data part'];
const boxes=names.map(n=>{const b=sealBlock(mk(n));return{name:n,block:b,seal:b.seal,check:()=>ev(n+' ok')}});
const hashes=boxes.map(b=>b.seal.hash).join(',');
const wire=createControlWire(boxes);
// situation wire dwara: check pass green list
let sit=await wire.refreshStatus();
t('situation all green', names.every(n=>sit.includes('🟢 '+n)));
// oka wire change anni boxes dress marchindhi, engine green/seal alage
let r=wire.setAll({colour:'#FF0000',font:'Anton',size:20});
t('wire setAll ok', r.ok && names.every(n=>wire.dress(n).colour==='#ff0000'&&wire.dress(n).font==='Anton'&&wire.dress(n).size===20));
t('seals unchanged after setAll', wire.sealsOk() && boxes.map(b=>b.seal.hash).join(',')===hashes && boxes.every(b=>verifySeal(b.block,b.seal)));
sit=await wire.refreshStatus();
t('engine green alage after dress change', names.every(n=>sit.includes('🟢 '+n)));
// individual box change vere boxes maaraledhu
r=wire.setBox('Snake game part',{colour:'#00ff00',size:24});
t('individual box dress', r.ok && wire.dress('Snake game part').colour==='#00ff00' && wire.dress('Snake game part').size===24);
t('vere boxes maaraledhu', wire.dress('Shop part').colour==='#ff0000' && wire.dress('Data part').size===20 && wire.dress('Snake game part').font==='Anton');
// bad settings wall, dress maaraledhu, box padaledhu
for (const bad of [{colour:'red;evil'},{colour:'javascript:x'},{font:'ComicSans'},{size:999},{size:2},{version:99},{code:'hack'},{},null,'x']) {
  const before=JSON.stringify(wire.dress('Shop part'));
  const rr=wire.setAll(bad);
  t('bad setting wall '+JSON.stringify(bad), !rr.ok && rr.wall && JSON.stringify(wire.dress('Shop part'))===before);
}
t('bad individual wall', !wire.setBox('Shop part',{size:-5}).ok && wire.dress('Shop part').size===20);
t('unknown box wall', !wire.setBox('Ledhu part',{size:18}).ok && wire.dress('Ledhu part')===null);
// status wire: working/wall/red kanipinchali, tappu status wall
t('status working', wire.setStatus('Data part','working').ok && wire.situation().includes('🟡 Data part'));
t('status wall', wire.setStatus('Data part','wall').ok && wire.situation().includes('⛔ Data part'));
t('bad status wall', !wire.setStatus('Data part','super').ok);
// broken box check red, vere green alage
const boxes2=[{name:'Good part',block:sealBlock(mk('Good')),check:()=>ev('ok')},
  {name:'Bad part',block:sealBlock(mk('Bad')),check:()=>({ok:false})}];
boxes2.forEach(b=>b.seal=b.block.seal);
const wire2=createControlWire(boxes2);
sit=await wire2.refreshStatus();
t('broken red good green', sit.includes('🟢 Good part') && sit.includes('🔴 Bad part'));
// dress validate clean shape
t('validateDress ok', validateDress({colour:'#ABCDEF'}).clean.colour==='#abcdef');
t('seals final unchanged', boxes.map(b=>b.seal.hash).join(',')===hashes);
console.log(`wire ${pass}/${pass+fail} pass`);
process.exit(fail?1:0);
