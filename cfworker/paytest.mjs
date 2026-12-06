// v131 payments (Razorpay primary, config-gated; v5 rates).
// Extracts the real token + payment functions from divya.js;
// Razorpay transport is MOCKED (named as mock) — signature math,
// state machine and credit logic are real. Run: node paytest.mjs
import { readFileSync } from "fs";
import { createHmac } from "crypto";
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const a = SRC.indexOf("const TOK = {"), b = SRC.indexOf("// v73:", a);
if (a < 0 || b < 0 || !SRC.includes("payHandleWebhook")) { console.log("paytest: segment not found"); process.exit(1); }
const seg = SRC.slice(a, b);
const istMonth = () => { const d = new Date(Date.now() + 19800000); return d.toISOString().slice(0, 7); };
const appAllowed = () => ({ ok: false });
const F = new Function("istMonth", "appAllowed", seg + "\nreturn { payCfg, payCreateOrder, payVerifyWebhook, payHandleWebhook, payOrderStatus, payRefund, tokBalance };")(istMonth, appAllowed);
class KV { constructor() { this.m = new Map(); } async get(k) { return this.m.has(k) ? this.m.get(k) : null; } async put(k, v) { this.m.set(k, String(v)); } async delete(k) { this.m.delete(k); } async list({ prefix = "" } = {}) { return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true }; } }
let pass = 0, fail = 0; const ck = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL", name); } };
const sign = raw => createHmac("sha256", "whsec").update(raw).digest("hex");
const hdrs = raw => new Headers({ "x-razorpay-signature": sign(raw) });
// not configured -> honest refusal, no order stored
{ const env = { KV: new KV() }; ck("cfg off", F.payCfg(env).configured === false); const r = await F.payCreateOrder(env, "919999999999", "starter"); ck("not connected honest", !r.ok && r.error === "pay_not_connected"); ck("no order stored", env.KV.m.size === 0); }
// configured: order creation via MOCKED Razorpay transport
{ const env = { KV: new KV(), RAZORPAY_KEY_ID: "rzp_test_mock", RAZORPAY_KEY_SECRET: "test_secret", RAZORPAY_WEBHOOK_SECRET: "whsec" };
  let seen = null;
  globalThis.fetch = async (url, opt) => { seen = { url, opt }; return { ok: true, json: async () => ({ id: "order_mock1" }) }; };
  const r = await F.payCreateOrder(env, "919999999999", "starter");
  ck("order ok v5 starter", r.ok && r.razorpayOrderId === "order_mock1" && r.amount === 29 && r.amountPaise === 2900 && r.tokens === 2000000);
  ck("order endpoint razorpay", seen.url === "https://api.razorpay.com/v1/orders");
  ck("order stored", JSON.parse(env.KV.m.get("payorder:" + r.orderId)).status === "created");
  // webhook: valid signature credits permanent tokens exactly once
  const raw = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: "pay_mock1", order_id: "order_mock1", status: "captured" } } } });
  ck("sig valid", (await F.payVerifyWebhook(env, raw, hdrs(raw))) === true);
  const w = await F.payHandleWebhook(env, raw, hdrs(raw)); ck("webhook credited", w.ok && w.credited === 2000000);
  ck("permanent credited", (await F.tokBalance(env, "919999999999")).permanent === 2000000);
  const w2 = await F.payHandleWebhook(env, raw, hdrs(raw)); ck("replay no double credit", w2.duplicate === true && (await F.tokBalance(env, "919999999999")).permanent === 2000000);
  const bad = new Headers({ "x-razorpay-signature": "00" });
  ck("sig invalid", (await F.payVerifyWebhook(env, raw, bad)) === false);
  const w3 = await F.payHandleWebhook(env, raw, bad); ck("bad sig refused", !w3.ok && w3.error === "bad_signature");
  const r2 = await F.payCreateOrder(env, "919999999999", "free"); ck("bad pack refused", !r2.ok && r2.error === "bad_pack");
  const rp = await F.payCreateOrder(env, "919999999999", "pack19"); ck("v5 pack19", rp.ok && rp.amount === 19 && rp.tokens === 1000000);
  // double tap: second create reuses the same unpaid order, no new fetch
  let fetches = 0; globalThis.fetch = async () => { fetches++; return { ok: true, json: async () => ({ id: "order_mock2" }) }; };
  const rd1 = await F.payCreateOrder(env, "919999999999", "pack38"); const rd2 = await F.payCreateOrder(env, "919999999999", "pack38");
  ck("double tap reuses order", rd1.ok && rd2.ok && rd2.reused === true && rd2.orderId === rd1.orderId && fetches === 1);
  // timeout-then-success: status re-check sees paid and self-heals once
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ status: "paid" }) });
  const before = (await F.tokBalance(env, "919999999999")).permanent;
  const st1 = await F.payOrderStatus(env, "919999999999", rd1.orderId);
  ck("timeout-then-success heals", st1.ok && st1.status === "paid" && st1.healed === true && (await F.tokBalance(env, "919999999999")).permanent === before + 2000000);
  const st2 = await F.payOrderStatus(env, "919999999999", rd1.orderId); ck("healed status stable", st2.status === "paid" && (await F.tokBalance(env, "919999999999")).permanent === before + 2000000);
  // failure: webhook payment.failed charges nothing
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ id: "order_mock3" }) });
  const rf = await F.payCreateOrder(env, "919999999999", "pack95");
  const rawF = JSON.stringify({ event: "payment.failed", payload: { payment: { entity: { id: "pay_mock3", order_id: "order_mock3", status: "failed" } } } });
  const balF = (await F.tokBalance(env, "919999999999")).permanent;
  await F.payHandleWebhook(env, rawF, hdrs(rawF));
  ck("failure no charge", (await F.tokBalance(env, "919999999999")).permanent === balF && JSON.parse(env.KV.m.get("payorder:" + rf.orderId)).status === "failed");
  // refund path: provider processed debits permanent once; replay no-op
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ status: "processed" }) });
  const balR = (await F.tokBalance(env, "919999999999")).permanent;
  const rr = await F.payRefund(env, "919999999999", r.orderId); ck("refund success", rr.ok && rr.status === "refunded" && (await F.tokBalance(env, "919999999999")).permanent === balR - 2000000);
  const rr2 = await F.payRefund(env, "919999999999", r.orderId); ck("refund replay no double debit", rr2.duplicate === true && (await F.tokBalance(env, "919999999999")).permanent === balR - 2000000);
  // v155: attempted order + failed payment surfaces Razorpay's reason
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ id: "order_mock4" }) });
  const ra = await F.payCreateOrder(env, "919999999999", "pack190");
  globalThis.fetch = async (url) => String(url).includes("/payments") ? { ok: true, json: async () => ({ items: [{ status: "failed", error_code: "BAD_REQUEST_ERROR", error_description: "Payment could not be processed" }] }) } : { ok: true, json: async () => ({ status: "attempted" }) };
  const sta = await F.payOrderStatus(env, "919999999999", ra.orderId);
  ck("attempted failure reason surfaced", sta.ok && sta.status === "failed" && /could not be processed/.test(sta.reason || "") && JSON.parse(env.KV.m.get("payorder:" + ra.orderId)).status === "failed");
  // v192: the recorded reason survives on later reads and order=last
  // (the Plan screen's read) returns it for the user's own record
  const stAgain = await F.payOrderStatus(env, "919999999999", ra.orderId);
  ck("recorded failure reason kept", stAgain.ok && stAgain.status === "failed" && /could not be processed/.test(stAgain.reason || ""));
  const stLast = await F.payOrderStatus(env, "919999999999", "last");
  ck("last failure reason surfaced", stLast.ok && stLast.status === "failed" && stLast.orderId === ra.orderId && /could not be processed/.test(stLast.reason || ""));
}
// provider error surfaced by name (mocked Razorpay rejection)
{ const env = { KV: new KV(), RAZORPAY_KEY_ID: "rzp_test_mock", RAZORPAY_KEY_SECRET: "test_secret" };
  globalThis.fetch = async () => ({ ok: false, status: 401, json: async () => ({ error: { code: "BAD_REQUEST_ERROR", description: "Authentication failed", field: "" } }) });
  const r = await F.payCreateOrder(env, "919999999999", "pack19");
  ck("provider error named", !r.ok && r.error === "pay_order_failed" && r.provider_error.code === "BAD_REQUEST_ERROR" && r.provider_error.http === 401 && r.key_source === "env");
  ck("no order stored on provider failure", env.KV.m.size === 0); }
console.log(`paytest: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
