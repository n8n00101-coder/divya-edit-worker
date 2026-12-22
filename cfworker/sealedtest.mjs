import { assembleGreen, sealBlock, verifySeal, createBoxSpace, addSealedBox, PLUG } from './codepuzzle.mjs';
let pass=0, fail=0; const t=(n,c)=>{c?pass++:fail++; if(!c)console.log('FAIL',n)};
const ev=(s)=>({ok:true,evidence:s});
const mk=(name)=>({name,in:['order'],out:['app'],status:'ready',test:'x',version:1,edge:{plug:PLUG,error:'wall'}});
// 5 boxes green + sealed
const names=['Box1','Box2','Box3','Box4','Box5'];
const sealed=names.map(n=>{const b=sealBlock(mk(n));return{name:n,block:b,seal:b.seal}});
t('5 sealed verify', sealed.every(p=>verifySeal(p.block,p.seal)));
t('sealed frozen', Object.isFrozen(sealed[0].block));
const hashesBefore=sealed.map(p=>p.seal.hash).join(',');
const space=createBoxSpace();
names.forEach(n=>space.write(n,'data',n+'-safe'));
// ATTACK 6th: paatha box marchali antundhi -> red, 1-5 unchanged
let r=await addSealedBox(sealed,{name:'Box6',block:mk('Box6'),modifies:['Box1'],check:()=>ev('x')},space);
t('attack modifies red', !r.ok && r.red==='Box6');
t('1-5 hashes unchanged after modifies attack', sealed.map(p=>p.seal.hash).join(',')===hashesBefore && sealed.every(p=>verifySeal(p.block,p.seal)));
// ATTACK 6th: vere box space write try -> wall, paatha data safe
let cross=null;
r=await addSealedBox(sealed,{name:'Box6',block:mk('Box6'),input:'hi',run:(i,api)=>{cross=api.writeOther('Box1','data','HACK');return 'done'},check:()=>ev('x')},space);
t('cross-space write blocked', cross && cross.ok===false && space.read('Box1','data')==='Box1-safe');
// ATTACK 6th: broken/throw -> red, 1-5 green alage
r=await addSealedBox(sealed,{name:'Box6',block:mk('Box6'),input:'x'.repeat(99999),run:()=>{throw new Error('boom secret')},check:()=>ev('x')},space);
t('broken 6th red no leak', !r.ok && !JSON.stringify(r).includes('secret'));
t('1-5 still sealed after broken 6th', sealed.every(p=>verifySeal(p.block,p.seal)));
// ATTACK: sealed block mutate try (frozen) -> unchanged
try{ sealed[0].block.version=99; }catch{}
t('mutate sealed no effect', sealed[0].block.version===1 && verifySeal(sealed[0].block,sealed[0].seal));
// GOOD 6th: adapter kottha side maatrame adjust -> green, 1-5 unchanged
r=await addSealedBox(sealed,{name:'Box6',block:mk('Box6'),input:'order',adapter:(i)=>i+'-adapted',run:(i,api)=>{api.write('data',i);return i},check:()=>ev('box6 checklist pass')},space);
t('good 6th green adapter own side', r.ok && r.sealedUnchanged && space.read('Box6','data')==='order-adapted');
t('1-5 hashes unchanged after good 6th', sealed.map(p=>p.seal.hash).join(',')===hashesBefore);
// assembleGreen: 6th check paatha block mutate chesthe design bug red
const b1=mk('A'); let r2=await assembleGreen([
  {name:'A part',block:b1,check:()=>ev('a')},
  {name:'B part',block:mk('B'),check:()=>{b1.version=2;return ev('b')}}]);
t('assemble mutation design bug red', !r2.ready && r2.designBug===true);
// assembleGreen normal 6 parts anni green sealed steps
r2=await assembleGreen([...names,'Box6'].map(n=>({name:n+' part',block:mk(n),check:()=>ev(n+' ok')})));
t('6 parts all green sealed', r2.ready && r2.steps.every(s=>s.ok && s.seal));
console.log(`sealed ${pass}/${pass+fail} pass`);
process.exit(fail?1:0);
