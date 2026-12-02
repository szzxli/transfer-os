/* 对比页：下拉框回落后仍按用户看到的学校计算；引导只自动出现一次。
 * 用法：node verify_compare_ui.js
 */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const listeners = {};
const nodes = {};
const ctx = {
  console,
  setTimeout,
  clearTimeout,
  requestAnimationFrame(fn) { return setTimeout(fn, 0); },
  localStorage: store(),
  sessionStorage: store(),
  location: { search: "" },
  navigator: { language: "en" },
  URLSearchParams,
};
ctx.window = ctx;
ctx.document = {
  addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
  getElementById(id) { return nodes[id] || null; },
  querySelector() { return null; },
  querySelectorAll() { return []; },
  createElement() {
    const el = {
      id: "",
      style: {},
      dataset: {},
      innerHTML: "",
      isConnected: true,
      appendChild() {},
      remove() { this.isConnected = false; if (nodes[this.id] === this) delete nodes[this.id]; },
      addEventListener() {},
    };
    return el;
  },
  body: { appendChild(el) { if (el && el.id) nodes[el.id] = el; } },
};
function store() {
  const m = new Map();
  return {
    getItem(k) { return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { m.set(k, String(v)); },
    removeItem(k) { m.delete(k); },
  };
}

vm.runInNewContext(fs.readFileSync(path.join(__dirname, "mobile/www/js/app-compare.js"), "utf8"), ctx);

let pass = 0, fail = 0;
function check(cond, msg) {
  if (cond) pass++;
  else { fail++; console.error("FAIL:", msg); }
}

const FIRST = "Antelope Valley College";
const SMC = "Santa Monica College";
check(ctx.cmp_resolveCollege(FIRST, SMC, FIRST) === SMC,
  "fallback to first option must keep the remembered college");
check(ctx.cmp_resolveCollege(SMC, SMC, FIRST) === SMC, "matching live value stays");
check(ctx.cmp_resolveCollege("Berkeley City College", SMC, FIRST) === "Berkeley City College",
  "a real non-default selection wins over a stale memory");
check(ctx.cmp_resolveCollege(FIRST, "", FIRST) === FIRST, "no memory means the default stands");
check(ctx.cmp_resolveCollege("", "De Anza College", "") === "De Anza College",
  "empty second-college fallback restores the remembered campus");

function fakeSelect(values, index) {
  const options = values.map(v => ({ value: v, text: v, selected: false }));
  const sel = {
    options,
    dataset: {},
    _i: index,
    get selectedIndex() { return this._i; },
    set selectedIndex(i) {
      this._i = i;
      options.forEach((o, n) => { o.selected = n === i; });
    },
    get value() { return options[this._i] ? options[this._i].value : ""; },
  };
  sel.selectedIndex = index;
  return sel;
}
const sel = fakeSelect([FIRST, "Berkeley City College", SMC], 0);
sel.dataset.userSet = "1";
sel.dataset.chosen = SMC;
check(ctx.cmp_syncCollege(sel) === SMC, "sync rewrites a reverted dropdown to the remembered college");
check(sel.value === SMC && sel.selectedIndex === 2, "the control value matches what sync returns");

check(ctx.tour_shouldAutoShow(false, "") === true, "first visit auto-shows");
check(ctx.tour_shouldAutoShow(true, "") === false, "after skip/finish it does not auto-show");
check(ctx.tour_shouldAutoShow(false, "Computer Science") === false, "a saved major suppresses the auto tour");
check(ctx.tour_shouldAutoShow(true, "Computer Science") === false, "done and saved both suppress");

const before = ctx.document.getElementById("tourOverlay");
ctx.tour_start();
check(ctx.document.getElementById("tourOverlay") == null && before == null,
  "tour_start() with no reason does not open the tour");

ctx.tour_markDone();
check(ctx.tour_isDone() === true, "marking the tour done is visible to the next check");
check(ctx.tour_shouldAutoShow(ctx.tour_isDone(), "") === false,
  "once marked done, a reload would not schedule the tour");

/* 刷新后 data-on 仍是选中，但 class 丢了：看起来没选，点一下反而关掉。
 * 重画必须把 class 补回来，并且切换时两者一起变。 */
function makeChip(opts) {
  const classes = new Set(opts.classOn ? ["chip", "on"] : ["chip"]);
  const el = {
    dataset: { v: opts.v || "UCLA" },
    attrs: {},
    classList: {
      contains(c) { return classes.has(c); },
      add(c) { classes.add(c); },
      remove(c) { classes.delete(c); },
    },
    setAttribute(k, v) { el.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(el.attrs, k) ? el.attrs[k] : null; },
  };
  if (opts.datasetOn != null) el.dataset.on = opts.datasetOn;
  if (opts.pressed != null) el.attrs["aria-pressed"] = opts.pressed;
  return el;
}
const stale = makeChip({ datasetOn: "1", classOn: false, pressed: "true" });
check(ctx.cmp_chipSelected(stale) === true, "a chip stays selected after its on class is lost");
ctx.cmp_paintChip(stale, ctx.cmp_chipSelected(stale));
check(stale.classList.contains("on"), "repaint puts the on class back so it looks selected");
check(stale.getAttribute("aria-pressed") === "true" && stale.dataset.on === "1",
  "aria and data-on stay selected with the class");
ctx.cmp_toggleChip(stale);
check(stale.dataset.on === "0" && !stale.classList.contains("on"),
  "one click turns a selected chip off in both state and class");
ctx.cmp_toggleChip(stale);
check(stale.dataset.on === "1" && stale.classList.contains("on") && stale.getAttribute("aria-pressed") === "true",
  "the next click selects it again in state and class");
const six = ["UC Davis", "UC Irvine", "UCLA", "UC Berkeley", "UC San Diego", "UC Santa Cruz"];
const restored = six.map(name => {
  const chip = makeChip({ v: name, datasetOn: "1", classOn: false, pressed: "true" });
  ctx.cmp_paintChip(chip, ctx.cmp_chipSelected(chip));
  return chip.classList.contains("on");
});
check(restored.every(Boolean), "all six restored campuses paint as selected");

/* 非官方成绩单粘贴：本地解析、W/F/NP 默认不勾、去重、回填聚焦框、第二所索引 */
nodes.courses = { value: "CS 1A", textContent: "" };
nodes.courses2 = { value: "", textContent: "" };
nodes.courseCount = { textContent: "" };
nodes.courseCount2 = { textContent: "" };
nodes.transcriptText = { value: "", focus() {} };
nodes.transcriptMatches = { innerHTML: "" };
nodes.transcriptMsg = { textContent: "" };
nodes.courseSearch = { value: "", placeholder: "" };
const gcEvents = [];
ctx.tosCount = name => gcEvents.push(name);
ctx.t = key => key;
const idx1 = [
  { code: "MATH 1A", title: "Calculus I" },
  { code: "ENGL 1A", title: "Composition" },
  { code: "CHEM 1A", title: "General Chemistry" },
  { code: "PHYS 4A", title: "Physics" },
  { code: "CS 1A", title: "Intro CS" },
];
const sample = [
  "MATH 1A Calculus I 5.00 A",
  "ENGL 1A Composition 4.00 W",
  "CHEM 1A General Chemistry 5.00 F",
  "PHYS 4A Physics 4.00 NP",
  "CS 1A Intro CS 4.00 B",
  "MATH1A Calculus I 5.00 A",
  "XYZ 9 Unknown 3.00 A",
].join("\n");
const parsed = ctx.cmp_parseTranscript(sample, idx1);
check(parsed.length === 5, "transcript parse dedupes MATH 1A and ignores unknown codes");
const byCode = Object.fromEntries(parsed.map(m => [m.code, m]));
check(byCode["MATH 1A"].checked === true && byCode["CS 1A"].checked === true,
  "passing grades default checked");
check(byCode["ENGL 1A"].checked === false && byCode["CHEM 1A"].checked === false && byCode["PHYS 4A"].checked === false,
  "W, F and NP default unchecked");
ctx.cmp_renderTranscriptMatches(parsed);
check(nodes.transcriptMatches.innerHTML.includes('data-i="0" checked') &&
  nodes.transcriptMatches.innerHTML.includes("ENGL 1A"),
  "checkbox list renders matched codes with checked state");
ctx.cmp_setCourseBox("courses");
ctx.cmp_confirmTranscriptPaste();
check(nodes.courses.value === "CS 1A\nMATH 1A", "confirm writes checked codes to the focused box without duplicates");
check(nodes.transcriptText.value === "", "pasted text is cleared after confirm");
check(gcEvents.join(",") === "transcript-paste-used", "confirm fires only the fixed transcript-paste-used event");

const idx2 = [{ code: "BIO 1A", title: "Biology" }, { code: "CHEM 1A", title: "General Chemistry" }];
const parsed2 = ctx.cmp_parseTranscript("BIO 1A Biology 4.00 A\nMATH 1A Calculus I 5.00 A\nCHEM 1A Chemistry 5.00 W", idx2);
check(parsed2.length === 2 && parsed2[0].code === "BIO 1A",
  "second-college index only matches its own codes");
ctx.cmp_setCourseBox("courses2");
ctx.cmp_renderTranscriptMatches(parsed2);
ctx.cmp_confirmTranscriptPaste();
check(nodes.courses2.value === "BIO 1A", "confirm writes to courses2 when it is the focused box");
ctx.cmp_renderTranscriptMatches(ctx.cmp_parseTranscript("nothing here", idx1));
check(nodes.transcriptMsg.textContent.length > 0, "no matches shows an inline message instead of failing silently");

console.log(pass + "/" + (pass + fail));
if (fail) process.exit(1);
