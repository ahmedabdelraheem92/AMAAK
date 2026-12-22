'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(process.argv[2] || '.');
function read(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }
function write(rel, value) { fs.writeFileSync(path.join(root, rel), value, 'utf8'); }
function replaceOnce(rel, before, after) {
  const source = read(rel);
  const first = source.indexOf(before);
  if (first < 0 || source.indexOf(before, first + before.length) >= 0) {
    throw new Error('Expected one exact patch marker in ' + rel);
  }
  write(rel, source.slice(0, first) + after + source.slice(first + before.length));
}
const intent = [
"'use strict';",
"(() => {",
"  const patterns = [",
"    /\\b(?:create|develop|design|formulate|generate|build|make)\\b.{0,100}\\b(?:formula|formulation|recipe|blend|powder|seasoning|marinade|coating|sauce|bouillon|stock|premix|product)\\b/i,",
"    /\\b(?:formula|formulation|recipe)\\b.{0,60}\\b(?:for|of)\\b.{2,100}/i,",
"    /(?:اعمل|أنشئ|انشئ|صمم|طوّر|طور|ابتكر|كوّن|كون)\\s*.{0,100}(?:تركيبة|تركيبه|فورميولا|خلطة|مسحوق|بودرة|صوص|صلصة|توابل|تتبيلة|منتج)/i,",
"    /(?:تركيبة|تركيبه|فورميولا|خلطة)\\s*(?:ل|لعمل|لتحضير|تصميم|تطوير)/i",
"  ];",
"  A.isFormulationRequest = value => {",
"    const q = String(value || '').trim();",
"    if (q.length < 8 || /^(?:how to|what is|explain|اشرح|ما هو|ما هي|ازاي|كيف)\\b/i.test(q)) return false;",
"    return patterns.some(re => re.test(q));",
"  };",
"})();",
""
].join('\n');
write('renderer/js/formulation-intent.js', intent);
replaceOnce('renderer/index.html',
  '<script src="js/remote-ai.js"></script>',
  '<script src="js/formulation-intent.js"></script>\n<script src="js/remote-ai.js"></script>');
const oldAsk = [
"      const r = await A.desk.remoteAI.ask({ question, web: $('#remoteUseWebNow').checked });",
"      if (!r.ok) { out.innerHTML = `<div class=\"note\">${esc(r.reason)}</div>`; return; }",
"      out.innerHTML = `<div class=\"ai-answer\">${esc(r.answer).replace(/\\n/g, '<br>')}</div><p class=\"small\">Provider: ${esc(r.provider)} · Model: ${esc(r.model)} · Live web search: ${r.webUsed ? 'used' : 'not used'}</p>${renderSources(r.webSources, r.librarySources)}`;",
"      status('Answer ready. Verify critical specifications against the original source documents.');"
].join('\n');
const newAsk = [
"      if (A.isFormulationRequest && A.isFormulationRequest(question)) {",
"        const batchField = $('#aiBatchKg');",
"        const batchKg = Number(batchField?.value || 1);",
"        status('Product-development request detected. Generating a quantified formulation proposal…');",
"        out.innerHTML = '<p class=\"small\">The structured formulation engine is retrieving evidence, generating ingredient percentages and checking mass balance…</p>';",
"        const r = await A.desk.remoteAI.generateFormula({ brief: question, batchKg, tdsAnalysis: A.currentTDSAnalysis || null });",
"        if (!r.ok) { out.innerHTML = `<div class=\"note\">${esc(r.reason)}</div>`; status('Formulation generation failed.'); return; }",
"        if (A.renderCloudGeneratedFormula) A.renderCloudGeneratedFormula(r, out);",
"        else if (A.renderGeneratedFormula) A.renderGeneratedFormula(r, out);",
"        status(r.validation?.valid ? 'Formulation proposal generated and mass-balance validated. Bench and plant validation are still required.' : 'A formulation proposal was generated, but validation errors must be corrected before bench transfer.');",
"      } else {",
"        const r = await A.desk.remoteAI.ask({ question, web: $('#remoteUseWebNow').checked });",
"        if (!r.ok) { out.innerHTML = `<div class=\"note\">${esc(r.reason)}</div>`; return; }",
"        out.innerHTML = `<div class=\"ai-answer\">${esc(r.answer).replace(/\\n/g, '<br>')}</div><p class=\"small\">Provider: ${esc(r.provider)} · Model: ${esc(r.model)} · Live web search: ${r.webUsed ? 'used' : 'not used'}</p>${renderSources(r.webSources, r.librarySources)}`;",
"        status('Answer ready. Verify critical specifications against the original source documents.');",
"      }"
].join('\n');
replaceOnce('renderer/js/remote-ai.js', oldAsk, newAsk);
replaceOnce('remote-ai.js',
  'Return keys: product_name, product_category, design_rationale, ingredients (array of ingredient, percentage number, function, evidence_level enum direct_source/inferred/engineering_hypothesis, citations array of source_id/page/supports)',
  'Return keys: product_name, product_category, design_rationale, application_guidance (string specifying intended use, powder-to-water ratio or use rate, water temperature and preparation method; mark unverified values as engineering hypotheses), design_assumptions (array), ingredients (array of ingredient, percentage number, function, evidence_level enum direct_source/inferred/engineering_hypothesis, citations array of source_id/page/supports)');
replaceOnce('remote-ai.js',
  'Keep 8-18 ingredient lines; concise; if critical formulation data is missing, state assumptions and risks explicitly.',
  'Keep 8-18 ingredient lines; concise; if critical formulation data is missing, state assumptions and risks explicitly. For dry powders reconstituted with water, state a proposed powder:water ratio, target output, water temperature and preparation method. Distinguish cook-up starch from instant/cold-swelling starch. If the user does not specify cook-up versus instant, select one defensible prototype route, label it as an assumption and identify the alternative as an open design decision. For cheese sauce powder, assess cheese solids, dairy solids, emulsifying salts, fat delivery, starch and stabilizers as functional systems. Do not add carrageenan, alginate or acids without a defined technical function. Do not present literature formulas developed for milk reconstitution as directly transferable to water-only use.');
replaceOnce('remote-ai.js',
  "for (const key of requiredStrings) if (typeof formula[key] !== 'string' || !formula[key].trim()) validation.errors.push(`Missing required formulation field: ${key}.`);",
  "for (const key of [...requiredStrings, 'application_guidance']) if (typeof formula[key] !== 'string' || !formula[key].trim()) validation.errors.push(`Missing required formulation field: ${key}.`);\n      if (!Array.isArray(formula.design_assumptions)) validation.errors.push('Formulation field design_assumptions must be an array.');");
replaceOnce('renderer/js/cloud-formula.js',
  "  $('#aiFormulaResults').addEventListener('click', e => {",
  "  document.addEventListener('click', e => {");
replaceOnce('renderer/js/cloud-formula.js',
  "    const out = $('#aiFormulaResults'); let pack;",
  "    const out = e.target.closest('#aiFormulaResults, #remoteAnswer'); let pack;\n    if (!out) return;");
replaceOnce('renderer/js/knowledge.js',
  "<p>${aiEsc(f.design_rationale || '')}</p><div style=\"overflow:auto\"><table class=\"gx\">",
  "<p>${aiEsc(f.design_rationale || '')}</p>${f.application_guidance ? `<div class=\"note\"><b>Application and reconstitution guidance</b><p>${aiEsc(f.application_guidance)}</p></div>` : ''}${Array.isArray(f.design_assumptions) && f.design_assumptions.length ? `<h3>Design assumptions</h3><ul>${list(f.design_assumptions)}</ul>` : ''}<div style=\"overflow:auto\"><table class=\"gx\">");
const pkg = JSON.parse(read('package.json'));
pkg.scripts['test:formulation-intent'] = 'node tests/formulation-intent.test.js';
pkg.scripts['test:remote-ai:mock'] = 'node tests/remote-ai.test.js && npm run test:formulation-intent';
write('package.json', JSON.stringify(pkg, null, 2) + '\n');
replaceOnce('tests/remote-ai.test.js',
  "product_name: 'Test dry seasoning', product_category: 'Dry blend', design_rationale: 'Test only', tds_alignment:",
  "product_name: 'Test dry seasoning', product_category: 'Dry blend', design_rationale: 'Test only', application_guidance: 'Determine the application rate by bench testing.', design_assumptions: ['Test assumption only.'], tds_alignment:");
const test = [
"'use strict';",
"const assert = require('node:assert/strict');",
"const fs = require('node:fs');",
"const vm = require('node:vm');",
"const source = fs.readFileSync(require.resolve('../renderer/js/formulation-intent.js'), 'utf8');",
"const A = {};",
"vm.runInNewContext(source, { A });",
"for (const q of ['Create a cheese sauce powder for water reconstitution', 'Develop a chicken seasoning formula', 'Formulate a dry marinade blend', 'اعمل تركيبة مسحوق صوص جبنة', 'طور خلطة توابل للدجاج', 'صمم تركيبة بودرة']) assert.equal(A.isFormulationRequest(q), true, q);",
"for (const q of ['Explain what carrageenan does', 'What is modified starch?', 'اشرح وظيفة النشا', 'How to use a seasoning']) assert.equal(A.isFormulationRequest(q), false, q);",
"console.log('Formulation intent tests passed: 6 positive, 4 negative.');",
""
].join('\n');
write('tests/formulation-intent.test.js', test);
const test = [
"'use strict';",
"const assert = require('node:assert/strict');",
"const fs = require('node:fs');",
"const vm = require('node:vm');",
"const source = fs.readFileSync(require.resolve('../renderer/js/formulation-intent.js'), 'utf8');",
"const A = {};",
"vm.runInNewContext(source, { A });",
"for (const q of ['Create a cheese sauce powder for water reconstitution', 'Develop a chicken seasoning formula', 'Formulate a dry marinade blend', 'اعمل تركيبة مسحوق صوص جبنة', 'طور خلطة توابل للدجاج', 'صمم تركيبة بودرة']) assert.equal(A.isFormulationRequest(q), true, q);",
"for (const q of ['Explain what carrageenan does', 'What is modified starch?', 'اشرح وظيفة النشا', 'How to use a seasoning']) assert.equal(A.isFormulationRequest(q), false, q);",
"console.log('Formulation intent tests passed: 6 positive, 4 negative.');",
""
].join('\n');
write('tests/formulation-intent.test.js', test);
console.log('Applied AMAAK formulation-intelligence overlay.');
