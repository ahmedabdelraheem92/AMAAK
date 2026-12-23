'use strict';
(() => {
  const A=window.A, $=A.$, esc=A.esc;
  if (!$('#v-python-tools')) return;
  const pretty=x=>JSON.stringify(x,null,2);
  const show=(id,value)=>{const n=$(id);if(n)n.textContent=typeof value==='string'?value:pretty(value);};
  const parse=(id,optional)=>{const s=$(id).value.trim();if(!s&&optional)return null;try{return JSON.parse(s);}catch(e){throw new Error('Invalid JSON in '+id.replace('#','')+': '+e.message);}};
  async function run(req,target){
    const box=$(target);box.textContent='Running local Python R&D engine…';
    try{const r=await A.desk.flavour.run(req);if(!r||!r.ok)throw new Error(r&&r.error||'Python engine failed.');return r.result;}
    catch(e){box.textContent='Error: '+e.message;throw e;}
  }
  function addReportButton(box,markdown,filename){
    if(!markdown)return;
    const b=document.createElement('button');b.className='btn sm';b.textContent='Save Markdown report';
    b.addEventListener('click',async()=>{const r=await A.desk.saveFile({content:markdown,defaultName:filename,kind:'md'});if(r)A.toast('Report saved.');});
    box.appendChild(b);
  }
  async function init(){
    try{
      const s=await A.desk.flavour.status();
      $('#pyEngineStatus').textContent=s.available?'Local Python engine ready':'Local Python engine missing';
      $('#pyEngineStatus').className='tag '+(s.available?'good':'warn');
      if(!s.available)return;
      const c=await run({operation:'catalog'},'#pyCatalogResult');
      $('#pyProduct').innerHTML=c.products.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.label)+' ('+esc(p.id)+')</option>').join('');
      const a=await run({operation:'atlas_catalog'},'#pyAtlasResult');
      $('#pyAtlasGroup').innerHTML='<option value="">All ingredient groups</option>'+a.groups.map(g=>'<option value="'+esc(g)+'">'+esc(g)+'</option>').join('');
      const w=await run({operation:'web_engine_catalog'},'#pyWebResult');
      $('#pyWebTarget').innerHTML=w.targets.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.label)+'</option>').join('');
      $('#pyWebProcess').innerHTML='<option value="">No process preset</option>'+w.processes.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.label)+'</option>').join('');
      $('#pyWebReportProcess').innerHTML='<option value="">No process</option>'+w.processes.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.label)+'</option>').join('');

    }catch(e){$('#pyEngineStatus').textContent='Engine error';}
  }
  $('#pyGenerate').addEventListener('click',async()=>{
    try{
      const target=parse('#pyTarget',true),constraints={max_ingredients:Number($('#pyMaxIngredients').value||6),cost_weight:Number($('#pyCostWeight').value||0)};
      if($('#pyMaxPct').value)constraints.max_pct=Number($('#pyMaxPct').value);
      if($('#pySodiumCap').value)constraints.sodium_cap=Number($('#pySodiumCap').value);
      const result=await run({operation:'formulate',product:$('#pyProduct').value,target:target,constraints:constraints,name:$('#pyFormulaName').value},'#pyFormulaResult');
      const box=$('#pyFormulaResult');box.innerHTML='';
      const h=document.createElement('p');h.textContent=result.product_label+': '+result.variants.length+' candidate option(s).';box.appendChild(h);
      const table=document.createElement('table');table.className='gx';
      let rows='';result.best_recipe.lines.forEach(x=>{const item=result.analysis.composition.find(c=>c.ingredient===x.ingredient)||{};rows+='<tr><td>'+esc(x.ingredient)+'</td><td>'+Number(x.pct).toFixed(3)+'</td><td>'+esc(item.category||'')+'</td></tr>';});
      table.innerHTML='<thead><tr><th>Ingredient</th><th>Share %</th><th>Category</th></tr></thead><tbody>'+rows+'</tbody>';box.appendChild(table);
      const meta=document.createElement('p');meta.className='small';meta.textContent='Best option mass balance: '+result.best_recipe.lines.reduce((s,x)=>s+x.pct,0).toFixed(3)+'%. Screening output, not sensory validation.';box.appendChild(meta);
      const send=document.createElement('button');send.className='btn pri';send.textContent='Send best option to Formula Bench';
      send.addEventListener('click',()=>{
        if(!A.canWrite('Importing a Python-generated formula'))return;
        const lines=result.best_recipe.lines.map(x=>{
          const item=result.analysis.composition.find(c=>c.ingredient===x.ingredient);
          const match=A.I[x.ingredient]||Object.values(A.I).find(i=>A.norm(i.name)===A.norm(item&&item.name||x.ingredient));
          return {id:match&&match.id||x.ingredient,q:Number(x.pct)};
        });
        const missing=lines.filter(x=>!A.I[x.id]).map(x=>x.id);
        A.setBench({name:result.best_recipe.name||result.product_label,unit:'pct',src:'AMAAK Python R&D Toolkit, generated candidate',lines:lines,app:{type:result.best_recipe.product==='marinade'?'dilute':'topical',pick:6,rate:6},notes:'Python formulation candidate. Process: '+result.best_recipe.process+'. Target: '+JSON.stringify(result.best_recipe.target)+'. Ingredient IDs requiring mapping: '+(missing.join(', ')||'none')+'. Verify supplier specifications, cost, regulation and sensory performance.',tags:['python-rd','candidate','requires-validation']},true,'Python candidate sent to Formula Bench');
      });
      box.appendChild(send);addReportButton(box,result.report_markdown,'AMAAK-Python-formulation-report.md');
    }catch(e){}
  });
  $('#pyAnalyse').addEventListener('click',async()=>{
    try{
      const recipe=parse('#pyRecipe'),csv=$('#pyRecipeGCMS').value.trim();
      const result=await run({operation:'analyse',recipe:recipe,normalise:$('#pyNormalise').checked,gcms_csv:csv||null},'#pyAnalysisResult');
      const box=$('#pyAnalysisResult');box.innerHTML='';
      const summary=document.createElement('p');summary.textContent=result.analysis.name+': '+result.analysis.composition.length+' ingredients, '+result.analysis.key_aroma.length+' key aroma compounds, sodium '+Number(result.analysis.sodium.sodium_mg_100g).toFixed(1)+' mg/100 g.';box.appendChild(summary);
      const pre=document.createElement('pre');pre.className='py-json';pre.textContent=pretty({profile:result.analysis.profile,key_aroma:result.analysis.key_aroma,masking:result.analysis.masking,interactions:result.analysis.interactions,totals:result.analysis.totals});box.appendChild(pre);
      addReportButton(box,result.report_markdown,'AMAAK-Python-recipe-analysis.md');
    }catch(e){}
  });
  $('#pyGCMSRun').addEventListener('click',async()=>{try{const r=await run({operation:'gcms',csv:$('#pyGCMS').value,filename:'manual-gcms.csv'},'#pyGCMSResult');show('#pyGCMSResult',r);}catch(e){}});
  $('#pyInteractionsRun').addEventListener('click',async()=>{try{const r=await run({operation:'interactions',profile:parse('#pyInteractionProfile'),target:parse('#pyInteractionTarget',true)},'#pyInteractionsResult');show('#pyInteractionsResult',r);}catch(e){}});
  $('#pyKineticsRun').addEventListener('click',async()=>{try{const r=await run({operation:'kinetics',mode:$('#pyKineticsMode').value,parameters:parse('#pyKineticsParams')},'#pyKineticsResult');show('#pyKineticsResult',r);}catch(e){}});
  $('#pyCatalog').addEventListener('click',async()=>{try{const r=await run({operation:'catalog'},'#pyCatalogResult');show('#pyCatalogResult',{axes:r.axes,products:r.products,ingredients:r.ingredients,compounds:r.compounds,processes:r.processes,data_note:r.data_note});}catch(e){}});
  $('#pyDataCheck').addEventListener('click',async()=>{try{const r=await run({operation:'data_check'},'#pyCatalogResult');show('#pyCatalogResult',r);}catch(e){}});

  $('#pyAtlasSearch').addEventListener('click',async()=>{
    try{
      const r=await run({operation:'atlas_search',query:$('#pyAtlasQuery').value,group:$('#pyAtlasGroup').value},'#pyAtlasResult');
      const box=$('#pyAtlasResult');box.innerHTML='<p>'+r.count+' matching ingredient(s), first 100 shown.</p>';
      r.items.forEach(x=>{const row=document.createElement('div');row.className='py-atlas-row';const title=document.createElement('b');title.textContent=x.name+' ('+x.id+')'+(x.ar?' / '+x.ar:'');row.appendChild(title);const detail=document.createElement('p');detail.className='small';detail.textContent=(x.group||'')+' · '+(x.flavor||'No flavour description')+' · '+(x.uses||'');row.appendChild(detail);box.appendChild(row);});
    }catch(e){}
  });
  $('#pyAtlasProfileRun').addEventListener('click',async()=>{
    try{const r=await run({operation:'atlas_profile',lines:parse('#pyAtlasLines'),application:{type:$('#pyAtlasAppType').value,pick:Number($('#pyAtlasPick').value||7),spick:32.5,ratio:35,rate:3,gpl:124}},'#pyAtlasProfileResult');show('#pyAtlasProfileResult',r);}
    catch(e){}
  });
  $('#pyAtlasRecipeFind').addEventListener('click',async()=>{
    try{const r=await run({operation:'atlas_recipe',query:$('#pyAtlasRecipeQuery').value},'#pyAtlasRecipeResult');const box=$('#pyAtlasRecipeResult');box.innerHTML='';
      r.recipes.forEach(recipe=>{const row=document.createElement('div');row.className='py-atlas-row';const title=document.createElement('b');title.textContent=recipe.name+' ('+recipe.id+')';row.appendChild(title);const detail=document.createElement('p');detail.className='small';detail.textContent=(recipe.cat||'')+' · '+(recipe.region||'')+' · '+(recipe.items||[]).length+' lines';row.appendChild(detail);const btn=document.createElement('button');btn.className='btn sm';btn.textContent='Load recipe into Formula Bench';btn.addEventListener('click',()=>{if(!A.canWrite('Loading Atlas recipe'))return;const lines=(recipe.items||[]).map(x=>({id:A.I[x[0]]?x[0]:x[0],q:Number(x[1])}));A.setBench({name:recipe.name,unit:'pct',src:'AMAAK 1.3 Atlas recipe library',lines:lines,app:recipe.app||{type:'topical',pick:7,pre:0},notes:[recipe.use||'',recipe.note||''].filter(Boolean).join('\n'),tags:['atlas-recipe','reference']},true,'Atlas recipe loaded to Formula Bench');});row.appendChild(btn);box.appendChild(row);});
    }catch(e){}
  });
  $('#pyWebGenerate').addEventListener('click',async()=>{
    try{const target= $('#pyWebTarget').value||null,process=$('#pyWebProcess').value||null;const r=await run({operation:'web_recipe_generate',target_id:target,target_axes:parse('#pyWebTargetAxes',true),target_intensity:$('#pyWebIntensity').value?Number($('#pyWebIntensity').value):null,dose_g_per_kg:Number($('#pyWebDose').value||30),process_id:process,max_items:Number($('#pyWebMaxItems').value||6)},'#pyWebResult');const box=$('#pyWebResult');box.innerHTML='<p>Generated '+r.items.length+' ingredient lines. Fit score '+r.score+'. Confidence: literature '+r.confidence.lit+', estimates '+r.confidence.est+', no data '+r.confidence.no_data+'.</p>';const pre=document.createElement('pre');pre.className='py-json';pre.textContent=pretty({items:r.items,achieved_axes:r.achieved_axes,residual:r.residual,score:r.score,analysis:r.analysis});box.appendChild(pre);const btn=document.createElement('button');btn.className='btn pri';btn.textContent='Send legacy-engine candidate to Formula Bench';btn.addEventListener('click',()=>{if(!A.canWrite('Importing a Python flavour candidate'))return;const lines=r.items.map(x=>{const named=(r.items_named||[]).find(y=>y.id===x[0]);const match=A.I[x[0]]||Object.values(A.I).find(i=>A.norm(i.name)===A.norm(named&&named.name||x[0]));return {id:match&&match.id||x[0],q:Number(x[1])};});A.setBench({name:'Legacy flavour engine candidate',unit:'pct',src:'AMAAK companion Python flavour optimizer',lines:lines,app:{type:'topical',pick:7,pre:0},notes:'Deterministic coordinate-descent candidate. Target '+(target||'custom')+'. Dose '+r.dose_g_per_kg+' g/kg. Confidence counts: '+JSON.stringify(r.confidence)+'. Validate ingredient identities and experimental sensory profile.',tags:['python-rd','legacy-optimizer','candidate']},true,'Python flavour candidate sent to Formula Bench');});box.appendChild(btn);}
    catch(e){}
  });
  $('#pyWebReportRun').addEventListener('click',async()=>{
    try{const r=await run({operation:'web_flavour_report',items:parse('#pyWebItems'),dose_g_per_kg:Number($('#pyWebReportDose').value||30),process_id:$('#pyWebReportProcess').value||null},'#pyWebReportResult');show('#pyWebReportResult',r);}
    catch(e){}
  });
  $('#pyPairingRun').addEventListener('click',async()=>{try{const r=await run({operation:'atlas_pairings',ingredient_id:$('#pyPairingId').value,limit:20},'#pyPairingResult');show('#pyPairingResult',r);}catch(e){}});
  $('#pyAtlasCatalog').addEventListener('click',async()=>{try{const r=await run({operation:'atlas_catalog'},'#pyAtlasResult');show('#pyAtlasResult',{axes:r.axes,ingredient_count:r.ingredient_count,recipe_count:r.recipe_count,groups:r.groups});}catch(e){}});
  $('#pyKineticsMode').addEventListener('change',()=>{
    const samples={
      process_retention:{compound_id:'vanillin',matrix:'dry_powder',encapsulated:false,steps:[{temp_c:80,minutes:10}]},
      storage_retention:{volatility:'medium',days:90,packaging:'foil_laminate',temp_c:25,encapsulated:false},
      release_retention:{volatility:'high',temp_c:80,minutes:10,matrix:'dry_powder',encapsulated:false},
      degradation_retention:{half_life_min_at_121c:10,temp_c:80,minutes:10},
      arrhenius_factor:{temp_c:80,ea_j_mol:50000,ref_c:20}
    };
    $('#pyKineticsParams').value=pretty(samples[$('#pyKineticsMode').value]);
  });
  init();
})();
