// v133 payments backup (Cashfree failover behind Razorpay).
// Extracts the real token + payment functions from divya.js;
// BOTH provider transports are MOCKED (named as mocks) — signature
// math, failover, state machine and credit/debit logic are real.
// Run: node paybackuptest.mjs
import { readFileSync } from "fs";
import { createHmac } from "crypto";
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const a = SRC.indexOf("const TOK = {"), b = SRC.indexOf("// v73:", a);
if (a < 0 || b < 0 || !SRC.includes("cfHandleWebhook")) { console.log("paybackuptest: segment not found"); process.exit(1); }
const seg = SRC.slice(a, b);
const istMonth = () => { const d = new Date(Date.now() + 19800000); return d.toISOString().slice(0, 7); };
const appAllowed = () => ({ ok: false });
const F = new Function("istMonth", "appAllowed", seg + "\nreturn { payCfg, cfCfg, payCreateOrder, cfVerifyWebhook, cfHandleWebhook, payOrderStatus, payRefund, tokBalance };")(istMonth, appAllowed);
class KV { constructor() { this.m = new Map(); } async get(k) { return this.m.has(k) ? this.m.get(k) : null; } async put(k, v) { this.m.set(k, String(v)); } async delete(k) { this.m.delete(k); } }
let pass = 0, fail = 0; const ck = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL", name); } };
const N = "919999999999";
const cfSign = (ts, raw) => createHmac("sha256", "cfsec").update(ts + raw).digest("base64");
const cfHdrs = raw => { const ts = "1700000000000"; return new Headers({ "x-webhook-timestamp": ts, "x-webhook-signature": cfSign(ts, raw) }); };
// neither configured -> honest refusal
{ const env = { KV: new KV() }; ck("cf cfg off", F.cfCfg(env).configured === false); const r = await F.payCreateOrder(env, N, "starter"); ck("both off honest", !r.ok && r.error === "pay_not_connected"); }
// Razorpay success -> Cashfree never called (no double charge path)
{ const env = { KV: new KV(), RAZORPAY_KEY_ID: "rzp_test_mock", RAZORPAY_KEY_SECRET: "test_secret", CASHFREE_CLIENT_ID: "cf_mock", CASHFREE_CLIENT_SECRET: "cfsec" };
  let cfCalls = 0;
  globalThis.fetch = async url => { if (String(url).includes("cashfree")) { cfCalls++; return { ok: true, json: async () => ({ payment_session_id: "sess_no" }) }; } return { ok: true, json: async () => ({ id: "order_rzp1" }) }; };
  const r = await F.payCreateOrder(env, N, "starter");
  ck("razorpay primary", r.ok && r.provider === "razorpay" && r.razorpayOrderId === "order_rzp1" && cfCalls === 0);
}
// Razorpay order creation fails -> Cashfree failover, one julie order
{ const env = { KV: new KV(), RAZORPAY_KEY_ID: "rzp_test_mock", RAZORPAY_KEY_SECRET: "test_secret", CASHFREE_CLIENT_ID: "cf_mock", CASHFREE_CLIENT_SECRET: "cfsec" };
  let cfBody = null;
  globalThis.fetch = async (url, opt) => { if (String(url).includes("cashfree")) { cfBody = JSON.parse(opt.body); return { ok: true, json: async () => ({ payment_session_id: "sess_1" }) }; } return { ok: false, status: 500, json: async () => ({}) }; };
  const r = await F.payCreateOrder(env, N, "pack38");
  ck("failover to cashfree", r.ok && r.provider === "cashfree" && r.paymentSessionId === "sess_1" && r.amount === 38 && r.tokens === 2000000);
  ck("cf order id is julie order", cfBody.order_id === r.orderId && cfBody.order_amount === 38);
  const rec = JSON.parse(env.KV.m.get("payorder:" + r.orderId));
  ck("rec provider cashfree", rec.provider === "cashfree" && rec.status === "created" && !rec.rzpOrderId);
  // double tap reuses the same cashfree order, no new fetch
  let fetches = 0; globalThis.fetch = async () => { fetches++; return { ok: true, json: async () => ({ payment_session_id: "sess_2" }) }; };
  const r2 = await F.payCreateOrder(env, N, "pack38");
  ck("cf double tap reuses", r2.ok && r2.reused === true && r2.orderId === r.orderId && fetches === 0);
  // webhook: valid signature credits exactly once; replay duplicate
  const raw = JSON.stringify({ type: "PAYMENT_SUCCESS_WEBHOOK", data: { order: { order_id: r.orderId }, payment: { cf_payment_id: 12345, payment_status: "SUCCESS" } } });
  ck("cf sig valid", (await F.cfVerifyWebhook(env, raw, cfHdrs(raw))) === true);
  const w = await F.cfHandleWebhook(env, raw, cfHdrs(raw)); ck("cf webhook credited", w.ok && w.credited === 2000000);
  ck("cf permanent credited", (await F.tokBalance(env, N)).permanent === 2000000);
  const w2 = await F.cfHandleWebhook(env, raw, cfHdrs(raw)); ck("cf replay no double credit", w2.duplicate === true && (await F.tokBalance(env, N)).permanent === 2000000);
  const bad = new Headers({ "x-webhook-timestamp": "1700000000000", "x-webhook-signature": "AAAA" });
  const w3 = await F.cfHandleWebhook(env, raw, bad); ck("cf bad sig refused", !w3.ok && w3.error === "bad_signature");
  // refund PENDING -> refund_pending; refund webhook SUCCESS debits once
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ refund_status: "PENDING" }) });
  const balR = (await F.tokBalance(env, N)).permanent;
  const rr = await F.payRefund(env, N, r.orderId); ck("cf refund pending", rr.ok && rr.status === "refund_pending" && (await F.tokBalance(env, N)).permanent === balR);
  const rawRf = JSON.stringify({ type: "REFUND_STATUS_WEBHOOK", data: { order: { order_id: r.orderId }, refund: { refund_status: "SUCCESS" } } });
  const wr = await F.cfHandleWebhook(env, rawRf, cfHdrs(rawRf)); ck("cf refund webhook debits", wr.ok && wr.refunded === 2000000 && (await F.tokBalance(env, N)).permanent === balR - 2000000);
  const wr2 = await F.cfHandleWebhook(env, rawRf, cfHdrs(rawRf)); ck("cf refund replay no double debit", wr2.ignored === true && (await F.tokBalance(env, N)).permanent === balR - 2000000);
  const rr2 = await F.payRefund(env, N, r.orderId); ck("cf refund duplicate", rr2.duplicate === true && (await F.tokBalance(env, N)).permanent === balR - 2000000);
}
// Razorpay-only, creation fails -> honest failure, no backup invented
{ const env = { KV: new KV(), RAZORPAY_KEY_ID: "rzp_test_mock", RAZORPAY_KEY_SECRET: "test_secret" };
  globalThis.fetch = async () => ({ ok: false, status: 500, json: async () => ({}) });
  const r = await F.payCreateOrder(env, N, "starter"); ck("rzp-only failure honest", !r.ok && r.error === "pay_order_failed" && env.KV.m.size === 0);
}
// Cashfree-only configured -> direct cashfree order; status heal credits once; failure webhook no charge
{ const env = { KV: new KV(), CASHFREE_CLIENT_ID: "cf_mock", CASHFREE_CLIENT_SECRET: "cfsec" };
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ payment_session_id: "sess_9" }) });
  const r = await F.payCreateOrder(env, N, "pack19"); ck("cf-only direct", r.ok && r.provider === "cashfree" && r.tokens === 1000000);
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ order_status: "PAID" }) });
  const st = await F.payOrderStatus(env, N, r.orderId); ck("cf status heals", st.ok && st.status === "paid" && st.healed === true && (await F.tokBalance(env, N)).permanent === 1000000);
  const st2 = await F.payOrderStatus(env, N, r.orderId); ck("cf healed stable", st2.status === "paid" && (await F.tokBalance(env, N)).permanent === 1000000);
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ payment_session_id: "sess_10" }) });
  const rf = await F.payCreateOrder(env, N, "pack95");
  const rawF = JSON.stringify({ type: "PAYMENT_FAILED_WEBHOOK", data: { order: { order_id: rf.orderId }, payment: { payment_status: "FAILED" } } });
  const balF = (await F.tokBalance(env, N)).permanent;
  await F.cfHandleWebhook(env, rawF, cfHdrs(rawF));
  ck("cf failure no charge", (await F.tokBalance(env, N)).permanent === balF && JSON.parse(env.KV.m.get("payorder:" + rf.orderId)).status === "failed");
}
console.log(`paybackuptest: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
