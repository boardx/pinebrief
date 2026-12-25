"""Build the UK identity index. Only names, company numbers, filing evidence.
Use --refresh to download a new snapshot, preserving every prior complete file."""
import argparse,csv,datetime,io,json,pathlib,re,sys,zipfile,subprocess
root=pathlib.Path(__file__).resolve().parents[1]
cache=root/'.local/registry/uk'
cache.mkdir(exist_ok=True,parents=True)
base='https://download.companieshouse.gov.uk/'
parser=argparse.ArgumentParser()
parser.add_argument('--refresh',action='store_true')
args=parser.parse_args()
def get(url,target):
    subprocess.run(['curl','-fsS','--max-time','1800','--continue-at','-',url,'-o',str(target)],check=True)
if args.refresh:
    manifest=subprocess.check_output(['curl','-fsS','--max-time','30',base+'en_output.html']).decode()
    url=re.search(r'href="(BasicCompanyDataAsOneFile-[\d-]+\.zip)"',manifest).group(1)
    archive=cache/url
    if not zipfile.is_zipfile(archive):get(base+url,archive)
else:
    archive=max(list(cache.glob('*.zip')),key=lambda f:f.stat().st_mtime)
dest=root/'research/registry/uk.json'
rows={}
counts={}
def bump(label):counts[label]=counts.get(label,0)+1
with zipfile.ZipFile(archive) as z:
    csvname,=z.namelist()
    stamp=re.fullmatch(r'BasicCompanyDataAsOneFile-([\d-]+)\.csv',csvname).group(1)
    today=datetime.date.fromisoformat(stamp)
    if today>datetime.datetime.utcnow().date(): raise ValueError('Invalid publication date')
    with z.open(csvname) as data:
        header=[k.strip() for k in next(csv.reader([data.readline().decode('utf-8-sig')]))]
        if header[26]!='SICCode.SicText_1':raise ValueError('Header changed')
        # Full archive stream to end checks the CRC. Only decode prospective matches.
        for line in data:
            if b'64303' not in line:continue
            try:record=next(csv.reader([line.decode('utf8')],strict=True))
            except (csv.Error,UnicodeDecodeError):continue
            if len(record)!=len(header):continue
            r=dict(zip(header,record))
            if not r['SICCode.SicText_1'].startswith('64303 - Activities of venture and development capital companies'):continue
            bump('firstSIC')
            if r['CompanyStatus']!='Active' or r['DissolutionDate'].strip():continue
            bump('active')
            if r['Accounts.AccountCategory'].strip().upper() in ['DORMANT','DORMANT COMPANY','NO ACCOUNTS FILED - DORMANT']:continue
            if any(r['SICCode.SicText_'+str(i)].startswith(('99999','74990')) for i in (2,3,4)):continue
            bump('nonDormant')
            def overdue(key):
                return bool(r[key]) and datetime.datetime.strptime(r[key],'%d/%m/%Y').date()<today
            if overdue('Accounts.NextDueDate') or overdue('ConfStmtNextDueDate'):continue
            bump('current')
            name,ref=r['CompanyName'].strip(),r['CompanyNumber'].strip()
            # Skip obvious vehicles rather than treating them as management firms.
            if re.search(r'\b(?:SPV|S\.P\.V|NOMINEES?|CARRY|FEEDER|TRUSTEE|GP|GENERAL PARTNER|EMPLOYEE BENEFIT|IN LIQUIDATION|DORMANT)\b|\bFUND [IVX0-9]+\b',name,re.I):continue
            if not name or not re.fullmatch('[A-Z0-9]{8}',ref) or ref in rows:continue
            rows[ref]=dict(id='uk-'+ref.lower(),name=name,country='GB',kind='vc',authority='Companies House',ref=ref,source='https://find-and-update.company-information.service.gov.uk/company/'+ref,asOf=stamp,basis='Active UK company declaring venture and development capital as first SIC 64303. Self-classification only.',site='')
if len(rows)<500:sys.exit('UK source format/coverage changed. No replacement.')
print(stamp,counts,'kept',len(rows))
out=dest.with_suffix('.tmp')
out.write_text('[\n'+',\n'.join(json.dumps(r,ensure_ascii=False,separators=(',',':'))for r in rows.values())+'\n]\n')
out.replace(dest)
