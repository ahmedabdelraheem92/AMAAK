'use strict';
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(process.argv[2]||'.');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const write=(p,s)=>{fs.mkdirSync(path.dirname(path.join(root,p)),{recursive:true});fs.writeFileSync(path.join(root,p),s,'utf8');};
function patch(rel,before,after){const s=read(rel),i=s.indexOf(before);if(i<0||s.indexOf(before,i+before.length)>=0)throw new Error('Expected exactly one Python Toolkit patch marker in '+rel+': '+before.slice(0,100));write(rel,s.slice(0,i)+after+s.slice(i+before.length));}
const bridgeSource=path.resolve(__dirname,'python','desktop_bridge.py');
if(!fs.existsSync(bridgeSource))throw new Error('Python bridge source is missing: '+bridgeSource);
const pythonPackage=path.resolve(root,'..','..','amaak');
if(!fs.existsSync(pythonPackage))throw new Error('The original Python package is missing from the source archive: '+pythonPackage);
fs.copyFileSync(bridgeSource,path.join(pythonPackage,'desktop_bridge.py'));

const webSource=path.resolve(root,'..','amaak-web','amaak');
const webData=path.resolve(root,'..','amaak-web','data');
const webPackage=path.resolve(root,'..','..','amaak_webkit');
if(!fs.existsSync(webSource)||!fs.existsSync(webData))throw new Error('The companion AMAAK web Python package/data are missing.');
fs.mkdirSync(path.join(webPackage,'data'),{recursive:true});
for(const file of ['__init__.py','atlas.py','engine.py','recipe.py']){
  const src=path.join(webSource,file);
  if(!fs.existsSync(src))throw new Error('Missing companion Python module: '+src);
  let body=fs.readFileSync(src,'utf8');
  if(file==='atlas.py'||file==='engine.py'){
    const oldDir='DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data")';
    const newDir='DATA_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data")';
    if(!body.includes(oldDir))throw new Error('Could not relocate companion Python data path in '+file);
    body=body.replace(oldDir,newDir);
  }
  fs.writeFileSync(path.join(webPackage,file),body,'utf8');
}
for(const file of fs.readdirSync(webData)){
  if(file.endsWith('.json'))fs.copyFileSync(path.join(webData,file),path.join(webPackage,'data',file));
}
for(const file of ['atlas.json','recipes.json','pairings.json','flavour.json','compounds.json','ingredients.json','model.json']){
  if(!fs.existsSync(path.join(webPackage,'data',file)))throw new Error('Companion atlas data missing: '+file);
}
patch('main.js',"const os = require('os');","const os = require('node:os');\nconst { spawn } = require('node:child_process');");
patch('main.js',"const FILTERS = { attar: [{ name: 'AMAAK formula', extensions: ['attar'] }], backup: [{ name: 'AMAAK backup', extensions: ['attarbackup'] }], csv: [{ name: 'CSV', extensions: ['csv'] }], pdf: [{ name: 'PDF', extensions: ['pdf'] }] };","const FILTERS = { attar: [{ name: 'AMAAK formula', extensions: ['attar'] }], backup: [{ name: 'AMAAK backup', extensions: ['attarbackup'] }], csv: [{ name: 'CSV', extensions: ['csv'] }], md: [{ name: 'Markdown report', extensions: ['md'] }], pdf: [{ name: 'PDF', extensions: ['pdf'] }] };");
const ipc=[
"function flavourEnginePath() {",
"  return app.isPackaged ? path.join(process.resourcesPath, 'runtime', 'flavour', 'amaak-flavour.exe') : path.join(__dirname, 'runtime', 'flavour', 'amaak-flavour.exe');",
"}",
"ipcMain.handle('flavour:status', () => { const exe=flavourEnginePath(); return {available:fs.existsSync(exe),executable:exe,mode:'bundled-python-engine'}; });",
"ipcMain.handle('flavour:run', async (_e, request) => {",
"  if(!request||typeof request!=='object'||Array.isArray(request))return {ok:false,error:'Invalid request.'};",
"  const input=JSON.stringify(request); if(Buffer.byteLength(input,'utf8')>8*1024*1024)return {ok:false,error:'Request exceeds 8 MB.'};",
"  const exe=flavourEnginePath(); if(!fs.existsSync(exe))return {ok:false,error:'The bundled AMAAK Python R&D engine is missing. Reinstall the complete offline distribution.'};",
"  return new Promise(resolve=>{",
"    const child=spawn(exe,[],{windowsHide:true,stdio:['pipe','pipe','pipe'],env:{...process.env,PYTHONUTF8:'1'}});",
"    let stdout='',stderr='',settled=false; const finish=value=>{if(!settled){settled=true;clearTimeout(timer);resolve(value);}};",
"    const timer=setTimeout(()=>{child.kill();finish({ok:false,error:'Python R&D operation timed out after 90 seconds.'});},90000);",
"    child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8');",
"    child.stdout.on('data',chunk=>{stdout+=chunk;if(stdout.length>12*1024*1024){child.kill();finish({ok:false,error:'Python engine output exceeded 12 MB.'});}});",
"    child.stderr.on('data',chunk=>{stderr+=chunk;if(stderr.length>20000)stderr=stderr.slice(-20000);});",
"    child.on('error',error=>finish({ok:false,error:'Could not start Python R&D engine: '+error.message}));",
"    child.on('close',code=>{if(settled)return;try{const parsed=JSON.parse(stdout.trim());if(code===0&&parsed.ok)finish(parsed);else finish({ok:false,error:parsed.error||stderr||('Python engine exited with code '+code)});}catch(_){finish({ok:false,error:'Python engine returned invalid JSON. '+(stderr||stdout.slice(-1000))});}});",
"    child.stdin.end(input);",
"  });",
"});"
].join('\n');
patch('main.js',"ipcMain.handle('lic:status', () => lic().status());",ipc+"\nipcMain.handle('lic:status', () => lic().status());");
patch('preload.js',"  info: () => ipcRenderer.invoke('app:info'),","  flavour: { status: () => ipcRenderer.invoke('flavour:status'), run: request => ipcRenderer.invoke('flavour:run', request) },\n  info: () => ipcRenderer.invoke('app:info'),");
patch('renderer/index.html','<button data-v="flavour-lab"><svg><use href="#i-flask"/></svg><span>Flavour & Aroma Lab</span></button>','<button data-v="flavour-lab"><svg><use href="#i-flask"/></svg><span>Flavour & Aroma Lab</span></button>\n   <button data-v="python-tools"><svg><use href="#i-scale"/></svg><span>Python R&D Toolkit</span></button>');
const page=[
'  <section class="view" id="v-python-tools" aria-label="Python R&D Toolkit">',
'   <div class="vhead"><div><h1>Python R&D Toolkit</h1><p>Independent deterministic tools from the AMAAK Python engine. Cloud AI is optional and is not required for these calculations.</p></div><span id="pyEngineStatus" class="tag">Checking local engine…</span></div>',
'   <div class="py-grid">',
'    <div class="card"><h2>1. Formulation optimizer</h2><p class="small">Generate candidate blends for seasoning, marinade, coating and powder sauce.</p><label class="f">Product template<select id="pyProduct"></select></label><label class="f">Target aroma profile JSON (optional)<textarea id="pyTarget" rows="3" placeholder=\'{"savoury":0.6,"smoky":0.5}\'></textarea></label><div class="row"><label class="f">Maximum ingredients<input id="pyMaxIngredients" type="number" min="1" max="30" value="6"></label><label class="f">Maximum share %<input id="pyMaxPct" type="number" min="1" max="100" placeholder="Template default"></label></div><div class="row"><label class="f">Sodium cap mg/100 g<input id="pySodiumCap" type="number" min="1" placeholder="Optional"></label><label class="f">Cost weight<input id="pyCostWeight" type="number" min="0" step="0.1" value="0"></label></div><label class="f">Formula name<input id="pyFormulaName" value="AMAAK Python generated prototype"></label><button class="btn pri" id="pyGenerate">Generate formulation options</button><div id="pyFormulaResult" class="py-result"></div></div>',
'    <div class="card"><h2>2. Recipe and flavour analysis</h2><p class="small">Composition, volatile profile, OAV, sodium, process and storage retention, interactions and warnings.</p><label class="f">Recipe JSON<textarea id="pyRecipe" rows="11" spellcheck="false">{\n  "name":"Smoky garlic seasoning","batch_kg":2,"process":"dry_blend","storage_days":90,"storage_temp_c":25,"packaging":"foil_laminate",\n  "lines":[{"ingredient":"salt","pct":35},{"ingredient":"garlic_powder","pct":15},{"ingredient":"smoked_paprika","pct":20},{"ingredient":"chilli_powder","pct":15},{"ingredient":"onion_powder","pct":15}]\n}</textarea></label><label class="f">Measured GC-MS CSV (optional)<textarea id="pyRecipeGCMS" rows="3" placeholder="compound,concentration_mg_kg,threshold_ug_kg,gcgo_intensity"></textarea></label><div class="row"><label><input type="checkbox" id="pyNormalise"> Normalize to 100%</label><button class="btn pri" id="pyAnalyse">Analyse recipe</button></div><div id="pyAnalysisResult" class="py-result"></div></div>',
'    <div class="card"><h2>3. GC-MS / GC-O interpretation</h2><p class="small">Match compound IDs, names or CAS, calculate OAV and compare GC-O panel observations.</p><label class="f">GC-MS / GC-O CSV<textarea id="pyGCMS" rows="7" spellcheck="false">compound,concentration_mg_kg,threshold_ug_kg,gcgo_intensity\nvanillin,0.8,100,6</textarea></label><button class="btn pri" id="pyGCMSRun">Analyse GC-MS data</button><div id="pyGCMSResult" class="py-result"></div></div>',
'    <div class="card"><h2>4. Aroma interactions, masking and enhancement</h2><p class="small">Evaluate a 0 to 1 aroma intensity profile against local interaction and masking rules.</p><label class="f">Aroma profile JSON<textarea id="pyInteractionProfile" rows="5">{"warm":0.3,"sweet":0.2,"earthy":0.4,"citrus":0.1,"herbal":0.2,"pungent":0.7,"savoury":0.6,"smoky":0.5,"floral":0.1,"fresh":0.2}</textarea></label><label class="f">Optional target profile JSON<textarea id="pyInteractionTarget" rows="2" placeholder=\'{"savoury":0.7,"fresh":0.5}\'></textarea></label><button class="btn pri" id="pyInteractionsRun">Evaluate interactions</button><div id="pyInteractionsResult" class="py-result"></div></div>',
'    <div class="card"><h2>5. Process and storage kinetics</h2><p class="small">First-order and Arrhenius retention models. Model constants are illustrative until calibrated.</p><label class="f">Calculation<select id="pyKineticsMode"><option value="process_retention">Full process retention</option><option value="storage_retention">Storage retention</option><option value="release_retention">Thermal release retention</option><option value="degradation_retention">Thermal degradation retention</option><option value="arrhenius_factor">Arrhenius temperature factor</option></select></label><label class="f">Parameters JSON<textarea id="pyKineticsParams" rows="6">{"compound_id":"vanillin","matrix":"dry_powder","encapsulated":false,"steps":[{"temp_c":80,"minutes":10}]}</textarea></label><button class="btn pri" id="pyKineticsRun">Calculate</button><div id="pyKineticsResult" class="py-result"></div></div>',
'    <div class="card"><h2>6. Ingredient, compound and process database</h2><p class="small">Browse the bundled Python database and validate its structure.</p><div class="row"><button class="btn" id="pyCatalog">Load database catalogue</button><button class="btn" id="pyDataCheck">Validate database</button></div><div id="pyCatalogResult" class="py-result"></div></div>',
'    <div class="card"><h2>7. Ingredient Atlas and pairing search</h2><p class="small">Search the companion Atlas with 142 ingredients, Arabic names, flavour descriptions, uses and pairing data.</p><div class="row"><label class="f">Search<input id="pyAtlasQuery" placeholder="Ingredient, Arabic name or use"></label><label class="f">Group<select id="pyAtlasGroup"><option value="">All groups</option></select></label></div><div class="row"><button class="btn pri" id="pyAtlasSearch">Search Atlas</button><button class="btn" id="pyAtlasCatalog">Atlas summary</button></div><div id="pyAtlasResult" class="py-result"></div><label class="f">Recipe search<input id="pyAtlasRecipeQuery" placeholder="Recipe name, category or region"></label><button class="btn" id="pyAtlasRecipeFind">Find recipes</button><div id="pyAtlasRecipeResult" class="py-result"></div><label class="f">Pairing ingredient ID<input id="pyPairingId" placeholder="e.g. cardamom"></label><button class="btn" id="pyPairingRun">Find pairings</button><div id="pyPairingResult" class="py-result"></div></div>',
'    <div class="card"><h2>8. Atlas blend checks and application calculator</h2><p class="small">Run the 1.3.0 Atlas checks, order-of-addition stages, flavour-vector profile and application sodium calculations.</p><label class="f">Blend lines JSON<textarea id="pyAtlasLines" rows="5">[{"ingredient":"salt","pct":30},{"ingredient":"garlic","pct":20},{"ingredient":"paprika","pct":50}]</textarea></label><div class="row"><label class="f">Application<select id="pyAtlasAppType"><option value="topical">Topical</option><option value="slurry">Slurry</option><option value="inclusion">Inclusion</option><option value="dilute">Dilution</option></select></label><label class="f">Pick-up %<input id="pyAtlasPick" type="number" value="7" step="0.1"></label></div><button class="btn pri" id="pyAtlasProfileRun">Run blend checks and application calculation</button><div id="pyAtlasProfileResult" class="py-result"></div></div>',
'    <div class="card"><h2>9. Legacy flavour target optimizer</h2><p class="small">Run the companion deterministic coordinate-descent recipe optimizer against its flavour targets and process presets.</p><label class="f">Target<select id="pyWebTarget"></select></label><label class="f">Process preset<select id="pyWebProcess"></select></label><div class="row"><label class="f">Dose, g/kg<input id="pyWebDose" type="number" value="30" step="0.1"></label><label class="f">Maximum ingredient count<input id="pyWebMaxItems" type="number" value="6" min="1" max="39"></label><label class="f">Target intensity<input id="pyWebIntensity" type="number" min="0" max="100" placeholder="Preset default"></label></div><label class="f">Custom target axes JSON (optional)<textarea id="pyWebTargetAxes" rows="3" placeholder="e.g. {&quot;savoury&quot;:2.8,&quot;salty&quot;:3.2}"></textarea></label><button class="btn pri" id="pyWebGenerate">Generate legacy-engine formula</button><div id="pyWebResult" class="py-result"></div></div>',
'    <div class="card"><h2>10. Volatile flavour analysis and confidence</h2><p class="small">Use the companion literature and estimate basis, volatile profile, OAV, interactions, masking, process retention and thermal flags.</p><label class="f">Blend items JSON<textarea id="pyWebItems" rows="5">[{"ingredient":"salt","pct":30},{"ingredient":"garlic","pct":20},{"ingredient":"paprika","pct":50}]</textarea></label><div class="row"><label class="f">Dose, g/kg<input id="pyWebReportDose" type="number" value="30" step="0.1"></label><label class="f">Process preset<select id="pyWebReportProcess"><option value="">No process</option></select></label></div><button class="btn pri" id="pyWebReportRun">Run volatile flavour report</button><div id="pyWebReportResult" class="py-result"></div></div>',
'   </div>',
'   <div class="card" style="margin-top:14px"><h2>Scientific limitations</h2><p class="small">The Python toolkit is a deterministic R&D screening engine, not an AI model and not a validated sensory, shelf-life, regulatory or food-safety decision system. Built-in aroma concentrations, odour thresholds, retention constants and interaction factors are illustrative seed data. Replace them with supplier specifications, calibrated GC-MS/GC-O results, sensory data and product-specific process/storage studies before using outputs for manufacturing decisions.</p></div>',
'  </section>'
].join('\n');
patch('renderer/index.html','  <section class="view" id="v-flavour-lab"',page+'\n  <section class="view" id="v-flavour-lab"');
patch('renderer/js/main.js',"A.VIEWS = ['bench', 'formulas', 'atlas', 'flavour-lab', 'library',","A.VIEWS = ['bench', 'formulas', 'atlas', 'flavour-lab', 'python-tools', 'library',");
patch('renderer/index.html','<script src="js/main.js"></script>','<script src="js/python-toolkit.js"></script>\n<script src="js/main.js"></script>');
const uiSource=path.resolve(__dirname,'python','python-toolkit.js');
if(!fs.existsSync(uiSource))throw new Error('Python Toolkit renderer source is missing: '+uiSource);
fs.copyFileSync(uiSource,path.join(root,'renderer','js','python-toolkit.js'));
const css=[
'.py-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}',
'.py-grid>.card{min-width:0}',
'.py-grid textarea{width:100%;font-family:ui-monospace,Consolas,monospace;font-size:11px}',
'.py-result{margin-top:12px;max-height:420px;overflow:auto;font-size:12px}',
'.py-result pre,.py-json{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--wash);padding:10px;border-radius:8px;font-size:11px;max-height:280px;overflow:auto}',
'#v-python-tools .row{display:flex;gap:10px;align-items:end;flex-wrap:wrap}',
'#v-python-tools .row>.f{flex:1;min-width:120px}',
'#v-python-tools .gx{width:100%;border-collapse:collapse;font-size:12px}',
'#v-python-tools .gx th,#v-python-tools .gx td{padding:6px;border-bottom:1px solid var(--line);text-align:left}',
'@media(max-width:900px){.py-grid{grid-template-columns:1fr}}'
].join('\n');
fs.appendFileSync(path.join(root,'renderer','css','app.css'),'\n'+css+'\n','utf8');
console.log('Python R&D Toolkit UI and Electron IPC bridge applied.');
