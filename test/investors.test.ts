import test from 'node:test'
import assert from 'node:assert/strict'
import {readdirSync,readFileSync} from 'node:fs'
import {csvField,renderCsv} from '../scripts/export-investors.mjs'

type Investor={
  id:string,name:string,type:string,markets:string[],countries:string[],stages:string[],sectors:string[],
  focus:string,focusZh:string,constraint:string,constraintZh:string,
  check:null|{currency:string,min:number|null,max:number|null,url:string,note:string},
  source:string,route:string,access:string,people:{name:string,role:string,url:string}[],
  checked:string,evidence?:string[]
}
const directory=new URL('../research/investors/',import.meta.url)
const files=readdirSync(directory).filter(file=>file.endsWith('.json')).sort()
const groups=files.map(file=>({file,rows:JSON.parse(readFileSync(new URL(file,directory),'utf8')) as Investor[]}))
const rows=groups.flatMap(g=>g.rows)
const today=new Date().toISOString().slice(0,10)
const kinds='vc angel network accelerator corporate impact family public studio debt crowdfunding'.split(' ')
const regions='global north-america latam europe mena africa south-asia southeast-asia east-asia central-asia oceania'.split(' ')
const rounds='idea pre-seed seed series-a series-b growth'.split(' ')
const industries='general software ai fintech health climate deeptech consumer commerce education food hardware logistics web3 media'.split(' ')
const currencies=new Set(Intl.supportedValuesOf('currency'))
const countries=new Intl.DisplayNames('en',{type:'region',fallback:'none'})

function text(value:unknown,path:string){
  assert.ok(typeof value==='string'&&value.trim()===value&&value.length>0,path)
  assert.ok(!/\p{Cc}/u.test(value),path+' contains control characters')
}
function link(value:string,path:string){
  text(value,path)
  assert.match(value,/^https:\/\/[^\s\\]+$/u,path)
  const u=new URL(value)
  assert.ok(u.hostname.includes('.')&&!u.username&&!u.password&&!u.port,path)
  assert.doesNotMatch(u.hostname,/(?:^|\.)(?:example\.(?:org|net|com)|localhost|invalid|test|local)$|^\d+\.\d+\.\d+\.\d+$/i,path)
}
function list(values:string[],path:string,allowed?:string[]){
  assert.ok(Array.isArray(values),path)
  assert.equal(values.length,new Set(values).size,path+' duplicate')
  for(const item of values){
    text(item,path)
    if(allowed)assert.ok(allowed.includes(item),path+' unknown value '+item)
  }
}
function shape(value:object,required:string,optional=''){
  assert.ok(value&&typeof value==='object'&&!Array.isArray(value))
  const expected=required.split(' ')
  for(const key of expected)assert.ok(Object.hasOwn(value,key),'Missing '+key)
  for(const key of Object.keys(value))assert.ok(expected.includes(key)||optional.split(' ').includes(key),'Unexpected '+key)
}

test('all investor research regions are present and records have unique IDs and names',()=>{
  for(const group of ['americas','asia','east','europe','global','individuals','mea'])assert.ok(files.includes(group+'.json'),group)
  for(const {file,rows} of groups)assert.ok(Array.isArray(rows)&&rows.length>0,file)
  assert.ok(rows.some(r=>r.type==='angel')&&rows.some(r=>r.type!=='angel'))
  assert.ok(rows.some(r=>r.markets.includes('global')))
  list(rows.map(r=>r.id),'investor ID')
  list(rows.map(r=>r.name.normalize('NFKC').toLowerCase().replace(/\s+/g,' ')),'investor name')
})

for(const {file,rows} of groups)test(file+' follows the bilingual investor evidence contract',()=>{
  for(const row of rows){
    const id=file+'/'+row.id
    shape(row,'id name type markets countries stages sectors focus focusZh constraint constraintZh check source route access people checked','evidence partialStage')
    for(const key of ['id','name','focus','constraint','focusZh','constraintZh','checked'] as const)text(row[key],id+'.'+key)
    assert.match(row.id,/^[a-z0-9]+(?:-[a-z0-9]+)*$/,id)
    assert.match(row.focusZh,/\p{Script=Han}/u,id+' focusZh')
    assert.match(row.constraintZh,/\p{Script=Han}/u,id+' constraintZh')
    const words=row.focus.split(/\s+/).length
    assert.ok(words>=10&&words<=24,id+' focus length '+words)
    assert.match(row.checked,/^\d{4}-\d{2}-\d{2}$/,id)
    const date=Date.parse(row.checked)
    assert.ok(Number.isFinite(date)&&new Date(date).toISOString().slice(0,10)===row.checked&&row.checked<=today,id+' checked')
    assert.ok(kinds.includes(row.type),id+' type')
    assert.ok(['apply','contact','intro','info'].includes(row.access),id+' access')
    list(row.markets,id+' markets',regions)
    list(row.stages,id+' stages',rounds)
    list(row.sectors,id+' sectors',industries)
    list(row.countries,id+' countries')
    for(const code of row.countries){
      assert.match(code,/^[A-Z]{2}$/,id)
      assert.ok(code!=='ZZ'&&countries.of(code)&&new Intl.Locale('en-'+code).region===code,id+' country '+code)
    }
    link(row.source,id+' source')
    link(row.route,id+' route')
    if(row.evidence!==undefined){
      list(row.evidence,id+' evidence')
      assert.ok(row.evidence.length<=3,id+' evidence')
      for(const url of row.evidence)link(url,id+' evidence')
    }
    if(row.check!==null){
      shape(row.check,'currency min max url note noteZh','indicative')
      const {currency,min,max,url,note}=row.check
      assert.ok(currencies.has(currency),id+' currency')
      assert.ok(min!==null||max!==null,id+' missing amount')
      for(const value of [min,max])if(value!==null)assert.ok(Number.isSafeInteger(value)&&value>0,id+' amount')
      if(min!==null&&max!==null)assert.ok(min<=max,id+' inverted range')
      link(url,id+' amount citation')
      text(note,id+' amount note')
    }
    assert.ok(Array.isArray(row.people),id+' people')
    list(row.people.map(p=>p.name.toLowerCase()),id+' people')
    for(const person of row.people){
      shape(person,'name role url')
      text(person.name,id+' name')
      text(person.role,id+' role')
      link(person.url,id+' person URL')
    }
  }
})

test('CSV escapes embedded quotes and commas, neutralizes formulas and preserves numeric ranges',()=>{
  assert.equal(csvField('A, "B"'),'"A, ""B"""')
  assert.equal(csvField('two\r\nlines'),'"two\r\nlines"')
  for(const cell of ['=1+1',' +1','-1','@x','\tSUM','\n=1','\u200b=1','＝1','＋1','＠x','－1']){
    assert.equal(csvField(cell),'"'+"'" +cell+'"')
  }
  assert.equal(csvField(null),'')
  assert.equal(csvField(120000),'120000')
})
test('investor CSV includes every official URL, both languages and all people',()=>{
  const csv=renderCsv(rows)
  assert.ok(csv.startsWith('\uFEFF"投资机构或个人"')&&csv.endsWith('\r\n'))
  for(const r of rows){
    const cells=[r.id,r.name,r.focus,r.focusZh,r.constraint,r.constraintZh,r.route,r.source,...r.evidence??[],
      ...r.people.flatMap(p=>[p.name,p.role,p.url]),...(r.check?[r.check.currency,r.check.url,r.check.note]:[])]
    for(const cell of cells)assert.ok(csv.includes(cell.replaceAll('"','""')),r.id+' missing '+cell)
  }
})
