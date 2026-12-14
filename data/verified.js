/* Figures that somebody has checked against a real source, and gaps they found while doing it.
   This file is the project's record. It is laid over the drafts in data/steps.js when the app loads:
   a finding with a readable figure and a source marks that item verified.

   Do not edit by hand. Enter findings in the app (Data check tab), copy them out, and run:
     node tools/ingest.js <file with the copied text>

   A finding:  { kind: 'fastener', key: '<step>/<fastener id>', text: '37 lb-ft', qty, size, socket, source, by, date }
               { kind: 'measure',  key: '<step>/<check id>', min, max, source, by, date }
               { kind: 'gap',      step: '<step>', text: 'what the manual has that the game does not', source, by, date } */
(function (root) {
  var E = root.Shadetree || (typeof require !== 'undefined' ? require('../js/engine.js') : null);
  // BEGIN FINDINGS
  var verified = [];
  // END FINDINGS
  root.SwapData = root.SwapData || {};
  root.SwapData.verified = verified;
  if (E && root.SwapData.steps) E.applyFindings(root.SwapData, verified);
  if (typeof module !== 'undefined' && module.exports) module.exports = { verified: verified };
})(typeof window !== 'undefined' ? window : globalThis);
