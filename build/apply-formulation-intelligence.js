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

console.log('Applied AMAAK formulation-intelligence overlay.');

// Cloud-only distribution: no bundled Ollama, local models, or Tesseract runtime.


function patchOnce(rel, before, after) {
  const source = read(rel);
  const at = source.indexOf(before);
  if (at < 0 || source.indexOf(before, at + before.length) >= 0) throw new Error('Expected exactly one AI routing patch marker in ' + rel + ': ' + before.slice(0, 90));
  write(rel, source.slice(0, at) + after + source.slice(at + before.length));
}
patchOnce('remote-ai.js', "useLocalLibrary: true };", "useLocalLibrary: true, engineMode: 'auto' };");
patchOnce('remote-ai.js', "const settings = { provider, model: clamp(input.model || DEFAULTS.model, 120), baseUrl:", "const engineMode = ['auto', 'cloud', 'local'].includes(input.engineMode) ? input.engineMode : 'auto';\n    const settings = { provider, model: clamp(input.model || DEFAULTS.model, 120), engineMode, baseUrl:");
patchOnce('remote-ai.js', "payload.tdsAnalysis.schema === 'amaak.tds-analysis.v1'", "['amaak.tds-analysis.v1', 'amaak.tds-analysis.v2'].includes(payload.tdsAnalysis.schema)");
patchOnce('main.js', "payload?.tdsAnalysis?.schema === 'amaak.tds-analysis.v1'", "['amaak.tds-analysis.v1', 'amaak.tds-analysis.v2'].includes(payload?.tdsAnalysis?.schema)");
patchOnce('main.js', "['review_required', 'confirmed_by_reviewer'].includes(f.status)", "['review_required', 'confirmed_by_reviewer', 'confirmed_in_document'].includes(f.status)");
patchOnce('renderer/index.html', '<label class="f">AI provider<select id="remoteProvider">', '<label class="f">Formula and TDS AI mode<select id="remoteEngineMode"><option value="auto">Automatic, cloud then local fallback</option><option value="cloud">Cloud AI only</option><option value="local">Local Ollama only</option></select></label>\n     <label class="f">AI provider<select id="remoteProvider">');
patchOnce('renderer/index.html', '<script src="js/formulation-intent.js"></script>', '<script src="js/formulation-intent.js"></script>\n<script src="js/ai-routing.js"></script>');
patchOnce('renderer/js/remote-ai.js', "    $('#remoteProvider').value = c.provider;", "    $('#remoteEngineMode').value = c.engineMode || 'auto';\n    $('#remoteProvider').value = c.provider;");
patchOnce('renderer/js/remote-ai.js', "        provider: $('#remoteProvider').value, model: $('#remoteModel').value.trim(), baseUrl:", "        engineMode: $('#remoteEngineMode').value, provider: $('#remoteProvider').value, model: $('#remoteModel').value.trim(), baseUrl:");
patchOnce('renderer/js/remote-ai.js', "A.desk.remoteAI.generateFormula({ brief: question, batchKg, tdsAnalysis: A.currentTDSAnalysis || null })", "A.generateFormulaRouted({ brief: question, batchKg, tdsAnalysis: A.currentTDSAnalysis || null })");
patchOnce('renderer/js/remote-ai.js', "A.desk.remoteAI.generateFormula({ brief, batchKg, tdsAnalysis: A.currentTDSAnalysis || null })", "A.generateFormulaRouted({ brief, batchKg, tdsAnalysis: A.currentTDSAnalysis || null })");
patchOnce('renderer/js/knowledge.js', "A.desk.ai.generateFormula({ brief, batchKg, tdsAnalysis: A.currentTDSAnalysis || null })", "A.generateFormulaRouted({ brief, batchKg, tdsAnalysis: A.currentTDSAnalysis || null })");
const routing = [
"'use strict';",
"(() => {",
"  async function generateFormulaRouted(payload) {",
"    let config = {}; try { config = await A.desk.remoteAI.config(); } catch (_) {}",
"    const mode = ['auto', 'cloud', 'local'].includes(config.engineMode) ? config.engineMode : 'auto';",
"    const local = async () => { if (!A.desk?.ai?.generateFormula) return { ok: false, reason: 'Local Ollama formula engine is unavailable.' }; return A.desk.ai.generateFormula(payload); };",
"    if (mode === 'local') { const result = await local(); return result?.ok ? { ...result, engine: 'local', provider: 'Ollama' } : result; }",
"    let cloud; try { cloud = await A.desk.remoteAI.generateFormula(payload); } catch (error) { cloud = { ok: false, reason: error?.message || String(error) }; }",
"    if (cloud?.ok) return { ...cloud, engine: 'cloud' };",
"    if (mode === 'cloud') return cloud || { ok: false, reason: 'Cloud AI request failed.' };",
"    let localResult; try { localResult = await local(); } catch (error) { localResult = { ok: false, reason: error?.message || String(error) }; }",
"    if (localResult?.ok) return { ...localResult, engine: 'local', provider: 'Ollama', fallbackFrom: 'cloud', fallbackReason: cloud?.reason || 'Cloud AI unavailable.' };",
"    return { ok: false, reason: 'Cloud AI failed: ' + (cloud?.reason || 'unknown error') + ' | Local Ollama fallback failed: ' + (localResult?.reason || 'unknown error'), cloudError: cloud?.reason, localError: localResult?.reason };",
"  }",
"  A.generateFormulaRouted = generateFormulaRouted;",
"})();"
].join('\n');
write('renderer/js/ai-routing.js', routing + '\n');
const routingTest = [
"'use strict';",
"const assert = require('node:assert/strict');",
"const fs = require('node:fs');",
"const vm = require('node:vm');",
"const source = fs.readFileSync(require.resolve('../renderer/js/ai-routing.js'), 'utf8');",
"async function run() {",
"  let cloudCalls = 0, localCalls = 0, mode = 'auto';",
"  const A = { desk: { remoteAI: { config: async () => ({ engineMode: mode }), generateFormula: async () => { cloudCalls++; return { ok: false, reason: 'simulated offline' }; } }, ai: { generateFormula: async () => { localCalls++; return { ok: true, formula: { product_name: 'test' } }; } } } };",
"  vm.runInNewContext(source, { A });",
"  let r = await A.generateFormulaRouted({ brief: 'test formula' });",
"  assert.equal(r.ok, true); assert.equal(r.engine, 'local'); assert.equal(r.fallbackFrom, 'cloud'); assert.equal(cloudCalls, 1); assert.equal(localCalls, 1);",
"  mode = 'cloud'; cloudCalls = 0; localCalls = 0; r = await A.generateFormulaRouted({ brief: 'test formula' });",
"  assert.equal(r.ok, false); assert.equal(cloudCalls, 1); assert.equal(localCalls, 0);",
"  mode = 'local'; cloudCalls = 0; localCalls = 0; r = await A.generateFormulaRouted({ brief: 'test formula' });",
"  assert.equal(r.ok, true); assert.equal(r.engine, 'local'); assert.equal(cloudCalls, 0); assert.equal(localCalls, 1);",
"  console.log('AI routing tests passed: auto fallback, cloud-only, local-only.');",
"}",
"run().catch(e => { console.error(e); process.exitCode = 1; });"
].join('\n');
write('tests/ai-routing.test.js', routingTest + '\n');
const routingPkg=JSON.parse(read('package.json')); routingPkg.scripts['test:ai-routing']='node tests/ai-routing.test.js'; write('package.json', JSON.stringify(routingPkg,null,2)+'\n');
console.log('Added unified Cloud/Ollama routing, TDS v2 compatibility and routing tests.');


const flavourLabSource = path.resolve(root, '../flavour-lab/FlavourAromaLab.html');
if (!fs.existsSync(flavourLabSource)) throw new Error('The attached AMAAK Flavour Toolkit source is missing: ' + flavourLabSource);
const flavourLabHtml = fs.readFileSync(flavourLabSource, 'utf8');
const flavourLabBridge = [
  'document.getElementById("bRun").addEventListener("click", () => {',
  '  setTimeout(() => {',
  '    const out = document.getElementById("bOut");',
  '    if (!out || out.querySelector("#sendToAMAAK")) return;',
  '    const button = document.createElement("button"); button.id = "sendToAMAAK"; button.className = "btn";',
  '    button.textContent = "Send normalized blend to AMAAK Formula Bench"; out.prepend(button);',
  '  }, 0);',
  '});',
  'document.getElementById("bOut").addEventListener("click", event => {',
  '  if (!event.target.closest("#sendToAMAAK")) return;',
  '  const blend = readBlend().filter(x => x.pct > 0).map(x => ({ key: x.key, name: allIng()[x.key]?.name || x.key, pct: x.pct }));',
  '  parent.postMessage({ type: "AMAAK_FLAVOUR_BLEND", blend }, "*");',
  '});'
].join('\n');
const flavourMarker = 'document.getElementById("bRun").onclick=runBlend;';
if (!flavourLabHtml.includes(flavourMarker)) throw new Error('Flavour Toolkit blend action marker not found.');
const integratedFlavourHtml = flavourLabHtml.replace(flavourMarker, flavourMarker + '\n' + flavourLabBridge);
write('renderer/flavour-lab.html', integratedFlavourHtml);
const flavourDataDir = path.join(root, 'renderer', 'data', 'flavour-toolkit');
fs.mkdirSync(flavourDataDir, { recursive: true });
for (const file of ['compounds.json','ingredients.json','interactions.json','masking.json','processes.json','products.json']) {
  const source = path.resolve(root, '../..', 'amaak', 'data', file);
  if (!fs.existsSync(source)) throw new Error('Flavour Toolkit data file missing: ' + source);
  fs.copyFileSync(source, path.join(flavourDataDir, file));
}
patchOnce('renderer/index.html',
  '<button data-v="atlas"><svg><use href="#i-leaf"/></svg><span>Spice atlas</span></button>',
  '<button data-v="atlas"><svg><use href="#i-leaf"/></svg><span>Spice atlas</span></button>\n   <button data-v="flavour-lab"><svg><use href="#i-flask"/></svg><span>Flavour & Aroma Lab</span></button>');
patchOnce('renderer/index.html',
  '  <section class="view" id="v-ai-web" aria-label="AI and web research">',
  '  <section class="view" id="v-flavour-lab" aria-label="Flavour and Aroma Lab"><div class="vhead"><div><h1>Flavour & Aroma Lab</h1><p>Volatile profile, aroma interactions, thermal retention, storage screening and target-profile blend design. Seed data are assumptions until replaced with measured data.</p></div></div><iframe id="flavourLabFrame" title="AMAAK Flavour and Aroma Toolkit" src="flavour-lab.html" style="width:100%;height:calc(100vh - 190px);min-height:680px;border:1px solid var(--line);border-radius:12px;background:#fff"></iframe></section>\n  <section class="view" id="v-ai-web" aria-label="AI and web research">');
patchOnce('renderer/js/main.js',
  "A.VIEWS = ['bench', 'formulas', 'atlas', 'library',",
  "A.VIEWS = ['bench', 'formulas', 'atlas', 'flavour-lab', 'library',");
patchOnce('renderer/js/main.js',
  "const ALLV = [...A.VIEWS, 'settings'];",
  "const ALLV = [...A.VIEWS, 'settings'];");
patchOnce('main.js',
  "'About AMAAK': 'عن عطار' };",
  "'About AMAAK': 'عن عطار', 'Flavour & Aroma Lab': 'مختبر النكهات والروائح' };");
patchOnce('main.js',
  "[ 'Bench', 'bench' ], [ 'My formulas', 'formulas' ], [ 'Spice atlas', 'atlas' ],",
  "['Bench', 'bench' ], [ 'My formulas', 'formulas' ], [ 'Spice atlas', 'atlas' ], [ 'Flavour & Aroma Lab', 'flavour-lab' ],");
patchOnce('renderer/index.html',
  '<script src="js/ai-routing.js"></script>',
  '<script src="js/ai-routing.js"></script>\n<script src="js/flavour-bridge.js"></script>');
const flavourBridge = [
"'use strict';",
"(() => {",
"  window.addEventListener('message', event => {",
"    const frame = document.getElementById('flavourLabFrame');",
"    if (!frame || event.source !== frame.contentWindow || event.data?.type !== 'AMAAK_FLAVOUR_BLEND') return;",
"    const incoming = Array.isArray(event.data.blend) ? event.data.blend : [];",
"    if (!incoming.length) { A.toast('The Flavour Toolkit returned an empty blend.'); return; }",
"    const total = incoming.reduce((sum, item) => sum + Math.max(0, Number(item.pct) || 0), 0);",
"    if (!(total > 0)) { A.toast('The Flavour Toolkit blend has no positive inclusion values.'); return; }",
"    const custom = A.store.get('custom', {}), lines = [];",
"    for (const item of incoming) {",
"      const key = String(item.key || 'flavour').replace(/[^a-z0-9_]/gi, '_').toLowerCase();",
"      const name = String(item.name || item.key || 'Flavour ingredient').slice(0, 120);",
"      let match = A.ALL.find(x => x.id === key || A.norm(x.name) === A.norm(name));",
"      let id = match?.id;",
"      if (!id) {",
"        id = 'flv_' + key;",
"        if (!custom[id]) custom[id] = { id, name, kind: 'botanical', group: 'Flavour Toolkit import', col: '#9a7b42', potency: 2, p: new Array(A.AX.length).fill(0), note: 'Imported from Flavour Toolkit. Aroma compound concentrations and sensory profile are not supplier-verified.' };",
"      }",
"      lines.push({ id, q: Math.round((Number(item.pct) / total * 100) * 10000) / 10000 });",
"    }",
"    A.store.set('custom', custom); A.reloadIngredients();",
"    A.setBench({ ...A.blank(), name: 'Flavour Toolkit blend', unit: 'pct', lines, src: 'AMAAK Flavour & Aroma Lab', notes: 'Imported as normalized blend percentages. Confirm ingredient identities, actual GC-MS data, sensory profile and process retention before scale-up.' }, true, 'Flavour Toolkit blend sent to Formula Bench.');",
"  });",
"})();"
].join('\n');
write('renderer/js/flavour-bridge.js', flavourBridge + '\n');
patchOnce('remote-ai.js',
  "function register({ ipcMain, app, safeStorage, retrieveKnowledge }) {",
  "function loadFlavourToolkitData() {\n  const dir = path.join(__dirname, 'renderer', 'data', 'flavour-toolkit');\n  const out = {};\n  for (const file of ['compounds.json','ingredients.json','interactions.json','masking.json','processes.json','products.json']) {\n    try { out[file.replace('.json','')] = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')); } catch (_) {}\n  }\n  return out;\n}\nfunction register({ ipcMain, app, safeStorage, retrieveKnowledge }) {");
patchOnce('remote-ai.js',
  "const evidence = await gatherEvidence(brief, 8, 6), s = readSettings();",
  "const evidence = await gatherEvidence(brief, 8, 6), s = readSettings();\n      const flavourToolkit = loadFlavourToolkitData();");
patchOnce('remote-ai.js',
  "PRODUCT BRIEF:\\n${brief}\\nTARGET BATCH:",
  "PRODUCT BRIEF:\\n${brief}\\n\\nAMAAK FLAVOUR TOOLKIT DATA (seed dataset, not verified supplier assays or measured GC-MS):\\n${JSON.stringify(flavourToolkit)}\\nTARGET BATCH:");
patchOnce('remote-ai.js',
  "return { ok: true, formula, validation, sources: evidence.sources,",
  "return { ok: true, formula, validation, flavourToolkitIncluded: Object.keys(flavourToolkit).length > 0, sources: evidence.sources,");
console.log('Integrated Flavour & Aroma Lab into the desktop UI, Formula Bench bridge, and cloud formulation context.');


const flavourDb = {};
for (const file of ['compounds.json','ingredients.json','interactions.json','masking.json','processes.json','products.json']) {
  flavourDb[file.replace('.json','')] = JSON.parse(fs.readFileSync(path.join(flavourDataDir, file), 'utf8'));
}
write('renderer/data/flavour-toolkit-data.js', 'window.AMAAK_FLAVOUR_DATA = ' + JSON.stringify(flavourDb) + ';\n');
patchOnce('renderer/index.html',
  '<script src="data/ingredient-intelligence.js"></script>',
  '<script src="data/ingredient-intelligence.js"></script>\n<script src="data/flavour-toolkit-data.js"></script>');
const iiPanel = [
"  function flavourToolkitPanel(item) {",
"    const db = window.AMAAK_FLAVOUR_DATA || {}, ingredients = db.ingredients?.ingredients || [], compounds = db.compounds?.compounds || [];",
"    const n = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();",
"    const hit = ingredients.find(x => x.id === item.id || n(x.name) === n(item.name));",
"    if (!hit) return '<div class=\"ii-section\"><h3>Flavour Toolkit link</h3><p class=\"ii-meta\">No exact seed-library match. Add verified GC-MS data or supplier composition to create a supported profile.</p></div>';",
"    const rows = Object.entries(hit.compounds || {}).map(([id, value]) => { const c = compounds.find(x => x.id === id); return '<tr><td>' + esc(c?.name || id) + '</td><td>' + esc(id) + '</td><td>' + esc(value) + '</td><td>mg/kg ingredient, seed value</td></tr>'; }).join('');",
"    const note = db.ingredients?._note || 'Seed values require verification.';",
"    return '<div class=\"ii-section\"><h3>Flavour Toolkit, aroma compound profile</h3><p class=\"ii-meta\">' + esc(hit.category || 'ingredient') + ' · matrix: ' + esc(hit.matrix || 'not stated') + ' · ' + esc(note) + '</p><div style=\"overflow:auto\"><table><thead><tr><th>Compound</th><th>Compound ID</th><th>Concentration</th><th>Basis</th></tr></thead><tbody>' + (rows || '<tr><td colspan=\"4\">No compounds listed.</td></tr>') + '</tbody></table></div><p class=\"ii-meta\">These are illustrative database entries, not supplier assays. Replace them with batch-specific GC-MS measurements before quantitative formulation decisions.</p></div><div class=\"ii-section\"><h3>General aroma interaction heuristics</h3><p class=\"ii-meta\">' + esc(interactionNote) + '</p><ul>' + (rules || '<li>No interaction rules available.</li>') + '</ul><h3>Masking heuristics</h3><ul>' + (masking || '<li>No masking rules available.</li>') + '</ul><p class=\"ii-meta\">These are blend-level starting heuristics, not measured ingredient-pair interactions or validated sensory predictions.</p></div>';",

"    const rules = (db.interactions?.rules || []).map(r => '<li><b>' + esc(r.description) + '</b> (' + esc(r.type) + '), effect: ' + esc(r.effect?.axis || '') + ' × ' + esc(r.effect?.factor ?? '') + '</li>').join('');",
"    const masking = (db.masking?.advice || []).map(r => '<li>' + esc(r.text) + ' Threshold: ' + esc(r.threshold) + ', mask with: ' + esc((r.mask_with_axes || []).join(', ')) + '</li>').join('');",
"    return '<div class=\"ii-section\"><h3>Flavour Toolkit, aroma compound profile</h3><p class=\"ii-meta\">' + esc(hit.category || 'ingredient') + ' · matrix: ' + esc(hit.matrix || 'not stated') + ' · ' + esc(note) + '</p><div style=\"overflow:auto\"><table><thead><tr><th>Compound</th><th>Compound ID</th><th>Concentration</th><th>Basis</th></tr></thead><tbody>' + (rows || '<tr><td colspan=\"4\">No compounds listed.</td></tr>') + '</tbody></table></div><p class=\"ii-meta\">These are illustrative database entries, not supplier assays. Replace them with batch-specific GC-MS measurements before quantitative formulation decisions.</p></div>';",
"  }"
].join('\n');
patchOnce('renderer/js/ingredient-intelligence.js',
  '  function editor(item,rec) {',
  iiPanel + '\n  function editor(item,rec) {');
patchOnce('renderer/js/ingredient-intelligence.js',
  '     <div class="ii-status" id="iiStatus">',
  '     ${flavourToolkitPanel(item)}\n     <div class="ii-status" id="iiStatus">');
patchOnce('renderer/flavour-lab.html',
  '<div class="banner"><b>Research and development tool, not validated.</b>',
  '<div class="banner"><b>Research and development tool, not validated.</b>');
patchOnce('renderer/flavour-lab.html',
  '<nav>\n<button data-t="prof"',
  '<div class="card" id="gcmsImportPanel"><h2>GC-MS / GC-O analytical import</h2><p class="muted">Import a CSV with columns compound, concentration_mg_kg, optional threshold_ug_kg, optional gcgo_intensity. Compound identifiers, names or CAS numbers are matched to the local compound library. Unmatched rows remain visible.</p><div class="row"><label>GC-MS results CSV<input type="file" id="gcmsCsv" accept=".csv,text/csv"></label><button class="btn" id="gcmsAnalyze">Analyze GC-MS</button></div><div id="gcmsStatus" class="muted">No analytical file imported.</div><div id="gcmsResults"></div></div>\n<nav>\n<button data-t="prof"');
patchOnce('renderer/flavour-lab.html',
  '<script>\n/* Flavour & Aroma Lab - calculation engine',
  '<script src="data/flavour-toolkit-data.js"></script>\n<script>\n/* Flavour & Aroma Lab - calculation engine');
const gcmsScript = [
"'use strict';",
"(() => {",
"  const fileInput = document.getElementById('gcmsCsv'), run = document.getElementById('gcmsAnalyze'), status = document.getElementById('gcmsStatus'), out = document.getElementById('gcmsResults');",
"  if (!fileInput || !run) return;",
"  function parseCSV(text) {",
"    const rows = []; let row = [], cell = '', quoted = false;",
"    const q = String.fromCharCode(34); for (let i = 0; i < text.length; i++) { const ch = text[i]; if (quoted) { if (ch === q && text[i+1] === q) { cell += q; i++; } else if (ch === q) quoted = false; else cell += ch; } else if (ch === q) quoted = true; else if (ch === ',') { row.push(cell); cell = ''; } else if (ch === '\\n') { row.push(cell.replace(/\\r$/, '')); rows.push(row); row = []; cell = ''; } else cell += ch; }",
"    if (cell.length || row.length) { row.push(cell.replace(/\\r$/, '')); rows.push(row); }",
"    const headers = (rows.shift() || []).map(x => x.trim().toLowerCase()); return rows.filter(r => r.some(x => String(x).trim())).map(r => Object.fromEntries(headers.map((h,i) => [h, String(r[i] || '').trim()])));",
"  }",
"  run.addEventListener('click', async () => {",
"    const file = fileInput.files?.[0]; if (!file) { status.textContent = 'Select a CSV file first.'; return; }",
"    try {",
"      const raw = await file.text(), rows = parseCSV(raw), db = window.AMAAK_FLAVOUR_DATA || {}, comps = db.compounds?.compounds || [];",
"      const index = new Map(); for (const c of comps) { index.set(String(c.id).toLowerCase(), c); index.set(String(c.name).toLowerCase(), c); if (c.cas) index.set(String(c.cas).toLowerCase(), c); }",
"      if (!rows.length || !('compound' in rows[0]) || !('concentration_mg_kg' in rows[0])) throw new Error('CSV requires compound and concentration_mg_kg columns.');",
"      const merged = new Map(), unmatched = [];",
"      rows.forEach((r, i) => { const label = String(r.compound || '').trim(); if (!label) return; const c = index.get(label.toLowerCase()); if (!c) { unmatched.push(label); return; } const conc = Number(r.concentration_mg_kg); if (!Number.isFinite(conc) || conc < 0) throw new Error('Invalid concentration at CSV row ' + (i+2)); const thrRaw = r.threshold_ug_kg ? Number(r.threshold_ug_kg) : Number(c.threshold_ug_kg); if (r.threshold_ug_kg && (!Number.isFinite(thrRaw) || thrRaw <= 0)) throw new Error('Invalid threshold at CSV row ' + (i+2)); const gc = r.gcgo_intensity === '' || r.gcgo_intensity == null ? null : Number(r.gcgo_intensity); if (gc != null && (!Number.isFinite(gc) || gc < 0 || gc > 10)) throw new Error('GC-O intensity must be between 0 and 10 at CSV row ' + (i+2)); const x = merged.get(c.id) || { compound_id:c.id, name:c.name, concentration_mg_kg:0, threshold_ug_kg:Number.isFinite(thrRaw) && thrRaw > 0 ? thrRaw : null, gcgo_intensity:null }; x.concentration_mg_kg += conc; if (gc != null) x.gcgo_intensity = Math.max(x.gcgo_intensity || 0, gc); merged.set(c.id,x); });",
"      const resultRows = [...merged.values()].map(x => ({ ...x, oav: x.threshold_ug_kg ? x.concentration_mg_kg * 1000 / x.threshold_ug_kg : null })).sort((a,b) => (b.oav || 0) - (a.oav || 0));",
"      const rawProfile = {}; for (const axis of (db.compounds?.axes || [])) rawProfile[axis] = 0; for (const r of resultRows) { const c = comps.find(x => x.id === r.compound_id); if (r.oav == null) continue; for (const [axis,w] of Object.entries(c?.descriptors || {})) rawProfile[axis] = (rawProfile[axis] || 0) + w * r.oav; }",
"      const profile = Object.fromEntries(Object.entries(rawProfile).map(([axis,v]) => [axis, Math.min(1, Math.log10(1+v)/Math.log10(10001))]));",
"      const mismatches = resultRows.filter(x => x.gcgo_intensity != null && ((x.gcgo_intensity >= 5 && x.oav != null && x.oav < 1) || (x.gcgo_intensity < 1 && x.oav != null && x.oav >= 1))).map(x => x.name + ': GC-O intensity and OAV disagree, check threshold and matrix basis.');",
"      const analysis = { schema:'amaak.gcms-analysis.v1', source:file.name, status:'user_supplied_review_required', unit:'mg/kg product', rows:resultRows, unmatched, profile, mismatches, limitations:['User-supplied chromatographic results are not independently verified by AMAAK.','OAV depends on the threshold, matrix, method and concentration basis.','A missing threshold means OAV is not calculated, not zero.','GC-MS peak area is not a concentration unless the method provides validated calibration and response factors.'] };",
"      window.AMAAK_GCMS_RESULT = analysis; parent.postMessage({ type:'AMAAK_GCMS_PROFILE', analysis }, '*');",
"      const table = resultRows.map(x => '<tr><td>'+String(x.name).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))+'</td><td>'+x.concentration_mg_kg.toFixed(4)+'</td><td>'+(x.threshold_ug_kg ? x.threshold_ug_kg : 'not supplied')+'</td><td>'+(x.oav == null ? 'not calculated' : x.oav.toFixed(3))+'</td><td>'+(x.gcgo_intensity == null ? 'not supplied' : x.gcgo_intensity)+'</td></tr>').join('');",
"      out.innerHTML = '<h3>Measured compounds and OAV screening</h3><div class=muted>Profile is relative, derived from supplied thresholds and seed descriptor weights.</div><div><table><thead><tr><th>Compound</th><th>mg/kg</th><th>Threshold µg/kg</th><th>OAV</th><th>GC-O 0–10</th></tr></thead><tbody>'+table+'</tbody></table></div><h3>Calculated aroma profile</h3><p>'+Object.entries(profile).map(([k,v])=>k+': '+v.toFixed(3)).join(' · ')+'</p>'+(unmatched.length ? '<p class=warn>Unmatched compounds: '+unmatched.join(', ')+'</p>' : '')+(mismatches.length ? '<p class=warn>'+mismatches.join('<br>')+'</p>' : '')+'<p class=muted>Review required. This is not a validated interpretation of chromatograms or an identification confirmation.</p>';",
"      status.textContent = 'Imported ' + resultRows.length + ' matched compounds from ' + file.name + '. Sent user-supplied analytical profile to AMAAK.';",
"    } catch (e) { status.textContent = 'GC-MS import failed: ' + e.message; }",
"  });",
"})();"
].join('\n');
patchOnce('renderer/flavour-lab.html',
  '</body></html>',
  '<script>\n' + gcmsScript + '\n</script>\n</body></html>');
patchOnce('renderer/js/flavour-bridge.js',
  "    const incoming = Array.isArray(event.data.blend) ? event.data.blend : [];",
  "    if (event.data.type === 'AMAAK_GCMS_PROFILE') { A.currentGCMSAnalysis = event.data.analysis || null; A.toast('GC-MS profile received. It will be attached to the next Cloud or Local formulation request as user-supplied evidence.'); return; }\n    const incoming = Array.isArray(event.data.blend) ? event.data.blend : [];");
patchOnce('renderer/js/ai-routing.js',
  "    const mode = ['auto', 'cloud', 'local'].includes(config.engineMode) ? config.engineMode : 'auto';",
  "    payload = { ...payload, gcmsAnalysis: payload.gcmsAnalysis || A.currentGCMSAnalysis || null };\n    const mode = ['auto', 'cloud', 'local'].includes(config.engineMode) ? config.engineMode : 'auto';");
patchOnce('remote-ai.js',
  "const tds = payload.tdsAnalysis && ['amaak.tds-analysis.v1', 'amaak.tds-analysis.v2'].includes(payload.tdsAnalysis.schema) ? payload.tdsAnalysis : null;",
  "const tds = payload.tdsAnalysis && ['amaak.tds-analysis.v1', 'amaak.tds-analysis.v2'].includes(payload.tdsAnalysis.schema) ? payload.tdsAnalysis : null;\n      const gcms = payload.gcmsAnalysis?.schema === 'amaak.gcms-analysis.v1' ? payload.gcmsAnalysis : null;");
patchOnce('remote-ai.js',
  "const safeFields = (tds.fields || []).filter(f => f && f.status === 'confirmed_in_document'",
  "const safeFields = (tds.fields || []).filter(f => f && ['review_required', 'confirmed_by_reviewer', 'confirmed_in_document'].includes(f.status)");
const tick = String.fromCharCode(96);
const cloudPromptEscaped = "const prompt = " + tick + "PRODUCT BRIEF:\\n${brief}";
const cloudPromptPhysical = ['const prompt = ' + tick + 'PRODUCT BRIEF:', '${brief}'].join('\n');
const cloudPromptMarker = read('remote-ai.js').includes(cloudPromptEscaped) ? cloudPromptEscaped : cloudPromptPhysical;
const cloudPromptReplacement = cloudPromptMarker === cloudPromptEscaped ? "const prompt = " + tick + "PRODUCT BRIEF:\\n${brief}\\n\\nUSER-SUPPLIED GC-MS / GC-O ANALYSIS (review required, not independently verified):\\n${JSON.stringify(gcms)}" : ['const prompt = ' + tick + 'PRODUCT BRIEF:', '${brief}', '', 'USER-SUPPLIED GC-MS / GC-O ANALYSIS (review required, not independently verified):', '${JSON.stringify(gcms)}'].join('\n');
patchOnce('remote-ai.js', cloudPromptMarker, cloudPromptReplacement);
patchOnce('remote-ai.js',
  "kind: 'tds_extraction', field: clamp(f.key, 80), value: Number(f.value), unit: clamp(f.unit, 40)",
  "kind: 'tds_extraction', evidenceStatus: f.status, field: clamp(f.key, 80), value: Number(f.value), unit: clamp(f.unit, 40)");
patchOnce('remote-ai.js',
  "return { ok: true, formula, validation, flavourToolkitIncluded:",
  "return { ok: true, formula, validation, gcmsAnalysis: gcms, gcmsAnalysisIncluded: !!gcms, flavourToolkitIncluded:");
const localPromptEscaped = 'const user = ' + tick + 'PRODUCT BRIEF:\\n${brief}';
const localPromptPhysical = ['const user = ' + tick + 'PRODUCT BRIEF:', '${brief}'].join('\n');
const localPromptMarker = read('main.js').includes(localPromptEscaped) ? localPromptEscaped : localPromptPhysical;
const flavourPrefix = "const flavourDir = path.join(__dirname, 'renderer', 'data', 'flavour-toolkit');\n    const flavourData = {};\n    for (const file of ['compounds.json','ingredients.json','interactions.json','masking.json','processes.json','products.json']) { try { flavourData[file.replace('.json','')] = JSON.parse(fs.readFileSync(path.join(flavourDir,file),'utf8')); } catch (_) {} }\n";
patchOnce('main.js', localPromptMarker, flavourPrefix + localPromptMarker);
const localTdsMarker = "TARGET BATCH: ${batchKg} kg.";
const localTdsReplacement = localTdsMarker + "\\n\\nUSER-SUPPLIED GC-MS / GC-O DATA (review required, not independently verified):\\n${JSON.stringify(gcms)}\\n\\nFLAVOUR TOOLKIT SEED DATA (illustrative, not supplier assays):\\n${JSON.stringify(flavourData)}";
patchOnce('main.js', localTdsMarker, localTdsReplacement);
patchOnce('main.js',
  '"design_rationale":string,"ingredients":[',
  '"design_rationale":string,"application_guidance":string,"design_assumptions":[string],"ingredients":[');
patchOnce('main.js',
  'Missing values are unknown, not zero. Mark unsupported ingredients as engineering_hypothesis. Percentages must total exactly 100.',
  'Missing values are unknown, not zero. Mark unsupported ingredients as engineering_hypothesis. application_guidance must describe the intended use, reconstitution ratio, water temperature and preparation method where relevant. design_assumptions must list all unverified choices. Percentages must total exactly 100.');
patchOnce('main.js',
  'const validation = KnowledgeEngine.validateGeneratedFormula(formula, batchKg);',
  "const validation = KnowledgeEngine.validateGeneratedFormula(formula, batchKg);\n    if (typeof formula.application_guidance !== 'string' || !formula.application_guidance.trim()) validation.errors.push('Missing application_guidance.');\n    if (!Array.isArray(formula.design_assumptions)) validation.errors.push('Missing design_assumptions array.');");
patchOnce('main.js',
  "return { ok: true, formula, validation, sources: refs, tdsAnalysis:",
  "return { ok: true, formula, validation, gcmsAnalysis: gcms, provider: 'Ollama', engine: 'local', sources: refs, tdsAnalysis:");
patchOnce('remote-ai.js',
  "const timeout = AbortSignal.timeout(150000);",
  "const timeout = AbortSignal.timeout(60000);");
patchOnce('renderer/js/cloud-formula.js',
  "target.dataset.cloudFormula = JSON.stringify({ formula: result.formula, validation: result.validation, sources: result.sources, tdsAnalysis: result.tdsAnalysis, provider: result.provider, model: result.model, batchKg: result.batchKg });",
  "target.dataset.cloudFormula = JSON.stringify({ formula: result.formula, validation: result.validation, sources: result.sources, tdsAnalysis: result.tdsAnalysis, gcmsAnalysis: result.gcmsAnalysis, provider: result.provider, model: result.model, engine: result.engine || 'cloud', batchKg: result.batchKg });");
patchOnce('renderer/js/cloud-formula.js',
  "'CLOUD AI EVIDENCE:'",
  "'AI EVIDENCE:'");
const srcOld = "src: " + tick + "Cloud AI proposal (${pack.provider})" + tick;
const srcNew = "src: " + tick + "${pack.engine === 'local' ? 'Local Ollama' : 'Cloud AI'} proposal (${pack.provider})" + tick;
patchOnce('renderer/js/cloud-formula.js', srcOld, srcNew);
patchOnce('renderer/js/cloud-formula.js',
  "tags: ['cloud-ai', 'proposal', 'requires-validation']",
  "tags: ['ai', pack.engine || 'cloud', 'proposal', 'requires-validation']");
const tdsNotesOld = "const tdsNotes = (pack.formula.tds_alignment || []).map(x => " + tick + "TDS ${x.parameter}: ${x.observed_value ?? ''} ${x.unit || ''} | ${x.status} | ${x.impact_on_design || ''}" + tick + ");";
const tdsNotesNew = tdsNotesOld + "\n    const gcmsNotes = (pack.gcmsAnalysis?.rows || []).map(x => " + tick + "GC-MS ${x.name}: ${x.concentration_mg_kg} mg/kg, OAV ${x.oav ?? 'not calculated'}, GC-O ${x.gcgo_intensity ?? 'not supplied'}" + tick + ");";
patchOnce('renderer/js/cloud-formula.js', tdsNotesOld, tdsNotesNew);
patchOnce('renderer/js/cloud-formula.js',
  "'TDS REVERSE ENGINEERING:', ...(tdsNotes.length ? tdsNotes : ['No TDS alignment supplied.']), 'MANUFACTURING PROCESS:'",
  "'TDS REVERSE ENGINEERING:', ...(tdsNotes.length ? tdsNotes : ['No TDS alignment supplied.']), 'USER-SUPPLIED GC-MS / GC-O (review required):', ...(gcmsNotes.length ? gcmsNotes : ['No GC-MS data supplied.']), 'MANUFACTURING PROCESS:'");
const generatedOld = tick + "Generated by ${pack.provider} / ${pack.model}. AI proposal only, not approved for production." + tick;
const generatedNew = tick + "Generated by ${pack.provider} / ${pack.model} (${pack.engine || 'cloud'}). AI proposal only, not approved for production." + tick;
patchOnce('renderer/js/cloud-formula.js', generatedOld, generatedNew);
patchOnce('renderer/js/flavour-bridge.js',
  "if (!frame || event.source !== frame.contentWindow || event.data?.type !== 'AMAAK_FLAVOUR_BLEND') return;",
  "if (!frame || event.source !== frame.contentWindow) return;");
console.log('Completed Cloud/Local AI schema alignment, TDS and GC-MS context, and Formula Bench handoff.');


patchOnce('renderer/js/remote-ai.js',
  "gemini: 'gemini-2.5-flash'",
  "gemini: 'gemini-3.8-flash'");
patchOnce('renderer/js/remote-ai.js',
  "$('#remoteModel').value = c.model || defaults[c.provider];",
  "$('#remoteModel').value = c.provider === 'gemini' && c.model === 'gemini-2.5-flash' ? defaults.gemini : (c.model || defaults[c.provider]);");
const noticeOld = "const notices = (result.notices || []).map(x => " + tick + "<li>${esc(x)}</li>" + tick + ").join('');";
const noticeNew = "const notices = [...(result.notices || []), ...(result.fallbackReason ? ['Cloud AI unavailable. Switched to local Ollama: ' + result.fallbackReason] : [])].map(x => " + tick + "<li>${esc(x)}</li>" + tick + ").join('');";
patchOnce('renderer/js/cloud-formula.js', noticeOld, noticeNew);
patchOnce('renderer/js/remote-ai.js',
  "cloudFormulaBtn.textContent = 'Generating with cloud AI…';",
  "cloudFormulaBtn.textContent = 'Generating with selected AI engine…';");
patchOnce('renderer/js/remote-ai.js',
  "cloudFormulaBtn.textContent = 'Generate with cloud AI + web';",
  "cloudFormulaBtn.textContent = 'Generate with selected AI engine';");
patchOnce('renderer/js/knowledge.js',
  "b.textContent = 'Generating locally…';",
  "b.textContent = 'Generating with selected AI engine…';");
patchOnce('renderer/js/knowledge.js',
  "out.innerHTML = '<p class=\"small\">Retrieving PDF evidence and asking the local model to propose a formula.</p>",
  "out.innerHTML = '<p class=\"small\">Retrieving PDF and Flavour Toolkit evidence. Automatic mode tries Cloud AI first and falls back to local Ollama.</p>");


patchOnce('renderer/js/knowledge.js',
  "const targets = (result.tdsAnalysis?.fields || []).filter(x => ['sodium','moisture','ash','pH','brine_pH'].includes(String(x.key).toLowerCase()))",
  "const targets = (result.tdsAnalysis?.fields || []).filter(x => ['confirmed_by_reviewer','confirmed_in_document'].includes(x.status) && ['sodium','moisture','ash','pH','brine_pH'].includes(String(x.key).toLowerCase()))");
