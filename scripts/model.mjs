// Illustrative scenario only. Revenue accrues over the month using the average active balance.
const options={new:150,churn:0.03,solo:0,mix:0.25,variable:0.2,fixed:3000,conversion:0.01,delay:0}
for(const flag of process.argv.slice(2)){
  const [key,value,...extra]=flag.replace(/^--/,'').split('=')
  if(!Object.hasOwn(options,key)||!value?.trim()||extra.length||!Number.isFinite(+value)||+value<0) throw Error('Unknown or invalid input '+flag)
  options[key]=+value
}
for(const key of ['churn','solo','mix','variable','conversion'])if(options[key]>1)throw Error('Fraction required: '+key)
const combined=options.solo+options.mix
if(combined>1)throw Error('Solo (--solo) and Studio (--mix) shares cannot exceed 1 in total. Use --solo=1 --mix=0 for Solo only.')
if(!options.conversion || options.delay>12 || !Number.isInteger(options.delay))throw Error('Invalid delay or conversion')
const price=19*options.solo+99*(1-combined)+249*options.mix
let active=0,revenue=0,unitActive=0,unitRevenue=0
const rows=[]
for(let m=1;m<=12;m++){
  // One incremental signup per selling month, independent of the illustrated --new count.
  const salesOpen=m>options.delay
  const unitNext=unitActive*(1-options.churn)+(salesOpen?1:0)
  unitRevenue+=(unitActive+unitNext)*0.5*price
  unitActive=unitNext
  const paid=salesOpen?options.new:0
  const next=active*(1-options.churn)+paid
  const earned=(active+next)*0.5*price
  active=next
  revenue+=earned
  rows.push({month:m,visits:Math.ceil(paid/options.conversion),new:paid,paid:Math.round(active),MRR:Math.round(active*price),
    revenue:Math.round(earned),YTD:Math.round(revenue),preTaxYTD:Math.round(revenue*(1-options.variable)-m*options.fixed)})
}
console.log('2027 hypothetical USD model',options)
console.log('Blended monthly price $'+price.toFixed(2))
const required=(goal,perSignup)=>perSignup>0?Math.ceil(goal/perSignup):'unreachable'
console.log('New paid workspaces required each selling month for $1M annual revenue:',required(1e6,unitRevenue))
console.log('New paid workspaces required each selling month for $1M pre-tax profit:',required(1e6+12*options.fixed,unitRevenue*(1-options.variable)))
console.table(rows)
