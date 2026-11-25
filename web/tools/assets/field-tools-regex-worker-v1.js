/* BOTHY_FIELD_TOOLS_REGEX_WORKER_V1: runs the Regex tester's pattern away from the page, so a pattern that never
   finishes (catastrophic backtracking) can be stopped instead of freezing the screen. */
'use strict';
self.onmessage = function (event) {
  var d = event.data, out = {matches: [], truncated: false, replaced: null, error: null};
  try {
    var flags = d.flags.indexOf('g') >= 0 ? d.flags : d.flags + 'g';
    if (flags.indexOf('d') < 0) flags += 'd';
    var re = new RegExp(d.pattern, flags), m;
    while ((m = re.exec(d.text)) !== null) {
      out.matches.push({index: m.index, end: m.index + m[0].length, text: m[0], groups: m.slice(1).map(function (g) { return g === undefined ? null : g; }),
        named: m.groups ? Object.assign({}, m.groups) : null});
      if (m[0] === '') re.lastIndex += 1;
      if (d.flags.indexOf('g') < 0) break;
      if (out.matches.length >= 1000) { out.truncated = true; break; }
    }
    if (d.replace !== null) out.replaced = d.text.replace(new RegExp(d.pattern, d.flags), d.replace);
  } catch (error) {
    out.error = String(error && error.message || error);
  }
  self.postMessage(out);
};
