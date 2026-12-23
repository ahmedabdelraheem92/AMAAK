"""AMAAK desktop JSON bridge for the deterministic Python R&D toolkit."""
from __future__ import annotations
import json, math, sys, tempfile
from pathlib import Path
fromama ak import analysis, core, formulate, gcms, interactions, kinetics, report
fromama ak.data_loader import load_default

def csv_import(db, text, filename="gcms-import.csv"):
    if not isinstance(text,str) or not text.strip(): raise ValueError("GC-MS CSV content is empty.")
    with tempfile.TemporaryDirectory(prefix="amaak-gcms-") as td:
        p=Path(td)/Path(filename).name
        p.write_text(text,encoding="utf-8-sig")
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

def run(req):
    if not isinstance(req,dict): raise ValueError("Request must be a JSON object.")
    op=str(req.get("operation","")).strip().lower()
    db=load_default()
    if op=="catalog": return catalog(db)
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
        fromama ak.analysis import _all_candidate_contrib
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
        print(json.dumps({"ok":True,"result":result},ensure_ascii=False,allow_nan=False))
    except Exception as exc:
        print(json.dumps({"ok":False,"error":str(exc)},ensure_ascii=False))
        sys.exit(1)

if __name__=="__main__": main()
