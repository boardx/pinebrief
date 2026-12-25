"""Import reviewed manager entries from three public trade associations."""
import html, json, re, sys, subprocess, unicodedata
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / '.local/registry/latam'
RAW.mkdir(exist_ok=True, parents=True)
DATA = ROOT / 'research/registry'
urls = {'ABVCAP': ('abvcap.html', 'https://abvcap.com.br/sobre/membros/'),
        'ARCAP': ('arcap-complete.html', 'https://arcap.org/miembros/'),
        'ACVC': ('acvc-members.html', 'https://acvc.cl/miembros/socios/')}
sources, dates, records = {}, {}, []
for authority, (filename, url) in urls.items():
    p = RAW / filename
    if '--offline' not in sys.argv:
        tmp = p.with_suffix('.part')
        subprocess.run(['curl','-fsS','--proto','=https','--max-time','160',url,'-o',str(tmp)],check=True)
        if '</html>' not in tmp.read_text().lower():
            raise ValueError('Incomplete directory')
        tmp.replace(p)
    sources[authority] = p.read_text()
    dates[authority] = datetime.fromtimestamp(p.stat().st_mtime,timezone.utc).date().isoformat()

def slug(text):
    return re.sub('[^a-z0-9]+','-',unicodedata.normalize('NFKD',text.lower()).encode('ascii','ignore').decode()).strip('-')

def add(authority, name, kind, basis, site='', source=''):
    records.append(dict(id='latam-'+authority.lower()+'-'+slug(name),name=name,country='',kind=kind,
        authority=authority,ref=name,source=source or urls[authority][1],asOf=dates[authority],basis=basis,
        site=site if site.startswith('https://') else ''))

# Reviewed allowlists exclude other membership classes, ambiguous entities and
# previously indexed SEC advisers. Never infer managers from a company suffix.
br = sources['ABVCAP'].split('Conheça nossos Associados Gestores ')[1].split('<ul>')[1].split('</ul>')[0]
domains = set('''10b.com.br 23scapital.com 2bcapital.com.br aheadventures.com.br alaofbrasil.com.br angrapartners.com.br anteragr.com.br aqua.capital archcapital.com.br arenainvestimentos.com.br austercap.com boldtcapital.com bossainvest.com x8invest.ventures bridgeone.cc brzinvestimentos.com.br casaforteinvestimentos.com.br cedrocapital.com confrapar.com.br crescera.com crp.com.br dnacapital.com domo.vc fircapital.com forscapital.com.br fundepar.com.br futurum.capital g5partners.com galapagoscapital.com genialgestao.com.br indicatorcapital.com investtech.com.br ipo.ventures kaeteinvestimentos.com.br kinea.com.br kptl.com.br ladcapital.com.br lass.capital lazulipartners.com.br leblonequities.com.br movinvestimentos.com.br mswcapital.com.br nebraskacapital.com.br oriacapital.com.br portcapital.com.br qlzasset.com.br quartzocapital.com.br raio.vc rise.investments shiftcapital.com.br starboardasset.com.br suestecapital.com.br treecorpinvest.com triaxiscapital.com trivellainvestimentos.com.br visionbrazil.com volpecapital.com voxcapital.com.br'''.split())
for site, label in re.findall(r'<li><a href="([^"]+)"[^>]*>([^<]+)</a></li>',br):
    domain=site.split('/')[2].removeprefix('www.')
    name=html.unescape(label).strip()
    if domain in domains and not name.startswith(('Mantiq','Matterhorn')):
        domains.remove(domain)
        add('ABVCAP',name,'private','Listed by ABVCAP as a discretionary manager of third-party alternative investment capital.',site)

ar=sources['ARCAP']
for start,end,kind,vertical,entries in [
 ('Miembros del Vertical Capital Privado','Miembros del Vertical Capital Emprendedor','pe','private equity',
  'Alba|Faro Equity Partners|Lucens|Mount Olivia Partners|Netherwoods Capital|Pegasus|Polarix Group|Ventus|Windy Ventures'),
 ('Miembros del Vertical Capital Emprendedor','Miembros del vertical de Capital Semilla','vc','venture capital',
  'Criteria|Cygnus|VX Ventures|NXTP Ventures|Puerto Asis'),
 ('Miembros del vertical de Capital Semilla','Proveedores de servicio</','vc','seed capital',
  'Air Capital|CITES|Galicia Ventures|Kamay Ventures|Pampa Start|Shefa|Xeibo Ventures|Alina VC|Innventure|Murchison Ventures|Xperiment|Embarca|Globant Ventures|BYX Ventures|EWA Capital|GridX|Kalei|We Partner')]:
    block = ar.split(start)[1].split(end)[0]
    logos = [slug(src.rsplit('/',1)[-1].split('?')[0]).replace('-','') for src in re.findall(r'<img [^>]*src="([^"]+)"',block)]
    for name in entries.split('|'):
        if any(slug(name).replace('-','') in image for image in logos):
            add('ARCAP',name,kind,'Listed in the '+vertical+' investment section of the ARCAP member directory.')

cl=sources['ACVC'].split('NUESTROS SOCIOS')[1]
for entry in '''agunsa-lab Agunsa Lab
araucaria-venture Araucaria Venture
banchile Banchile
beagle-ventures Beagle Ventures
bice-ventures BICE Ventures
chile-global-ventures ChileGlobal Ventures
chile-ventures Chile Ventures
cmpc-ventures CMPC Ventures
consorcio Consorcio
el-coihue El Coihue
copec-wind-ventures Copec Wind Ventures
falabella Falabella
devlabs Devlabs
fen FEN
fynsa Fynsa
krealo Krealo
invexor Invexor
manutara-ventures Manutara Ventures
orden-capital Orden Capital
screen Screen
sdk Sudamerik
sudlich-capital Sudlich Capital
tantauco Tantauco
taram-capital Taram Capital
weboost WeBoost'''.splitlines():
    key,name=entry.split(' ',1)
    page='https://acvc.cl/miembros/'+key+'/'
    if 'href="'+page+'"' in cl:
        add('ACVC',name,'private','ACVC lists this member under startup investors spanning venture capital, corporate venture and family offices.',source=page)

if len(records)<80 or len({r['id'] for r in records})!=len(records):
    raise ValueError('Unexpected directory structure or duplicate manager')
(DATA/'latam.json').write_text('[\n'+',\n'.join(json.dumps(r,ensure_ascii=False,separators=(',',':')) for r in records)+'\n]\n')
for key in urls:
    print(key, dates[key],sum(r['authority']==key for r in records))
