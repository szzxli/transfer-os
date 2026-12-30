/* Articulation 对比器页面逻辑（纯静态，离线可用，三语） */
"use strict";

const LS_KEY = "transferos_cmp_form";
let CMP_OPTS = null;
let CMP_SAVED = {};
let lastCmpResult = null;
let CMP_AP = [];
let CMP_RUNNING = false;

function cmp_escape(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/* 下拉框的“看起来选中的学校”和 .value 会分叉：选项是脚本填进去的，
 * 浏览器在刷新时会把上次的标签画在控件上，但 selectedIndex 仍停在第一项
 * （Antelope Valley College）。用户重新点一次又好了。记住用户选过的值，
 * 若 .value 掉回第一项，就按记住的学校算、并把它写回控件。 */
function cmp_resolveCollege(live, chosen, firstOption) {
  live = live == null ? "" : String(live);
  chosen = chosen == null ? "" : String(chosen);
  firstOption = firstOption == null ? "" : String(firstOption);
  if (chosen && chosen !== live && live === firstOption) return chosen;
  return live;
}
function cmp_applySelect(sel, name) {
  if (!sel || !sel.options) return "";
  const want = name == null ? "" : String(name);
  let idx = -1;
  for (let i = 0; i < sel.options.length; i++) {
    const o = sel.options[i];
    if (o.value === want || o.text === want) { idx = i; break; }
  }
  if (!sel.options.length) return "";
  if (idx < 0) idx = 0;
  sel.selectedIndex = idx;
  sel.options[idx].selected = true;
  return sel.value || "";
}
function cmp_noteChoice(sel) {
  if (!sel) return;
  sel.dataset.userSet = "1";
  sel.dataset.chosen = sel.value || "";
}
function cmp_syncCollege(sel) {
  if (!sel || !sel.options || !sel.options.length) return "";
  const first = sel.options[0].value || "";
  const chosen = sel.dataset.userSet ? (sel.dataset.chosen || "") : "";
  const live = sel.value || "";
  const use = cmp_resolveCollege(live, chosen, first);
  if (use !== live) cmp_applySelect(sel, use);
  return sel.value || "";
}
function cmp_ccName() {
  const el = document.getElementById("cc");
  return el ? cmp_syncCollege(el) : "";
}
function cmp_cc2Name() {
  const el = document.getElementById("cc2");
  return el ? cmp_syncCollege(el) : "";
}
function cmp_persistColleges() {
  try {
    const prev = JSON.parse(localStorage.getItem(LS_KEY) || "{}");
    const cc = document.getElementById("cc");
    const cc2 = document.getElementById("cc2");
    if (cc && cc.dataset.userSet) prev.cc_name = cc.dataset.chosen || "";
    if (cc2 && cc2.dataset.userSet) prev.cc2_name = cc2.dataset.chosen || "";
    const merged = Object.assign({}, CMP_SAVED || {}, prev);
    localStorage.setItem(LS_KEY, JSON.stringify(merged));
    CMP_SAVED = merged;
  } catch (e) { /* 忽略 */ }
}
function cmp_reassertColleges() {
  const cc = document.getElementById("cc");
  if (!cc || !cc.options || !cc.options.length) return;
  const before = cc.value || "";
  cmp_syncCollege(cc);
  const cc2 = document.getElementById("cc2");
  if (cc2 && cc2.options && cc2.options.length) cmp_syncCollege(cc2);
  if ((cc.value || "") !== before) {
    cmp_renderMajors();
    cmp_buildCourseIndex();
    cmp_renderCc2();
    const step2 = document.getElementById("step2");
    if (step2 && !step2.hidden) {
      cmp_renderTargets(Array.isArray(CMP_SAVED.targets) ? CMP_SAVED.targets : null);
    }
  }
  cmp_reassertChips();
}
/* 校区芯片同理：刷新后 class=on 还在（点一下会把已选关掉），
 * 但按钮原生外观把选中底色盖掉，看起来像没选。data-on 是真选择，
 * class 只负责画出来，每次恢复都按 data-on 重画。 */
function cmp_chipSelected(el) {
  if (!el) return false;
  if (el.dataset && (el.dataset.on === "1" || el.dataset.on === "0")) return el.dataset.on === "1";
  if (el.getAttribute) {
    const pressed = el.getAttribute("aria-pressed");
    if (pressed === "true" || pressed === "false") return pressed === "true";
  }
  return !!(el.classList && el.classList.contains("on"));
}
function cmp_paintChip(el, on) {
  if (!el) return;
  on = !!on;
  if (el.dataset) el.dataset.on = on ? "1" : "0";
  if (el.setAttribute) el.setAttribute("aria-pressed", on ? "true" : "false");
  if (!el.classList) return;
  el.classList.remove("on");
  if (on) el.classList.add("on");
}
function cmp_toggleChip(el) {
  cmp_paintChip(el, !cmp_chipSelected(el));
}
function cmp_reassertChips() {
  const box = document.getElementById("targets");
  if (!box || !box.querySelectorAll) return;
  box.querySelectorAll(".chip").forEach(el => cmp_paintChip(el, cmp_chipSelected(el)));
}
function cmp_chosenTargets() {
  cmp_reassertChips();
  return [...document.querySelectorAll("#targets .chip")].filter(cmp_chipSelected).map(ch => ch.dataset.v);
}

/* 我的规划：命名保存多套方案（localStorage，最多 20 套） */
const PLANS_KEY = "transferos_cmp_plans";
function cmp_getPlans() {
  try { return JSON.parse(localStorage.getItem(PLANS_KEY) || "[]"); }
  catch (e) { return []; }
}
function cmp_setPlans(plans) {
  try { localStorage.setItem(PLANS_KEY, JSON.stringify(plans.slice(0, 20))); } catch (e) { /* 忽略 */ }
}
function cmp_planData() {
  return {
    cc_name: cmp_ccName(),
    cc2_name: cmp_cc2Name(),
    major_query: document.getElementById("major").value.trim(),
    targets: cmp_chosenTargets(),
    courses: document.getElementById("courses").value,
    courses2: document.getElementById("courses2").value || "",
    gpa: document.getElementById("gpa").value.trim(),
    ap: (typeof ap_uc_normalize === "function") ? ap_uc_normalize(CMP_AP) : [],
  };
}
function cmp_savePlan() {
  const nameEl = document.getElementById("planName");
  const name = (nameEl.value || "").trim() || t("plan_untitled");
  const plans = cmp_getPlans();
  plans.unshift({ id: Date.now(), name, ts: Date.now(), data: cmp_planData() });
  cmp_setPlans(plans);
  if (window.tosCount) tosCount("plan-save");
  nameEl.value = "";
  cmp_renderPlans();
}
/* 规划链接：复用 transferos-China plan-share.js 编码（不含 GPA/姓名）。
   学院与目标校区走 query，专业与课程走 #plan= 载荷。 */
function cmp_sharePlanFromData(d) {
  const courses = String(d.courses || "").split(/[\n,，;；]+/).map(s => s.trim()).filter(Boolean)
    .map(code => ({ code, title: "", units: 3 }));
  return {
    uc: (d.targets || [])[0] || "UC",
    major: d.major_query || "",
    pace: "2yr",
    terms: [{ name: "Fall", courses }],
  };
}
function cmp_planLinkUrl(d) {
  if (!window.PlanShare) return null;
  const encoded = PlanShare.encodePlan(cmp_sharePlanFromData(d));
  if (!encoded) return null;
  const url = new URL(location.href);
  url.search = "";
  url.searchParams.set("ref", "plan-link");
  if (d.cc_name) url.searchParams.set("cc_name", d.cc_name);
  if ((d.targets || []).length) url.searchParams.set("targets", d.targets.join(","));
  url.hash = "plan=" + encoded;
  return url.toString();
}
function cmp_copyPlanLink() {
  const url = cmp_planLinkUrl(cmp_planData());
  const slot = document.getElementById("planLinkSlot");
  if (!url || !slot) return;
  const done = ok => {
    slot.innerHTML = `<div class="field" style="margin-top:8px"><input type="text" readonly id="planLinkText" value="${cmp_escape(url)}"></div>`
      + `<div class="hint">${cmp_escape(t(ok ? "link_copied" : "link_copy_fail"))}</div>`;
    const input = document.getElementById("planLinkText");
    if (input) { input.focus(); input.select(); }
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(() => done(true), () => done(false));
  } else done(false);
}
function cmp_applySharedPlan(incoming) {
  CMP_SAVED = Object.assign(CMP_SAVED || {}, {
    cc_name: incoming.cc_name, major_query: incoming.major_query,
    targets: incoming.targets, courses: incoming.courses,
  });
  try { localStorage.setItem(LS_KEY, JSON.stringify(CMP_SAVED)); } catch (e) { /* 忽略 */ }
  const cc = document.getElementById("cc");
  if (incoming.cc_name) {
    cmp_applySelect(cc, incoming.cc_name);
    if ((cc.value || "") === incoming.cc_name) cmp_noteChoice(cc);
  }
  document.getElementById("major").value = incoming.major_query || "";
  document.getElementById("courses").value = incoming.courses || "";
  cmp_renderMajors();
  cmp_showStep(2);
  cmp_countCourses();
}
function cmp_handlePlanLink() {
  if (!window.PlanShare || (location.hash || "").indexOf("#plan=") !== 0) return;
  const shared = PlanShare.parseShareUrl(location.href);
  if (!shared) return;
  const qs = new URLSearchParams(location.search);
  const incoming = {
    cc_name: qs.get("cc_name") || "",
    major_query: shared.major,
    targets: (qs.get("targets") || shared.uc || "").split(",").map(s => s.trim()).filter(Boolean),
    courses: shared.terms.flatMap(term => term.courses.map(c => c.code)).join("\n"),
  };
  /* A college/targets-only state (from this link's own ?cc_name= / ?targets= URL params) is not a saved plan. */
  const existing = (CMP_SAVED && CMP_SAVED.cc_name && (CMP_SAVED.major_query || CMP_SAVED.courses))
    ? cmp_sharePlanFromData({ cc_name: CMP_SAVED.cc_name, major_query: CMP_SAVED.major_query, targets: CMP_SAVED.targets, courses: CMP_SAVED.courses })
    : null;
  const action = PlanShare.decideShareAction(existing, cmp_sharePlanFromData(incoming));
  const clear = () => { try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {} };
  if (action === "apply" || action === "same") { cmp_applySharedPlan(incoming); clear(); return; }
  const slot = document.getElementById("planLinkSlot");
  if (!slot) return;
  slot.innerHTML = `<div class="alert" style="margin-top:8px">${cmp_escape(t("plan_link_replace_q"))}`
    + `<div class="btn-row" style="margin-top:8px"><button type="button" class="btn sm" id="planLinkReplace">${cmp_escape(t("plan_link_replace"))}</button>`
    + `<button type="button" class="btn ghost sm" id="planLinkKeep">${cmp_escape(t("plan_link_keep"))}</button></div></div>`;
  document.getElementById("planLinkReplace").addEventListener("click", () => { cmp_applySharedPlan(incoming); slot.innerHTML = ""; clear(); });
  document.getElementById("planLinkKeep").addEventListener("click", () => { slot.innerHTML = `<div class="hint">${cmp_escape(t("plan_link_kept"))}</div>`; clear(); });
}
function cmp_printCounselor() {
  const d = cmp_planData();
  const sheet = document.getElementById("printSheet");
  if (!sheet) return;
  const url = cmp_planLinkUrl(d) || "";
  const courses = String(d.courses || "").split(/[\n,，;；]+/).map(s => s.trim()).filter(Boolean);
  sheet.innerHTML = `<h1>${cmp_escape(t("print_title"))}</h1>`
    + `<p><b>${cmp_escape(t("print_college"))}:</b> ${cmp_escape(d.cc_name || "")}</p>`
    + `<p><b>${cmp_escape(t("print_major"))}:</b> ${cmp_escape(d.major_query || "")}</p>`
    + `<p><b>${cmp_escape(t("print_targets"))}:</b> ${cmp_escape((d.targets || []).join(", "))}</p>`
    + `<p><b>${cmp_escape(t("print_courses"))}:</b></p><ul>`
    + courses.map(c => `<li>${cmp_escape(c)}</li>`).join("") + `</ul>`
    + `<p class="print-foot">${cmp_escape(t("print_footer"))}<br>${cmp_escape(url)}</p>`;
  sheet.hidden = false;
  window.print();
  sheet.hidden = true;
}
function cmp_loadPlan(id) {
  const p = cmp_getPlans().find(x => x.id === id);
  if (!p) return;
  const d = p.data || {};
  const cc = document.getElementById("cc");
  const cc2 = document.getElementById("cc2");
  if (d.cc_name) {
    cmp_applySelect(cc, d.cc_name);
    if ((cc.value || "") === d.cc_name) cmp_noteChoice(cc);
  }
  document.getElementById("major").value = d.major_query || "";
  document.getElementById("courses").value = d.courses || "";
  document.getElementById("gpa").value = d.gpa || "";
  try {
    CMP_SAVED = Object.assign(CMP_SAVED || {}, { cc_name: d.cc_name, cc2_name: d.cc2_name, major_query: d.major_query, courses: d.courses, courses2: d.courses2, gpa: d.gpa, targets: d.targets });
  } catch (e) { /* 忽略 */ }
  cmp_renderMajors();
  cmp_renderCc2();
  if (d.cc2_name && cc2) {
    cmp_applySelect(cc2, d.cc2_name);
    if ((cc2.value || "") === d.cc2_name) cmp_noteChoice(cc2);
    cmp_renderCc2();
  }
  if (d.courses2) document.getElementById("courses2").value = d.courses2;
  CMP_AP = (typeof ap_uc_normalize === "function") ? ap_uc_normalize(d.ap) : [];
  cmp_renderApForm();
  cmp_apChanged();
  cmp_buildCourseIndex();
  cmp_buildCourseIndex2();
  cmp_showStep(d.major_query ? 2 : 1);
  cmp_countCourses();
}
function cmp_delPlan(id) {
  cmp_setPlans(cmp_getPlans().filter(x => x.id !== id));
  cmp_renderPlans();
}
/* 方案对比：存档方案 vs 当前表单，diff 课程增减 + 表单字段变化 */
function cmp_diffPlan(id) {
  const p = cmp_getPlans().find(x => x.id === id);
  if (!p) return;
  const cur = cmp_planData(), old = p.data || {};
  const splitC = s => String(s || "").split(/[\n,，;；]+/).map(x => x.trim()).filter(Boolean);
  const key = s => s.toUpperCase().replace(/\s+/g, " ");
  const curC = splitC(cur.courses), oldC = splitC(old.courses);
  const curSet = new Set(curC.map(key)), oldSet = new Set(oldC.map(key));
  const added = curC.filter(c => !oldSet.has(key(c)));
  const removed = oldC.filter(c => !curSet.has(key(c)));
  const curC2 = splitC(cur.courses2), oldC2 = splitC(old.courses2);
  const curSet2 = new Set(curC2.map(key)), oldSet2 = new Set(oldC2.map(key));
  const added2 = curC2.filter(c => !oldSet2.has(key(c)));
  const removed2 = oldC2.filter(c => !curSet2.has(key(c)));
  const meta = [];
  const fld = (label, a, b) => {
    a = String(a == null ? "" : a).trim(); b = String(b == null ? "" : b).trim();
    if (a !== b) meta.push(t("diff_change", { f: label, a: a || "—", b: b || "—" }));
  };
  fld(t("f_cc"), old.cc_name, cur.cc_name);
  fld(t("f_cc2"), old.cc2_name, cur.cc2_name);
  fld(t("f_major2"), old.major_query, cur.major_query);
  fld(t("f_targets"), (old.targets || []).join(t_sep()), (cur.targets || []).join(t_sep()));
  fld(t("f_gpa"), old.gpa, cur.gpa);
  const apLabel = (list) => {
    if (typeof ap_uc_normalize !== "function" || typeof AP_UC === "undefined") return "";
    return ap_uc_normalize(list).map(e => {
      const exam = ap_uc_exam(e.id);
      return (exam ? exam.name : e.id) + " (" + e.score + ")";
    }).join(t_sep());
  };
  fld(t("ap_section_title"), apLabel(old.ap), apLabel(cur.ap));
  let html = `<div class="card"><div class="section-title">${cmp_escape(t("diff_title", { name: p.name }))}</div>`;
  if (meta.length) html += meta.map(m => `<div class="req"><div class="hint">${cmp_escape(m)}</div></div>`).join("");
  html += `<div class="hint" style="margin-top:6px">${cmp_escape(t("diff_course_sec"))}</div>`;
  const cl = [];
  if (added.length) cl.push(`<div class="diff-add">+ ${cmp_escape(added.join(t_sep()))}</div>`);
  if (removed.length) cl.push(`<div class="diff-del">− ${cmp_escape(removed.join(t_sep()))}</div>`);
  html += cl.join("") || `<div class="hint">${cmp_escape(t("diff_same"))}</div>`;
  /* 第二所的课程变化：只有任一边有第二所或第二所课程时才显示 */
  if (cur.cc2_name || old.cc2_name || curC2.length || oldC2.length) {
    html += `<div class="hint" style="margin-top:6px">${cmp_escape(t("f_courses2"))}</div>`;
    const cl2 = [];
    if (added2.length) cl2.push(`<div class="diff-add">+ ${cmp_escape(added2.join("、"))}</div>`);
    if (removed2.length) cl2.push(`<div class="diff-del">− ${cmp_escape(removed2.join("、"))}</div>`);
    html += cl2.join("") || `<div class="hint">${cmp_escape(t("diff_same"))}</div>`;
  }
  html += `</div>`;
  const box = document.getElementById("planDiff");
  box.innerHTML = html;
  box.scrollIntoView({ behavior: "smooth", block: "nearest" });
}
function cmp_renderPlans() {
  const box = document.getElementById("planList");
  if (!box) return;
  const plans = cmp_getPlans();
  box.innerHTML = plans.map(p =>
    `<div class="plan-item"><div><div class="plan-name">${cmp_escape(p.name)}</div>`
    + `<div class="hint">${cmp_escape(new Date(p.ts).toLocaleDateString())} · ${cmp_escape((p.data && p.data.major_query) || "")}</div></div>`
    + `<div class="plan-ops"><button type="button" class="linkbtn" onclick="cmp_loadPlan(${p.id})">${cmp_escape(t("plan_load"))}</button>`
    + `<button type="button" class="linkbtn" onclick="cmp_diffPlan(${p.id})">${cmp_escape(t("plan_diff"))}</button>`
    + `<button type="button" class="linkbtn danger" onclick="cmp_delPlan(${p.id})">${cmp_escape(t("plan_del"))}</button></div></div>`
  ).join("") || `<div class="hint">${cmp_escape(t("plans_empty"))}</div>`;
}

/* ---------- 新手引导巡游：coach-mark，一步步带点 ---------- */
const TOUR_KEY = "transferos_tour_done";
let TOUR_IDX = -1;
let TOUR_GENERATION = 0;
let TOUR_AUTO_TIMER = 0;
let TOUR_SHOW_TIMER = 0;
let TOUR_MANUAL = false;
function tour_cancelTimers() {
  if (TOUR_AUTO_TIMER) { clearTimeout(TOUR_AUTO_TIMER); TOUR_AUTO_TIMER = 0; }
  if (TOUR_SHOW_TIMER) { clearTimeout(TOUR_SHOW_TIMER); TOUR_SHOW_TIMER = 0; }
}
function tour_markDone() {
  try { localStorage.setItem(TOUR_KEY, "1"); } catch (e) { /* 忽略 */ }
  try { sessionStorage.setItem(TOUR_KEY, "1"); } catch (e) { /* 忽略 */ }
}
function tour_isDone() {
  try { if (localStorage.getItem(TOUR_KEY) === "1") return true; } catch (e) { /* 忽略 */ }
  try { if (sessionStorage.getItem(TOUR_KEY) === "1") return true; } catch (e) { /* 忽略 */ }
  return false;
}
/* 自动巡游只在「还没看过、也没存过专业」时安排一次。手动回放不走这里。 */
function tour_shouldAutoShow(done, savedMajor) {
  return !done && !savedMajor;
}
function tour_steps() {
  return [
    { sel: "#cc", tk: "tour1_t", bk: "tour1_b" },
    { sel: "#major", tk: "tour2_t", bk: "tour2_b" },
    { before: () => cmp_showStep(2), sel: "#targets", tk: "tour3_t", bk: "tour3_b" },
    { sel: "#courseSearch", tk: "tour4_t", bk: "tour4_b" },
    { sel: "#courses", tk: "tour5_t", bk: "tour5_b" },
    { sel: "#go", tk: "tour6_t", bk: "tour6_b" },
    { center: true, tk: "tour7_t", bk: "tour7_b" },
  ];
}
function tour_start(opts) {
  const manual = !!(opts && opts.manual);
  const armed = !!(opts && opts.armed);
  /* 裸调用不再自动开。回放按钮传 manual；首访定时器传 armed。
   * 跳过/完成后 generation 会变，过期的 armed 定时器进不来。 */
  if (!manual && !armed) return;
  if (manual) TOUR_MANUAL = true;
  if (!manual && tour_isDone() && !armed) return;
  if (document.getElementById("tourOverlay")) return;
  const ov = document.createElement("div");
  ov.id = "tourOverlay";
  ov.style.display = "none";
  ov.innerHTML = `<div class="tour-hole" id="tourHole"></div>
    <div class="tour-tip" id="tourTip">
      <div class="tour-title" id="tourTitle"></div>
      <div class="tour-body" id="tourBody"></div>
      <div class="tour-foot">
        <span class="hint" id="tourCount"></span>
        <span class="tour-btns">
          <button type="button" class="linkbtn" id="tourPrev"></button><button type="button" class="linkbtn" id="tourNext"></button><button type="button" class="linkbtn" id="tourSkip"></button>
        </span>
      </div>
    </div>`;
  document.body.appendChild(ov);
  document.getElementById("tourPrev").onclick = () => tour_show(TOUR_IDX - 1);
  document.getElementById("tourNext").onclick = () => tour_show(TOUR_IDX + 1);
  document.getElementById("tourSkip").onclick = tour_end;
  document.getElementById("tourSkip").addEventListener("pointerdown", tour_markDone);
  tour_show(0);
}
function tour_show(i) {
  const steps = tour_steps();
  if (i >= steps.length) { tour_end(); return; }
  if (i < 0) i = 0;
  TOUR_IDX = i;
  tour_markDone();
  const st = steps[i];
  if (st.before) { try { st.before(); } catch (e) { /* 忽略 */ } }
  document.getElementById("tourTitle").textContent = t(st.tk);
  document.getElementById("tourBody").textContent = t(st.bk);
  document.getElementById("tourCount").textContent = (i + 1) + "/" + steps.length;
  const prev = document.getElementById("tourPrev"), next = document.getElementById("tourNext");
  prev.textContent = t("tour_prev");
  prev.style.visibility = i === 0 ? "hidden" : "visible";
  next.textContent = (i === steps.length - 1) ? t("tour_done") : t("tour_next");
  document.getElementById("tourSkip").textContent = t("tour_skip");
  const ov = document.getElementById("tourOverlay");
  const hole = document.getElementById("tourHole");
  const tip = document.getElementById("tourTip");
  if (st.center) {
    hole.style.display = "none";
    tip.style.top = "50%"; tip.style.bottom = "auto";
    tip.style.left = "16px"; tip.style.right = "16px";
    tip.style.transform = "translateY(-50%)";
    ov.style.display = "block";
    return;
  }
  const el = document.querySelector(st.sel);
  if (!el) { tour_show(i + 1); return; }
  ov.style.display = "none";
  try { el.scrollIntoView({ block: "center" }); } catch (e) { /* 忽略 */ }
  if (TOUR_SHOW_TIMER) { clearTimeout(TOUR_SHOW_TIMER); TOUR_SHOW_TIMER = 0; }
  const gen = TOUR_GENERATION;
  TOUR_SHOW_TIMER = setTimeout(() => {
    TOUR_SHOW_TIMER = 0;
    if (gen !== TOUR_GENERATION) return;
    if (!ov.isConnected || TOUR_IDX !== i) return;
    const r = el.getBoundingClientRect();
    hole.style.display = "block";
    hole.style.top = Math.max(4, r.top - 8) + "px";
    hole.style.left = Math.max(4, r.left - 8) + "px";
    hole.style.width = (r.width + 16) + "px";
    hole.style.height = (r.height + 16) + "px";
    tip.style.transform = "none";
    tip.style.left = "16px"; tip.style.right = "16px";
    if (window.innerHeight - r.bottom > 230) {
      tip.style.top = (r.bottom + 16) + "px"; tip.style.bottom = "auto";
    } else {
      tip.style.bottom = (window.innerHeight - r.top + 16) + "px"; tip.style.top = "auto";
    }
    ov.style.display = "block";
  }, 450);
}
function tour_end() {
  TOUR_GENERATION++;
  tour_cancelTimers();
  TOUR_MANUAL = false;
  tour_markDone();
  const ov = document.getElementById("tourOverlay");
  if (ov) ov.remove();
  TOUR_IDX = -1;
}

function cmp_init() {
  initLang();
  CMP_OPTS = cp_listOptions();
  const cc = document.getElementById("cc");
  cc.autocomplete = "off";
  cc.innerHTML = CMP_OPTS.ccs.map(c => `<option>${cmp_escape(c)}</option>`).join("");
  cc.onchange = function () {
    cmp_noteChoice(cc);
    cmp_persistColleges();
    cmp_renderMajors();
    cmp_buildCourseIndex();
    cmp_renderCc2();
    if (!document.getElementById("step2").hidden) cmp_renderTargets();
  };
  const cc2 = document.getElementById("cc2");
  if (cc2) {
    cc2.autocomplete = "off";
    cc2.onchange = function () {
      cmp_noteChoice(cc2);
      cmp_persistColleges();
      cmp_onCc2Change();
    };
  }
  try {
    CMP_SAVED = JSON.parse(localStorage.getItem(LS_KEY) || "{}");
  } catch (e) { CMP_SAVED = {}; }
  /* 跨页打通：validate 页"去对比页分析"带过来的学校+课程+目标 */
  try {
    const ho = JSON.parse(localStorage.getItem("transferos_handoff") || "null");
    if (ho && (ho.cc_name || ho.courses)) {
      localStorage.removeItem("transferos_handoff");
      if (ho.cc_name) CMP_SAVED.cc_name = ho.cc_name;
      if (ho.cc2_name) CMP_SAVED.cc2_name = ho.cc2_name;
      if (ho.major_query) CMP_SAVED.major_query = ho.major_query;
      if (ho.courses) CMP_SAVED.courses = ho.courses;
      if (ho.courses2) CMP_SAVED.courses2 = ho.courses2;
      if (Array.isArray(ho.targets) && ho.targets.length) CMP_SAVED.targets = ho.targets;
    }
  } catch (e) { /* 忽略 */ }
  /* URL 参数（ucplan 等外站带入）：cc_name / major_query / targets，优先于本机保存 */
  try {
    const qs = new URLSearchParams(location.search);
    const qCc = qs.get("cc_name"), qMajor = qs.get("major_query"), qTg = qs.get("targets");
    if (qCc) CMP_SAVED.cc_name = qCc;
    if (qMajor) CMP_SAVED.major_query = qMajor;
    if (qTg) CMP_SAVED.targets = qTg.split(",").map(s => s.trim()).filter(Boolean);
  } catch (e) { /* 忽略 */ }
  if (CMP_SAVED.cc_name) {
    cmp_applySelect(cc, CMP_SAVED.cc_name);
    if ((cc.value || "") === CMP_SAVED.cc_name) cmp_noteChoice(cc);
  }
  if (CMP_SAVED.major_query) document.getElementById("major").value = CMP_SAVED.major_query;
  if (CMP_SAVED.courses) document.getElementById("courses").value = CMP_SAVED.courses;
  if (CMP_SAVED.gpa) document.getElementById("gpa").value = CMP_SAVED.gpa;
  cmp_renderMajors();
  cmp_renderCc2();
  if (CMP_SAVED.cc2_name && cc2) {
    cmp_applySelect(cc2, CMP_SAVED.cc2_name);
    if ((cc2.value || "") === CMP_SAVED.cc2_name) cmp_noteChoice(cc2);
    cmp_renderCc2();
  }
  if (CMP_SAVED.courses2) document.getElementById("courses2").value = CMP_SAVED.courses2;
  cmp_buildCourseIndex();
  cmp_buildCourseIndex2();
  cmp_renderPlans();
  CMP_AP = (typeof ap_uc_normalize === "function") ? ap_uc_normalize(CMP_SAVED && CMP_SAVED.ap) : [];
  cmp_showStep(CMP_SAVED.major_query ? 2 : 1);
  applyI18n();
  cmp_countCourses();
  cmp_placeholder();
  cmp_reassertColleges();
  requestAnimationFrame(cmp_reassertColleges);
  setTimeout(cmp_reassertColleges, 0);
  setTimeout(cmp_reassertColleges, 250);
  /* 7 步引导只自动出现一次。卡片真正画出来、或用户跳过/完成，都记成已看过。
   * 定时器带着 generation：跳过、完成、或从往返缓存回来都会作废，
   * 不会过几百毫秒又弹出第 1 步。回放按钮仍可手动打开。 */
  try {
    if (tour_shouldAutoShow(tour_isDone(), CMP_SAVED && CMP_SAVED.major_query)) {
      const gen = TOUR_GENERATION;
      TOUR_AUTO_TIMER = setTimeout(function () {
        TOUR_AUTO_TIMER = 0;
        if (gen !== TOUR_GENERATION) return;
        if (!tour_shouldAutoShow(tour_isDone(), CMP_SAVED && CMP_SAVED.major_query)) return;
        tour_start({ armed: true });
      }, 900);
    }
  } catch (e) { /* 忽略 */ }
  if (!window.__cmpPageShow) {
    window.__cmpPageShow = true;
    window.addEventListener("pageshow", function (ev) {
      try { cmp_reassertColleges(); } catch (e) { /* 忽略 */ }
      if (!ev.persisted) return;
      TOUR_GENERATION++;
      tour_cancelTimers();
      if (tour_isDone() && !TOUR_MANUAL) {
        const ov = document.getElementById("tourOverlay");
        if (ov) ov.remove();
        TOUR_IDX = -1;
      }
    });
  }
  cmp_handlePlanLink();
  /* 首页断点恢复 / Demo 一键直达：带 autorun 参数自动跑一次对比 */
  try {
    if (new URLSearchParams(location.search).get("autorun") === "1"
        && CMP_SAVED.cc_name && (CMP_SAVED.targets || []).length) {
      setTimeout(function () { cmp_run(); }, 400);
    }
  } catch (e) { /* 忽略 */ }
}

/* 两步输入：1=学校+专业，2=目标+课程 */
function cmp_showStep(n) {
  document.getElementById("step1").hidden = n !== 1;
  document.getElementById("step2").hidden = n !== 2;
  /* 学校下拉在 hidden 的步骤里被浏览器改回第一项时，重新露出来之前先对齐。 */
  if (n === 1) cmp_reassertColleges();
  if (n === 2) {
    cmp_renderTargets(Array.isArray(CMP_SAVED.targets) ? CMP_SAVED.targets : null);
    cmp_reassertChips();
    cmp_countCourses();
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function cmp_toStep1() { cmp_showStep(1); }

function cmp_toStep2() {
  const mq = document.getElementById("major").value.trim();
  if (!mq) { document.getElementById("major").focus(); return; }
  cmp_showStep(2);
}

/* 专业自动补全：该 CC 所有目标下的专业去重 */
let CMP_MAJORS = [];
let CMP_SUGG_LIST = [];
let CMP_SUGG_IDX = -1;

function cmp_renderMajors() {
  const cc = cmp_ccName();
  const set = new Set();
  const byTgt = (CMP_OPTS.by_cc[cc]) || {};
  Object.keys(byTgt).forEach(tg => (byTgt[tg] || []).forEach(m => set.add(m)));
  CMP_MAJORS = [...set].sort();
}

/* 第二所社区学院下拉：选项 = 全部 CC 减去主校（主校与第二所不能选同一所）；
 * 主校改成与第二所相同时，第二所自动清空；有第二所时显示第二课程框。 */
function cmp_renderCc2() {
  const ccEl = document.getElementById("cc");
  const cc = ccEl ? cmp_syncCollege(ccEl) : "";
  const sel = document.getElementById("cc2");
  if (!sel) return;
  const remembered = sel.dataset.userSet ? (sel.dataset.chosen || "") : (sel.value || "");
  sel.innerHTML = `<option value="">${cmp_escape(t("f_cc2_none"))}</option>`
    + CMP_OPTS.ccs.filter(c => c !== cc).map(c => `<option>${cmp_escape(c)}</option>`).join("");
  const keep = remembered && remembered !== cc ? remembered : "";
  cmp_applySelect(sel, keep);
  if (sel.dataset.userSet) sel.dataset.chosen = sel.value || "";
  const has2 = !!sel.value;
  const wrap = document.getElementById("courses2Wrap");
  if (wrap) wrap.hidden = !has2;
  const rm = document.getElementById("cc2Remove");
  if (rm) rm.hidden = !has2;
  const lab = document.getElementById("courses2Label");
  if (lab) lab.textContent = has2 ? `${t("f_courses2")} (${sel.value})` : t("f_courses2");
  if (!has2 && CMP_COURSE_BOX === "courses2") cmp_setCourseBox("courses");
}
function cmp_removeCc2() {
  const sel = document.getElementById("cc2");
  if (!sel) return;
  cmp_applySelect(sel, "");
  cmp_noteChoice(sel);
  cmp_persistColleges();
  cmp_onCc2Change();
}
function cmp_onCc2Change() {
  cmp_renderCc2();
  cmp_buildCourseIndex2();
  cmp_renderTargets();
  cmp_countCourses();
}

/* 课程搜索跟随最后聚焦的课程框：搜主校框用主校索引，搜第二所框用第二所索引。 */
let CMP_COURSE_BOX = "courses";
function cmp_setCourseBox(box) {
  CMP_COURSE_BOX = box;
  const inp = document.getElementById("courseSearch");
  if (inp) {
    const ccName = box === "courses2" ? cmp_cc2Name() : cmp_ccName();
    inp.placeholder = ccName ? `${t("ph_find_course")} (${ccName})` : t("ph_find_course");
  }
}

/* 自定义专业自动补全：原生 datalist 在移动端体验差，自绘下拉并支持键盘 */
function cmp_suggest() {
  const inp = document.getElementById("major");
  const box = document.getElementById("majorSugg");
  const q = inp.value.trim().toLowerCase();
  CMP_SUGG_LIST = (q ? CMP_MAJORS.filter(m => m.toLowerCase().includes(q)) : CMP_MAJORS).slice(0, 8);
  CMP_SUGG_IDX = -1;
  if (!CMP_SUGG_LIST.length) { box.hidden = true; return; }
  box.innerHTML = CMP_SUGG_LIST.map((m, i) =>
    `<div class="sugg-item" data-i="${i}">${cmp_escape(m)}</div>`).join("");
  box.hidden = false;
  box.querySelectorAll(".sugg-item").forEach(el => {
    el.addEventListener("mousedown", e => {
      e.preventDefault();
      inp.value = CMP_SUGG_LIST[+el.dataset.i];
      box.hidden = true;
      inp.focus();
    });
  });
}

function cmp_suggestPaint() {
  document.querySelectorAll("#majorSugg .sugg-item").forEach((el, i) =>
    el.classList.toggle("active", i === CMP_SUGG_IDX));
}

function cmp_suggestKey(e) {
  const box = document.getElementById("majorSugg");
  if (box.hidden) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    CMP_SUGG_IDX = e.key === "ArrowDown"
      ? Math.min(CMP_SUGG_IDX + 1, CMP_SUGG_LIST.length - 1)
      : Math.max(CMP_SUGG_IDX - 1, 0);
    cmp_suggestPaint();
  } else if (e.key === "Enter" && CMP_SUGG_IDX >= 0) {
    e.preventDefault();
    document.getElementById("major").value = CMP_SUGG_LIST[CMP_SUGG_IDX];
    box.hidden = true;
  } else if (e.key === "Escape") {
    box.hidden = true;
  }
}

function cmp_suggestHide() {
  setTimeout(() => { document.getElementById("majorSugg").hidden = true; }, 150);
}

/* 按课程名找课：从 articulation 报告里建本校课程 {code, title} 索引，
 * 大一新生不用背课程代码，搜 "accounting" 也能找到 ACCT 1B */
let CMP_COURSES = [];
let CMP_COURSES2 = [];
const CMP_COURSE_CACHE = {};
function cmp_buildIndexFor(cc) {
  if (!cc) return [];
  if (CMP_COURSE_CACHE[cc]) return CMP_COURSE_CACHE[cc];
  const seen = new Map();
  for (const r of cp_loadReports()) {
    if (r.cc_name !== cc) continue;
    for (const m of (r.mappings || [])) {
      if (m.cc_code && !seen.has(m.cc_code)) seen.set(m.cc_code, m.cc_title || "");
    }
  }
  const idx = [...seen.entries()]
    .map(([code, title]) => ({ code, title }))
    .sort((a, b) => a.code < b.code ? -1 : 1);
  CMP_COURSE_CACHE[cc] = idx;
  return idx;
}
function cmp_buildCourseIndex() {
  CMP_COURSES = cmp_buildIndexFor(cmp_ccName());
}
function cmp_buildCourseIndex2() {
  const name = cmp_cc2Name();
  CMP_COURSES2 = name ? cmp_buildIndexFor(name) : [];
}
/* 当前课程搜索用哪个学校的索引：跟随最后聚焦的课程框 */
function cmp_activeCourseIndex() {
  return CMP_COURSE_BOX === "courses2" ? CMP_COURSES2 : CMP_COURSES;
}
let CMP_COURSE_LIST = [], CMP_COURSE_IDX = -1;
function cmp_courseSearch() {
  const inp = document.getElementById("courseSearch");
  const box = document.getElementById("courseSugg");
  const q = inp.value.trim().toLowerCase();
  CMP_COURSE_LIST = q ? cmp_activeCourseIndex().filter(c =>
    c.code.toLowerCase().includes(q) || (c.title || "").toLowerCase().includes(q)).slice(0, 8) : [];
  CMP_COURSE_IDX = -1;
  if (!CMP_COURSE_LIST.length) { box.hidden = true; return; }
  box.innerHTML = CMP_COURSE_LIST.map((c, i) =>
    `<div class="sugg-item" data-i="${i}"><b>${cmp_escape(c.code)}</b>`
    + (c.title ? ` <span class="hint">— ${cmp_escape(c.title)}</span>` : "") + `</div>`).join("");
  box.hidden = false;
  box.querySelectorAll(".sugg-item").forEach(el => {
    el.addEventListener("mousedown", e => {
      e.preventDefault();
      cmp_addCourse(CMP_COURSE_LIST[+el.dataset.i].code);
      inp.focus();
    });
  });
}
function cmp_courseSearchPaint() {
  document.querySelectorAll("#courseSugg .sugg-item").forEach((el, i) =>
    el.classList.toggle("active", i === CMP_COURSE_IDX));
}
function cmp_courseSearchKey(e) {
  const box = document.getElementById("courseSugg");
  if (box.hidden) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    CMP_COURSE_IDX = e.key === "ArrowDown"
      ? Math.min(CMP_COURSE_IDX + 1, CMP_COURSE_LIST.length - 1)
      : Math.max(CMP_COURSE_IDX - 1, 0);
    cmp_courseSearchPaint();
  } else if (e.key === "Enter" && CMP_COURSE_IDX >= 0) {
    e.preventDefault();
    cmp_addCourse(CMP_COURSE_LIST[CMP_COURSE_IDX].code);
  } else if (e.key === "Escape") {
    box.hidden = true;
  }
}
function cmp_courseSearchHide() {
  setTimeout(() => { document.getElementById("courseSugg").hidden = true; }, 150);
}
/* 搜到的课一键加入当前聚焦的课程框（去重） */
function cmp_addCourse(code) {
  const ta = document.getElementById(CMP_COURSE_BOX === "courses2" ? "courses2" : "courses");
  const cur = ta.value.split(/[\n,，;；]+/).map(s => s.trim()).filter(Boolean);
  const k = code.toUpperCase().replace(/\s+/g, " ");
  if (!cur.some(c => c.toUpperCase().replace(/\s+/g, " ") === k)) {
    ta.value = (ta.value.trim() ? ta.value.trim() + "\n" : "") + code;
    cmp_countCourses();
  }
  document.getElementById("courseSearch").value = "";
  document.getElementById("courseSugg").hidden = true;
}

/* 非官方成绩单粘贴：只在本机解析粘贴文字，匹配当前课程框对应学校的课程索引。
 * 粘贴内容不进入任何请求；统计只发固定事件名。 */
let CMP_TRANSCRIPT_MATCHES = [];
function cmp_transcriptText(key, fallback, params) {
  try {
    if (typeof t === "function") {
      const v = t(key, params);
      if (v && v !== key) return v;
    }
  } catch (e) {}
  return fallback;
}
function cmp_normCourseCode(code) {
  if (typeof cp_normCode === "function") return cp_normCode(code);
  return String(code == null ? "" : code).trim().toUpperCase().replace(/[-._]/g, " ").replace(/\s+/g, " ");
}
function cmp_flatCourseCode(code) {
  return cmp_normCourseCode(code).replace(/ /g, "");
}
function cmp_transcriptGrade(line) {
  const tokens = String(line || "").toUpperCase().split(/[^A-Z0-9+]+/).filter(Boolean);
  const grades = new Set(["A", "B", "C", "D", "F", "W", "NP", "P", "CR", "NC", "I", "WU", "AU", "IP"]);
  for (let i = tokens.length - 1; i >= 0; i--) {
    if (grades.has(tokens[i])) return tokens[i];
  }
  return "";
}
function cmp_parseTranscript(text, index) {
  const byFlat = new Map();
  for (const c of (index || [])) {
    const flat = cmp_flatCourseCode(c && c.code);
    if (flat && !byFlat.has(flat)) byFlat.set(flat, c);
  }
  const found = new Map();
  for (const rawLine of String(text || "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const tokens = line.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
    let hit = null;
    for (let i = 0; i < tokens.length && !hit; i++) {
      for (let n = 3; n >= 1; n--) {
        if (i + n > tokens.length) continue;
        const cand = byFlat.get(tokens.slice(i, i + n).join(""));
        if (cand) { hit = cand; break; }
      }
    }
    if (!hit) continue;
    const grade = cmp_transcriptGrade(line);
    const checked = !(grade === "W" || grade === "F" || grade === "NP");
    const key = cmp_flatCourseCode(hit.code);
    if (!found.has(key)) {
      found.set(key, { code: hit.code, title: hit.title || "", grade, checked });
    } else {
      const prev = found.get(key);
      if (checked && !prev.checked) { prev.checked = true; prev.grade = grade; }
    }
  }
  return [...found.values()];
}
function cmp_transcriptIndexForBox(box) {
  if (box === "courses2") {
    if (!CMP_COURSES2 || !CMP_COURSES2.length) cmp_buildCourseIndex2();
    return CMP_COURSES2;
  }
  if (!CMP_COURSES || !CMP_COURSES.length) cmp_buildCourseIndex();
  return CMP_COURSES;
}
function cmp_toggleTranscriptPaste(e) {
  if (e && e.preventDefault) e.preventDefault();
  const box = document.getElementById("transcriptPaste");
  if (!box) return;
  box.hidden = !box.hidden;
  if (!box.hidden) {
    const ta = document.getElementById("transcriptText");
    if (ta && ta.focus) ta.focus();
  }
}
function cmp_renderTranscriptMatches(matches) {
  CMP_TRANSCRIPT_MATCHES = matches || [];
  const box = document.getElementById("transcriptMatches");
  const msg = document.getElementById("transcriptMsg");
  if (box) {
    box.innerHTML = CMP_TRANSCRIPT_MATCHES.map((m, i) =>
      `<label class="transcript-match"><input type="checkbox" class="transcript-course" data-i="${i}"${m.checked ? " checked" : ""} onchange="cmp_transcriptToggle(${i}, this.checked)"><span><b>${cmp_escape(m.code)}</b>${m.title ? ` — ${cmp_escape(m.title)}` : ""}${m.grade ? ` <span class="grade">${cmp_escape(m.grade)}</span>` : ""}</span></label>`).join("");
  }
  if (msg) {
    msg.textContent = CMP_TRANSCRIPT_MATCHES.length ? "" :
      cmp_transcriptText("transcript_none", "No course codes matched this college. Check the pasted text or the selected college.");
  }
  return CMP_TRANSCRIPT_MATCHES;
}
function cmp_transcriptToggle(i, checked) {
  if (CMP_TRANSCRIPT_MATCHES[i]) CMP_TRANSCRIPT_MATCHES[i].checked = !!checked;
}
function cmp_findTranscriptCourses() {
  const ta = document.getElementById("transcriptText");
  const matches = cmp_parseTranscript(ta ? ta.value : "", cmp_transcriptIndexForBox(CMP_COURSE_BOX));
  return cmp_renderTranscriptMatches(matches);
}
function cmp_writeTranscriptCourses(codes, boxId) {
  const ta = document.getElementById(boxId === "courses2" ? "courses2" : "courses");
  if (!ta) return 0;
  const cur = (ta.value || "").split(/[\n,，;；]+/).map(s => s.trim()).filter(Boolean);
  const seen = new Set(cur.map(c => cmp_flatCourseCode(c)));
  let added = 0;
  for (const code of (codes || [])) {
    const k = cmp_flatCourseCode(code);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    cur.push(code);
    added++;
  }
  ta.value = cur.join("\n");
  if (document.getElementById("courseCount")) cmp_countCourses();
  return added;
}
function cmp_confirmTranscriptPaste() {
  const selected = CMP_TRANSCRIPT_MATCHES.filter(m => m.checked).map(m => m.code);
  const msg = document.getElementById("transcriptMsg");
  if (!selected.length) {
    if (msg) msg.textContent = cmp_transcriptText("transcript_pick", "Select at least one course.");
    return 0;
  }
  const added = cmp_writeTranscriptCourses(selected, CMP_COURSE_BOX);
  const ta = document.getElementById("transcriptText");
  if (ta) ta.value = "";
  if (msg) msg.textContent = cmp_transcriptText("transcript_added", `Added ${selected.length} course(s).`, { n: selected.length });
  if (typeof window !== "undefined" && window.tosCount) tosCount("transcript-paste-used");
  return added;
}

/* 课程实时识别计数（两个框各计各的） */
function cmp_countCourses() {
  const countBox = (id) => document.getElementById(id).value
    .split(/[\n,，;；]+/).map(s => s.trim()).filter(Boolean).length;
  document.getElementById("courseCount").textContent = t("course_count", { n: countBox("courses") });
  const c2 = document.getElementById("courseCount2");
  if (c2) c2.textContent = t("course_count", { n: countBox("courses2") });
}

function cmp_placeholder() {
  const box = document.getElementById("result");
  box.dataset.cmp = "";
  box.innerHTML = `<div class="ph-card"><div class="illus">${illus("search")}</div>`
    + `<div class="ph-title">${cmp_escape(t("ph_ready_title"))}</div>`
    + `<div class="ph-tip">${cmp_escape(t("ph_cmp_tip"))}</div></div>`;
}

function cmp_renderTargets(selected) {
  const cc = cmp_ccName();
  const cc2 = cmp_cc2Name();
  const box = document.getElementById("targets");
  /* 目标校取两所 CC 的并集：只在第二所报告里有的目标也能比。
   * selected 为数组时按它恢复（刷新）；不传则全部选中。 */
  const tgts = Object.keys((CMP_OPTS.by_cc[cc]) || {});
  if (cc2) for (const x of Object.keys((CMP_OPTS.by_cc[cc2]) || {})) if (!tgts.includes(x)) tgts.push(x);
  box.innerHTML = tgts.map(name => {
    const on = !selected || selected.includes(name);
    const v = cmp_escape(name);
    return `<button type="button" class="chip${on ? " on" : ""}" data-v="${v}" data-on="${on ? "1" : "0"}" aria-pressed="${on ? "true" : "false"}" onclick="cmp_toggleChip(this)">${v}</button>`;
  }).join("") || `<span class="hint">${cmp_escape(t("no_report_for_cc"))}</span>`;
}

function cmp_apGroups() {
  const groups = [];
  if (typeof AP_UC === "undefined") return groups;
  for (const exam of AP_UC.exams) {
    let g = groups[groups.length - 1];
    if (!g || g.name !== exam.group) {
      g = { name: exam.group, exams: [] };
      groups.push(g);
    }
    g.exams.push(exam);
  }
  return groups;
}

function cmp_renderApForm() {
  const pick = document.getElementById("apExamPick");
  const score = document.getElementById("apScorePick");
  const list = document.getElementById("apList");
  if (!pick || !score || !list || typeof AP_UC === "undefined" || typeof t !== "function") return;
  const opt = (exam) => `<option value="${exam.id}">${cmp_escape(exam.name)}</option>`;
  let examsHtml = `<option value="">${cmp_escape(t("ap_pick_placeholder"))}</option>`;
  for (const g of cmp_apGroups()) {
    if (g.exams.length < 2) examsHtml += opt(g.exams[0]);
    else examsHtml += `<optgroup label="${cmp_escape(g.name)}">${g.exams.map(opt).join("")}</optgroup>`;
  }
  pick.innerHTML = examsHtml;
  pick.value = "";
  score.innerHTML = AP_UC_SCORES.map(s => `<option value="${s}">${cmp_escape(t("ap_score_" + s))}</option>`).join("");
  score.value = "unknown";
  if (!CMP_AP.length) {
    list.innerHTML = `<div class="hint">${cmp_escape(t("ap_none"))}</div>`;
    return;
  }
  list.innerHTML = CMP_AP.map(row => {
    const exam = ap_uc_exam(row.id);
    if (!exam) return "";
    const opts = AP_UC_SCORES.map(s =>
      `<option value="${s}"${s === row.score ? " selected" : ""}>${cmp_escape(t("ap_score_" + s))}</option>`).join("");
    return `<div class="ap-row"><span class="ap-name">${cmp_escape(exam.name)}</span>`
      + `<button type="button" class="linkbtn ap-remove" onclick="cmp_apRemove('${exam.id}')">${cmp_escape(t("ap_remove"))}</button>`
      + `<select class="ap-score" aria-label="${cmp_escape(t("ap_pick_score") + " " + exam.name)}" onchange="cmp_apSetScore('${exam.id}', this.value)">${opts}</select></div>`;
  }).join("");
}

function cmp_persistAp() {
  const snap = (typeof ap_uc_normalize === "function") ? ap_uc_normalize(CMP_AP) : [];
  CMP_AP = snap;
  try {
    const prev = JSON.parse(localStorage.getItem(LS_KEY) || "{}");
    prev.ap = snap;
    localStorage.setItem(LS_KEY, JSON.stringify(prev));
  } catch (e) { /* 忽略 */ }
  if (CMP_SAVED && typeof CMP_SAVED === "object") CMP_SAVED.ap = snap;
}

function cmp_apAdd() {
  const pick = document.getElementById("apExamPick");
  const scoreEl = document.getElementById("apScorePick");
  const msg = document.getElementById("apFormMsg");
  const id = pick ? pick.value : "";
  if (!id || typeof ap_uc_exam !== "function" || !ap_uc_exam(id)) {
    if (msg) msg.textContent = t("ap_pick_first");
    return;
  }
  const score = scoreEl && AP_UC_SCORES.indexOf(scoreEl.value) !== -1 ? scoreEl.value : "unknown";
  const existing = CMP_AP.find(e => e.id === id);
  if (existing) {
    existing.score = score;
    if (msg) msg.textContent = t("ap_dup");
  } else {
    CMP_AP.push({ id: id, score: score });
    if (msg) msg.textContent = "";
  }
  cmp_renderApForm();
  cmp_apChanged();
}

function cmp_apSetScore(id, score) {
  const row = CMP_AP.find(e => e.id === id);
  if (!row || typeof AP_UC_SCORES === "undefined" || AP_UC_SCORES.indexOf(score) === -1) return;
  row.score = score;
  cmp_apChanged();
}

function cmp_apRemove(id) {
  CMP_AP = CMP_AP.filter(e => e.id !== id);
  const msg = document.getElementById("apFormMsg");
  if (msg) msg.textContent = "";
  cmp_renderApForm();
  cmp_apChanged();
}

function cmp_apChanged() {
  cmp_persistAp();
  const box = document.getElementById("result");
  if (CMP_RUNNING || !box || box.dataset.cmp !== "1" || !lastCmpResult) return;
  const y = window.scrollY || 0;
  cmp_render(lastCmpResult, { keepScroll: true });
  window.scrollTo(0, y);
}

/* 只展示 UC 系统转学科目要求。不改课程对比，不算学分，也不判断能否替代专业预备课。 */
function cmp_apCard() {
  if (typeof ap_uc_describe !== "function" || typeof t !== "function") return "";
  const described = ap_uc_describe(CMP_AP);
  if (!described.rows.length) return "";
  const rows = described.rows.map(r => {
    let status;
    if (r.kind === "need_score") status = t("ap_need_score");
    else if (r.kind === "no_credit") status = t("ap_no_credit");
    else status = t("ap_satisfies", { areas: r.areas });
    return `<div class="req"><span class="code">${cmp_escape(r.name)}</span>`
      + `<div class="hint">${cmp_escape(t("ap_score_label"))}${t_colon()}${cmp_escape(t("ap_score_" + r.score))} · ${cmp_escape(status)}</div></div>`;
  }).join("");
  const english = described.showEnglishNote ? `<div class="hint">${cmp_escape(t("ap_english_note"))}</div>` : "";
  const multi = described.showMultiNote ? `<div class="hint">${cmp_escape(t("ap_multi_note"))}</div>` : "";
  const src = (typeof AP_UC !== "undefined" && AP_UC.source) || "";
  const checked = (typeof AP_UC !== "undefined" && AP_UC.checked) || "";
  return `<div class="card ap-block" id="apResult">`
    + `<div class="section-title">${cmp_escape(t("ap_block_title"))}</div>`
    + `<div class="hint">${cmp_escape(t("ap_legend"))}</div>`
    + rows + english + multi
    + `<div class="hint ap-foot">${cmp_escape(t("ap_major_line"))}</div>`
    + `<div class="hint"><a href="https://assist.org" target="_blank" rel="noopener">${cmp_escape(t("ap_assist_link"))}</a>`
    + (src ? ` · <a href="${cmp_escape(src)}" target="_blank" rel="noopener">${cmp_escape(t("ap_uc_link"))}</a>` : "")
    + `</div>`
    + (checked ? `<div class="meta">${cmp_escape(t("ap_source_line", { date: checked }))}</div>` : "")
    + `</div>`;
}

function cmp_run() {
  const box = document.getElementById("result");
  const btn = document.getElementById("go");
  const ccName = cmp_ccName();
  const cc2Name = cmp_cc2Name();
  const majorQuery = document.getElementById("major").value.trim() || "computer science";
  const targets = cmp_chosenTargets();
  const courses = document.getElementById("courses").value
    .split(/[\n,，;；]+/).map(s => s.trim()).filter(Boolean);
  const courses2 = document.getElementById("courses2").value
    .split(/[\n,，;；]+/).map(s => s.trim()).filter(Boolean);

  try {
    CMP_SAVED = { cc_name: ccName, cc2_name: cc2Name, major_query: majorQuery, targets, courses: courses.join("\n"), courses2: courses2.join("\n"), gpa: document.getElementById("gpa").value.trim(), ap: (typeof ap_uc_normalize === "function") ? ap_uc_normalize(CMP_AP) : [] };
    localStorage.setItem(LS_KEY, JSON.stringify(CMP_SAVED));
  } catch (e) { /* 忽略 */ }

  if (!targets.length) {
    box.innerHTML = `<div class="alert">${cmp_escape(t("alert_no_targets"))}</div>`;
    box.dataset.cmp = "";
    return;
  }
  if (window.tosCount) tosCount("compare-run");
  btn.disabled = true;
  box.innerHTML = skelHTML();
  CMP_RUNNING = true;
  _cmpExcluded = new Set();
  /* What-If 与黄金路径用的已修课：带学校归属（同一代码两校都修过要分开算） */
  _cmpFullCourses = [
    ...courses.map(c => ({ cc: ccName, code: cp_normCode(c) })),
    ...courses2.map(c => ({ cc: cc2Name, code: cp_normCode(c) })),
  ].filter(x => x.code && x.cc);
  setTimeout(() => {
    try {
      const d = cp_compare(ccName, majorQuery, targets, courses, cc2Name, courses2);
      lastCmpResult = d;
      cmp_render(d);
    } catch (e) {
      box.innerHTML = `<div class="alert">${cmp_escape(t("err_prefix") + e.message)}</div>`;
      box.dataset.cmp = "";
    }
    CMP_RUNNING = false;
    btn.disabled = false;
  }, 60);
}

function cmp_badge(s) {
  const m = {
    covered: t("st_covered"), missing: t("st_missing"),
    no_articulation: t("st_no_articulation"), no_agreement: t("st_no_agreement"),
  };
  return `<span class="st ${s}">${cmp_escape(m[s] || s)}</span>`;
}

/* GPA 显示：最多两位小数、至少一位（4 → "4.0"，3.9 → "3.9"，3.94 → "3.94"） */
function cmp_fmtGpa(v) {
  if (v === null || v === undefined || !isFinite(Number(v))) return "?";
  let s = (Math.round(Number(v) * 100) / 100).toFixed(2);
  if (s.endsWith("0")) s = s.slice(0, -1);
  if (s.endsWith(".")) s += "0";
  return s;
}

function cmp_admitBadge(d, tt) {
  if (!/ucla/i.test(tt.target_name || "")) return "";
  if (typeof admit_findUcla !== "function") return "";
  const m = admit_findUcla(d.major_query || tt.major_label || "");
  if (!m) return "";
  const rate = (m.r === null || m.r === undefined) ? "?" : Math.round(m.r * 100) + "%";
  /* 源数据里部分专业 25th 与 75th 本就相等（如 CS 均为 4.0）：显示单值，不造假区间 */
  const gpa = (m.g1 !== null && m.g1 !== undefined && m.g2 !== null && m.g2 !== undefined)
    ? (Number(m.g1) === Number(m.g2) ? cmp_fmtGpa(m.g1) : `${cmp_fmtGpa(m.g1)}–${cmp_fmtGpa(m.g2)}`)
    : "?";
  const imp = m.imp
    ? `<div class="risk">⚠️ ${cmp_escape(t("admit_impacted"))}</div>
       <div class="hint">💡 ${cmp_escape(t("admit_tip"))}</div>` : "";
  return `<div class="section-title">${cmp_escape(t("admit_title"))} · UCLA Transfer Profile ${cmp_escape((typeof ADMIT_DATA !== "undefined" && ADMIT_DATA.cycle) || "")}</div>
    <div class="req"><span class="code">${cmp_escape(m.n)}</span>
      <div class="ttl">${cmp_escape(t("admit_rate"))}${t_colon()}${cmp_escape(rate)} · ${cmp_escape(t("admit_applicants", { n: m.a === null ? "?" : m.a }))}</div>
      <div class="hint">${cmp_escape(t("admit_gpa"))}${t_colon()}${cmp_escape(gpa)}</div>
    </div>${imp}`;
}

/* 汇总表用的录取率简写（仅 UCLA 有官方数据） */
function cmp_admitCompact(d, tt) {
  if (!/ucla/i.test(tt.target_name || "")) return "—";
  if (typeof admit_findUcla !== "function") return "—";
  const m = admit_findUcla(d.major_query || tt.major_label || "");
  if (!m || m.r === null || m.r === undefined) return "—";
  return Math.round(m.r * 100) + "%";
}

function cmp_summaryTable(d, chanceArr) {
  const rows = d.targets.map((tt, i) => {
    if (tt.status === "no_agreement")
      return `<tr><td><b>${cmp_escape(tt.target_name)}</b></td><td colspan="5" class="hint">${cmp_escape(t("st_no_agreement"))}</td></tr>`;
    const missing = (tt.items || []).filter(i => i.status === "missing").length;
    const wasted = (tt.wasted || []).length;
    return `<tr>
      <td><b>${cmp_escape(tt.target_name)}</b>${tt.academic_year ? `<div class="hint">${cmp_escape(tt.academic_year)}</div>` : ""}</td>
      <td class="num"><b>${tt.coverage_pct}%</b></td>
      <td class="num">${cmp_escape(cmp_admitCompact(d, tt))}</td>
      <td class="num">${cmp_chanceCell(chanceArr[i])}</td>
      <td class="num">${missing}</td>
      <td class="num">${wasted ? "⚠️ " + wasted : "—"}</td>
    </tr>`;
  }).join("");
  return `<div class="card"><div class="section-title">${cmp_escape(t("sum_title"))}</div>
    <div class="tbl-wrap"><table class="sum-table">
      <tr><th>${cmp_escape(t("sum_target"))}</th><th class=\"num\">${cmp_escape(t("sum_coverage"))}</th><th class="num">${cmp_escape(t("sum_admit"))}</th><th class="num">${cmp_escape(t("sum_chance"))}</th><th class="num">${cmp_escape(t("sum_missing"))}</th><th class="num">${cmp_escape(t("sum_wasted"))}</th></tr>
      ${rows}
    </table></div>
    <div class="hint">${cmp_escape(t("sum_tip"))}</div>
  </div>`;
}

/* 待修聚合：所有目标的缺失要求按 CC 课程聚合，按"一课多用"排序；
 * 每门缺失课同时记下在哪所学校能补（options_detail 的来源 CC）。 */
function cmp_needList(d) {
  const need = new Map();  /* normCode -> {code, targets:[], ccs:[]} */
  for (const tt of d.targets) {
    if (tt.status === "no_agreement") continue;
    for (const it of (tt.items || [])) {
      if (it.status !== "missing") continue;
      for (const c of (it.options || [])) {
        const k = cp_normCode(c);
        if (!k) continue;
        if (!need.has(k)) need.set(k, { code: String(c).trim(), targets: [], ccs: [] });
        const e = need.get(k);
        if (!e.targets.includes(tt.target_name)) e.targets.push(tt.target_name);
      }
      for (const o of (it.options_detail || [])) {
        const k = cp_normCode(o.code);
        if (!k || !need.has(k)) continue;
        const e = need.get(k);
        if (o.cc && !e.ccs.includes(o.cc)) e.ccs.push(o.cc);
      }
    }
  }
  return [...need.values()]
    .sort((a, b) => b.targets.length - a.targets.length || (a.code < b.code ? -1 : 1));
}

/* TAG 保底计数：GPA 达标且不在排除名单的校区数 */
function cmp_tagOkCount(gpa, majorQuery) {
  if (gpa == null || typeof TAG_CHANCE === "undefined" || !TAG_CHANCE.campuses) return 0;
  const q = String(majorQuery || "").toLowerCase().trim();
  return TAG_CHANCE.campuses.filter(c => {
    const hit = q && (c.excluded || []).find(e => {
      const el = String(e).toLowerCase();
      return el.includes(q) || q.includes(el);
    });
    return !hit && c.gpa[1] > 0 && gpa >= c.gpa[1];
  }).length;
}

/* 💡 策略型结论：冲刺 / 主攻 / 保底三档 + 先补哪门课。
 * 有 GPA 时按录取概率分档（UCLA band=1 → 冲刺；其余按覆盖率排主攻；TAG 达标为保底）；
 * 无 GPA 时退化为覆盖率最高 + 提示填 GPA。 */
function cmp_verdict(d, chanceArr, gpa) {
  const ok = d.targets.filter(tt => tt.status !== "no_agreement");
  if (!ok.length)
    return `<div class="card verdict"><div class="verdict-text">💡 ${cmp_escape(t("verdict_no_target"))}</div></div>`;
  const need = cmp_needList(d);
  /* n=1 时单复数（EN/ES） */
  const coursePart = need.length
    ? (need[0].targets.length === 1
        ? t("verdict_course_1", { code: need[0].code })
        : t("verdict_course", { code: need[0].code, n: need[0].targets.length }))
    : t("verdict_course_done");
  /* 有目标无协议时，"已覆盖全部要求"只针对有协议的目标，必须注明未纳入的那个 */
  const noAgreeV = (d.targets || []).filter(tt => tt.status === "no_agreement");
  const exclNote = noAgreeV.length
    ? t("verdict_excl", { names: noAgreeV.map(x => x.target_name).join(t("verdict_list_sep")) })
    : "";
  const tagN = cmp_tagOkCount(gpa, d.major_query);
  const safetyPart = tagN ? t("verdict_safety", { n: tagN }) : "";

  const label = (tt) => {
    const ch = chanceArr[d.targets.indexOf(tt)];
    const band = ch && ch.band;
    if (/ucla/i.test(tt.target_name || "") && band)
      return t("verdict_item_chance", { name: tt.target_name, level: t(band === 3 ? "ch_high" : band === 2 ? "ch_mid" : "ch_low") });
    return t("verdict_item_cov", { name: tt.target_name, pct: tt.coverage_pct });
  };

  let head;
  if (gpa == null) {
    /* 无 GPA：退化为覆盖率最高 + 提示填 GPA（不用录取概率口径，避免误导） */
    const best = [...ok].sort((a, b) => b.coverage_pct - a.coverage_pct)[0];
    head = t("verdict_target", { list: t("verdict_item_cov", { name: best.target_name, pct: best.coverage_pct }) })
      + t("verdict_sep1") + t("verdict_need_gpa");
  } else {
    const reachItems = [], mainTargets = [];
    for (const tt of ok) {
      const ch = chanceArr[d.targets.indexOf(tt)];
      if (/ucla/i.test(tt.target_name || "") && ch && ch.band === 1) reachItems.push(tt);
      else mainTargets.push(tt);
    }
    mainTargets.sort((a, b) => b.coverage_pct - a.coverage_pct);
    const parts = [];
    if (reachItems.length) parts.push(t("verdict_reach", { list: reachItems.map(label).join(t("verdict_list_sep")) }));
    if (mainTargets.length) parts.push(t("verdict_target", { list: mainTargets.map(label).join(t("verdict_list_sep")) }));
    if (safetyPart) parts.push(safetyPart);
    head = parts.join(t("verdict_sep2"));
  }
  const text = head + t("verdict_sep1") + coursePart + exclNote + t("verdict_end");
  return `<div class="card verdict"><div class="verdict-text">💡 ${cmp_escape(text)}</div></div>`;
}

/* 🎯 待修清单：所有目标的缺失要求按 CC 课程聚合，
 * 按"一课多用"（能补上几个目标）排序——这就是工具的核心答案：
 * 选课（先修什么）、差异性（这门课哪个目标要、哪个不要）、少修白课。 */
function cmp_actionPlan(d) {
  /* 诚实空态：一个有协议的目标都没有时，绝不能显示"已覆盖全部要求"——
   * 那时根本没比对任何要求。 */
  const noAgree = (d.targets || []).filter(tt => tt.status === "no_agreement");
  const hasOk = (d.targets || []).some(tt => tt.status !== "no_agreement");
  if (!hasOk) {
    return `<div class="card"><div class="section-title">🎯 ${cmp_escape(t("plan_title"))}</div>`
      + `<div class="hint">${cmp_escape(t("plan_no_data"))}</div></div>`;
  }
  const excl = noAgree.length
    ? `<div class="hint">${cmp_escape(t("plan_excl", { names: noAgree.map(x => x.target_name).join(t("verdict_list_sep")) }))}</div>`
    : "";
  const rows = cmp_needList(d)
    .map(e => `<div class="req"><span class="code">${cmp_escape(e.code)}</span>`
      + `<div class="hint">→ ${cmp_escape(e.targets.join(t_sep()))} · ${cmp_escape(t("plan_need_n", { n: e.targets.length }))}`
      + (e.ccs.length ? ` · ${cmp_escape(t("need_at", { ccs: e.ccs.join(t("verdict_list_sep")) }))}` : "")
      + `</div></div>`)
    .join("");
  const waste = new Map(); /* cc|normCode -> {code, cc, targets:[]} */
  for (const tt of d.targets) {
    if (tt.status === "no_agreement") continue;
    for (const w of (tt.wasted || [])) {
      const k = (w.cc_name || "") + "|" + cp_normCode(w.cc_code);
      if (!cp_normCode(w.cc_code)) continue;
      if (!waste.has(k)) waste.set(k, { code: String(w.cc_code).trim(), cc: w.cc_name || "", targets: [] });
      const e = waste.get(k);
      if (!e.targets.includes(tt.target_name)) e.targets.push(tt.target_name);
    }
  }
  const wasteHtml = [...waste.values()].map(e =>
    `<div class="risk">⚠️ ${cmp_escape(e.cc ? `${e.code} (${e.cc})` : e.code)}${cmp_escape(t("waste_at", { t: e.targets.join(t_sep()) }))}</div>`
  ).join("");
  const body = (rows || wasteHtml)
    ? (wasteHtml + (rows || `<div class="hint">${cmp_escape(t("plan_empty"))}</div>`) + excl)
    : `<div class="hint">✅ ${cmp_escape(t("plan_empty"))}</div>${excl}`;
  const planBtn = '<div class="btn-row" style="margin-top:12px"><a class="btn" style="text-align:center;text-decoration:none" href="semester.html">' + cmp_escape(t('btn_plan_semester')) + ' \u2192</a></div>';
  return `<div class="card"><div class="section-title">${cmp_escape(t("plan_title"))}</div>`
    + `<div class="hint">${cmp_escape(t("plan_tip"))}</div>${body}${planBtn}</div>`;
}

function cmp_gpa() {
  const el = document.getElementById("gpa");
  const v = el ? parseFloat(el.value) : NaN;
  return (v >= 0 && v <= 5) ? Math.round(v * 100) / 100 : null;
}

/* 录取概率档位：历史录取率 + GPA 对位(25th/75th) + impacted + 申请趋势(2024→2025)。
 * 输出档位 3=高/2=中/1=低 + 依据列表；只做参考评估，不做录取保证。 */
function cmp_chanceUcla(m, gpa) {
  if (!m || m.r == null) return null;
  let s = m.r >= 0.35 ? 3 : m.r >= 0.15 ? 2 : 1;
  const factors = [t("ch_f_rate", { r: Math.round(m.r * 100) })];
  if (gpa != null && m.g1 != null && m.g2 != null) {
    if (gpa >= m.g2) { s += 1; factors.push(t("ch_f_gpa_high", { g: cmp_fmtGpa(m.g2) })); }
    else if (gpa < m.g1) { s -= 1; factors.push(t("ch_f_gpa_low", { g: cmp_fmtGpa(m.g1) })); }
    else factors.push(t("ch_f_gpa_mid"));
  }
  if (m.imp) {
    factors.push(t("ch_f_impacted"));
    if (!(gpa != null && m.g2 != null && gpa >= m.g2)) s -= 1;
  }
  if (m.a24 && m.a) {
    const tr = (m.a - m.a24) / m.a24;
    const pct = Math.round(tr * 100);
    if (tr >= 0.2) { s -= 1; factors.push(t("ch_f_trend_up", { p: pct })); }
    else if (tr <= -0.1) { s += 1; factors.push(t("ch_f_trend_down", { p: pct })); }
    else factors.push(t("ch_f_trend_flat", { p: (pct >= 0 ? "+" : "") + pct }));
  }
  s = Math.max(1, Math.min(3, s));
  return { band: s, factors: factors };
}

function cmp_bandChip(band) {
  if (band === 3) return `<span class="st pass">${cmp_escape(t("ch_high"))}</span>`;
  if (band === 2) return `<span class="st warn">${cmp_escape(t("ch_mid"))}</span>`;
  if (band === 1) return `<span class="st fail">${cmp_escape(t("ch_low"))}</span>`;
  return `<span class="st no_agreement">${cmp_escape(t("ch_na"))}</span>`;
}

/* 单个目标的概率评估：UCLA 有分专业官方数据；其他 UC 无分专业数据→诚实标注 */
function cmp_chanceFor(tt, d, gpa) {
  if (tt.status === "no_agreement") return null;
  if (!/ucla/i.test(tt.target_name || "")) return { na: true };
  const m = (typeof admit_findUcla === "function")
    ? admit_findUcla(d.major_query || tt.major_label || "") : null;
  if (!m) return { naMajor: true };
  return cmp_chanceUcla(m, gpa);
}

function cmp_chanceCell(ch) {
  if (!ch || ch.na || ch.naMajor) return `<span class="hint">—</span>`;
  return cmp_bandChip(ch.band);
}

/* TAG 一致性：六校 TAG 的 GPA 门槛 vs 用户 GPA + 专业排除名单关键词核对。
 * showUci2028 为 true（对比目标含 UCI）时，另附 Fall 2028 未来提示：
 * 只展示 TAG_CHANCE 里的 future_excluded_2028，不参与任何判定。 */
const CMP_TAGCS_IDS = ["uc-merced", "uc-riverside", "uc-santa-cruz"];
function cmp_tagStrip(majorQuery, gpa, showUci2028) {
  const campuses = (typeof TAG_CHANCE !== "undefined" && TAG_CHANCE.campuses) || [];
  if (!campuses.length) return "";
  const q = String(majorQuery || "").toLowerCase().trim();
  const rows = campuses.map(c => {
    const exclHit = q && (c.excluded || []).find(e => {
      const el = String(e).toLowerCase();
      return el.includes(q) || q.includes(el);
    });
    const glo = c.gpa[0], ghi = c.gpa[1];
    const gpaTxt = glo === ghi ? String(glo) : `${glo}–${ghi}`;
    let badge, note = "";
    if (exclHit) {
      badge = `<span class="st fail">${cmp_escape(t("tag_no"))}</span>`;
      note = t("tag_excluded_note");
    } else if (gpa != null && glo > 0) {
      if (gpa >= ghi) badge = `<span class="st pass">✅</span>`;
      else if (gpa >= glo) { badge = `<span class="st warn">⚠️</span>`; note = t("tag_partial_note"); }
      else { badge = `<span class="st warn">⚠️</span>`; note = t("tag_below_note", { g: glo }); }
    } else {
      /* 没填 GPA（或该校无 GPA 门槛）：写明含义，不再留裸 "—" */
      badge = `<span class="st no_agreement">${cmp_escape(t("tag_not_excluded"))}</span>`;
      if (gpa == null) note = t("tag_enter_gpa");
    }
    if (!exclHit && (c.excluded || []).length) note += (note ? " " : "") + t("tag_check_excl");
    /* 计算机科学：官方 TAG matrix / 校方 TAG 页面核实过的逐校说明（见 UPDATING.md） */
    if (!exclHit && /\b(computer science|cs|cse)\b/i.test(q) && CMP_TAGCS_IDS.indexOf(c.id) !== -1)
      note += (note ? " " : "") + t("tagcs_" + c.id);
    return `<div class="req"><span class="code">${cmp_escape(c.name)}</span> ${badge}`
      + `<div class="hint">TAG GPA ${cmp_escape(gpaTxt)}${note ? " · " + cmp_escape(note) : ""}</div></div>`;
  }).join("");
  let futureNote = "";
  if (showUci2028) {
    const uci = campuses.find(c => c.id === "uc-irvine" || /irvine/i.test(c.name || ""));
    const list = (uci && uci.future_excluded_2028) || [];
    if (list.length) {
      futureNote = `<div class="hint" style="margin-top:8px">⚠️ ${cmp_escape(t("tag_f2028_lead"))}<br>`
        + list.map(e => `• ${cmp_escape(e)}`).join("<br>")
        + `<br><a href="https://www.admissions.uci.edu/apply/transfer-students/guaranteed-admissions.php" target="_blank" rel="noopener">${cmp_escape(t("tag_f2028_src"))}</a></div>`;
    }
  }
  return `<div class="section-title">${cmp_escape(t("tag_strip_title"))}</div>`
    + `<div class="hint">${cmp_escape(t("tag_strip_tip"))}</div>` + rows + futureNote
    + `<div class="hint" style="margin-top:6px"><a href="https://admission.universityofcalifornia.edu/admission-requirements/transfer-requirements/transfer-admission-guarantee-tag.html" target="_blank" rel="noopener">${cmp_escape(t("tag_official_link"))}</a></div>`;
}

function cmp_chanceCard(d, chanceArr, gpa) {
  const perTarget = d.targets.map((tt, i) => {
    if (tt.status === "no_agreement") return "";
    const ch = chanceArr[i];
    const inner = (!ch || ch.na || ch.naMajor)
      ? `<span class="st no_agreement">—</span><div class="hint">${ch && ch.naMajor ? cmp_escape(t("ch_no_major")) : `<a href="https://www.universityofcalifornia.edu/about-uc/information-center/transfers-major" target="_blank" rel="noopener">${cmp_escape(t("ch_no_data"))}</a>`}</div>`
      : `${cmp_bandChip(ch.band)}<div class="hint">${ch.factors.map(f => cmp_escape(f)).join(" · ")}</div>`;
    return `<div class="req"><span class="code">${cmp_escape(tt.target_name)}</span> ${inner}</div>`;
  }).join("");
  const showUci2028 = d.targets.some(tt => /irvine/i.test(tt.target_name || ""));
  return `<div class="card"><div class="section-title">${cmp_escape(t("chance_title"))}</div>`
    + `<div class="hint">${cmp_escape(t("chance_tip"))}</div>`
    + (gpa != null ? "" : `<div class="hint">💡 ${cmp_escape(t("chance_need_gpa"))}</div>`)
    + perTarget + cmp_tagStrip(d.major_query, gpa, showUci2028)
    + `<div class="hint">${cmp_escape(t("chance_disc"))}</div></div>`;
}

function cmp_toggle(i) {
  const card = document.getElementById("cmpcard" + i);
  if (!card) return;
  const body = card.querySelector(".cmp-body");
  const tg = card.querySelector(".exp-toggle");
  const open = body.hidden;
  body.hidden = !open;
  if (tg) tg.textContent = t(open ? "collapse_detail" : "expand_detail");
}

/* ---- 课程输入容错：未识别课程 + "你是不是指"模糊提示 ---- */
function cmp_lev(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = new Array(n + 1), cur = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++)
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    const tmp = prev; prev = cur; cur = tmp;
  }
  return prev[n];
}

function cmp_suggestCourse(raw, boxId) {
  const flat = cp_flat(raw);
  const idx = boxId === "courses2" ? CMP_COURSES2 : CMP_COURSES;
  if (!flat || !idx || !idx.length) return null;
  const known = new Set(idx.map(e => cp_flat(e.code)));
  if (known.has(flat)) return null; /* 已识别：不需要建议 */
  let best = null, bestD = 3; /* 最多容忍 2 个编辑 */
  for (const e of idx) {
    const f = cp_flat(e.code);
    if (f === flat) continue;
    const dd = cmp_lev(flat, f);
    if (dd >= bestD) continue;
    if (dd > 1 && f.slice(0, 2) !== flat.slice(0, 2)) continue; /* 前缀不同且距离>1：大概率不是 */
    bestD = dd; best = e.code;
  }
  return best;
}

function cmp_unrecognized() {
  if (!CMP_COURSES || !CMP_COURSES.length) cmp_buildCourseIndex();
  const out = [];
  const check = (boxId, idx) => {
    const raws = document.getElementById(boxId).value
      .split(/[\n,，;；]+/).map(s => s.trim()).filter(Boolean);
    const known = new Set((idx || []).map(e => cp_flat(e.code)));
    for (const r of raws) {
      const f = cp_flat(r);
      if (f && !known.has(f)) out.push({ raw: r, box: boxId });
    }
  };
  check("courses", CMP_COURSES);
  const cc2 = document.getElementById("cc2");
  if (cc2 && cc2.value) {
    if (!CMP_COURSES2 || !CMP_COURSES2.length) cmp_buildCourseIndex2();
    check("courses2", CMP_COURSES2);
  }
  return out;
}

function cmp_unrecCard() {
  const unrec = cmp_unrecognized();
  if (!unrec.length) return "";
  const rows = unrec.map((u, i) => {
    const sug = cmp_suggestCourse(u.raw, u.box);
    const where = u.box === "courses2"
      ? ` <span class="hint">(${(document.getElementById("cc2") || {}).value || ""})</span>` : "";
    return `<div class="unrec-row"><span>“${cmp_escape(u.raw)}”</span>${where}` +
      (sug
        ? `<span class="hint">${cmp_escape(t("did_you_mean"))}</span><button type="button" class="chip sug" onclick="cmp_fixCourse(${i})">${cmp_escape(sug)}</button>`
        : `<span class="hint">${cmp_escape(t("no_suggestion"))}</span>`) +
      `</div>`;
  }).join("");
  return `<div class="card"><div class="section-title">⚠️ ${cmp_escape(t("unrec_title"))}</div>${rows}</div>`;
}

/* 点击建议：一键替换该行并重跑（在对应的课程框里） */
function cmp_fixCourse(i) {
  const u = cmp_unrecognized()[i];
  if (!u) return;
  const sug = cmp_suggestCourse(u.raw, u.box);
  if (!sug) return;
  const ta = document.getElementById(u.box);
  const k = cp_flat(u.raw);
  ta.value = ta.value.split(/[\n,，;；]+/).map(l => cp_flat(l.trim()) === k ? sug : l).join("\n");
  cmp_countCourses();
  cmp_run();
}

/* 课程雷达：点一门 CC 课，高亮所有靠它覆盖的 UC 要求 */
function cmp_coursePool(d) {
  const seen = new Set();
  const courses = (d.student_courses || []).filter(c => {
    if (!c || !c.includes(" ")) return false;  // 只留带空格的规范形，去重扁平形
    const flat = c.replace(/ /g, "");
    if (seen.has(flat)) return false;
    seen.add(flat);
    return true;
  });
  if (!courses.length) return "";
  const chips = courses.map(c =>
    `<button type="button" class="cp-chip" data-code="${cmp_escape(c)}"`
    + ` onmouseenter="cmp_highlight(this.dataset.code)"`
    + ` onmouseleave="cmp_highlight(null)"`
    + ` onclick="cmp_toggleHl(this.dataset.code)">${cmp_escape(c)}</button>`
  ).join("");
  return `<div class="card"><div class="section-title">📡 ${cmp_escape(t("pool_title"))}</div>`
    + `<div class="hint" style="margin-bottom:8px">${cmp_escape(t("pool_hint"))}</div>`
    + `<div class="course-pool">${chips}</div></div>`;
}

let _cmpHl = null;
function cmp_highlight(code) {
  _cmpHl = code;
  const flat = code ? code.replace(/ /g, "") : null;
  const box = document.getElementById("result");
  box.classList.toggle("filtering", !!code);
  box.querySelectorAll(".req[data-via]").forEach(el => {
    const hit = !!flat && el.dataset.via.split("|").some(v => v.replace(/ /g, "") === flat);
    el.classList.toggle("lit", hit);
  });
  document.querySelectorAll(".cp-chip").forEach(ch => {
    ch.classList.toggle("active", !!code && ch.dataset.code === code);
  });
}
function cmp_toggleHl(code) {
  cmp_highlight(_cmpHl === code ? null : code);  // 手机上点按切换
}

/* What-If 模拟器：勾掉课程，实时看覆盖率变化（只谈覆盖率，不编概率） */
let _cmpExcluded = new Set();
let _cmpFullCourses = [];
function cmp_whatifCard() {
  const seen = new Set();
  const courses = _cmpFullCourses.filter(x => {
    if (!x || !x.code || !x.code.includes(" ")) return false;
    const f = x.cc + "|" + x.code.replace(/ /g, "");
    if (seen.has(f)) return false;
    seen.add(f); return true;
  });
  if (!courses.length) return "";
  const rows = courses.map(x => {
    const key = x.cc + "|" + x.code.replace(/ /g, "");
    const off = _cmpExcluded.has(key);
    return `<label class="wi-row"><input type="checkbox" data-wi="${cmp_escape(key)}"${off ? " checked" : ""} onchange="cmp_whatifToggle(this)">`
      + `<span class="code">${cmp_escape(x.code)}${cmp_escape(x.cc ? ` (${x.cc})` : "")}</span>`
      + (off ? `<span class="tag off">excluded</span>` : "") + `</label>`;
  }).join("");
  return `<div class="card"><div class="section-title">🔬 ${cmp_escape(t("wi_title"))}</div>`
    + `<div class="hint" style="margin-bottom:8px">${cmp_escape(t("wi_hint"))}</div>`
    + `<div class="wi-list">${rows}</div></div>`;
}
function cmp_whatifToggle(el) {
  const key = el.dataset.wi;
  if (el.checked) _cmpExcluded.add(key); else _cmpExcluded.delete(key);
  const ccName = cmp_ccName();
  const cc2Name = cmp_cc2Name();
  const majorQuery = document.getElementById("major").value.trim() || "computer science";
  const targets = cmp_chosenTargets();
  const keep = (x) => !_cmpExcluded.has(x.cc + "|" + x.code.replace(/ /g, ""));
  const courses = _cmpFullCourses.filter(keep).filter(x => x.cc === ccName).map(x => x.code);
  const courses2 = _cmpFullCourses.filter(keep).filter(x => x.cc === cc2Name).map(x => x.code);
  try {
    const d = cp_compare(ccName, majorQuery, targets, courses, cc2Name, courses2);
    lastCmpResult = d;
    cmp_render(d);
  } catch (e) { /* 保持旧结果 */ }
}

/* 黄金路径：贪心集合覆盖，最少 CC 课覆盖最多 UC 要求 */
function cmp_goldenPath(d) {
  const reqs = [];
  for (const tt of d.targets) {
    if (tt.status === "no_agreement") continue;
    for (const it of (tt.items || [])) {
      if (it.status === "no_articulation") continue;
      const cands = it.status === "covered" ? it.via : it.options;
      if (!cands || !cands.length) continue;
      reqs.push({
        key: tt.target_name + "|" + it.target_code,
        target: tt.target_name, code: it.target_code,
        cands: [...new Set(cands.map(c => cp_normCode(c)).filter(Boolean))],
      });
    }
  }
  if (!reqs.length) return "";
  const byKey = Object.fromEntries(reqs.map(r => [r.key, r]));
  const uncovered = new Set(reqs.map(r => r.key));
  const used = new Set();
  const path = [];
  while (uncovered.size) {
    const cov = {};
    for (const r of reqs) {
      if (!uncovered.has(r.key)) continue;
      for (const c of r.cands) (cov[c] = cov[c] || []).push(r.key);
    }
    let best = null, bestKeys = [];
    for (const c of Object.keys(cov)) {
      if (used.has(c)) continue;
      if (cov[c].length > bestKeys.length) { best = c; bestKeys = cov[c]; }
    }
    if (!best) break;
    used.add(best);
    bestKeys.forEach(k => uncovered.delete(k));
    path.push({ course: best, covers: bestKeys.map(k => byKey[k]) });
  }
  if (!path.length) return "";
  const haveFlat = new Set(_cmpFullCourses.map(x => x.code.replace(/ /g, "")));
  /* 每门待修课在哪所学校能补：来自各缺失项的 options_detail（来源 CC） */
  const offer = {};
  for (const tt of d.targets) {
    if (tt.status === "no_agreement") continue;
    for (const it of (tt.items || [])) {
      if (it.status === "no_articulation") continue;
      for (const o of (it.options_detail || [])) {
        const f = cp_normCode(o.code).replace(/ /g, "");
        if (!f || !o.cc) continue;
        if (!offer[f]) offer[f] = [];
        if (!offer[f].includes(o.cc)) offer[f].push(o.cc);
      }
    }
  }
  const rows = path.map((p, i) => {
    const has = haveFlat.has(p.course.replace(/ /g, ""));
    const covList = p.covers.map(r => `${cmp_escape(r.target)} ${cmp_escape(r.code)}`).join(t_sep());
    const at = offer[p.course.replace(/ /g, "")];
    const atTxt = (!has && at && at.length)
      ? ` · ${cmp_escape(t("need_at", { ccs: at.join(t("verdict_list_sep")) }))}` : "";
    return `<div class="gp-row"><span class="gp-num">${i + 1}</span>`
      + `<span class="code">${cmp_escape(p.course)}</span>`
      + (has ? `<span class="tag have">✓</span>` : `<span class="tag need">+${p.covers.length}</span>`)
      + `<div class="hint">${covList}${atTxt}</div></div>`;
  }).join("");
  return `<div class="card"><div class="section-title">🏆 ${cmp_escape(t("gp_title"))}</div>`
    + `<div class="hint" style="margin-bottom:8px">${cmp_escape(t("gp_hint"))}</div>`
    + `<div class="hint" style="margin-bottom:8px">${cmp_escape(t("gp_legend"))}</div>${rows}</div>`;
}

/* 收尾：把本次对比结果摘要存到本机（与“我的规划”的表单保存互补，只存本设备） */
function cmp_saveResult(btn) {
  if (!lastCmpResult) return;
  try {
    localStorage.setItem("transferos_cmp_result", JSON.stringify({
      ts: Date.now(),
      cc_name: lastCmpResult.cc_name || "",
      cc2_name: (lastCmpResult.cc_names && lastCmpResult.cc_names[1]) || "",
      major_query: lastCmpResult.major_query || "",
      targets: (lastCmpResult.targets || []).map(tt => ({
        name: tt.target_name, status: tt.status, coverage_pct: tt.coverage_pct,
      })),
    }));
  } catch (e) { /* 忽略 */ }
  if (btn) { btn.disabled = true; btn.textContent = t("fin_saved"); }
}

function cmp_render(d, opts) {
  const box = document.getElementById("result");
  const newestYear = d.targets.map(x => x.academic_year).filter(Boolean).sort().reverse()[0] || "";
  const gpa = cmp_gpa();
  const chanceArr = d.targets.map(tt => cmp_chanceFor(tt, d, gpa));
  let html = cmp_verdict(d, chanceArr, gpa) + cmp_unrecCard() + cmp_apCard() + cmp_summaryTable(d, chanceArr) + cmp_actionPlan(d) + cmp_chanceCard(d, chanceArr, gpa);
  html += cmp_coursePool(d) + cmp_whatifCard() + cmp_goldenPath(d);
  let idx = 0;
  for (const tt of d.targets) {
    if (tt.status === "no_agreement") {
      html += `<div class="card noagree">
        <div class="illus sm">${illus("search")}</div>
        <div><div class="cov-head"><h3 style="margin:0">${cmp_escape(tt.target_name)}</h3>${cmp_badge("no_agreement")}</div>
        <div class="hint">${cmp_escape(tt.note || "")}</div>
        <div class="hint" style="margin-top:6px"><a href="https://assist.org" target="_blank" rel="noopener">${cmp_escape(t("assist_link"))}</a></div></div>
      </div>`;
      continue;
    }
    const my = idx++;
    const reqs = tt.items.map(i => {      let extra = "";
      if (i.status === "covered" && i.via.length) {
        /* 经哪门课覆盖：带来源学校（如 MATH 1A (SMC) + MATH 1B (De Anza)） */
        const viaTxt = (i.via_detail && i.via_detail.length)
          ? i.via_detail.map(v => v.cc ? `${v.code} (${v.cc})` : v.code).join(" + ")
          : i.via.join(" + ");
        extra = `<div class="via">${cmp_escape(t("d_via", { via: viaTxt }))}</div>`;
      }
      else if (i.status === "missing" && i.options.length)
        extra = `<div class="opts">${cmp_escape(t("d_fill", { options: i.options_display || i.options.join(" / ") }))}</div>`;
      else if (i.status === "no_articulation")
        extra = `<div class="opts">${cmp_escape(i.detail)}</div>`;
      const viaAttr = (i.via && i.via.length)
        ? ` data-via="${cmp_escape(i.via.map(v => cp_normCode(v)).join("|"))}"` : "";
      return `<div class="req"${viaAttr}>
        <span class="code">${cmp_escape(i.target_code)}</span>${cmp_badge(i.status)}
        <div class="ttl">${cmp_escape(i.target_title || "")}</div>${extra}
      </div>`;
    }).join("");

    const wasted = (tt.wasted || []).length
      ? `<div class="risk">⚠️ ${cmp_escape(t("wasted_warn"))}${t_colon()}${tt.wasted.map(w => cmp_escape(w.cc_name ? `${w.cc_code} (${w.cc_name})` : w.cc_code)).join(t_sep())} — ${cmp_escape(tt.wasted[0].note)}</div>`
      : "";
    const afterTransfer = (tt.must_take_after_transfer || []).length
      ? `<div class="section-title">${cmp_escape(t("sec_after_transfer"))}</div>` +
        tt.must_take_after_transfer.map(x =>
          `<div class="hint">· ${cmp_escape(x.target_code)} ${cmp_escape(x.target_title)}</div>`).join("")
      : "";
    const yearNote = (tt.academic_year && newestYear && tt.academic_year < newestYear)
      ? `<div class="risk">${cmp_escape(t("old_year_note", { y: tt.academic_year, n: newestYear }))}</div>` : "";
    const freshBadge = tt.academic_year
      ? `<span class="fresh-badge">${cmp_escape(t("fresh_badge", { y: tt.academic_year, d: (typeof ARTIC_META !== "undefined" && ARTIC_META.fetched) || "?" }))}</span>`
      : "";

    html += `<div class="card" id="cmpcard${my}">
      <div class="cmp-head" onclick="cmp_toggle(${my})">
        <div><h3 style="margin:0">${cmp_escape(tt.target_name)}</h3>
        <div class="hint">${cmp_escape((d.cc_names && d.cc_names.length > 1 ? d.cc_names.join(" + ") : (d.cc_name || "")))} → ${cmp_escape(tt.major_label || "")} ${freshBadge}</div></div>
        <div class="cov-num">${tt.coverage_pct}<span style="font-size:14px;color:#888">%</span></div>
        <span class="exp-toggle">${cmp_escape(t("expand_detail"))}</span>
      </div>
      ${yearNote}
      <div class="cmp-body" hidden>
        <div class="cov-bar"><div style="width:${tt.coverage_pct}%"></div></div>
        <div class="hint">${cmp_escape(t("cov_line", { c: tt.covered, t: tt.total_requirements }))}</div>
        ${cmp_admitBadge(d, tt)}
        ${wasted}
        <div class="section-title">${cmp_escape(t("sec_reqdetail"))}</div>
        ${reqs}
        ${afterTransfer}
        <div class="meta">${cmp_escape(t("published_line", { d: tt.published_date || "?" }))}</div>
      </div>
    </div>`;
  }
  if (html) {
    html += `<a class="next-card" href="validate.html?from=compare">`
      + `<div><div class="next-title">${cmp_escape(t("next_title"))} · ${cmp_escape(t("next_val"))}</div>`
      + `<div class="next-tip">${cmp_escape(t("next_val_tip"))}</div></div>`
      + `<div class="next-arrow">→</div></a>`;
    html += `<div class="card">
      <div class="btn-row">
        <button type="button" class="btn ghost" onclick="cmp_saveResult(this)">${cmp_escape(t("fin_save_btn"))}</button>
        <a class="btn" style="text-align:center;text-decoration:none" href="https://zhuanuc.com" target="_blank" rel="noopener">${cmp_escape(t("fin_home"))}</a>
      </div>
      <div class="hint" style="margin-top:8px">${cmp_escape(t("fin_note"))}</div>
    </div>`;
  }
  box.dataset.cmp = "1";
  box.innerHTML = html || (`<div class="empty-card"><div class="illus">${illus("search")}</div>`
    + `<div class="empty-title">${cmp_escape(t("empty_title"))}</div>`
    + `<div class="empty-tip">${cmp_escape(t("empty_cmp_tip"))}</div></div>`);
  if (!opts || !opts.keepScroll) box.scrollIntoView({ behavior: "smooth", block: "start" });
}

window.__reRender = function () {
  cmp_countCourses();
  cmp_renderPlans();
  cmp_renderApForm();
  const pd = document.getElementById("planDiff");
  if (pd) pd.innerHTML = "";
  if (typeof TOUR_IDX !== "undefined" && TOUR_IDX >= 0) { tour_show(TOUR_IDX); return; }
  if (lastCmpResult) cmp_render(lastCmpResult);
  else cmp_placeholder();
};

document.addEventListener("DOMContentLoaded", function () {
  Promise.all([
    window.ARTIC_READY || Promise.resolve(),
    window.ADMIT_READY || Promise.resolve(),
  ]).then(cmp_init);
});
