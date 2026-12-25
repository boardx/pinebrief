"""Offline transform of VC List's CC BY 4.0 CSV. See research/registry/vclist.md."""
from collections import Counter
import csv
from datetime import date, datetime, timezone
import json
from pathlib import Path
import re
import unicodedata
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
INPUT = ROOT / '.local/registry/vclist/investors.csv'
OUTPUT = ROOT / 'research/registry/vclist.json'
TODAY = datetime.now(timezone.utc).date()
KINDS = {'vc':'vc', 'micro-vc':'vc', 'cvc':'corporate', 'angel-network':'network',
         'angel':'angel', 'accelerator':'accelerator', 'incubator':'accelerator','studio':'private'}
LABEL = {'vc':'venture capital firm','micro-vc':'micro VC firm','cvc':'corporate investor',
         'angel-network':'angel network','angel':'individual angel','accelerator':'investing accelerator',
         'incubator':'incubator with an investment role','studio':'venture studio with an investment role'}
SLUG = re.compile(r'[a-z0-9]+(?:-[a-z0-9]+)*')
HOST = re.compile(r'(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}')
# Restrict HQ codes to the reviewed ISO-3166-1 subset. Review newly encountered
# jurisdictions when refreshing. Do not treat a state code as a country.
HQ = set('''AE AR AT AU BE BG BR CA CH CI CL CN CO CZ DE DK EE EG ES ET FI FR GB GG GH GR HK HU ID IE IL IN IS IT JP KE KH KR LB LT LU LV MU MX MY NG NL NO NZ PE PH PL PT RO RW SA SE SG SI TH TR TW US UY ZA'''.split())
DESTINATIONS = set('''linkedin.com twitter.com x.com instagram.com facebook.com youtube.com github.com linktr.ee
t.co tinyurl.com bit.ly google.com notion.site notion.so medium.com substack.com facebook.me wellfound.com
angel.co crunchbase.com vk.com threads.net tiktok.com discord.com vclist.org example.org example.com example.net
sites.google.com bitly.com beacons.ai wa.me forms.gle t.me calendly.com drive.google.com web.archive.org
pitchbook.com wikipedia.org gmail.com redir.com'''.split())
# Programs are reviewed conservatively. Most incubation, mentoring, coworking,
# contest and grant descriptions supply no evidence of investment activity.
PROGRAMS = set('''500-global y-combinator techstars 43north antler entrepreneur-first plug-and-play rock-health sosv
pear-vc 1517-fund boost-vc powerhouse-ventures 50-partners 70v accelerace alliance appworks axilor-ventures brinc
darwin-startups dorm-room-fund dreamit futureplay gener8tor katapult latitud launchub mest-africa muckerlab
next-big-thing outlier-ventures platanus-ventures rockstart seedrocket seedstars startmate startup-health
sting swiss-startup-factory upekkha venture-catalysts village-capital wayra rev1-ventures sginnovate south-park-commons
expa high-alpha atomic idealab team8 pioneer-square-labs 25madison-ventures alleycorp'''.split())
# Exclusions are review holds, not declarations of inactivity. They include
# associations and platforms, legacy products, inconsistent website/identity,
# parent duplicates, and debt-only businesses categorized as VC in this file.
REVIEW = set('''aeban angel-association-new-zealand angellist anjos-do-brasil business-angels-europe
business-angels-netzwerk-deutschland-band france-angels iban-italian-angels uk-business-angels-association
letsventure toniic investors-circle angeltree a16z-crypto pioneer-fund foundry-group deutsche-telekom-capital-partners
accel-atoms accel-india bessemer-venture-partners-india lightspeed-india seraphim-space-investment-trust
balderton-growth eurazeo-growth wayra-spain bbva-ventures boeing-horizonx sap-io grab-ventures
atempo-growth claret-capital-partners espresso-capital alteria-capital 3b-ventures ahren ahren-innovation-capital'''.split())
# In these rows the linked homepage was too general to identify the named
# investment unit. Keep dedicated paths or separately branded fund sites.
PARENT_ONLY = set('''infoedge.in 3m.com global.abb abbvie.com abnamro.com alibabagroup.com aboutamazon.com amd.com
amgen.com anthropic.com appliedmaterials.com baidu.com grupobimbo.com caterpillar.com cigna.com cisco.com
cmegroup.com crowdstrike.com denso.com emerson.com eni.com gm.com goldmansachs.com honda.com honeywell.com
hsbc.com hyundai.com ing.com ingka.com intuitive.com jpmorgan.com kddi.com krafton.com libertymutualgroup.com
lockheedmartin.com maersk.com danone.com merck.com micron.com mizuhogroup.com nasdaq.com nationwide.com
novartis.com ntt.com optum.com orange.com paypal.com pfizer.com rakuten.com roche.com rtx.com safran-group.com
sanofi.com santander.com schibsted.com se.com statefarm.com stellantis.com t-mobile.com takeda.com tencent.com
totalenergies.com verizon.com vodafone.com volvocars.com wellsfargo.com wipro.com zf.com'''.split())
INVALID_NAME = re.compile(r'^(unknown|undisclosed|not (?:known|disclosed|applicable)|confidential|stealth|anonymous|'
                          r'unnamed|n/?a|null|none|to be determined|tbd|unverified|test|pending)(?:[\s-].*)?$',re.I)
INACTIVE = re.compile(r'\b(?:shut down|shutting down|ceased operations|inactive|defunct|no longer invest\w*|'
                      r'winding down|not investing|permanently closed|disbanded|liquidated|suspended investments|'
                      r'does not invest|trade body|industry body|federation of|association of (?:angel|business angel))\b',re.I)


def domain(raw):
    if not raw.startswith('https://') or not raw.isascii() or re.search(r'[\s\\@?#%]',raw):
        return ''
    try:
        uri = urlsplit(raw)
        host = (uri.hostname or '').lower()
    except ValueError:
        return ''
    if not HOST.fullmatch(host) or host!=uri.netloc.lower() or len(host)>253 or 'xn--' in host:
        return ''
    if host.endswith(('.localhost','.local','.test','.invalid','.example','.internal','.onion')):
        return ''
    if any(host==bad or host.endswith('.'+bad) for bad in DESTINATIONS):
        return ''
    if not re.fullmatch(r'[a-zA-Z0-9_./~-]*',uri.path) or '..' in uri.path or '//' in uri.path:
        return ''
    return host.removeprefix('www.')


def tags(value):
    parts = [s.strip() for s in value.split(';') if s.strip()]
    if any(not SLUG.fullmatch(p) for p in parts):
        raise ValueError('Invalid classification tag')
    return list(dict.fromkeys(parts))


def key(name):
    norm = unicodedata.normalize('NFKC',name).casefold()
    return ''.join(c for c in norm if c.isalnum())


def build():
    exclusions = Counter()
    candidates = []
    with INPUT.open(encoding='utf-8-sig',newline='') as f:
        for row in csv.DictReader(f):
            slug, name, typ = row['slug'], row['name'].strip(), row['type']
            host = domain(row['website'])
            if not host:
                exclusions['missing or unsuitable website']+=1
                continue
            if (not SLUG.fullmatch(slug) or row['url']!='https://vclist.org/investors/'+slug+'/' or
                not name or not key(name) or INVALID_NAME.match(name) or len(name)>150 or
                re.search(r'[<>@\x00-\x1f]|^[=+\-]',name) or not row['description'].strip() or
                typ not in KINDS or (row['hq_country'] and row['hq_country'] not in HQ)):
                exclusions['identity, country or source']+=1
                continue
            if slug in REVIEW or INACTIVE.search(row['description']+' '+row['pitch_notes']):
                exclusions['held for review']+=1
                continue
            if typ=='cvc' and host in PARENT_ONLY and not urlsplit(row['website']).path.strip('/'):
                exclusions['parent homepage only']+=1
                continue
            if typ in ('accelerator','incubator','studio') and slug not in PROGRAMS:
                exclusions['program without clear investment evidence']+=1
                continue
            # All personal sites present in this snapshot are associated firm or
            # publication URLs. Do not infer a person's individual investment route.
            if typ=='angel':
                exclusions['individual without a distinct confirmed personal investment site']+=1
                continue
            stamp=date.fromisoformat(row['checked'])
            if stamp>TODAY or stamp.isoformat()!=row['checked']:
                raise ValueError('Invalid source date for '+slug)
            item=dict(id='vclist-'+slug,name=name,country=row['hq_country'],kind=KINDS[typ],authority='VC List',
                      ref=slug,source=row['url'],asOf=row['checked'],basis='VC List identifies this '+LABEL[typ]+'. Verify the current mandate with the investor.',
                      site=row['website'],regions=tags(row['regions']),stages=tags(row['stages']),sectors=tags(row['sectors']))
            if not item['regions'] or not item['stages']:
                exclusions['missing targeting tags']+=1
                continue
            # Prefer focused institutional listings over program aliases. Where
            # the identity and year tie, prioritize evidence breadth then slug.
            priority=(typ in ('accelerator','incubator','studio'),-stamp.toordinal(),-bool(row['portfolio']),-bool(row['check_min_usd']),slug)
            candidates.append((priority,host,key(name),item))
    names, domains, refs = set(), set(), set()
    records = []
    for _,host,normalized,item in sorted(candidates,key=lambda x:x[0]):
        if normalized in names or host in domains or item['ref'] in refs:
            exclusions['duplicate name, domain or slug']+=1
            continue
        names.add(normalized)
        domains.add(host)
        refs.add(item['ref'])
        records.append(item)
    if not records:
        raise ValueError('No investors passed source checks')
    records.sort(key=lambda r:r['ref'])
    print('Rejected:',dict(exclusions))
    print('Records:',len(records),'by kind:',dict(Counter(r['kind'] for r in records)))
    print('Dates:',dict(Counter(r['asOf'] for r in records)),'office countries:',len({r['country'] for r in records}-{''}))
    return records


if __name__=='__main__':
    data=build()
    temp=INPUT.parent/'vclist.tmp'
    temp.write_text('[\n'+',\n'.join(json.dumps(r,ensure_ascii=False,separators=(',',':')) for r in data)+'\n]\n',encoding='utf-8')
    temp.replace(OUTPUT)
