"""Build Pinebrief's East Asian open registry snapshot. Python 3 standard library."""
from pathlib import Path
from zipfile import ZipFile
from collections import Counter
from xml.etree import ElementTree as ET
import argparse, csv, datetime as dt, hashlib, json, re, subprocess, unicodedata
from urllib.parse import urlencode, quote

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / '.local/registry/east'
BASE.mkdir(parents=True, exist_ok=True)
DEST = ROOT / 'research/registry/east.json'


def rows(stem):
    """Only the first sheet is used. Source uses shared strings and blank cells."""
    with ZipFile(BASE / (stem + '.xlsx')) as file:
        ns = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
        strings = [''.join(t.text or '' for t in [*item.findall(ns+'t'), *item.findall(ns+'r/'+ns+'t')])
                   for item in ET.fromstring(file.read('xl/sharedStrings.xml'))]
        with file.open('xl/worksheets/sheet1.xml') as sheet:
            for _, row in ET.iterparse(sheet):
                if row.tag != ns+'row':
                    continue
                record = {}
                for c in row.findall(ns+'c'):
                    key = re.sub('[0-9]', '', c.get('r'))
                    value = c.findtext(ns+'v', '')
                    if c.get('t') == 's' and value:
                        value = strings[int(value)]
                    if value:
                        record[key] = value.strip()
                row.clear()
                if record:
                    yield record


FSA = 'https://www.fsa.go.jp/menkyo/menkyoj/tokurei'
MOEA = 'https://data.gov.tw/dataset/'
TW = {
    'twvc': ('179572', '3A16C1A7-F4FF-4194-8534-E7547B0EADDB', 'H202010', 'vc', '創業投資|創投|天使投資'),
    'twpe': ('179566', '9AB2A4C1-5A07-415D-BC8B-618061E53097', 'H204010', 'pe', '私募股權投資'),
}


TIPS = 'https://www.data.go.kr/data/15048987/fileData.do'


def tips_download():
    # Follow the official public download control. Never proceed with a
    # restricted, ambiguous, or verification-required response.
    def submit(path, fields):
        return json.loads(subprocess.check_output([
            'curl','-fsS','--max-time','45','https://www.data.go.kr'+path,
            '--data',urlencode(fields)]))

    html = subprocess.check_output(['curl','-fsS','--max-time','60',TIPS]).decode('utf-8')
    match = re.search(r"fn_fileDataDown\('15048987', '(uddi:[0-9a-f-]+)', '','1', '1'\)", html)
    if not match or '창업진흥원_TIPS 프로그램 운영사 정보' not in html:
        raise ValueError('Korean government file link changed')
    detail = '/tcs/dss/selectFileDataDownload.do'
    info = submit(detail,dict(publicDataDetailPk=match[1],publicDataPk='15048987',
                              atchFileId='',fileDetailSn='1',publicDataTyCode='PR0051',url=detail))
    if info.get('status') is not True:
        raise ValueError('Portal download unavailable')
    params = {k:info[k] for k in ('atchFileId','fileDetailSn')}
    if submit('/cmm/cmm/check-limit.json',params).get('needCaptcha') is not False:
        raise ValueError('Portal requires verification. Stopping refresh.')
    params['dataNm'] = info['dataSetFileDetailInfo']['dataNm']
    url = 'https://www.data.go.kr/cmm/cmm/fileDownload.do?'+urlencode(params,quote_via=quote)
    temp = BASE/'tips.part'
    subprocess.run(['curl','-fsS','--max-time','60',url,'-o',str(temp)],check=True)
    if not temp.read_bytes().decode('cp949').startswith('번호,운영사,'):
        raise ValueError('Unexpected KISED CSV')
    temp.replace(BASE/'tips.csv')


def download():
    sources = {k+'.xlsx': FSA+'/'+k+'.xlsx' for k in ('011','012','021','03')}
    sources.update({k+'.csv': 'https://data.gcis.nat.gov.tw/od/file?oid='+v[1] for k,v in TW.items()})
    for name,url in sources.items():
        path = BASE / name
        tmp = path.with_suffix('.part')
        subprocess.run(['curl','--proto','=https','--proto-redir','=https','-fsSL',
                        '--max-time','120','--retry','1',url,'-o',str(tmp)],check=True)
        tmp.replace(path)
    tips_download()


def norm(v):
    return re.sub(r'\s+', ' ', unicodedata.normalize('NFKC', v)).strip()


def japanese_date(value):
    m = re.fullmatch(r'令和(\d+)年(\d+)月(\d+)日現在', norm(value))
    if not m:
        raise ValueError('Unexpected FSA as-of cell')
    y,m,d=map(int,m.groups())
    return dt.date(y+2018,m,d).isoformat()


def website(v):
    # Exclude query strings, multiple links, personal profiles, and non-HTTPS URLs.
    if not re.fullmatch(r'https://(?:[a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}(?:/[a-zA-Z0-9_.~/-]*)?',v):
        return ''
    if re.search('linkedin|facebook|twitter|instagram|youtu.be|note.com|x.com/',v,re.I):
        return ''
    return v


def jp():
    lists = {k:list(rows(k)) for k in ['011','012','021','03']}
    when = {k:japanese_date(next(iter(v[0].values()))) for k,v in lists.items()}
    date = when['011']
    if date != when['012'] or min(when['021'], when['03']) < date:
        raise ValueError('FSA roster dates inconsistent')
    if 'JCN' not in lists['011'][5]['C'] or 'investment' not in lists['011'][5]['H']:
        raise ValueError('FSA columns changed')
    banned = {norm(r.get(c,'')) for k in ('021','03') for r in lists[k] for c in ('A','B')}
    classes = {'ベンチャー・ファンド':'vc','venture fund':'vc','バイアウト・ファンド':'pe','buyout fund':'pe','buyout funds':'pe'}
    kinds = {}
    for r in lists['012'][5:]:
        kind = classes.get(norm(r.get('F','')).lower())
        if not kind or not re.search('運用|investment management', norm(r.get('H','')), re.I):
            continue
        if not r.get('D','').strip(' ―-') or not r.get('G','').strip(' ―-'):
            continue
        # Join disclosures by the precise notifier name and bureau, not the fund.
        key = (r.get('B'),r.get('C'))
        kinds.setdefault(key,set()).add(kind)
    for r in lists['011'][6:]:
        ref = r.get('C','')
        name = norm(r.get('B',''))
        k = kinds.get((r.get('B'),r.get('D')))
        if not k or r.get('H')!='○' or r.get('Q')!='―' or not re.fullmatch('[0-9]{13}',ref):
            continue
        if not r.get('I','').strip(' ―-') or ref in banned or name in banned:
            continue
        # No individual names or joint filings. Drop numbered, single-deal and GP vehicles.
        forms = '株式会社|合同会社|有限会社|一般社団法人|一般財団法人'
        if len(re.findall(forms,name))!=1 or not re.search('^(?:'+forms+')|(?:'+forms+')$',name):
            continue
        if re.search(r'[,、;()/【】]|\d|事業組合|ジェンパー|GP$|GP(?:株式|合同)会社|特別目的|匿名組合|投資事業有限責任|有限責任事業|SP[CV]|ファンド(?:株式会社|合同会社)?$', name,re.I):
            continue
        if re.search('フェムトグロース・|NMC(フォー|ファイブ)|NSSK-VV|エスエヌアール・テン|特定事業合同会社', name):
            continue
        kind = 'vc' if 'vc' in k else 'pe'
        title = 'venture' if kind=='vc' else 'buyout'
        yield dict(id='jp-fsa-'+ref,name=name,country='JP',kind=kind,authority='Japan FSA',ref=ref,
                   source=FSA+'.html',asOf=date,basis='FSA List I corporate notifier reporting investment management of a '+title+' fund.',
                   site=website(r.get('K','')))


def tw():
    for stem,(page,_,category,kind,scope) in TW.items():
        with (BASE/(stem+'.csv')).open(encoding='utf-8-sig',newline='') as f:
            for r in csv.DictReader(f):
                ref,name = r['統一編號'],r['公司名稱'].strip()
                if r['公司狀態']!='核准設立' or not re.fullmatch('[0-9]{8}',ref):
                    continue
                # Classification comes from the MOEA business code. As a second
                # restriction require a specialized legal title rather than a
                # general operating company with an ancillary registered activity.
                match=re.fullmatch('(.+?)(?:'+scope+')(股份)?有限公司',name)
                if not match:
                    continue
                if re.search(r'[0-9０-９壹貳參肆伍陸柒捌玖拾]|第|[一二三四五六七八九十][期號]|鳳凰十創新|益創[一二]|基金|管理|顧問|有限合夥|特殊目的', match[1]):
                    continue
                capital = r['實收資本額'] if match[2] else r['資本總額']
                if int(capital.strip() or 0)<=0:
                    continue
                date = dt.datetime.strptime(r['產製日期'][:8],'%Y%m%d').date().isoformat()
                label = 'venture capital' if kind=='vc' else 'private equity'
                yield dict(id='tw-moea-'+ref,name=name,country='TW',kind=kind,authority='Taiwan MOEA',ref=ref,
                           source=MOEA+page,asOf=date,basis='Approved company registration in '+category+' ('+label+'), with a matching specialist legal name and positive capital.',site='')


def kr():
    # These Korean operator names overlap established profiles in Pinebrief.
    excluded = {'소풍벤처스','앤틀러코리아','500글로벌매니지먼트코리아'}
    with (BASE/'tips.csv').open(encoding='cp949',newline='') as file:
        reader = csv.DictReader(file)
        if reader.fieldnames != ['번호','운영사','전문투자분야','지역','데이터 기준일']:
            raise ValueError('Unexpected TIPS schema')
        for r in reader:
            name = norm(r['운영사'])
            if not name or not r['전문투자분야'] or not r['지역'] or name in excluded:
                continue
            date = dt.date.fromisoformat(r['데이터 기준일']).isoformat()
            slug = hashlib.sha256(name.replace(' ','').encode('utf-8')).hexdigest()[:16]
            yield dict(id='kr-tips-'+slug,name=name,country='KR',kind='accelerator',
                       authority='KISED TIPS',ref='15048987-'+date.replace('-','')+'-'+r['번호'],
                       source=TIPS,asOf=date,basis='KISED lists this organization as a TIPS startup investment and incubation operator.',site='')


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--download',action='store_true')
    args=ap.parse_args()
    if args.download:
        download()
    data={}
    names=set()
    for record in [*jp(),*tw(),*kr()]:
        key=(record['country'],norm(record['name']).casefold().replace(' ',''))
        if record['id'] in data or key in names:
            continue
        if dt.date.fromisoformat(record['asOf'])>dt.datetime.now(dt.timezone.utc).date():
            raise ValueError('Unexpected future data')
        names.add(key)
        data[record['id']]=record
    stats=Counter((r['country'],r['kind']) for r in data.values())
    if len(data)<700 or stats[('JP','vc')]<250 or stats[('TW','vc')]<200 or stats[('KR','accelerator')]<80:
        raise RuntimeError('Potential source schema change: '+str(stats))
    print(len(data),stats,'sites:',sum(bool(r['site']) for r in data.values()))
    DEST.write_text(json.dumps([data[i] for i in sorted(data)],ensure_ascii=False,indent=2)+'\n',encoding='utf8')


if __name__=='__main__':
    main()
