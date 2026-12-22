// Voice-control box rig — green gate evidence. Phone proof kaadhu.
import { voiceIntent, createVoiceSession, VOICE_BLOCK } from './voicecontrol.mjs';
import { validateBlock, assembleGreen, connectPlug, sealBlock, verifySeal } from './codepuzzle.mjs';

let pass = 0, fail = 0;
const t = (name, cond) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };

// Block contract + plug + seal
t('block contract', validateBlock(VOICE_BLOCK).length === 0);
const sealed = sealBlock(VOICE_BLOCK);
const plug = connectPlug({ name: 'Voice control part', block: sealed, seal: sealed.seal, check: () => ({ ok: true, evidence: 'rig' }) });
t('plug status+dress', plug.ok && typeof plug.status === 'function' && plug.setDress({ colour: '#0000ff' }).ok);
t('seal verify', verifySeal(sealed, sealed.seal));

// Intents Telugu/Romanized
t('stop intent', voiceIntent('aapeyu').intent === 'stop');
t('search intent', voiceIntent('YouTube lo telugu folk search cheyu').intent === 'search');
t('play intent', voiceIntent('first video play cheyu').intent === 'play');
t('build intent', voiceIntent('snake game app build chesi ivvu').intent === 'build-app');
t('status intent', voiceIntent('em chesthunnav').intent === 'status');
t('empty wall', voiceIntent('').ok === false);
t('unknown wall no guess', voiceIntent('xyzzy plugh').ok === false);
t('bad input safe', voiceIntent(null).ok === false && voiceIntent(12345).ok === false);

// Session flow
const s = createVoiceSession();
t('order before start wall', s.order('search cheyu').ok === false);
t('start', s.start().ok && s.state === 'listening');
const o1 = s.order('YouTube lo telugu folk latest search cheyu');
t('search executes route', o1.ok && o1.execute === true && o1.route === 'search');
t('mute', s.order('mic mute cheyu').ok && s.state === 'muted');
t('muted order wall', s.order('play cheyu').ok === false);
t('unmute', s.unmute().ok && s.state === 'listening');

// Risky confirm gate
const r1 = s.order('Amma ki message send cheyu');
t('risky needs confirm no execute', r1.ok && r1.needsConfirm && r1.execute === false);
t('unclear confirm wall', s.confirm('emantunnav').ok === false);
const r2 = s.confirm('avunu cheyu');
t('confirm executes', r2.ok && r2.execute === true && r2.intent === 'send');
const r3 = s.order('dabbu pay cheyu');
t('pay risky', r3.needsConfirm === true);
t('cancel pending', s.confirm('vaddu').execute === false);
t('confirm nothing wall', s.confirm('avunu').ok === false);

// Stop command eppudu
t('stop command', s.order('stop').ok && s.state === 'stopped');
t('after stop wall', s.order('search cheyu').ok === false);

// Green gate assembly with evidence
const g = await assembleGreen([
  { name: 'Voice control part', block: VOICE_BLOCK, check: async () => ({ ok: true, evidence: `rig ${pass} checks` }) },
], { plan: ['Voice control part'] });
t('green gate', g.ok && g.ready === true);

console.log(`voicecontroltest ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
