"""Build a manager directory from SEC monthly RIA and ERA reports. Python 3.9+."""
import argparse
from collections import Counter
import csv
from datetime import date, datetime, timezone
import io
import json
import os
from pathlib import Path
import re
import subprocess
import time
from urllib.parse import urljoin, urlsplit
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / '.local/registry/sec'
OUT = ROOT / 'research/registry/sec.json'
INDEX = 'https://www.sec.gov/data-research/sec-markets-data/information-about-registered-investment-advisers-exempt-reporting-advisers'
AGENT = 'Pinebrief Investor Research (https://pinebrief.boardx.us/)'
CODES = dict(line.split(' ', 1)[::-1] for line in """AR Argentina
AU Australia
AT Austria
BS Bahamas, The
BE Belgium
BM Bermuda
BR Brazil
VG British Virgin Islands
CA Canada
KY Cayman Islands
CL Chile
CN China
CO Colombia
CY Cyprus
CZ Czech Republic
DK Denmark
SV El Salvador
EE Estonia
FI Finland
FR France
GE Georgia/Gruzinskaya
DE Germany
GI Gibraltar
GR Greece
GT Guatemala
GG Guernsey
HN Honduras
HK Hong Kong
HU Hungary
IN India
ID Indonesia
IE Ireland
IL Israel
IT Italy
JP Japan
JE Jersey
KR Korea, South
LU Luxembourg
MO Macau
MY Malaysia
MT Malta
MU Mauritius
MX Mexico
MC Monaco
MN Mongolia
NL Netherlands
NG Nigeria
NO Norway
PA Panama
PE Peru
PT Portugal
QA Qatar
LC Saint Lucia
SA Saudi Arabia
SN Senegal
SG Singapore
ZA South Africa
ES Spain
SE Sweden
CH Switzerland
TW Taiwan, Republic of China
TH Thailand
UA Ukraine
AE United Arab Emirates
GB United Kingdom
US United States
UY Uruguay
VE Venezuela
VN Vietnam""".splitlines())


def site(value):
    # Retain only public HTTPS homepage URLs. Never silently upgrade HTTP or
    # export usernames, tracking parameters, deep links or social profiles.
    try:
        u = urlsplit(value.strip())
        host = (u.hostname or '').lower()
        if u.scheme != 'https' or u.netloc.lower() != host or u.query or u.fragment or u.path not in ('', '/'):
            return ''
        if not re.fullmatch(r'(?:[a-z0-9-]+\.)+[a-z]{2,}', host):
            return ''
        if re.search(r'(^|\.)(linkedin|facebook|twitter|instagram|youtube|x|linktr|crunchbase|medium|tiktok|gmail|google|sec)\.',host):
            return ''
        return 'https://' + host + '/'
    except ValueError:
        return ''


def get(url, dest, offline, refresh=False):
    if dest.exists() and (offline or not refresh):
        return
    if offline:
        raise FileNotFoundError(dest)
    if urlsplit(url).netloc != 'www.sec.gov' or not url.startswith('https://'):
        raise ValueError('Unexpected source')
    time.sleep(1.2)
    tmp = dest.with_suffix('.part')
    subprocess.run(['curl', '--proto', '=https', '--max-time', '180', '--fail', '-sS',
                    '-A', AGENT, '-o', str(tmp), url],check=True)
    if dest.suffix == '.zip':
        with ZipFile(tmp) as z:
            if z.testzip():
                raise ValueError('Invalid ZIP')
    tmp.replace(dest)


def reports(offline):
    index = RAW/'sec.html'
    get(INDEX, index, offline, refresh=True)
    rows = re.findall(r'href="([^"]+\.zip)"[^>]*>(Exempt|Registered)(?: Reporting)? Investment Advisers, ([A-Za-z]+ \d{4})</a>',index.read_text())
    by_month = {}
    for href, kind, month in rows:
        key = datetime.strptime(month,'%B %Y').date()
        by_month.setdefault(key,{})[kind] = urljoin(INDEX,href)
    month = max(d for d,links in by_month.items() if set(links) == {'Exempt','Registered'})
    for kind,url in sorted(by_month[month].items()):
        dest = RAW/Path(urlsplit(url).path).name
        get(url, dest, offline)
        with ZipFile(dest) as z:
            member, = [m for m in z.infolist() if m.filename.lower().endswith('.csv')]
            stamp = date(*member.date_time[:3])
            if stamp.replace(day=1)!=month or stamp>datetime.now(timezone.utc).date():
                raise ValueError('Unexpected publication date')
            print(kind, stamp, url)
            with io.TextIOWrapper(z.open(member),encoding='cp1252',errors='replace',newline='') as f:
                yield kind, stamp, csv.DictReader(f)


def count(value):
    return int(value.strip().replace(',', '') or 0)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--offline',action='store_true',help='Use downloaded SEC index and monthly reports')
    args = parser.parse_args()
    os.umask(0o077)
    RAW.mkdir(mode=0o700,parents=True,exist_ok=True)
    RAW.chmod(0o700)
    csv.field_size_limit(10_000_000)
    result = {}
    for kind, stamp, rows in reports(args.offline):
        expected = ('ERA', 'ERA - Active') if kind=='Exempt' else ('Registered','Approved')
        n = 0
        for row in rows:
            if (row['Firm Type'],row['SEC Current Status']) != expected:
                continue
            if row['7B']!='Y' or count(row['Count of Private Funds - 7B(1)'])<=0:
                continue
            types = [s for s in ('VC','PE') if row['Any '+s+' Funds']=='Y' and count(row['Total number of '+s+' funds'])>0]
            if not types:
                continue
            crd = row['Organization CRD#'].strip()
            name = ' '.join(row['Legal Name'].split())
            if not crd.isdigit() or not name or '\ufffd' in name or crd in result:
                raise ValueError('Invalid or repeated CRD '+crd)
            office = ' '.join(row['Main Office Country'].split())
            if office and office not in CODES:
                print('Unmapped country',office)
            status = 'Active exempt reporting adviser' if kind=='Exempt' else 'SEC-registered adviser'
            basis = status+' reporting '+('VC and PE funds' if len(types)>1 else types[0]+' funds')+' on Form ADV, Schedule D 7.B(1).'
            result[crd]=dict(id='sec-'+crd,name=name,country=CODES.get(office,''),kind=types[0].lower(),
                authority='SEC IAPD',ref=crd,source='https://adviserinfo.sec.gov/firm/summary/'+crd,
                asOf=stamp.isoformat(),basis=basis,site=site(row['Website Address']))
            n+=1
        print('Qualified',n)
        if not n:
            raise ValueError('No matches for '+kind)
    data = sorted(result.values(),key=lambda x:int(x['ref']))
    print('Total',len(data),'kinds',Counter(r['kind'] for r in data),'countries',len({r['country'] for r in data}-{''}),'websites',sum(bool(r['site']) for r in data))
    new = RAW/'sec.json.tmp'
    new.write_text('[\n'+',\n'.join(json.dumps(item,ensure_ascii=False,separators=(',',':')) for item in data)+'\n]\n')
    new.replace(OUT)


if __name__ == '__main__':
    main()
