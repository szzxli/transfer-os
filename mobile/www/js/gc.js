/* GoatCounter for Transfer-OS: no cookies, no personal data.
   ?nocount=1 turns counting off in this browser (localStorage skipgc=t;
   ?nocount=0 turns it back on). Counted path = /transfer-os + page path;
   only allow-listed ?ref= values are kept. Events use fixed names only. */
(function (w, d, l) {
  var q = l.search;
  var skip = /[?&](v|cb|_|nocount)=/.test(q) || /[?&]cachebust/i.test(q);
  try {
    var s = w.localStorage;
    if (/[?&]nocount=1(&|$)/.test(q)) s.setItem('skipgc', 't');
    if (/[?&]nocount=0(&|$)/.test(q)) s.removeItem('skipgc');
    if (s.getItem('skipgc') === 't') skip = true;
  } catch (e) {}
  w.tosGcSkip = skip;
  var EVENTS = { 'tool-open': 1, 'compare-run': 1, 'plan-save': 1, 'return-next-day': 1, 'transcript-paste-used': 1 };
  w.tosCount = function (name) {
    try {
      if (skip || !EVENTS[name]) return;
      if (w.goatcounter && typeof w.goatcounter.count === 'function') {
        w.goatcounter.count({ path: name, title: name, event: true });
      }
    } catch (e) {}
  };
  if (skip) return;
  w.goatcounter = {
    path: function () {
      var allowed = ['reddit', 'transfer-center', 'seo', 'x', 'x-bio', 'seo-transfer-copy', 'plan-link'];
      var ref = null;
      try { ref = new URLSearchParams(q).get('ref'); } catch (e) {}
      if (allowed.indexOf(ref) === -1) ref = null;
      return '/transfer-os' + l.pathname.replace(/(index)?\.html$/, '') + (ref ? '?ref=' + ref : '');
    }
  };
  var g = d.createElement('script');
  g.async = true;
  g.src = 'https://gc.zgo.at/count.js';
  g.setAttribute('data-goatcounter', 'https://szzxli.goatcounter.com/count');
  (d.head || d.documentElement).appendChild(g);
  function fireOpen() {
    w.tosCount('tool-open');
    try {
      var today = new Date().toISOString().slice(0, 10);
      var first = w.localStorage.getItem('transferos_first_visit');
      if (!first) {
        w.localStorage.setItem('transferos_first_visit', today);
      } else if (first < today) {
        w.tosCount('return-next-day');
        w.localStorage.setItem('transferos_first_visit', today);
      }
    } catch (e) {}
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', fireOpen);
  else fireOpen();
})(window, document, location);
