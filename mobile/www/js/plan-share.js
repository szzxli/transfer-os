/* 规划分享链接：只编码目标 UC、专业、节奏和每季课程。
 * 不包含 GPA、状态、笔记、姓名或任何本机记录字段。 */
"use strict";
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.PlanShare = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var QUARTERS = {
    "1yr": ["Fall", "Winter", "Spring", "Summer"],
    "2yr": ["Fall", "Winter", "Spring", "Summer", "Fall", "Winter", "Spring"]
  };

  function str(v, max) {
    if (typeof v !== "string") return null;
    v = v.trim();
    if (!v || v.length > max) return null;
    return v;
  }
  function optStr(v, max) {
    if (v == null || v === "") return "";
    return str(v, max);
  }
  function cleanCourse(c) {
    var code, title, units, alt;
    if (Array.isArray(c)) {
      code = c[0]; title = c[1]; units = c[2]; alt = c[3];
    } else if (c && typeof c === "object") {
      code = c.code; title = c.title; units = c.units; alt = c.alt;
    } else return null;
    code = str(code, 40);
    title = optStr(title, 200);
    alt = optStr(alt, 200);
    units = Number(units);
    if (!code || title === null || alt === null) return null;
    if (!isFinite(units) || units < 0 || units > 30) return null;
    var out = { code: code, title: title, units: units };
    if (alt) out.alt = alt;
    return out;
  }
  function cleanTerm(t, pace, idx) {
    var name, courses;
    if (Array.isArray(t)) {
      name = QUARTERS[pace][idx]; courses = t;
    } else if (t && typeof t === "object") {
      name = t.term || t.name; courses = t.courses;
    } else return null;
    name = str(name, 20);
    if (!name || !Array.isArray(courses) || courses.length > 20) return null;
    var out = [];
    for (var i = 0; i < courses.length; i++) {
      var c = cleanCourse(courses[i]);
      if (!c) return null;
      out.push(c);
    }
    return { name: name, courses: out };
  }
  function sanitizePlan(input) {
    if (!input || typeof input !== "object") return null;
    var uc = str(input.uc, 80);
    var major = str(input.major, 160);
    var pace = input.pace;
    var terms = input.terms;
    if (!uc || !major || (pace !== "1yr" && pace !== "2yr")) return null;
    if (!Array.isArray(terms) || terms.length < 1 || terms.length > 8) return null;
    var outTerms = [];
    for (var i = 0; i < terms.length; i++) {
      var t = cleanTerm(terms[i], pace, i);
      if (!t) return null;
      outTerms.push(t);
    }
    return { uc: uc, major: major, pace: pace, terms: outTerms };
  }
  function planFromTrack(track) {
    if (!track || !track.meta || !Array.isArray(track.plan)) return null;
    return sanitizePlan({
      uc: track.meta.uc,
      major: track.meta.major,
      pace: track.pace,
      terms: track.plan
    });
  }
  function trackFromPlan(plan, ts) {
    var clean = sanitizePlan(plan);
    if (!clean) return null;
    var total = 0;
    var terms = clean.terms.map(function (t) {
      var units = t.courses.reduce(function (a, c) { return a + c.units; }, 0);
      total += units;
      return { name: t.name, courses: t.courses, units: units };
    });
    return {
      meta: { school: "", uc: clean.uc, major: clean.major, year: "" },
      pace: clean.pace,
      plan: terms,
      total: total,
      ts: typeof ts === "number" ? ts : Date.now()
    };
  }
  function utf8ToBase64Url(text) {
    var b64;
    if (typeof Buffer !== "undefined") {
      b64 = Buffer.from(text, "utf8").toString("base64");
    } else {
      b64 = btoa(unescape(encodeURIComponent(text)));
    }
    return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }
  function base64UrlToUtf8(text) {
    var b64 = String(text || "").replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    if (typeof Buffer !== "undefined") {
      return Buffer.from(b64, "base64").toString("utf8");
    }
    return decodeURIComponent(escape(atob(b64)));
  }
  function encodePlan(plan) {
    var clean = sanitizePlan(plan);
    if (!clean) return null;
    var payload = {
      v: 1,
      uc: clean.uc,
      major: clean.major,
      pace: clean.pace,
      terms: clean.terms.map(function (t) {
        return {
          term: t.name,
          courses: t.courses.map(function (c) {
            var a = [c.code, c.title, c.units];
            if (c.alt) a.push(c.alt);
            return a;
          })
        };
      })
    };
    return utf8ToBase64Url(JSON.stringify(payload));
  }
  function decodePlan(encoded) {
    try {
      var payload = JSON.parse(base64UrlToUtf8(encoded));
      if (!payload || payload.v !== 1) return null;
      return sanitizePlan(payload);
    } catch (e) { return null; }
  }
  function buildShareUrl(baseUrl, plan) {
    var encoded = encodePlan(plan);
    if (!encoded) return null;
    var url = new URL(baseUrl);
    ["nocount", "v", "cb", "_", "cachebust"].forEach(function (k) { url.searchParams.delete(k); });
    url.searchParams.set("ref", "seo-plan-share");
    url.hash = "plan=" + encoded;
    return url.toString();
  }
  function parseShareUrl(urlOrHash) {
    try {
      var hash = "";
      var s = String(urlOrHash || "");
      if (s.charAt(0) === "#") hash = s.slice(1);
      else hash = new URL(s).hash.replace(/^#/, "");
      var params = new URLSearchParams(hash);
      var encoded = params.get("plan");
      return encoded ? decodePlan(encoded) : null;
    } catch (e) { return null; }
  }
  function samePlan(a, b) {
    var ca = sanitizePlan(a), cb = sanitizePlan(b);
    if (!ca || !cb) return false;
    return JSON.stringify(ca) === JSON.stringify(cb);
  }
  function decideShareAction(existingPlan, sharedPlan) {
    if (!sharedPlan) return "invalid";
    if (!existingPlan) return "apply";
    if (samePlan(existingPlan, sharedPlan)) return "same";
    return "confirm";
  }

  return {
    sanitizePlan: sanitizePlan,
    planFromTrack: planFromTrack,
    trackFromPlan: trackFromPlan,
    encodePlan: encodePlan,
    decodePlan: decodePlan,
    buildShareUrl: buildShareUrl,
    parseShareUrl: parseShareUrl,
    samePlan: samePlan,
    decideShareAction: decideShareAction
  };
});
