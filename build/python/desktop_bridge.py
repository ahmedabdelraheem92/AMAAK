"""AMAAK desktop JSON bridge for the deterministic Python R&D toolkit."""
from __future__ import annotations
import json, math, sys, tempfile
from pathlib import Path
from amaak import analysis, core, formulate, gcms, interactions, kinetics, report
from amaak.data_loader import load_default
from amaak_webkit.atlas import Atlas as LegacyAtlas
from amaak_webkit.engine import Library as LegacyLibrary, formula_report as legacy_formula_report, profile as legacy_profile, confidence_summary as legacy_confidence
from amaak_webkit.recipe import generate as legacy_generate

def csv_import(db, text, filename="gcms-import.csv"):
    if not isinstance(text,str) or not text.strip(): raise ValueError("GC-MS CSV content is empty.")
    with tempfile.TemporaryDirectory(prefix="amaak-gcms-") as td:
        p=Path(td)/Path(filename).name
        p.write_text(text.lstrip("\\ufeff"),encoding="utf-8")
        return gcms.import_gcms(db,p)

def catalog(db):
    return {
      "axes":list(db.axes),
      "products":[{"id":k,"label":v.get("label",k),"process":v.get("process"),"target":v.get("target",{}),"max_pct":v.get("max_pct"),"min_active_pct":v.get("min_active_pct"),"allowed_categories":v.get("allowed_categories",[])} for k,v in db.products.items()],
      "ingredients":[{"id":k,"name":v.get("name",k),"category":v.get("category"),"matrix":v.get("matrix"),"encapsulated":v.get("encapsulated",False),"cost_per_kg":v.get("cost_per_kg"),"source":v.get("source","built-in seed data")} for k,v in db.ingredients.items()],
      "compounds":[{"id":k,"name":v.get("name",k),"cas":v.get("cas"),"volatility":v.get("volatility"),"threshold_ug_kg":v.get("threshold_ug_kg"),"source":v.get("source","built-in seed data")} for k,v in db.compounds.items()],
      "processes":[{"id":k,**v} for k,v in db.processes.items()],
      "interaction_rules":db.interactions,"masking_rules":db.masking,
      "data_note":"Built-in aroma amounts, thresholds, kinetic constants and interaction factors are illustrative seed data, not validated supplier assays or fitted product models."
    }


def run_legacy(op, req):
    atlas=LegacyAtlas()
    if op=="atlas_catalog":
        groups=sorted({v.get("group","") for v in atlas.ingredients.values() if v.get("group")})
        return {"axes":atlas.axes,"ingredient_count":len(atlas.ingredients),"recipe_count":len(atlas.recipes),"groups":groups,"ingredients":[{"id":k,"name":v.get("name"),"ar":v.get("ar"),"group":v.get("group"),"kind":v.get("kind"),"potency":v.get("potency"),"has_flavour_data":atlas.has_flavour_data(k)} for k,v in atlas.ingredients.items()],"recipes":[{"id":r.get("id"),"name":r.get("name"),"ar":r.get("ar"),"cat":r.get("cat"),"region":r.get("region")} for r in atlas.recipes]}
    if op=="atlas_search":
        q=str(req.get("query","")).strip().lower(); group=str(req.get("group",""))
        rows=[]
        for k,v in atlas.ingredients.items():
            hay=" ".join(str(v.get(x,"")) for x in ("name","ar","aka","group","origin")).lower()
            if (not q or q in hay) and (not group or v.get("group")==group):
                rows.append({"id":k,"name":v.get("name"),"ar":v.get("ar"),"group":v.get("group"),"kind":v.get("kind"),"flavor":v.get("flavor"),"uses":v.get("uses"),"cautions":v.get("cautions",[]),"has_flavour_data":atlas.has_flavour_data(k)})
        return {"count":len(rows),"items":rows[:100]}
    if op=="atlas_recipe":
        rid=str(req.get("recipe_id","")); q=str(req.get("query","")).lower()
        rows=[r for r in atlas.recipes if (rid and r.get("id")==rid) or (q and q in (r.get("name","")+" "+r.get("cat","")+" "+r.get("region","")).lower())]
        return {"recipes":rows[:50]}
    if op=="atlas_profile":
        lines=[]
        for x in req.get("lines",[]):
            if isinstance(x,dict): lines.append((str(x.get("ingredient") or x.get("id")),float(x.get("pct",x.get("quantity",0)))))
            else: lines.append((str(x[0]),float(x[1])))
        app=req.get("application") or {"type":"topical","pick":7}
        merged=atlas.merged(lines); profile=atlas.profile(lines); checks=atlas.checks(lines,app)
        return {"input_total":sum(q for _,q in lines),"normalized_shares":merged,"profile":profile,"checks":checks,"application":atlas.application_numbers(merged,app),"order_of_addition":[{"ingredient":i,"stage":atlas.STAGES[atlas.stage(i)]} for i,_ in sorted(lines,key=lambda z:atlas.stage(z[0]))],"unknown_ingredients":[i for i,_ in lines if i not in atlas.ingredients]}
    if op=="atlas_pairings":
        iid=str(req.get("ingredient_id",""))
        return {"ingredient":iid,"pairings":atlas.pairings(iid,int(req.get("limit",12)))}
    lib=LegacyLibrary()
    if op=="web_engine_catalog":
        from amaak_webkit import engine as legacy_engine
        return {"axes":legacy_engine.AXES,"targets":[{"id":k,"label":v.get("label",k),"axes":v.get("axes",{}),"dose_g_per_kg":v.get("dose_g_per_kg")} for k,v in lib.targets.items()],"processes":[{"id":k,"label":v.get("label",k),"steps":v.get("steps",[])} for k,v in lib.processes.items()],"ingredient_count":len(lib.ingredients),"compound_count":len(lib.compounds),"ingredients":[{"id":k,"name":v.get("name"),"family":v.get("family"),"dose":v.get("dose")} for k,v in lib.ingredients.items()]}
    if op=="web_flavour_report":
        items=[(str(x.get("ingredient") or x.get("id")),float(x.get("pct",0))) for x in req.get("items",[])]
        dose=float(req.get("dose_g_per_kg",30)); process=req.get("process_id") or None
        result=legacy_formula_report(lib,items,dose,process); result["confidence"]=legacy_confidence(result)
        return result
    if op=="web_recipe_generate":
        result=legacy_generate(lib,target_id=req.get("target_id") or None,target_axes=req.get("target_axes") or None,target_intensity=req.get("target_intensity"),allowed_families=req.get("allowed_families") or None,locked=req.get("locked") or None,dose_g_per_kg=float(req.get("dose_g_per_kg",30)),process_id=req.get("process_id") or None,seed=req.get("seed") or None,max_items=req.get("max_items"))
        if result is None: raise ValueError("No eligible ingredients were found for the selected constraints.")
        result["analysis"]=legacy_formula_report(lib,result.get("items",[]),float(req.get("dose_g_per_kg",30)),req.get("process_id") or None)
        result["confidence"]=legacy_confidence(result["analysis"])
        result["items_named"]=[{"id":iid,"name":lib.ingredients.get(iid,{}).get("name",iid),"pct":pct} for iid,pct in result.get("items",[])]
        return result
    raise ValueError("Unknown companion toolkit operation.")

def run(req):
    if not isinstance(req,dict): raise ValueError("Request must be a JSON object.")
    op=str(req.get("operation","")).strip().lower()
    db=load_default()
    if op=="catalog": return catalog(db)
    if op.startswith("atlas_") or op.startswith("web_"):
        return run_legacy(op,req)
    if op=="data_check":
        return {"valid":True,"axes":len(db.axes),"ingredients":len(db.ingredients),"compounds":len(db.compounds),"processes":len(db.processes),"products":len(db.products),"interaction_rules":len(db.interactions),"masking_rules":len(db.masking),"sources":db.sources}
    if op=="validate_recipe":
        p=core.parse_recipe(db,req.get("recipe") or {},normalise=bool(req.get("normalise",False)))
        return {"valid":True,"name":p.get("name"),"process":p.get("process_label"),"batch_kg":p.get("batch_kg"),"line_count":len(p.get("lines",[])),"notes":p.get("notes",[])}
    if op=="analyse":
        measured=csv_import(db,req["gcms_csv"],req.get("gcms_filename","gcms-import.csv")) if req.get("gcms_csv") else None
        result=analysis.analyse(db,req.get("recipe") or {},normalise=bool(req.get("normalise",False)),measured=measured)
        return {"analysis":result,"report_markdown":report.to_markdown(result),"measured_gcms":measured}
    if op=="formulate":
        c=req.get("constraints") or {}
        result=formulate.generate(db,str(req.get("product","seasoning")),target=req.get("target") or None,max_pct=c.get("max_pct"),min_active_pct=c.get("min_active_pct"),max_ingredients=int(c.get("max_ingredients",6)),sodium_cap=c.get("sodium_cap"),cost_weight=float(c.get("cost_weight",0)),name=req.get("name") or None)
        result["analysis"]=analysis.analyse(db,result["best_recipe"])
        result["report_markdown"]=report.to_markdown(result)
        return result
    if op=="gcms":
        return gcms.summarise(db,csv_import(db,req.get("csv",""),req.get("filename","gcms-import.csv")))
    if op=="interactions":
        profile=req.get("profile") or {}
        unknown=sorted(set(profile)-set(db.axes))
        if unknown: raise ValueError("Unknown aroma profile axes: "+", ".join(unknown))
        for axis,value in profile.items():
            if not isinstance(value,(int,float)) or not math.isfinite(value) or not 0<=value<=1: raise ValueError(f"Profile value for {axis} must be between 0 and 1.")
        adjusted,triggered=interactions.apply_interactions(db,profile)
        masking=interactions.masking_advice(db,adjusted)
        target=req.get("target") or None
        from amaak.analysis import _all_candidate_contrib
        enhancement=interactions.enhancement_advice(db,adjusted,target,_all_candidate_contrib(db),set(req.get("present_ingredients") or []))
        for item in enhancement: item["names"]=[db.ingredients[i]["name"] for i in item["suggest"]]
        return {"base_profile":profile,"adjusted_profile":adjusted,"triggered_rules":triggered,"masking_advice":masking,"enhancement_advice":enhancement,"note":"Rule-based screening only. Built-in factors are illustrative, not validated sensory prediction models."}
    if op=="kinetics":
        mode=str(req.get("mode","process_retention")); p=req.get("parameters") or {}
        if mode=="process_retention":
            cid=p.get("compound_id")
            if cid not in db.compounds: raise ValueError("Unknown compound_id: "+str(cid))
            value=kinetics.process_retention(db.compounds[cid],p.get("matrix","dry_powder"),p.get("steps",[]),bool(p.get("encapsulated",False)))
        elif mode=="storage_retention": value=kinetics.storage_retention(p["volatility"],float(p["days"]),p["packaging"],float(p.get("temp_c",20)),bool(p.get("encapsulated",False)))
        elif mode=="release_retention": value=kinetics.release_retention(p["volatility"],float(p["temp_c"]),float(p["minutes"]),p["matrix"],bool(p.get("encapsulated",False)))
        elif mode=="degradation_retention": value=kinetics.degradation_retention(float(p["half_life_min_at_121c"]),float(p["temp_c"]),float(p["minutes"]))
        elif mode=="arrhenius_factor": value=kinetics.arrhenius_factor(float(p["temp_c"]),float(p["ea_j_mol"]),float(p["ref_c"]))
        else: raise ValueError("Unsupported kinetics mode.")
        return {"mode":mode,"retention_fraction":value,"retention_percent":value*100 if mode.endswith("retention") else None,"note":"Illustrative kinetic model. Do not interpret as validated shelf-life or process prediction without product-specific data."}
    if op=="report_markdown":
        if not isinstance(req.get("result"),dict): raise ValueError("A result object is required.")
        return {"markdown":report.to_markdown(req["result"])}
    raise ValueError("Unknown operation. Use catalog, data_check, validate_recipe, analyse, formulate, gcms, interactions, kinetics or report_markdown.")

def main():
    try:
        raw=sys.stdin.read()
        if len(raw.encode("utf-8"))>8*1024*1024: raise ValueError("Request exceeds the 8 MB limit.")
        result=run(json.loads(raw or "{}"))
        print(json.dumps({"ok":True,"result":result},ensure_ascii=True,allow_nan=False))
    except Exception as exc:
        print(json.dumps({"ok":False,"error":str(exc)},ensure_ascii=True))
        sys.exit(1)

if __name__=="__main__": main()
