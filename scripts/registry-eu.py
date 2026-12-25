"""Build European legal-manager evidence using public regulatory downloads only."""
import argparse
import csv
import html
import json
import re
import subprocess
import unicodedata
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".local/registry/eu"
CACHE.mkdir(parents=True, exist_ok=True)
OUT = ROOT / "research/registry/eu.json"
ESMA = "https://registers.esma.europa.eu"
CNMV = "https://www.cnmv.es/portal/consultas/"
FR_SLUG = "liste-des-societes-de-gestion-de-portefeuille-sgp-agreees-par-lamf"
FR_SOURCE = "https://www.data.gouv.fr/datasets/" + FR_SLUG
FR_API = "https://www.data.gouv.fr/api/1/datasets/" + FR_SLUG + "/"
TODAY = datetime.now(timezone.utc).date().isoformat()
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--cached", action="store_true", help="Read local evidence without network access")
args = parser.parse_args()


def fetch(name, url):
    dest = CACHE / name
    if not args.cached:
        tmp = dest.with_suffix(dest.suffix + ".part")
        subprocess.run(["curl", "-q", "--proto", "=https", "--max-time", "180",
                        "-fsS", "--compressed", url, "-o", str(tmp)], check=True)
        tmp.replace(dest)
    return dest


def records(index, query, fields, filename):
    """Read complete, bounded ESMA responses, checking all page IDs."""
    ids = set()
    rows = []
    expected = None
    for i in range(12):
        params = dict(q=query, fq="type_s:parent", fl=fields, rows=10000, wt="json")
        if "{}" in filename:
            params.update(sort="id asc", start=i*10000)
        path = fetch(filename.format(i), ESMA + "/solr/esma_registers_" + index + "/select?" + urlencode(params))
        reply = json.loads(path.read_bytes())
        obj = reply["response"]
        if expected is None:
            expected = obj["numFound"]
        if (reply["responseHeader"]["status"] or not obj.get("numFoundExact", True)
                or obj["start"] != len(rows) or expected != obj["numFound"]
                or reply["responseHeader"]["params"]["q"] != query or not obj["docs"]):
            raise ValueError("Missing or changed ESMA page: " + filename)
        rows.extend(obj["docs"])
        ids.update(r["id"] for r in obj["docs"])
        if len(rows) == expected and len(ids) == expected:
            return rows
        if "{}" not in filename or len(rows) > expected:
            break
    raise ValueError("Unexpected ESMA result size: " + filename)


def key(name):
    return re.sub("[^A-Z0-9]", "", unicodedata.normalize("NFKD", name.upper()))


def active_funds(rows):
    return [row for row in rows if row.get("funds_status_code_name") == "Active"
            and row.get("funds_mgmnt_structure_code_name") == "Externally Managed"
            and row.get("funds_manager_nat_name")]


def eligible_site(url):
    return url if url and re.fullmatch(r"https://[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(/[^\s?#]*)?", url) else ""


def append(country, kind, authority, ref, name, source, date, basis, site=""):
    identity = (country, key(name))
    if identity in seen:
        return
    slug = {"ESMA Registers":"esma","CNMV":"cnmv","AMF France":"amf"}[authority]
    if not re.fullmatch("[A-Za-z0-9-]+", ref) or not key(name) or date > TODAY:
        raise ValueError("Invalid registry metadata: " + ref)
    output.append(dict(id="eu-"+slug+"-"+ref.lower(), name=name, country=country,
                       kind=kind, authority=authority, ref=ref, source=source, asOf=date,
                       basis=basis, site=eligible_site(site)))
    seen.add(identity)


def local_funds(code, country):
    extra = "funds_manager_nat_code," if code == "ES" else ""
    rows = records("funds", "funds_manager_cou_code_name:"+country,
                   "id,funds_manager_nat_name,"+extra+"funds_manager_cou_code,funds_mgmnt_structure_code_name,funds_status_code_name",
                   code.lower()+"-page-{}.json")
    return [r for r in active_funds(rows) if r.get("funds_manager_cou_code") == code]


output, seen = [], set()
spain_file = fetch("cnmv.html", CNMV+"listadoentidad?id=4&lang=en&tipoent=0")
spanish = re.findall(r'href="ecr/gestora.aspx\?nif=([AB][A-Z0-9]{8})"[^>]*><span[^>]*>([^<]+)</span></a>\s*</li>\s*<li[^>]*>\s*Register and Date number: ([0-9]+) - ([0-9/]+)', spain_file.read_text(encoding="utf-8"))
es_names = {num:html.unescape(name) for nif,name,num,date in spanish}
if len(es_names)<130 or len(es_names)!=len(spanish) or len(spanish)!=spain_file.read_bytes().count(b'ecr/gestora.aspx?nif='):
    raise ValueError("Incomplete CNMV register")
companies = records("upreg", "ae_entityTypeCode:(EVC OR ESF)",
                    "id,entity_type,ae_entityTypeCode,ae_entityTypeLabel,ae_lei,ae_micLeiEsmaId,ae_entityName,ae_officeType,ae_homeMemberState,ae_status,ae_authorisationWithdrawalEndDate,ae_authorisationNotificationDate,ae_lastUpdate,ae_website",
                    "upreg.json")
funds = records("funds", 'funds_legal_framework_name:("EuVECA" OR "EuSEF")',
                "id,entity_type,funds_manager_cou_code,funds_manager_nat_code,funds_manager_nat_name,funds_manager_lei,funds_manager_legal_framework_name,funds_mgmnt_structure_code_name,funds_status_code_name,funds_legal_framework_name,funds_last_update_date",
                "funds.json")
# Include a manager only if BOTH authorisation and a mandate in the same
# framework are active. Do not import fund names or classify from names.
homes = dict(AUSTRIA="AT", BELGIUM="BE", BULGARIA="BG", CROATIA="HR", CYPRUS="CY",
             CZECHIA="CZ", DENMARK="DK", ESTONIA="EE", FINLAND="FI", FRANCE="FR",
             GERMANY="DE", GREECE="GR", HUNGARY="HU", ICELAND="IS", IRELAND="IE",
             ITALY="IT", LATVIA="LV", LIECHTENSTEIN="LI", LITHUANIA="LT",
             LUXEMBOURG="LU", MALTA="MT", NETHERLANDS="NL", NORWAY="NO", POLAND="PL",
             PORTUGAL="PT", ROMANIA="RO", SLOVAKIA="SK", SLOVENIA="SI", SPAIN="ES",
             SWEDEN="SE")
homes["CZECH REPUBLIC"]="CZ"
managed=defaultdict(set)
for f in active_funds(funds):
    if f["funds_legal_framework_name"] in ("EuVECA","EuSEF"):
        managed[(f["funds_manager_cou_code"],key(f["funds_manager_nat_name"]),f["funds_legal_framework_name"])].add(f["funds_manager_nat_code"])

# Conservative exclusions for possible legal vehicles, third-party hosted
# managers or administrative platforms that warrant individual review.
hold = {"ae44113","ae40603","ae24237","ae45580","ae52666","ae40027","ae23298",
        "ae23295","ae45624","ae50306","ae52205","ae52329","ae52124","ae52688",
        "ae45021","ae50856","ae49294"}
registered=set()
for c in sorted(companies,key=lambda c:(c["ae_entityTypeCode"]!="EVC",c["id"])):
    if (c["entity_type"]!="ae" or c["ae_status"]!="Active" or c["ae_officeType"]!="Head office"
            or c.get("ae_authorisationWithdrawalEndDate") or c["id"] in hold
            or c.get("ae_authorisationNotificationDate","")[:10]>TODAY):
        continue
    country=homes[c["ae_homeMemberState"]]
    framework={"EVC":"EuVECA","ESF":"EuSEF"}[c["ae_entityTypeCode"]]
    name=c["ae_entityName"].strip()
    codes=managed.get((country,key(name),framework),set())
    if len(codes)!=1 or not re.fullmatch(r"ae\d+", c["id"]):
        continue
    code=next(iter(codes))
    # The national register takes precedence if a Spanish legal name changed.
    if country=="ES" and code.startswith("SGECR-"):
        if key(es_names.get(code[6:], ""))!=key(name):
            continue
    if (country,code) in registered:
        continue
    registered.add((country,code))
    append(country, "vc" if framework=="EuVECA" else "impact","ESMA Registers",c["id"],name,
           ESMA+"/publication/details?core=esma_registers_upreg&docId="+c["id"],
           c["ae_lastUpdate"][:10],"Active "+framework+" manager matched to an active externally managed "+framework+" fund.",c.get("ae_website"))

# A Spanish SGEIC manages closed-ended investment vehicles. Require matching
# SGECR identifiers and an external mandate as well as the current CNMV list.
es_live={r.get("funds_manager_nat_code") for r in local_funds("ES","SPAIN")}
for nif,_,num,reg_date in spanish:
    name=es_names[num]
    if ("SGECR-"+num not in es_live or ("ES","SGECR-"+num) in registered
            or datetime.strptime(reg_date,"%d/%m/%Y").date().isoformat()>TODAY
            or re.search("AMICORP|REAL ESTATE|INMOBILIAR",name,re.I)):
        continue
    append("ES","private","CNMV",num,name,
           CNMV+"ecr/gestora?lang=en&nif="+nif,
           datetime.fromtimestamp(spain_file.stat().st_mtime,timezone.utc).date().isoformat(),
           "CNMV closed-end investment manager with an active external fund mandate in ESMA Registers.")

# French permissions must explicitly include alternative fund management and
# unlisted instruments. Reject mixed listed, UCITS, property and debt mandates.
meta=json.loads(fetch("france.json",FR_API).read_bytes())
resource=next(r for r in meta["resources"] if r["format"]=="csv" and r["title"]=="Liste-sgp-agrees")
if (meta["license"]!="lov2" or not re.fullmatch(r"https://amf\.s3\.sbg\.io\.cloud\.ovh\.net/LISTESSGP/export_od_listesgp_[0-9_]+\.csv",resource["url"])):
    raise ValueError("Check AMF disclosure or licence")
csv_file=fetch("amf-full.csv",resource["url"])
if resource.get("filesize") and csv_file.stat().st_size!=resource["filesize"]:
    raise ValueError("Incomplete AMF file")
fr_live={key(r["funds_manager_nat_name"]) for r in local_funds("FR","FRANCE")}
groups=defaultdict(list)
with csv_file.open(encoding="utf-8-sig",newline="") as f:
    for row in csv.DictReader(f,delimiter=";"):
        if row["date_de_publication"]!=resource["last_modified"][:10]:
            raise ValueError("Incomplete AMF report or mismatched publication date")
        groups[row["no_amf"]].append(row)
for ref,rows in groups.items():
    row=rows[0]
    name=row["entite_nom"].strip()
    if (key(name) not in fr_live or any(r["statut"]!="Vivant" or r["pays_siege"]!="FR"
            or r["nature_autorisation"]!="agrément" or r["entite_nom"].strip()!=name for r in rows)):
        continue
    fields={r["libelle_activite"] for r in rows}
    if ("2 - Gestion de FIA" not in fields
            or "4 - Instruments financiers non admis à la négociation sur un marché réglementé ou organisé" not in fields
            or any(k.startswith(("1 - Instruments négociés","5 - Actifs","1 - OPCVM","9 - Autres","6 - Créances","3 - Autre restriction")) for k in fields)
            or any(r["libelle_sous_activite"] for r in rows if r["libelle_activite"].startswith("4 - Instruments"))
            or "FUND SERVICES" in name.upper()):
        continue
    append("FR","private","AMF France",ref,name,FR_SOURCE,row["date_de_publication"],
           "Authorised for alternative funds and unlisted instruments, with active external fund management in ESMA Registers.",row["site_internet"])

counts=Counter(r["authority"] for r in output)
if (counts["ESMA Registers"]<300 or counts["CNMV"]<40 or counts["AMF France"]<60
        or len({r["id"] for r in output})!=len(output)):
    raise ValueError("Check register coverage before replacing output: "+str(counts))
output.sort(key=lambda r:r["id"])
out_file=CACHE/"eu-final.json"
out_file.write_text(json.dumps(output,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
out_file.replace(OUT)
print(len(output),"managers", dict(counts),dict(Counter(r["kind"] for r in output)),
      len({r["country"] for r in output}),"countries")
