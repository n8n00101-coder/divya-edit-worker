// Rig: snake game template gate + pure logic play-test.
import fs from "node:fs";
const src = fs.readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const grab = (name) => { const i = src.indexOf("function " + name); let d = 0, j = src.indexOf("{", i); for (let k = j; k < src.length; k++) { if (src[k] === "{") d++; if (src[k] === "}" && --d === 0) return src.slice(i, k + 1); } throw new Error(name); };
const orderText = (o) => String(o || "");
eval(grab("isSnakeOrder") + ";" + grab("snakeGameCheck") + ";" + grab("snakeGameHtml") + ";globalThis.__f={isSnakeOrder,snakeGameCheck,snakeGameHtml}");
const { isSnakeOrder, snakeGameCheck, snakeGameHtml } = globalThis.__f;
let pass = 0, fail = 0; const t = (n, c) => { c ? pass++ : fail++; console.log((c ? "PASS" : "FAIL"), n); };
t("order-detect", isSnakeOrder("Naaku oka manchi snake game app build chesi ivvu, smartphone lo interesting ga undali"));
t("neg-shop", !isSnakeOrder("kirana shop app build cheyu"));
const html = snakeGameHtml();
t("checklist-gate", snakeGameCheck(html).ok);
t("sandbox-safe-storage", !/(?<!try\{)localStorage\.(getItem|setItem)/.test(html.replace(/try\{[^}]*localStorage[^}]*\}catch\(e\)\{\}/g,"")));
t("no-order-title", !html.includes("Naaku oka manchi"));
// pure logic from page script
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const logicSrc = script.slice(0, script.indexOf("var game=createGame()"));
eval(logicSrc + ";globalThis.__cg=createGame");
const g = globalThis.__cg(); g.started = true;
const x0 = g.snake[0].x; g.step(); t("snake-moves", g.snake[0].x === x0 + 1);
g.food = { x: g.snake[0].x + 1, y: g.snake[0].y }; const len0 = g.snake.length; g.step();
t("food-score-grow", g.score === 10 && g.snake.length === len0 + 1);
g.setDir(-1, 0); g.step(); t("no-reverse-death", !g.over);
g.setDir(0, -1); for (let i = 0; i < 25 && !g.over; i++) g.step(); t("wall-gameover", g.over);
g.restart(); t("restart", !g.over && g.score === 0 && g.snake.length === 3);
g.paused = true; const px = g.snake[0].x; g.step(); t("pause-holds", g.snake[0].x === px);
console.log(`snakegametest ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
