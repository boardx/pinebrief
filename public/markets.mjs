// ISO 3166-1 alpha-2 markets and areas. Geographic baseline: UN M49
// https://unstats.un.org/unsd/methodology/m49/overview/
// Search groupings describe investment reach only. Mexico is also in LatAm,
// Cyprus is grouped with Europe, and North Africa belongs to both Africa and MENA.
const codes = s => Object.freeze(s.split(' '))
const northAfrica = 'DZ EG EH LY MA SD TN'
export const regions = Object.freeze({
  'north-america': codes('BM CA GL MX PM US'),
  latam: codes('AG AI AR AW BB BL BO BQ BR BS BV BZ CL CO CR CU CW DM DO EC FK GD GF GP GS GT GY HN HT JM KN KY LC MF MQ MS MX NI PA PE PR PY SR SV SX TC TT UY VC VE VG VI'),
  europe: codes('AD AL AT AX BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SJ SK SM UA VA'),
  mena: codes(northAfrica + ' AE BH IL IQ IR JO KW LB OM PS QA SA SY TR YE'),
  africa: codes(northAfrica + ' AO BF BI BJ BW CD CF CG CI CM CV DJ ER ET GA GH GM GN GQ GW IO KE KM LR LS MG ML MR MU MW MZ NA NE NG RE RW SC SH SL SN SO SS ST SZ TD TF TG TZ UG YT ZA ZM ZW'),
  'south-asia': codes('AF BD BT IN LK MV NP PK'),
  'southeast-asia': codes('BN ID KH LA MM MY PH SG TH TL VN'),
  'east-asia': codes('CN HK JP KP KR MN MO TW'),
  'central-asia': codes('KG KZ TJ TM UZ'),
  oceania: codes('AS AU CC CK CX FJ FM GU HM KI MH MP NC NF NR NU NZ PF PG PN PW SB TK TO TV UM VU WF WS'),
})

// The current taxonomy has no South Caucasus or Antarctica region. Direct
// market selection still works without guessing the scope of a fund.
export const countries = Object.freeze([...new Set([...Object.values(regions).flat(), 'AM', 'AZ', 'GE', 'AQ'])].sort())
const countrySet = new Set(countries)
const names = {
  global: ['Global', '全球'],
  'north-america': ['North America', '北美'],
  latam: ['Latin America & Caribbean', '拉美和加勒比'],
  europe: ['Europe', '欧洲'],
  mena: ['Middle East & North Africa', '中东和北非'],
  africa: ['Africa', '非洲'],
  'south-asia': ['South Asia', '南亚'],
  'southeast-asia': ['Southeast Asia', '东南亚'],
  'east-asia': ['East Asia', '东亚'],
  'central-asia': ['Central Asia', '中亚'],
  oceania: ['Oceania', '大洋洲'],
}
const labels = ['en', 'zh-Hans'].map(language => {
  const full = new Intl.DisplayNames(language, { type: 'region' })
  const short = new Intl.DisplayNames(language, { type: 'region', style: 'short' })
  return new Map(countries.map(code => [code, (['HK', 'MO'].includes(code) ? short : full).of(code)]))
})

export function marketName(code, zh = false) {
  const locale = zh ? 1 : 0
  if (Object.hasOwn(names, code)) return names[code][locale]
  return labels[locale].get(code) ?? (typeof code === 'string' ? code : '')
}

export function territory(record, code) {
  if (!code) return 'all'
  if (code !== 'global' && !countrySet.has(code) && !Object.hasOwn(regions, code)) return 'outside'
  const selected = Array.isArray(record?.countries) ? record.countries.filter(c => countrySet.has(c)) : []
  const markets = Array.isArray(record?.markets) ? record.markets : []
  const wide = markets.filter(m => Object.hasOwn(regions, m))
  if (selected.includes(code) || wide.includes(code)) return 'exact'
  if (wide.some(m => regions[m].includes(code))) return 'region'
  if (markets.includes('global')) return 'global'
  if (!selected.length && !wide.length) return 'unknown'
  // A narrower mandate is relevant to a regional search only within its own
  // boundaries. Never expand a single listed market to its neighbours.
  if (Object.hasOwn(regions, code)) {
    const area = regions[code]
    if (selected.some(c => area.includes(c)) ||
        wide.some(m => regions[m].some(c => area.includes(c)))) return 'subset'
  }
  return 'outside'
}
