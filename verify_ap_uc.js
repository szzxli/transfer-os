/* AP exam scores on the compare page: subject-area table, result copy, and UI constraints.
 * Usage: node verify_ap_uc.js
 */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = __dirname;
let pass = 0, fail = 0;
function check(cond, msg) {
  if (cond) pass++;
  else { fail++; console.error("FAIL:", msg); }
}

const dataCtx = { console };
vm.runInNewContext(fs.readFileSync(path.join(root, "mobile/www/js/ap-uc.js"), "utf8"), dataCtx);

const ALLOWED = ["UC-E", "UC-M", "UC-H", "UC-B", "UC-S", "UC-E/H", "UC-B/H"];
const EXPECTED = [
  ["art-history", "Art History", "UC-H", "Art History (UC-H)", false],
  ["biology", "Biology", "UC-S", "Biology (UC-S)", false],
  ["chemistry", "Chemistry", "UC-S", "Chemistry (UC-S)", false],
  ["microeconomics", "Microeconomics", "UC-B", "Economics (UC-B): Microeconomics", false],
  ["macroeconomics", "Macroeconomics", "UC-B", "Economics (UC-B): Macroeconomics", false],
  ["eng-lang", "English Language and Composition", "UC-E", "English: Language and Composition (UC-E)", true],
  ["eng-lit", "English Literature and Composition", "UC-E/H", "English: Literature and Composition (UC-E/H)", true],
  ["environmental-science", "Environmental Science", "UC-S", "Environmental Science (UC-S)", false],
  ["us-gov", "United States Government and Politics", "UC-B", "Government and Politics (UC-B): United States", false],
  ["comp-gov", "Comparative Government and Politics", "UC-B", "Government and Politics (UC-B): Comparative", false],
  ["us-history", "United States History", "UC-B/H", "History (UC-B/H): United States History", false],
  ["european-history", "European History", "UC-B/H", "History (UC-B/H): European History", false],
  ["modern-world-history", "Modern World History", "UC-B/H", "History (UC-B/H): Modern World History", false],
  ["human-geography", "Human Geography", "UC-B", "Human Geography (UC-B)", false],
  ["chinese", "Chinese Language and Culture", "UC-H", "Language Other than English (UC-H): Chinese Language and Culture", false],
  ["french", "French Language and Culture", "UC-H", "Language Other than English (UC-H): French Language and Culture", false],
  ["german", "German Language and Culture", "UC-H", "Language Other than English (UC-H): German Language and Culture", false],
  ["italian", "Italian Language and Culture", "UC-H", "Language Other than English (UC-H): Italian Language and Culture", false],
  ["latin", "Latin", "UC-H", "Language Other than English (UC-H): Latin", false],
  ["japanese", "Japanese Language and Culture", "UC-H", "Language Other than English (UC-H): Japanese Language and Culture", false],
  ["spanish-lang", "Spanish Language and Culture", "UC-H", "Language Other than English (UC-H): Spanish Language and Culture", false],
  ["spanish-lit", "Spanish Literature and Culture", "UC-H", "Language Other than English (UC-H): Spanish Literature and Culture", false],
  ["calc-ab", "Calculus AB", "UC-M", "Mathematics (UC-M): Calculus AB", false],
  ["calc-bc", "Calculus BC", "UC-M", "Mathematics (UC-M): Calculus BC", false],
  ["music-theory", "Music Theory", "UC-H", "Music Theory (UC-H)", false],
  ["physics-1", "Physics 1", "UC-S", "Physics (UC-S): Physics 1", false],
  ["physics-2", "Physics 2", "UC-S", "Physics (UC-S): Physics 2", false],
  ["physics-c-mech", "Physics C Mechanics", "UC-S", "Physics (UC-S): Physics C Mechanics", false],
  ["physics-c-em", "Physics C Electricity and Magnetism", "UC-S", "Physics (UC-S): Physics C Electricity and Magnetism", false],
  ["psychology", "Psychology", "UC-B", "Psychology (UC-B)", false],
  ["statistics", "Statistics", "UC-M", "Statistics (UC-M)", false],
];

check(dataCtx.AP_UC.source === "https://admission.universityofcalifornia.edu/admission-requirements/ap-exam-credits/ap-credits/",
  "source URL is the UC AP credits page");
check(dataCtx.AP_UC.checked === "2026-12-18", "checked date is recorded");
check(dataCtx.AP_UC.englishNote === "Only one of the two English courses required for transfer admission may be satisfied with an AP exam score.",
  "official English note is stored verbatim");
check(dataCtx.AP_UC.multiNote === "Even an exam with multiple designations can only meet one requirement.",
  "official multi-designation note is stored verbatim");
check(dataCtx.AP_UC.majorPrepLine === "Whether an AP score replaces a major-prep course depends on each campus and major — check the AP section of the ASSIST agreement",
  "major-prep line is the fixed disclaimer");
check(dataCtx.AP_UC.exams.length === EXPECTED.length, "exam count matches the checked table");

const ids = new Set();
dataCtx.AP_UC.exams.forEach((exam, i) => {
  const exp = EXPECTED[i];
  check(!!exp && exam.id === exp[0] && exam.name === exp[1] && exam.areas === exp[2]
    && exam.source === exp[3] && !!exam.english === exp[4],
    "row " + i + " " + exam.id + " matches the checked table");
  check(ALLOWED.indexOf(exam.areas) !== -1, exam.id + " area is an official designation");
  check(!ids.has(exam.id), "duplicate id " + exam.id);
  ids.add(exam.id);
});

const omittedNames = [
  "African American Studies",
  "2-D Art and Design",
  "3-D Art and Design",
  "Drawing",
  "Computer Science A",
  "Computer Science Principles",
  "Precalculus",
];
check(dataCtx.AP_UC.omitted.length === omittedNames.length, "omitted exams are recorded");
omittedNames.forEach(name => {
  check(dataCtx.AP_UC.omitted.some(o => o.name === name && o.reason), "omitted " + name + " has a reason");
  check(!dataCtx.AP_UC.exams.some(e => e.name === name || e.id === name), name + " is not in the picker table");
});
check(dataCtx.AP_UC.notMapped.some(o => /AB subscore/i.test(o.name)), "AB subscore is not mapped as a subject area");
check(dataCtx.AP_UC.notMapped.some(o => /Music Theory subscore/i.test(o.name)), "Music Theory subscore is not mapped");

const src = fs.readFileSync(path.join(root, "mobile/www/js/ap-uc.js"), "utf8");
check(!/\bqtr\b/.test(src) && !/\bsem\b/.test(src), "the data file does not copy semester or quarter units");

function describe(entries) {
  return dataCtx.ap_uc_describe(entries);
}
let d = describe([
  { id: "biology", score: "5" },
  { id: "statistics", score: "unknown" },
  { id: "calc-ab", score: "below3" },
  { id: "not-a-real-exam", score: "5" },
  { id: "biology", score: "3" },
]);
check(d.rows.length === 3, "unknown ids and duplicate exams are dropped");
check(d.rows[0].kind === "area" && d.rows[0].areas === "UC-S" && d.rows[0].name === "Biology", "score 5 shows the area");
check(d.rows[1].kind === "need_score", "unknown score asks for a score");
check(d.rows[2].kind === "no_credit" && d.rows[2].areas === "UC-M", "below 3 does not earn credit");
check(d.showEnglishNote === false && d.showMultiNote === false, "a single-area exam does not add the English or multi notes");

d = describe([
  { id: "eng-lang", score: "4" },
  { id: "eng-lit", score: "3" },
  { id: "us-history", score: "5" },
]);
check(d.showEnglishNote === true, "both English exams at 3+ show the English note");
check(d.showMultiNote === true, "UC-E/H and UC-B/H show the one-requirement note");
check(d.rows.find(r => r.id === "eng-lang").areas === "UC-E", "Language and Composition is UC-E");
check(d.rows.find(r => r.id === "eng-lit").areas === "UC-E/H", "Literature and Composition is UC-E/H");

d = describe([{ id: "eng-lang", score: "5" }, { id: "eng-lit", score: "unknown" }]);
check(d.showEnglishNote === false, "an unknown English score does not trigger the English note");
d = describe([{ id: "eng-lang", score: "5" }, { id: "eng-lit", score: "below3" }]);
check(d.showEnglishNote === false, "a below-3 English score does not trigger the English note");
d = describe([{ id: "eng-lit", score: "3" }]);
check(d.showEnglishNote === false && d.showMultiNote === true, "Literature alone is multi-designation, not the two-exam English note");
check(describe([{ id: "calc-bc", score: "2" }]).rows[0].kind === "need_score", "a score that is not 3, 4, 5, or below 3 needs a score");

const i18nCtx = {
  console,
  URLSearchParams,
  location: { search: "" },
  localStorage: { getItem() { return null; }, setItem() {} },
  navigator: { language: "en" },
  document: { documentElement: {}, querySelectorAll() { return []; } },
};
i18nCtx.window = i18nCtx;
vm.runInNewContext(fs.readFileSync(path.join(root, "mobile/www/js/i18n.js"), "utf8"), i18nCtx);
const KEYS = [
  "ap_section_title", "ap_section_hint", "ap_pick_exam", "ap_pick_placeholder", "ap_pick_score",
  "ap_score_5", "ap_score_4", "ap_score_3", "ap_score_below3", "ap_score_unknown", "ap_score_label",
  "ap_add", "ap_remove", "ap_none", "ap_pick_first", "ap_dup", "ap_block_title", "ap_satisfies",
  "ap_need_score", "ap_no_credit", "ap_english_note", "ap_multi_note", "ap_legend", "ap_major_line",
  "ap_assist_link", "ap_uc_link", "ap_source_line", "ap_omitted_hint",
];
for (const lang of ["zh", "en", "es"]) {
  for (const key of KEYS) check(key in i18nCtx.I18N[lang], lang + " has " + key);
}
check(i18nCtx.I18N.en.ap_section_title === "AP exam scores (optional)", "English section title");
check(i18nCtx.I18N.en.ap_block_title === "AP scores and UC transfer requirements", "English results title");
check(i18nCtx.I18N.en.ap_need_score === "The score is needed.", "unknown scores say the score is needed");
check(i18nCtx.I18N.en.ap_english_note === dataCtx.AP_UC.englishNote, "English UI quotes the official English note");
check(i18nCtx.I18N.en.ap_multi_note === dataCtx.AP_UC.multiNote, "English UI quotes the multi-designation note");
check(i18nCtx.I18N.en.ap_major_line === dataCtx.AP_UC.majorPrepLine, "English UI uses the fixed major-prep line");
check(i18nCtx.I18N.zh.ap_english_note.indexOf(dataCtx.AP_UC.englishNote) !== -1, "Chinese keeps the official English sentence");
check(i18nCtx.I18N.es.ap_english_note.indexOf(dataCtx.AP_UC.englishNote) !== -1, "Spanish keeps the official English sentence");
check(i18nCtx.I18N.zh.ap_multi_note.indexOf(dataCtx.AP_UC.multiNote) !== -1, "Chinese keeps the multi-designation sentence");
check(i18nCtx.I18N.es.ap_multi_note.indexOf(dataCtx.AP_UC.multiNote) !== -1, "Spanish keeps the multi-designation sentence");
check(i18nCtx.I18N.zh.ap_block_title && i18nCtx.I18N.zh.ap_block_title !== i18nCtx.I18N.en.ap_block_title, "Chinese results title is translated");
check(i18nCtx.I18N.es.ap_block_title && i18nCtx.I18N.es.ap_block_title !== i18nCtx.I18N.en.ap_block_title, "Spanish results title is translated");
check(/分数/.test(i18nCtx.I18N.zh.ap_need_score), "Chinese unknown state says a score is needed");
check(/puntaje/i.test(i18nCtx.I18N.es.ap_need_score), "Spanish unknown state says a score is needed");
check(i18nCtx.I18N.en.ap_satisfies({ areas: "UC-E/H" }) === "Satisfies UC-E/H", "area text is the official token");

const html = fs.readFileSync(path.join(root, "mobile/www/compare.html"), "utf8");
const section = html.slice(html.indexOf('<details class="ap-exams"'), html.indexOf("</details>") + 10);
check(section.indexOf("<details") === 0, "AP section exists");
check(!/\sopen[\s>]/.test(section.split(">")[0]), "AP section is collapsed by default");
check(section.indexOf('class="btn"') === -1 && section.indexOf("class='btn'") === -1, "AP section adds no filled primary button");
check(html.indexOf('id="apSection"') < html.indexOf('id="go"'), "AP section sits above the compare button");
check(html.indexOf("js/ap-uc.js") !== -1 && html.indexOf("js/ap-uc.js") < html.indexOf("js/app-compare.js"),
  "mapping script loads before the page script");
const sw = fs.readFileSync(path.join(root, "mobile/www/sw.js"), "utf8");
check(sw.indexOf("transfer-os-v61") !== -1, "service worker cache is transfer-os-v61");
check(sw.indexOf("./js/ap-uc.js") !== -1, "service worker caches the AP table");

const nodes = {};
function store() {
  const m = new Map();
  return {
    getItem(k) { return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { m.set(k, String(v)); },
    removeItem(k) { m.delete(k); },
  };
}
const page = {
  console,
  URLSearchParams,
  location: { search: "" },
  localStorage: store(),
  sessionStorage: store(),
  navigator: { language: "en" },
  setTimeout,
  clearTimeout,
  scrollY: 0,
  scrollTo() {},
};
page.window = page;
page.document = {
  addEventListener() {},
  getElementById(id) { return nodes[id] || null; },
  querySelector() { return null; },
  querySelectorAll() { return []; },
  createElement() { return { id: "", style: {}, dataset: {}, appendChild() {}, remove() {}, addEventListener() {} }; },
  body: { appendChild() {} },
  documentElement: { lang: "en" },
};
function field(value) {
  return { value: value || "", innerHTML: "", textContent: "", dataset: {}, hidden: false };
}
nodes.apExamPick = field();
nodes.apScorePick = field();
nodes.apList = field();
nodes.apFormMsg = field();
nodes.result = field();
vm.runInNewContext(fs.readFileSync(path.join(root, "mobile/www/js/i18n.js"), "utf8"), page);
vm.runInNewContext(fs.readFileSync(path.join(root, "mobile/www/js/ap-uc.js"), "utf8"), page);
vm.runInNewContext(fs.readFileSync(path.join(root, "mobile/www/js/app-compare.js"), "utf8"), page);

check(page.cmp_apCard() === "", "no selected exams means no results block");
nodes.apExamPick.value = "biology";
nodes.apScorePick.value = "5";
page.cmp_apAdd();
nodes.apExamPick.value = "eng-lang";
nodes.apScorePick.value = "4";
page.cmp_apAdd();
nodes.apExamPick.value = "eng-lit";
nodes.apScorePick.value = "3";
page.cmp_apAdd();
nodes.apExamPick.value = "statistics";
nodes.apScorePick.value = "unknown";
page.cmp_apAdd();
nodes.apExamPick.value = "calc-ab";
nodes.apScorePick.value = "below3";
page.cmp_apAdd();
const card = page.cmp_apCard();
check(card.indexOf("AP scores and UC transfer requirements") !== -1, "results block title");
check(card.indexOf("Biology") !== -1 && card.indexOf("Satisfies UC-S") !== -1, "Biology 5 satisfies UC-S");
check(card.indexOf("English Language and Composition") !== -1 && card.indexOf("Satisfies UC-E") !== -1, "English Language satisfies UC-E");
check(card.indexOf("Satisfies UC-E/H") !== -1, "English Literature satisfies UC-E/H");
check(card.indexOf(dataCtx.AP_UC.englishNote) !== -1, "both English exams show the official note");
check(card.indexOf(dataCtx.AP_UC.multiNote) !== -1, "multi-designation note is shown");
check(card.indexOf("The score is needed.") !== -1, "unknown Statistics says the score is needed");
check(card.indexOf("Does not earn UC credit.") !== -1, "Calculus AB below 3 does not earn credit");
check(card.indexOf(dataCtx.AP_UC.majorPrepLine) !== -1, "major-prep disclaimer is under the block");
check(card.indexOf('href="https://assist.org"') !== -1, "ASSIST link");
check(card.indexOf('href="' + dataCtx.AP_UC.source + '"') !== -1, "UC AP page link");
check(card.indexOf("2026-12-18") !== -1, "checked date is visible");
check(!/\bqtr\b/.test(card) && !/\bsem\b/.test(card), "results do not show units");
check(nodes.apList.innerHTML.indexOf("Physics C Electricity and Magnetism") === -1, "unselected exams stay out of the list");
check(nodes.apExamPick.innerHTML.indexOf("Computer Science A") === -1, "Computer Science A is not in the picker");
check(nodes.apExamPick.innerHTML.indexOf("Physics C Electricity and Magnetism") !== -1, "mapped exams are in the picker");

page.APP_LANG = "zh";
const zh = page.cmp_apCard();
check(zh.indexOf("AP 成绩与 UC 转学要求") !== -1, "Chinese results title");
check(zh.indexOf(dataCtx.AP_UC.englishNote) !== -1, "Chinese results keep the official English sentence");
check(zh.indexOf("需要分数") !== -1, "Chinese unknown row says a score is needed");
page.APP_LANG = "es";
const es = page.cmp_apCard();
check(es.indexOf("Puntajes AP y requisitos de transferencia UC") !== -1, "Spanish results title");
check(es.indexOf(dataCtx.AP_UC.englishNote) !== -1, "Spanish results keep the official English sentence");
check(/puntaje/i.test(es), "Spanish unknown row says a score is needed");

console.log(pass + "/" + (pass + fail));
if (fail) process.exit(1);
