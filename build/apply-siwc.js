'use strict';
const fs = require('node:fs'), path = require('node:path'), { spawnSync } = require('node:child_process');
const app = path.resolve(process.argv[2] || '.');
const read = p => fs.readFileSync(path.join(app,p),'utf8');
const write = (p,s) => { const f=path.join(app,p); fs.mkdirSync(path.dirname(f),{recursive:true}); fs.writeFileSync(f,s,'utf8'); };
function once(s,a,b,label){const n=s.split(a).length-1;if(n!==1)throw Error(label+': expected 1 marker, got '+n);return s.replace(a,b);}

const pkg=JSON.parse(read('package.json'));
pkg.dependencies={...(pkg.dependencies||{}),'@siwc/local':'file:vendor/siwc-local'};
pkg.devDependencies={...(pkg.devDependencies||{}),'@types/node':'^22.15.30','@types/proper-lockfile':'^4.1.4','typescript':'^5.8.3','esbuild':'^0.25.0'};
pkg.scripts={...(pkg.scripts||{}),'build:siwc':'node scripts/build-siwc.js','test:siwc':'node --test tests/siwc-bridge.test.js'};
pkg.build=pkg.build||{};
pkg.build.files=Array.isArray(pkg.build.files)?pkg.build.files:[];
for(const pattern of ['**/*','vendor/siwc-local/dist/**/*','node_modules/@siwc/local/**/*']) if(!pkg.build.files.includes(pattern)) pkg.build.files.push(pattern);
write('package.json',JSON.stringify(pkg,null,2)+'\n');

write('vendor/siwc-local/tsconfig.json',JSON.stringify({compilerOptions:{target:'ES2022',lib:['ES2022','DOM'],module:'NodeNext',moduleResolution:'NodeNext',rootDir:'src',outDir:'dist',strict:true,skipLibCheck:true,declaration:true,declarationMap:true,sourceMap:true,types:['node'],esModuleInterop:true},include:['src/**/*.ts']},null,2)+'\n');
write('scripts/build-siwc.js',`'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),vendor=path.join(root,'vendor','siwc-local');
const tsc=path.join(root,'node_modules','typescript','bin','tsc');
if(!fs.existsSync(path.join(vendor,'src','index.ts')))throw Error('Pinned OpenAI SIWC SDK source missing.');
const r=spawnSync(process.execPath,[tsc,'-p',path.join(vendor,'tsconfig.json')],{cwd:root,stdio:'inherit'});
if(r.status!==0)process.exit(r.status||1);
const esbuild=path.join(root,'node_modules','esbuild','bin','esbuild');
const bundle=path.join(vendor,'bundle','index.js');
fs.mkdirSync(path.dirname(bundle),{recursive:true});
const b=spawnSync(process.execPath,[esbuild,path.join(vendor,'dist','index.js'),'--bundle','--platform=node','--format=esm','--target=node22',"--banner:js=import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",'--outfile='+bundle],{cwd:root,stdio:'inherit'});
if(b.status!==0)process.exit(b.status||1);
if(!fs.existsSync(bundle))throw Error('Standalone SIWC ESM bundle was not created.');
const dest=path.join(root,'node_modules','@siwc','local');
// npm installs file: dependencies as links. Electron Builder may not package the
// linked workspace target reliably, so replace the link with a real package folder.
fs.rmSync(dest,{recursive:true,force:true});
fs.mkdirSync(dest,{recursive:true});
fs.cpSync(path.join(vendor,'dist'),path.join(dest,'dist'),{recursive:true});
fs.copyFileSync(path.join(vendor,'package.json'),path.join(dest,'package.json'));
fs.copyFileSync(path.join(vendor,'LICENSE'),path.join(dest,'LICENSE'));
if(fs.lstatSync(dest).isSymbolicLink())throw Error('@siwc/local must be a physical directory, not a symlink.');
if(fs.realpathSync(vendor)===fs.realpathSync(dest))throw Error('@siwc/local still resolves to the vendor workspace.');
const entry=path.join(dest,'dist','index.js');
if(!fs.existsSync(entry))throw Error('Compiled @siwc/local package entry is missing: '+entry);
const meta=JSON.parse(fs.readFileSync(path.join(dest,'package.json'),'utf8'));
if(meta.main!=='./dist/index.js')throw Error('Unexpected @siwc/local package main entry: '+meta.main);
console.log('Pinned official @siwc/local SDK compiled and installed at '+entry);
`);

let r=read('remote-ai.js');
r=once(r,"function register({ ipcMain, app, safeStorage, retrieveKnowledge }) {",`function register({ ipcMain, app, safeStorage, retrieveKnowledge }) {
  let siwcPromise=null;
  async function getSIWC(){
    if(!siwcPromise){
      const sdkEntry=app.isPackaged?path.join(process.resourcesPath,'siwc-local','bundle','index.js'):path.join(__dirname,'node_modules','@siwc','local','dist','index.js');
      const sdkImport=app.isPackaged?require('node:url').pathToFileURL(sdkEntry).href:'@siwc/local';
      siwcPromise=import(sdkImport).then(({createChatGPT})=>{
      const available=()=>{
        if(!safeStorage.isEncryptionAvailable())return false;
        if(process.platform==='linux')return ['gnome_libsecret','kwallet','kwallet5','kwallet6'].includes(safeStorage.getSelectedStorageBackend());
        return true;
      };
      const credentialEncryption={
        id:'electron-safe-storage-v1',
        isAvailable:available,
        encrypt:value=>{if(!available())throw Error('OS credential encryption unavailable.');return safeStorage.encryptString(value);},
        decrypt:value=>{if(!available())throw Error('OS credential encryption unavailable.');return safeStorage.decryptString(Buffer.from(value));}
      };
      return createChatGPT({
        appName:'AMAAK',appId:'amaak-studio',redirectPort:0,sendHostId:true,
        storageDir:path.join(app.getPath('userData'),'chatgpt'),credentialEncryption,
        openBrowser:async url=>{const u=new URL(url);if(u.origin!=='https://auth.openai.com')throw Error('Unexpected ChatGPT sign-in destination.');await require('electron').shell.openExternal(u.href);}
      });
      }).catch(e=>{siwcPromise=null;throw e;});
    }
    return siwcPromise;
  }
  async function chatGPTStatus(){
    const client=await getSIWC(),session=await client.getSession(),profiles=await client.listProfiles();
    let models=[];
    if(session.status==='connected'&&session.sharing){try{models=await client.listModels({signal:AbortSignal.timeout(12000)});}catch(_){}}
    return {session,profiles,models};
  }
  ipcMain.handle('remote-ai:chatgpt-status',async()=>{try{return {ok:true,...await chatGPTStatus()};}catch(e){return {ok:false,reason:e.message,session:{status:'disconnected',sharing:false},profiles:[],models:[]};}});
  ipcMain.handle('remote-ai:chatgpt-sign-in',async()=>{try{const client=await getSIWC();const session=await client.signIn({newProfile:true});return {ok:true,session,...await chatGPTStatus()};}catch(e){return {ok:false,reason:e.message};}});
  ipcMain.handle('remote-ai:chatgpt-select-profile',async(_event,id)=>{try{if(typeof id!=='string'||!id.trim())throw Error('Choose a valid saved ChatGPT account.');const client=await getSIWC();const session=await client.selectProfile(id);let models=[];if(session.status==='connected'&&session.sharing){try{models=await client.listModels({signal:AbortSignal.timeout(12000)});}catch(_){}}return {ok:true,session,profiles:await client.listProfiles(),models};}catch(e){return {ok:false,reason:e.message};}});
  ipcMain.handle('remote-ai:chatgpt-disconnect',async()=>{try{const client=await getSIWC();await client.disconnect();return {ok:true,...await chatGPTStatus()};}catch(e){return {ok:false,reason:e.message};}});
`,'register');
r=once(r,"const provider = ['openai', 'anthropic', 'gemini', 'compatible'].includes(input.provider) ? input.provider : 'openai';","const provider = ['openai', 'anthropic', 'gemini', 'compatible', 'chatgpt'].includes(input.provider) ? input.provider : 'openai';",'provider');
r=once(r,"if (!settings.model) throw new Error('Enter a model identifier for the selected provider.');","if (!settings.model && provider !== 'chatgpt') throw new Error('Enter a model identifier for the selected provider.');",'model validation');
r=once(r,"  async function providerRequest(prompt, system, json = false) {\n    const s = readSettings(), secrets = await readSecrets();\n    if (!secrets.providerKey || secrets.provider !== s.provider) throw new Error('Add the selected AI provider API key in AI & Web settings.');",`  async function providerRequest(prompt, system, json = false) {
    const s=readSettings();
    if(s.provider==='chatgpt'){
      const client=await getSIWC(),session=await client.getSession();
      if(session.status!=='connected')throw Error('Sign in with ChatGPT first.');
      if(!session.sharing)throw Error('ChatGPT is connected, but plan usage sharing is disabled. Reconnect and approve token sharing.');
      const models=await client.listModels({signal:AbortSignal.timeout(15000)});
      const selected=models.find(x=>x.slug===s.model)||models[0];
      if(!selected)throw Error('No ChatGPT plan models are available for this account.');
      const result=await client.streamResponse({model:selected.slug,input:prompt,instructions:system,signal:AbortSignal.timeout(180000)});
      if(!result.text||!result.text.trim())throw Error('ChatGPT returned an empty response.');
      return result.text.trim();
    }
    const secrets=await readSecrets();
    if(!secrets.providerKey||secrets.provider!==s.provider)throw Error('Add the selected AI provider API key in AI & Web settings.');`,'provider request');
write('remote-ai.js',r);

let pre=read('preload.js');
pre=once(pre,"remoteAI: { config: () => ipcRenderer.invoke('remote-ai:config'), saveConfig: x => ipcRenderer.invoke('remote-ai:save-config', x), test: () => ipcRenderer.invoke('remote-ai:test'), search: q => ipcRenderer.invoke('remote-ai:search', q), ask: x => ipcRenderer.invoke('remote-ai:ask', x), generateFormula: x => ipcRenderer.invoke('remote-ai:generate-formula', x), troubleshoot: x => ipcRenderer.invoke('remote-ai:troubleshoot', x) },","remoteAI: { config: () => ipcRenderer.invoke('remote-ai:config'), saveConfig: x => ipcRenderer.invoke('remote-ai:save-config', x), test: () => ipcRenderer.invoke('remote-ai:test'), search: q => ipcRenderer.invoke('remote-ai:search', q), ask: x => ipcRenderer.invoke('remote-ai:ask', x), generateFormula: x => ipcRenderer.invoke('remote-ai:generate-formula', x), troubleshoot: x => ipcRenderer.invoke('remote-ai:troubleshoot', x), chatGPTStatus: () => ipcRenderer.invoke('remote-ai:chatgpt-status'), chatGPTSignIn: () => ipcRenderer.invoke('remote-ai:chatgpt-sign-in'), chatGPTSelectProfile: id => ipcRenderer.invoke('remote-ai:chatgpt-select-profile', id), chatGPTDisconnect: () => ipcRenderer.invoke('remote-ai:chatgpt-disconnect') },",'preload');
write('preload.js',pre);

let h=read('renderer/index.html');
h=once(h,'<option value="openai">OpenAI</option><option value="anthropic">Anthropic</option>','<option value="chatgpt">Sign in with ChatGPT (eligible plans)</option><option value="openai">OpenAI API (API key)</option><option value="anthropic">Anthropic</option>','provider select');
h=once(h,'<label class="f" style="margin-top:10px">AI API key<input id="remoteApiKey"','<label class="f" id="remoteApiKeyRow" style="margin-top:10px">AI API key<input id="remoteApiKey"','API key row');
h=once(h,'     <p class="small" id="remoteKeyState" style="margin-top:10px">Loading connection status…</p>','     <p class="small" id="remoteKeyState" style="margin-top:10px">Loading connection status…</p>\n     <div class="note" style="margin-top:12px" id="chatgptConnectionCard"><b>Sign in with ChatGPT</b><p class="small">Use an eligible ChatGPT plan without an API key. Sign-in and encrypted credentials stay on this Windows device. AMAAK never receives your password or exposes OAuth tokens to the renderer.</p><div class="row" style="flex-wrap:wrap"><button class="btn pri" id="chatgptSignIn">Add another ChatGPT account</button><button class="btn" id="chatgptDisconnect">Disconnect</button><button class="btn" id="chatgptUsage">Manage plan usage</button></div><p class="small" id="chatgptAccountStatus">Checking ChatGPT connection…</p><label class="f">ChatGPT account<select id="chatgptProfileSelect"><option value="">No saved accounts</option></select></label><label class="f">ChatGPT model<select id="chatgptModelSelect"><option value="">Sign in to load available models</option></select></label></div>','ChatGPT panel');
write('renderer/index.html',h);

let ui=read('renderer/js/remote-ai.js');
ui=once(ui,"  const defaults = { openai: 'gpt-6.3-astra', anthropic: 'claude-sonnet-4-5', gemini: 'gemini-3.8-flash', compatible: 'openai/gpt-4.1-mini' };","  const defaults = { chatgpt: '', openai: 'gpt-6.3-astra', anthropic: 'claude-sonnet-4-5', gemini: 'gemini-3.8-flash', compatible: 'openai/gpt-4.1-mini' };",'UI defaults');
ui=once(ui,"    $('#remoteBaseRow').hidden = c.provider !== 'compatible';\n    loaded = true;","    $('#remoteBaseRow').hidden = c.provider !== 'compatible';\n    $('#remoteApiKeyRow').hidden = c.provider === 'chatgpt';\n    await refreshChatGPT();\n    loaded = true;",'load config');
ui=once(ui,"    $('#remoteBaseRow').hidden = p !== 'compatible';\n  });","    $('#remoteBaseRow').hidden = p !== 'compatible';\n    $('#remoteApiKeyRow').hidden = p === 'chatgpt';\n    if (p === 'chatgpt') refreshChatGPT().catch(e => chatgptStatus(e.message));\n  });",'provider change');
ui=once(ui,"  $('#remoteSave').addEventListener('click', async () => {",`  function chatgptStatus(message){const el=$('#chatgptAccountStatus');if(el)el.textContent=message||'';}
  async function refreshChatGPT(){
    const r=await A.desk.remoteAI.chatGPTStatus();
    if(!r.ok){chatgptStatus(r.reason||'ChatGPT sign-in unavailable.');return;}
    const s=r.session||{},identity=s.identity?.email||s.identity?.name||'';
    chatgptStatus(s.status==='connected'&&s.sharing?'Connected'+(identity?': '+identity:'')+' · plan sharing enabled.':s.status==='connected'?'Signed in, but plan sharing is disabled. Reconnect and approve token sharing.':'Not connected. Local Ollama and offline tools remain available.');
    const profiles=$('#chatgptProfileSelect');profiles.innerHTML='';
    for(const p of r.profiles||[]){const o=document.createElement('option');o.value=p.id;o.textContent=(p.identity?.email||p.label||'ChatGPT account')+(p.status==='connected'?' · Connected':p.pending?' · Setup pending':' · Disconnected');profiles.appendChild(o);}
    if(!profiles.options.length){const o=document.createElement('option');o.value='';o.textContent='No saved accounts';profiles.appendChild(o);}
    profiles.value=(r.profiles||[]).some(p=>p.id===s.profileId)?s.profileId:'';
    const select=$('#chatgptModelSelect');select.innerHTML='';
    for(const m of r.models||[]){const o=document.createElement('option');o.value=m.slug;o.textContent=m.displayName||m.slug;select.appendChild(o);}
    if(!select.options.length){const o=document.createElement('option');o.value='';o.textContent='Sign in and enable plan sharing to load models';select.appendChild(o);}
    if(r.models?.length){const wanted=$('#remoteModel').value;select.value=r.models.some(m=>m.slug===wanted)?wanted:r.models[0].slug;if($('#remoteProvider').value==='chatgpt')$('#remoteModel').value=select.value;}
    $('#chatgptDisconnect').disabled=s.status!=='connected';
  }
  $('#chatgptSignIn').addEventListener('click',async()=>{
    const b=$('#chatgptSignIn');b.disabled=true;chatgptStatus('Opening secure ChatGPT sign-in in your browser…');
    try{const r=await A.desk.remoteAI.chatGPTSignIn();if(!r.ok)throw Error(r.reason||'ChatGPT sign-in failed.');await refreshChatGPT();if(r.session?.profileId)$('#chatgptProfileSelect').value=r.session.profileId;
      if(r.session?.status==='connected'&&r.session?.sharing&&r.models?.length){$('#remoteProvider').value='chatgpt';$('#remoteApiKeyRow').hidden=true;$('#remoteModel').value=r.models[0].slug;$('#chatgptModelSelect').value=r.models[0].slug;status('ChatGPT connected. Save connections to activate this provider.');}
    }catch(e){chatgptStatus(e.message);}finally{b.disabled=false;}
  });
  $('#chatgptProfileSelect').addEventListener('change',async()=>{const id=$('#chatgptProfileSelect').value;if(!id)return;chatgptStatus('Switching ChatGPT account…');try{const r=await A.desk.remoteAI.chatGPTSelectProfile(id);if(!r.ok)throw Error(r.reason||'Could not switch account.');await refreshChatGPT();const s=r.session||{};chatgptStatus(s.status==='connected'&&s.sharing?'Active account: '+(s.identity?.email||s.profileLabel||'Connected')+'. Plan sharing enabled.':s.status==='connected'?'Account selected, but plan sharing is disabled.':'Selected account is disconnected.');}catch(e){chatgptStatus(e.message);await refreshChatGPT();}});
  $('#chatgptDisconnect').addEventListener('click',async()=>{const b=$('#chatgptDisconnect');b.disabled=true;try{const r=await A.desk.remoteAI.chatGPTDisconnect();if(!r.ok)throw Error(r.reason);await refreshChatGPT();}catch(e){chatgptStatus(e.message);}finally{b.disabled=false;}});
  $('#chatgptUsage').addEventListener('click',()=>A.desk.external('https://chatgpt.com/settings/usage'));
  $('#chatgptModelSelect').addEventListener('change',()=>{if($('#chatgptModelSelect').value)$('#remoteModel').value=$('#chatgptModelSelect').value;});
  $('#remoteSave').addEventListener('click', async () => {`,'UI handlers');
write('renderer/js/remote-ai.js',ui);

write('tests/siwc-bridge.test.js',`'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const RemoteAI=require('../remote-ai');
test('ChatGPT IPC reports disconnected locally without network or credential leakage',async()=>{
 const handlers=new Map(),ipcMain={handle:(n,f)=>handlers.set(n,f)},dir=fs.mkdtempSync(path.join(os.tmpdir(),'amaak-siwc-'));
 const app={getPath:n=>n==='userData'?dir:os.tmpdir()};
 const safeStorage={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from('enc:'+s),decryptString:b=>Buffer.from(b).toString().slice(4),getSelectedStorageBackend:()=>'dpapi'};
 const old=global.fetch;global.fetch=async()=>{throw Error('unexpected network request');};
 try{RemoteAI.register({ipcMain,app,safeStorage,retrieveKnowledge:async()=>[]});const r=await handlers.get('remote-ai:chatgpt-status')();assert.equal(r.ok,true);assert.equal(r.session.status,'disconnected');assert.equal(r.session.sharing,false);assert.deepEqual(r.models,[]);assert.equal(JSON.stringify(r).includes('accessToken'),false);assert.equal(JSON.stringify(r).includes('refreshToken'),false);}
 finally{global.fetch=old;fs.rmSync(dir,{recursive:true,force:true});}
});
`);

write('tests/siwc-electron-smoke.js',`'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {app,safeStorage}=require('electron');
async function run(){
 await app.whenReady();const root=fs.mkdtempSync(path.join(os.tmpdir(),'amaak-siwc-win-'));app.setPath('userData',root);
 if(!safeStorage.isEncryptionAvailable())throw Error('Windows OS-backed safeStorage unavailable.');
 const value='AMAAK-SIWC-DPAPI-CHECK',cipher=safeStorage.encryptString(value);
 assert.notEqual(cipher.toString('utf8'),value);assert.equal(safeStorage.decryptString(cipher),value);
 const old=global.fetch;global.fetch=async()=>{throw Error('network must remain unused in disconnected smoke test');};
 try{
  const {createChatGPT}=await import('@siwc/local');
  const client=createChatGPT({appName:'AMAAK',appId:'amaak-studio',redirectPort:0,sendHostId:true,storageDir:path.join(root,'chatgpt'),
   credentialEncryption:{id:'electron-safe-storage-v1',isAvailable:()=>safeStorage.isEncryptionAvailable(),encrypt:s=>safeStorage.encryptString(s),decrypt:b=>safeStorage.decryptString(Buffer.from(b))},
   openBrowser:async()=>{throw Error('browser must not open in offline smoke test');}});
  const session=await client.getSession();assert.equal(session.status,'disconnected');assert.equal(session.sharing,false);assert.deepEqual(await client.listProfiles(),[]);
  console.log('Windows SIWC smoke passed: SDK loaded, DPAPI round-trip passed, disconnected status required no network.');
 }finally{global.fetch=old;fs.rmSync(root,{recursive:true,force:true});}
 app.exit(0);
}
run().catch(e=>{console.error(e.stack||e);app.exit(1);});
`);
console.log('Sign in with ChatGPT overlay applied.');
