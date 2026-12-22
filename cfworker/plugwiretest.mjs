import * as cp from './codepuzzle.mjs';
const { connectPlug, connectAll, validateDress, sealBlock, verifySeal, PLUG, PLUG_LINES } = cp;
let pass=0, fail=0; const t=(n,c)=>{c?pass++:fail++; if(!c)console.log('FAIL',n)};
const ev=(s)=>({ok:true,evidence:s});
const mk=(name)=>({name,in:['order'],out:['app'],status:'ready',test:'x',version:1,edge:{plug:PLUG,error:'wall'}});
const names=['Shop part','Snake game part','Data part'];
const boxes=names.map(n=>{const b=sealBlock(mk(n));return{name:n,block:b,seal:b.seal,check:()=>ev(n+' ok')}});
const hashes=boxes.map(b=>b.seal.hash).join(',');
// separate wire ledhu: createControlWire export asalu ledhu
t('separate wire route ledhu', !('createControlWire' in cp));
// plug lone status+dress lines
const all=connectAll(boxes);
t('connectAll ok', all.ok && all.plugs.length===3);
t('plug lines status+dress', all.plugs.every(p=>p.plug===PLUG && PLUG_LINES.includes('status') && PLUG_LINES.includes('dress') && p.lines.join()===PLUG_LINES.join()));
let sit=await all.refreshStatus();
t('situation plug dwara all green', names.every(n=>sit.includes('🟢 '+n)));
// anni dress prathi plug dwara, seal/engine alage
let r=all.setAllDress({colour:'#FF0000',font:'Anton',size:20});
t('setAllDress plugs dwara', r.ok && names.every(n=>all.plug(n).dress().colour==='#ff0000'&&all.plug(n).dress().font==='Anton'));
t('seals unchanged', all.sealsOk() && boxes.map(b=>b.seal.hash).join(',')===hashes && boxes.every(b=>verifySeal(b.block,b.seal)));
sit=await all.refreshStatus();
t('engine green alage dress tarvatha', names.every(n=>sit.includes('🟢 '+n)));
// individual plug dress, vere boxes maaraledhu
r=all.plug('Snake game part').setDress({colour:'#00ff00',size:24});
t('individual plug dress', r.ok && all.plug('Snake game part').dress().colour==='#00ff00');
t('vere boxes maaraledhu', all.plug('Shop part').dress().colour==='#ff0000' && all.plug('Data part').dress().size===20);
// tappu setting wall, okka box kuda maaradhu
for (const bad of [{colour:'red;evil'},{font:'ComicSans'},{size:999},{version:99},{code:'hack'},{},null,'x']) {
  const before=JSON.stringify(names.map(n=>all.plug(n).dress()));
  const rr=all.setAllDress(bad);
  t('bad setting wall '+JSON.stringify(bad), !rr.ok && rr.wall && JSON.stringify(names.map(n=>all.plug(n).dress()))===before);
}
t('bad individual wall', !all.plug('Shop part').setDress({size:-5}).ok);
t('unknown plug null', all.plug('Ledhu part')===null);
// plug match kaakapothe connect ledhu
t('wrong plug wall', !connectPlug({name:'X',block:{edge:{plug:'vere'}}}).ok);
t('no block wall', !connectPlug({name:'X'}).ok);
t('connectAll wrong plug wall', !connectAll([{name:'X',block:{edge:{plug:'vere'}}}]).ok);
// status plug line: working/wall, tappu status wall
t('status working', all.plug('Data part').setStatus('working').ok && all.situation().includes('🟡 Data part'));
t('status wall', all.plug('Data part').setStatus('wall').ok && all.situation().includes('⛔ Data part'));
t('bad status wall', !all.plug('Data part').setStatus('super').ok);
// broken box red, manchi green (evidence lekunda green ledhu)
const boxes2=[{name:'Good part',block:sealBlock(mk('Good')),check:()=>ev('ok')},
  {name:'Bad part',block:sealBlock(mk('Bad')),check:()=>({ok:false})}];
boxes2.forEach(b=>b.seal=b.block.seal);
const all2=connectAll(boxes2);
sit=await all2.refreshStatus();
t('broken red good green', sit.includes('🟢 Good part') && sit.includes('🔴 Bad part'));
t('validateDress ok', validateDress({colour:'#ABCDEF'}).clean.colour==='#abcdef');
t('seals final unchanged', boxes.map(b=>b.seal.hash).join(',')===hashes);
console.log(`plugwire ${pass}/${pass+fail} pass`);
process.exit(fail?1:0);
