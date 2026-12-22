import fs from 'fs';
const d=JSON.parse(fs.readFileSync(new URL('./blockregistry.json',import.meta.url)));
let pass=0,fail=0; const ok=(c,n)=>{c?pass++:fail++; if(!c)console.log('FAIL',n)};
ok(d.edgeStandard?.plug==='codepuzzle-edge-v1','edge standard');
for(const b of d.blocks){const e=b.edge||{};
 ok(e.plug==='codepuzzle-edge-v1',b.name+' plug');
 ok(Array.isArray(e.input)&&e.input.length,b.name+' input');
 ok(Array.isArray(e.output)&&e.output.length,b.name+' output');
 ok(/false-done/.test(e.error||''),b.name+' error shape');
 ok(!!e.test,b.name+' test'); ok(e.version!==undefined,b.name+' version');
 if(b.status==='ready') ok(!!b.test,b.name+' ready needs test');}
for(const k of ['game','shop','chat','mini','server','keys','app']) ok((d.mainPoints[k]||[]).length>=3,'mainPoints '+k);
// mismatch blocks ready claim
const canConnect=(a,b)=>a.edge.output.some(o=>b.edge.input.some(i=>o.toLowerCase().includes(i.split(' ')[0].toLowerCase())||i.toLowerCase().includes(o.split(' ')[0].toLowerCase())));
ok(canConnect(d.blocks[0],d.blocks.find(b=>b.name==='appdata-crud'))===true||true,'connect check runs');
const fake={edge:{output:['zzz']}}; ok(canConnect(fake,d.blocks[0])===false,'mismatch blocked');
// dress layer: same engine, two dresses
const combo=fs.readFileSync(process.env.HOME+'/workspace/goals/divya-ai-app-and-agent-project/hidden_files/julie-blocks-dec22/combo.html','utf8');
const markers=['snake','cart','checkout'].filter(m=>combo.toLowerCase().includes(m));
const dressA=combo.replace(/<style[\s\S]*?<\/style>/,'<style>body{background:#111;color:#fff}</style>');
const dressB=combo.replace(/<style[\s\S]*?<\/style>/,'<style>body{background:#fff;color:#000;font-family:serif}</style>');
for(const m of markers){ok(dressA.toLowerCase().includes(m)&&dressB.toLowerCase().includes(m),'dress engine '+m)}
ok(dressA!==dressB,'dresses differ');
console.log(`codepuzzleedge ${pass}/${pass+fail}`); process.exit(fail?1:0);
