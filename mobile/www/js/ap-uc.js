/* UC systemwide transfer subject areas an AP exam can meet.
 * Source: https://admission.universityofcalifornia.edu/admission-requirements/ap-exam-credits/ap-credits/
 * Checked: 2026-12-18
 *
 * The area token is the parenthetical on that page (UC-E, UC-M, UC-H, UC-B,
 * UC-S, UC-E/H, UC-B/H). A designation on a group heading applies to each
 * exam named in that row. Exams with no designation are listed in `omitted`
 * and are not offered in the picker. This file does not copy unit values
 * and does not say whether an exam replaces a major-prep course.
 *
 * Names students see are the exam names on that page. "United States" and
 * "Comparative" under "Government and Politics" use the full exam names.
 * "Language and Composition" and "Literature and Composition" under "English"
 * use the full English exam names.
 */
var AP_UC = {
  source: "https://admission.universityofcalifornia.edu/admission-requirements/ap-exam-credits/ap-credits/",
  checked: "2026-12-18",
  englishNote: "Only one of the two English courses required for transfer admission may be satisfied with an AP exam score.",
  multiNote: "Even an exam with multiple designations can only meet one requirement.",
  majorPrepLine: "Whether an AP score replaces a major-prep course depends on each campus and major — check the AP section of the ASSIST agreement",
  exams: [
    { id: "art-history", group: "Art History", name: "Art History", areas: "UC-H", source: "Art History (UC-H)" },
    { id: "biology", group: "Biology", name: "Biology", areas: "UC-S", source: "Biology (UC-S)" },
    { id: "chemistry", group: "Chemistry", name: "Chemistry", areas: "UC-S", source: "Chemistry (UC-S)" },
    { id: "microeconomics", group: "Economics", name: "Microeconomics", areas: "UC-B", source: "Economics (UC-B): Microeconomics" },
    { id: "macroeconomics", group: "Economics", name: "Macroeconomics", areas: "UC-B", source: "Economics (UC-B): Macroeconomics" },
    { id: "eng-lang", group: "English", name: "English Language and Composition", areas: "UC-E", english: true, source: "English: Language and Composition (UC-E)" },
    { id: "eng-lit", group: "English", name: "English Literature and Composition", areas: "UC-E/H", english: true, source: "English: Literature and Composition (UC-E/H)" },
    { id: "environmental-science", group: "Environmental Science", name: "Environmental Science", areas: "UC-S", source: "Environmental Science (UC-S)" },
    { id: "us-gov", group: "Government and Politics", name: "United States Government and Politics", areas: "UC-B", source: "Government and Politics (UC-B): United States" },
    { id: "comp-gov", group: "Government and Politics", name: "Comparative Government and Politics", areas: "UC-B", source: "Government and Politics (UC-B): Comparative" },
    { id: "us-history", group: "History", name: "United States History", areas: "UC-B/H", source: "History (UC-B/H): United States History" },
    { id: "european-history", group: "History", name: "European History", areas: "UC-B/H", source: "History (UC-B/H): European History" },
    { id: "modern-world-history", group: "History", name: "Modern World History", areas: "UC-B/H", source: "History (UC-B/H): Modern World History" },
    { id: "human-geography", group: "Human Geography", name: "Human Geography", areas: "UC-B", source: "Human Geography (UC-B)" },
    { id: "chinese", group: "Language Other than English", name: "Chinese Language and Culture", areas: "UC-H", source: "Language Other than English (UC-H): Chinese Language and Culture" },
    { id: "french", group: "Language Other than English", name: "French Language and Culture", areas: "UC-H", source: "Language Other than English (UC-H): French Language and Culture" },
    { id: "german", group: "Language Other than English", name: "German Language and Culture", areas: "UC-H", source: "Language Other than English (UC-H): German Language and Culture" },
    { id: "italian", group: "Language Other than English", name: "Italian Language and Culture", areas: "UC-H", source: "Language Other than English (UC-H): Italian Language and Culture" },
    { id: "latin", group: "Language Other than English", name: "Latin", areas: "UC-H", source: "Language Other than English (UC-H): Latin" },
    { id: "japanese", group: "Language Other than English", name: "Japanese Language and Culture", areas: "UC-H", source: "Language Other than English (UC-H): Japanese Language and Culture" },
    { id: "spanish-lang", group: "Language Other than English", name: "Spanish Language and Culture", areas: "UC-H", source: "Language Other than English (UC-H): Spanish Language and Culture" },
    { id: "spanish-lit", group: "Language Other than English", name: "Spanish Literature and Culture", areas: "UC-H", source: "Language Other than English (UC-H): Spanish Literature and Culture" },
    { id: "calc-ab", group: "Mathematics", name: "Calculus AB", areas: "UC-M", source: "Mathematics (UC-M): Calculus AB" },
    { id: "calc-bc", group: "Mathematics", name: "Calculus BC", areas: "UC-M", source: "Mathematics (UC-M): Calculus BC" },
    { id: "music-theory", group: "Music Theory", name: "Music Theory", areas: "UC-H", source: "Music Theory (UC-H)" },
    { id: "physics-1", group: "Physics", name: "Physics 1", areas: "UC-S", source: "Physics (UC-S): Physics 1" },
    { id: "physics-2", group: "Physics", name: "Physics 2", areas: "UC-S", source: "Physics (UC-S): Physics 2" },
    { id: "physics-c-mech", group: "Physics", name: "Physics C Mechanics", areas: "UC-S", source: "Physics (UC-S): Physics C Mechanics" },
    { id: "physics-c-em", group: "Physics", name: "Physics C Electricity and Magnetism", areas: "UC-S", source: "Physics (UC-S): Physics C Electricity and Magnetism" },
    { id: "psychology", group: "Psychology", name: "Psychology", areas: "UC-B", source: "Psychology (UC-B)" },
    { id: "statistics", group: "Statistics", name: "Statistics", areas: "UC-M", source: "Statistics (UC-M)" }
  ],
  /* On the credit table, but no UC-E / UC-M / UC-H / UC-B / UC-S designation. */
  omitted: [
    { name: "African American Studies", reason: "The credit table lists this exam with no UC-E, UC-M, UC-H, UC-B, or UC-S designation." },
    { name: "2-D Art and Design", reason: "Listed under Art and Design with no subject-area designation." },
    { name: "3-D Art and Design", reason: "Listed under Art and Design with no subject-area designation." },
    { name: "Drawing", reason: "Listed under Art and Design with no subject-area designation." },
    { name: "Computer Science A", reason: "Listed under Computer Science with no subject-area designation." },
    { name: "Computer Science Principles", reason: "Listed under Computer Science with no subject-area designation." },
    { name: "Precalculus", reason: "Not on the credit table. The page says no credit is awarded for the Precalculus exam offered in 2024 and beyond." }
  ],
  /* Unit rules on the same page. Not subject-area rows, and units are not shown. */
  notMapped: [
    { name: "Calculus AB subscore on the Calculus BC exam", reason: "The page's AB-subscore paragraph is about units, which this table does not copy. Calculus AB and Calculus BC are listed as UC-M." },
    { name: "Music Theory subscore", reason: "The page says credit is granted for the full Music Theory exam and that a subscore alone does not receive exam credit. Only the full exam (UC-H) is listed." }
  ]
};

var AP_UC_SCORES = ["5", "4", "3", "below3", "unknown"];
var AP_UC_AREAS = { "UC-E": 1, "UC-M": 1, "UC-H": 1, "UC-B": 1, "UC-S": 1, "UC-E/H": 1, "UC-B/H": 1 };

function ap_uc_exam(id) {
  if (!id) return null;
  for (var i = 0; i < AP_UC.exams.length; i++) {
    if (AP_UC.exams[i].id === id) return AP_UC.exams[i];
  }
  return null;
}

function ap_uc_normalize(list) {
  var out = [];
  var seen = Object.create(null);
  if (!Array.isArray(list)) return out;
  for (var i = 0; i < list.length; i++) {
    var raw = list[i];
    if (!raw || typeof raw.id !== "string" || seen[raw.id]) continue;
    var exam = ap_uc_exam(raw.id);
    if (!exam || !/^[a-z0-9-]+$/.test(exam.id)) continue;
    var score = AP_UC_SCORES.indexOf(String(raw.score)) === -1 ? "unknown" : String(raw.score);
    seen[raw.id] = true;
    out.push({ id: exam.id, score: score });
  }
  return out;
}

/* kind: "area" (score 3, 4, or 5), "no_credit" (below 3), "need_score" (unknown). */
function ap_uc_describe(entries) {
  var rows = [];
  var norm = ap_uc_normalize(entries);
  var hasLang = false;
  var hasLit = false;
  var showMultiNote = false;
  for (var i = 0; i < norm.length; i++) {
    var item = norm[i];
    var exam = ap_uc_exam(item.id);
    var kind = "area";
    if (item.score === "unknown") kind = "need_score";
    else if (item.score === "below3") kind = "no_credit";
    if (kind === "area" && exam.areas.indexOf("/") !== -1) showMultiNote = true;
    if (kind === "area" && item.id === "eng-lang") hasLang = true;
    if (kind === "area" && item.id === "eng-lit") hasLit = true;
    rows.push({
      id: exam.id,
      name: exam.name,
      score: item.score,
      kind: kind,
      areas: exam.areas
    });
  }
  return {
    rows: rows,
    showEnglishNote: hasLang && hasLit,
    showMultiNote: showMultiNote
  };
}
