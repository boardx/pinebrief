import {mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'

const evidenceDir = new URL('../research/investors/', import.meta.url)
const outputDir = new URL('../.local/', import.meta.url)
const countries = new Intl.DisplayNames(['zh-Hans'], {type:'region',fallback:'none'})
const types = {
  vc:'风险投资', angel:'个人天使投资人', network:'天使投资网络', accelerator:'加速器', corporate:'企业投资',
  impact:'影响力投资', family:'家族办公室', public:'公共投资机构', studio:'创业工作室', debt:'债务融资', crowdfunding:'股权或投资众筹',
}
const regions = {
  global:'全球', 'north-america':'北美', latam:'拉丁美洲', europe:'欧洲', mena:'中东和北非',
  africa:'非洲', 'south-asia':'南亚', 'southeast-asia':'东南亚', 'east-asia':'东亚', 'central-asia':'中亚', oceania:'大洋洲',
}
const stages = {idea:'创意期','pre-seed':'种子前轮',seed:'种子轮','series-a':'A 轮','series-b':'B 轮',growth:'成长期'}
const sectors = {
  general:'跨行业', software:'软件', ai:'人工智能', fintech:'金融科技', health:'医疗健康', climate:'气候科技',
  deeptech:'前沿科技', consumer:'消费', commerce:'电商及交易平台', education:'教育', food:'食品与农业',
  hardware:'硬件', logistics:'物流', web3:'Web3', media:'媒体',
}
const access = {apply:'官网申请入口',contact:'官网联系渠道',intro:'须引荐',info:'公开资料，受理情况待确认'}
const join = items => items.join('、')
function label(map,key) {
  if (!Object.hasOwn(map,key)) throw Error('Unknown investor label '+key)
  return map[key]
}

// Quoting alone cannot prevent spreadsheet formula evaluation. Treat every
// string as text, including full-width operators and hidden leading controls.
export function csvField(value) {
  if (value == null) return ''
  if (typeof value === 'number' && Number.isSafeInteger(value) && value>0) return String(value)
  const str=String(value)
  const prefix=/^[\p{White_Space}\p{Cc}\p{Cf}]*[=+@-]/u.test(str.normalize('NFKC')) || /^[\r\n\t]/.test(str)
  return '"' + (prefix ? "'" : '') + str.replaceAll('"','""') + '"'
}

const header = [
  '投资机构或个人','类别','目标地区与国家（并集）','单列国家及地区代码','融资阶段','行业方向',
  '投资偏好','申请条件与注意事项','单笔投资币种','单笔下限（原币）','单笔上限（原币）','金额口径（中英）',
  '接洽方式','官网入口（请核对是否受理）','公开人物及职位','投资依据','金额依据','人物资料链接（按人物顺序）',
  '补充证据链接','资料核对日期（UTC）','投资偏好（英文）','申请条件与注意事项（英文）','记录编号',
]
function columns(r) {
  const geography=[...r.markets.map(code=>label(regions,code)),...r.countries.map(code=>countries.of(code)??code)]
  return [
    r.name,label(types,r.type),join(geography)||'待核实',join(r.countries),
    join(r.stages.map(code=>label(stages,code)))||'待核实',join(r.sectors.map(code=>label(sectors,code)))||'待核实',
    r.focusZh,r.constraintZh,r.check?.currency,r.check?.min,r.check?.max,r.check?(r.check.noteZh+' '+r.check.note):'',
    label(access,r.access),r.route,r.people.map(p=>p.name+'（'+p.role+'）').join('、'),
    r.source,r.check?.url,r.people.map(p=>p.url).join('\r\n'),(r.evidence??[]).join('\r\n'),
    r.checked,r.focus,r.constraint,r.id,
  ]
}
export function renderCsv(rows) {
  return '\uFEFF'+[header,...rows.map(columns)].map(row=>row.map(csvField).join(',')).join('\r\n')+'\r\n'
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
  const rows=readdirSync(evidenceDir).filter(file=>file.endsWith('.json')).sort().flatMap(file=>
    JSON.parse(readFileSync(new URL(file,evidenceDir),'utf8')))
  if(!rows.length || new Set(rows.map(row=>row.id)).size!==rows.length)throw Error('Empty or duplicate investor records')
  const csv=renderCsv(rows)
  mkdirSync(outputDir,{recursive:true})
  const file=new URL('investor-research.csv',outputDir)
  const temp=new URL('investor-research-'+process.pid+'.tmp',outputDir)
  writeFileSync(temp,csv,{encoding:'utf8',mode:0o600})
  renameSync(temp,file)
  console.log('Exported '+rows.length+' investor records to .local/investor-research.csv')
}
