"""Extract publicly listed investment organizations, never individual contacts.

Use --refresh to fetch the public documents. Otherwise read only local files.
Eligibility lists are curated: previously unseen organizations require review.
"""
from __future__ import annotations

import argparse
import datetime as dt
import html
import json
import re
import time
from collections import Counter
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / '.local' / 'registry' / 'apac'
OUTPUT = ROOT / 'research' / 'registry' / 'apac.json'
SOURCES = {
    "au": "https://business.gov.au/Grants-and-Programs/Early-Stage-Venture-Capital-Limited-Partnerships/List-of-Early-Stage-Venture-Capital-Limited-Partnerships",
    "vclp": "https://business.gov.au/grants-and-programs/venture-capital-limited-partnerships/list-of-venture-capital-partnerships",
    "nzf": "https://www.nzgcp.co.nz/start-up-resources/funding",
    "tel": "https://startup.telangana.gov.in/investors/",
    "mpca": "https://mpca.org.my/ordinary-members/",
    "vpca": "https://www.vpca.vn/our-members",
    "id": "https://ojk.go.id/id/kanal/iknb/data-dan-statistik/direktori/lembaga-pembiayaan/Documents/Direktori%20Lembaga%20Pembiayaan%20dan%20PMV%20Agustus%202026.pdf",
    "mig-angels": "https://www.angelassociation.co.nz/listing/mig-angels/",
    "mainland-angel-investors": "https://www.angelassociation.co.nz/listing/mainland-angel-investors/",
    "flying-kiwis": "https://www.angelassociation.co.nz/listing/flying-kiwis/",
    "enterprise-angels": "https://www.angelassociation.co.nz/listing/enterprise-angels/",
    "angelhq": "https://www.angelassociation.co.nz/listing/angelhq/"
}
OBSERVED = '2026-12-25'


def download():
    import requests
    CACHE.mkdir(parents=True, exist_ok=True, mode=0o700)
    staging = {}
    for key, source in SOURCES.items():
        response = requests.get(source, timeout=40)
        response.raise_for_status()
        if urlsplit(response.url).hostname != urlsplit(source).hostname:
            raise ValueError('unexpected redirect for ' + key)
        if key == 'id' and not response.content.startswith(b'%PDF-'):
            raise ValueError('OJK file must be a PDF')
        staging[key] = response.content
        time.sleep(1)
    for key, data in staging.items():
        target = CACHE / key
        target.write_bytes(data)
        target.chmod(0o600)


def read(key):
    return (CACHE / key).read_text(encoding='utf-8-sig')


def clean(value):
    return ' '.join(html.unescape(re.sub(r'<[^>]+>', ' ', value)).split())


def slug(value):
    return re.sub(r'[^a-z0-9]+', '-', value.lower()).strip('-')


def website(href):
    url = urlsplit(href)
    if (url.scheme != 'https' or not url.hostname or url.username or url.password
            or url.query or '@' in href or ' ' in href
            or any(x in url.hostname for x in ('linkedin.', 'crunchbase.', 'facebook.', 'google.'))):
        return ''
    return href


def record(key, name, country, kind, authority, basis, *, ref='', site='', date=OBSERVED, fragment=''):
    if not name or any(char in name for char in '@<>\r\n'):
        raise ValueError('invalid entity for ' + key)
    return dict(id='apac-' + key + '-' + slug(ref or name), name=name, country=country, kind=kind,
                authority=authority, ref=ref or name, source=SOURCES[key] + fragment, asOf=date,
                basis=basis, site=website(site))


def rows(source):
    table = re.search(r'<table\b.*?</table>', source, re.S | re.I).group()
    for raw in re.findall(r'<tr\b.*?</tr>', table, re.S | re.I):
        cells = re.findall(r'<td\b[^>]*>(.*?)</td>', raw, re.S | re.I)
        if cells:
            yield cells


# These names are management brands, keyed to one registered partnership
# each. Do not infer names from all partnership titles or count vintages.
AU = """
ILP2400041 OneVentures
IP12205 Acan Venture Management
ILP2100006 Access Capital
L0000510R Acorn Capital
20250002 Epicorp
ILP1600029 AddVentures Partners
ILP2400012 Airtree Ventures
L0000746V Antipodean Capital
ILP2200063 Antler
ILP2501053 Archangel Ventures
ILP1600044 Artesian
ILP2400029 Athletic Ventures
ILP2400034 Aura Venture Partners
IP4704771 Beaten Zone
ILP2200059 Billfolda Ventures
ILP2500008 Bioshore Ventures
ILP2501199 Black Nova
ILP2500003 Blackbird Ventures
ILP0000116 BlueChilli
ILP2400024 Boson VC
ILP2200065 Carthona Capital
ILP2200026 Centerstone Capital
ILP2400018 Climate Tech Partners
ILP2500023 Co Ventures
L0000598J Co:Act Capital
ILP1800009 Commencer Capital
L0000519K Constant Innovation
ILP2100050 Cosmos Ventures
ILP1600025 CP Ventures
ILP2400004 Defender AI Ventures
LP054 Eastend Ventures
ILP0000143 Ellerston Ventures
ILP2500017 EVP
ILP2200035 Five V
ILP2400039 Folklore
ILP0000146 Follow the Seed Australia
ILP2400022 Galileo Ventures
ILP1900017 Genesis Capital
L0000440V Giant Leap
L0000719L Glitch Capital
ILP2400032 Investible
ILP2000024 Jelix Ventures
ILP1800049 King River
ILP1600034 KTM Ventures
ILP1700043 Liverpool Partners
ILP2200070 Main Sequence
IP12214 Mandalay
ILP1600011 Microequities
ILP2200028 OIF Ventures
ILP2100024 Dovetail Capital
L2026002 Purpose Ventures
IP4875236 QIC Ventures
L0000554M Rampersand
ILP2200014 RealVC
ILP1800020 Reinventure Partners
ILP1600004 Right Click Capital
ILP2600668 Salus Ventures
L0000707E Scale Investors
ILP2601348 Significant Ventures
L0000702T Skalata
ILP0000112 Slingshot
ILP2100048 SpringCapital
ILP2400020 Square Peg
ILP1700029 Stoic Venture Capital
L0000591U Synthesis Bioventures
ILP0000110 Tank Stream Ventures
ILP1900013 Tenacious Ventures
ILP1900019 Tidal Ventures
L0000609M Tin Alley Ventures
ILP12131 January Capital
ILP2200037 Virescent Ventures
"""
VCLP = """
ILP2200072 Adamantem Capital
L0000739I Advent Partners
ILP2501373 Allegro
ILP2300017 Anacacia
ILP2200016 Anchorage Capital Partners
LP2500008 Apollo Venture Capital
ILP1700023 Aqueduct Venture Capital
ILP1700020 Armitage Associates
IP00011 Arowana Partners
L0000577A BGH Capital
ILP2200077 Colinton Capital Partners
ILP0000135 Crescent Capital Partners
ILP2500021 Elyon Capital Partners
ILP2100032 Federation Private Equity
ILP1900028 Future Now Capital
ILP2100044 Glow Capital
ILP1700047 Roc Partners
ILP1500006 Hampton Capital
L0000541C IFM Growth Partners
ILP1700057 Ingenuity Funds Management
L0000565T Kilara
ILP2300007 Melbar Funds Management
ILP2200050 Next Capital
ILP2600064 Pemba Capital
ILP2500999 Potentia Capital
ILP2000039 Quadrant Private Equity
ILP2200020 Salter Brothers
ILP1800046 Sapien Ventures
ILP2501537 Seidler
L0000371B Tanarra Capital
ILP2500011 Tasman Capital Partners
L0000706M Venn Partners
L0000712M Viburnum
ILP2400030 Whiteoak
"""


def australia():
    for key, reviewed, program, kind in [('au', AU, 'ESVCLP', 'vc'), ('vclp', VCLP, 'VCLP', 'private')]:
        source = read(key)
        stamp = re.search(r'dcterms.date" content="([^"]+)"', source).group(1)
        as_of = dt.datetime.strptime(stamp, '%d %B %Y').date().isoformat()
        found = {}
        # First table only. The second table contains conditional registrations.
        for cells in rows(source):
            number = re.search(r'\[([^\]]+)\]', clean(cells[0]))
            if number:
                found[number.group(1).strip()] = clean(cells[0]) + ' ' + clean(cells[1])
        for reviewed_row in reviewed.strip().splitlines():
            ref, brand = reviewed_row.split(' ', 1)
            if ref not in found or slug(brand) not in slug(found[ref]):
                raise ValueError('Recheck Australian manager ' + ref)
            yield record(key, brand, 'AU', kind, 'business.gov.au ' + program,
                         'Manager brand associated with a registered, capitalised ' + program +
                         '. Reference identifies the partnership. © Commonwealth of Australia 2020.',
                         ref=ref, date=as_of)

# Reviewed organization labels, not a regex over personal profiles. Omit
# consultants, trade groups, service providers, fund vehicles and unclear rows.
TELANGANA = """
100X.VC|108 Capital|3one4 Capital|8i Ventures|Ah Ventures|All-In Capital|Anicut Capital
Ankur Capital|Anthill Ventures|Asha Ventures|Avaana Capital|Beej Network|Beyond Next Ventures India Pvt . Ltd
BlueHill Capital|Blume Ventures|Chiratae Ventures|Endiya Partners|Equanimity Investments
Freeflow Ventures|Gemba Capital|Gruhas|Hyderabad Angels|India Quotient|Indian Angel Network
Inflection Point Ventures|Inflexor Ventures|InvAscent|Ivycap Ventures|JSW Ventures|Jamwant Ventures
Java Capital|July Ventures|Kalaari Capital Advisors Pvt.Ltd.|Kotak PE|Lok Capital
Marwari Angel Network (MaAn)|Mela Ventures|Mount Judi Ventures|Mumbai Angels|O2 Angels
Paradigm Shift Capital|Pavestone VC|Peer Capital|Pentathlon Ventures|RPG Ventures
SHE Capital|Speciale Invest|Startupxseed Ventures|Stellaris Venture Partners|SucSEED Venture Partners
Sunn91 Ventures|Suvan Ventures|The Chennai Angels|Theia Ventures|Titan Capital|Unicorn India Ventures
Venture Catalysts|Waterbridge ventures|We founder Circle|Xeed Ventures|Yali Capital
"""
INDIAN_CITIES = {'Mumbai', 'Bengaluru', 'Bangalore', 'Hyderabad', 'Chennai', 'Delhi', 'New Delhi',
                 'Gurgaon', 'Gurgoan', 'Kolkata', 'Pune', 'Noida', 'Ahmedabad', 'Gurugram'}


def india():
    allowed = set(TELANGANA.strip().replace('\n', '|').split('|'))
    for cells in rows(read('tel')):
        if len(cells) != 7 or clean(cells[6]) not in INDIAN_CITIES:
            continue
        name = clean(cells[3])
        if name not in allowed:
            continue
        allowed.remove(name)
        # Check the primary sites as well as the government directory for
        # network status. The specific supporting pages are in apac.md.
        groups = {'Hyderabad Angels': 'https://hyderabadangels.in/',
                  'The Chennai Angels': 'https://www.thechennaiangels.com/',
                  'O2 Angels': 'https://www.o2angels.net/'}
        site = clean(cells[5])
        if name in groups and groups[name] != site:
            raise ValueError('Recheck angel network website: ' + name)
        yield record('tel', name, 'IN', 'network' if name in groups else 'private',
                     'Startup Telangana',
                     'Government directory entry and an angel investment group identified on its official website.'
                     if name in groups else
                     'Investment organization in the Telangana government startup investor list with an Indian operating city.',
                     site=site)
    if allowed:
        raise ValueError('Recheck Telangana names: ' + str(allowed))


def new_zealand():
    for card in read('nzf').split('class="card h-100"')[1:]:
        category = re.search(r'<span[^>]*>(.*?)</span>', card, re.S)
        if not category or clean(category.group(1)) != 'Venture Capital':
            continue
        name = clean(re.search(r'<h4[^>]*>(.*?)</h4>', card, re.S).group(1))
        if name not in {
            'Alt Ventures', 'Altered Capital', 'Bridgewest Ventures', 'Cure Kids Ventures',
            'Global from Day One (GD1)', 'Hillfarrance', 'Icehouse Ventures', 'Matu',
            'Movac', 'Nuance Connected Capital', 'NZVC', 'Outset Ventures', 'Pacific Channel',
            'Quidnet Ventures', 'WNT Ventures', 'Zino Ventures', 'TRIREC'
        }:
            continue
        # This is a financing resource list, not an address book. Do not
        # assign a NZ office to an investor on the basis of eligibility.
        country = 'SG' if 'Singapore-headquartered' in clean(card) else ''
        href = re.search('href="(https://[^"]+)"', card)
        yield record('nzf', name, country, 'vc', 'NZ Growth Capital Partners',
                     'Venture capital provider listed in NZGCP funding resources for technology startups.',
                     site=href.group(1) if href else '')
    for key in ('angelhq', 'mig-angels', 'mainland-angel-investors', 'enterprise-angels', 'flying-kiwis'):
        name = clean(re.search(r'<title>([^|]+)\| Angel Association New Zealand</title>', read(key)).group(1))
        if slug(name) != key:
            raise ValueError('Recheck angel group: ' + key)
        yield record(key, name, 'NZ', 'network', 'Angel Association New Zealand',
                     'Local angel investor group with a dedicated profile in the AANZ directory.')


def southeast_asia():
    # Ordinary investment members only. Omit associates, public agencies, LPs,
    # ambiguous firms and overlapping names in the two association lists.
    for chunk in read('mpca').split('<h5 class="et_pb_toggle_title">')[1:]:
        name = clean(chunk.split('</h5>')[0])
        if name not in {
            'ARTEM VENTURES SDN BHD', 'BINTANG CAPITAL PARTNERS', 'CENTO VENTURES',
            'COPE PRIVATE EQUITY SDN BHD', 'CRADLE SEED VENTURES', 'FICUS GROUP CAPITAL SDN BHD',
            'GOBI PARTNERS (MALAYSIA) SDN BHD', 'KAIROUS CAPITAL SDN BHD',
            'MALAYSIA DEBT VENTURES BERHAD', 'MALAYSIAN TECHNOLOGY DEVELOPMENT CORPORATION (MTDC)',
            'MEKAR CAPITAL MANAGEMENT', 'MUAMALAT VENTURE SDN BHD', 'MYCREATIVE VENTURES SDN BHD',
            'NAVIS INVESTMENT PARTNERS (ASIA) LTD', 'OPENSPACE CAPITAL PTE LTD',
            'OSK VENTURES INTERNATIONAL BHD', 'PNSB INNOVATION VENTURES SDN BHD',
            'QUALGRO PARTNERS PTE LTD', 'SUNWAY ILABS VENTURES SDN BHD', 'THE HIVE SOUTHEAST ASIA SDN BHD',
            'TWIN TOWERS VENTURES PTE LTD', 'VCORP CAPITAL MANAGEMENT SDN BHD',
            'VENTURETECH SDN BHD', 'VYNN CAPITAL SDN BHD', 'W CAPITAL PRIVATE EQUITY SDN BHD',
            'XERAYA CAPITAL SDN BHD'
        }:
            continue
        location = clean(chunk).split('Connect with them')[0]
        country = 'SG' if 'Singapore' in location else 'MY' if re.search(
            'Kuala Lumpur|Selangor|Johor|Petaling Jaya|Cyberjaya', location) else ''
        yield record('mpca', name, country, 'private', 'Malaysian Private Capital Association',
                     'Private capital investor listed in the MPCA ordinary member directory.')
    members = re.findall(r'<a\s+(?:[^>]*?)href="([^"]+)"[^>]+class="member-item.*?>(.*?)</a>', read('vpca'), re.S)
    for href, inner in members:
        name = clean(inner)
        if name in {
            'Do Ventures', 'Ascend Vietnam Ventures', 'Mekong Capital', 'Golden Gate Ventures',
            'Eurazeo', 'Vertex Ventures', 'Vietnam Investments Group', 'VinaCapital',
            'AiViet Venture', 'Koru Capital', 'Fansipan Capital',
            'Quadria Capital', 'Genesia Ventures', 'ThinkZone Ventures', 'CDH Investment'
        }:
            yield record('vpca', name, '', 'private', 'Vietnam Private Capital Agency',
                         'Private capital investor in the VPCA member directory. Office jurisdiction unspecified.',
                         site=href)


def indonesia():
    # OJK public PMV directory for August 2026. Bind to this specific layout.
    import fitz
    doc = fitz.open('pdf', (CACHE / 'id').read_bytes())
    if len(doc) != 20:
        raise ValueError('OJK layout changed')
    numbers = []
    for page in range(14, 19):
        words = doc[page].get_text('words')
        anchors = [(int(t), y) for x, y, _, _, t, *_ in words if x < 65 and y > 120 and t.isdigit()]
        for n, cy in anchors:
            if n > 100:
                continue
            row = [(x, t) for x, y, _, _, t, *_ in words
                   if abs(cy-y) < 24 and min(anchors, key=lambda k: abs(k[1]-y))[0] == n]
            name = ' '.join(t for x, t in row if 68 <= x < 165)
            ref = ''.join(t for x, t in row if 165 <= x < 286)
            category = ' '.join(t for x, t in row if x >= 708)
            if category not in ('Modal Ventura', 'Modal Ventura Syariah') or not re.fullmatch(
                    r'(?:KEP-)?\d+/[A-Z0-9.]+/\d{4}', ref):
                raise ValueError('Unrecognized OJK row: ' + str(n))
            numbers.append(n)
            if ref == 'KEP-55/D.05/2017' or 'Porto Ventura' in name:
                continue  # Revocation announced by OJK on 2026-10-08.
            yield record('id', name, 'ID', 'vc', 'OJK Indonesia',
                         'Venture financing company in the OJK August 2026 directory under ' + category + '.',
                         ref=ref, date='2026-08-31', fragment='#page=' + str(page+1))
    if numbers != list(range(1, 48)):
        raise ValueError('Unexpected OJK number sequence')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--refresh', action='store_true', help='download official snapshots before extraction')
    args = parser.parse_args()
    if args.refresh:
        download()
    entries = [*india(), *australia(), *new_zealand(), *southeast_asia(), *indonesia()]
    expected = {
        'business.gov.au ESVCLP': 71, 'business.gov.au VCLP': 34, 'Startup Telangana': 61,
        'NZ Growth Capital Partners': 17, 'Angel Association New Zealand': 5, 'OJK Indonesia': 46,
        'Malaysian Private Capital Association': 26, 'Vietnam Private Capital Agency': 15,
    }
    if Counter(e['authority'] for e in entries) != expected:
        raise ValueError('Source membership changed. Check current evidence before replacing the snapshot.')
    for test in (lambda r: r['id'], lambda r: slug(r['name']), lambda r: (r['authority'], r['ref'])):
        if len({test(r) for r in entries}) != len(entries):
            raise ValueError('Duplicate identity')
    for r in entries:
        if not all(isinstance(v, str) and '@' not in v for v in r.values()):
            raise ValueError('Unexpected field in ' + r['id'])
        if not re.fullmatch('[a-z0-9-]+',r['id']) or r['asOf'] > dt.datetime.utcnow().date().isoformat():
            raise ValueError('Bad ID or date')
    print(Counter(e['authority'] for e in entries), len(entries))
    OUTPUT.write_text(json.dumps(sorted(entries, key=lambda r:r['id']), indent=2, ensure_ascii=False) + '\n')


if __name__ == '__main__':
    main()
