import { investors } from './investors.ts'

type Guide = {
  slug: string
  title: string
  country: string
  place: string
  question: string
  choices: [string, string][]
  exercise: string
  steps: string[]
}

const guides: Guide[] = [
  {
    slug:'us-seed-angels-or-venture-debt', country:'US', place:'United States',
    title:'Seed equity or venture debt for a US startup?',
    question:'A founder with a prototype and a founder with recurring revenue face different financing decisions. Start with what the company can repay.',
    choices:[
      ['precursor-ventures','If you are still testing demand, describe one experiment the next cheque would finance and what evidence would change your product decisions.'],
      ['alliance-of-angels','For a seed equity round, check incorporation first. A customer or operating connection to the Pacific Northwest is worth documenting.'],
      ['lighter-capital','Review this debt option once you can supply customer-level payment history. A signed contract and recurring cash collections tell different stories.']
    ],
    exercise:'Stress-test the cash balance',
    steps:[
      'Separate monthly recurring collections from pilots, hardware setup fees and unsigned contracts. Count distinct paying customers.',
      'Build a monthly cash forecast with and without repayments using the lender’s actual proposed terms. Delay receipts from your biggest customer by 60 days in a third scenario.',
      'If the stressed forecast goes negative before the next product milestone, revisit the amount, timing or financing structure before applying.'
    ]
  },
  {
    slug:'mexico-latam-first-institutional-round', country:'MX', place:'Mexico',
    title:'Raising a first institutional round in Mexico',
    question:'For a Mexican technology startup selling across Latin America, separate current local traction from assumptions about the next country.',
    choices:[
      ['angelhub-mexico','At pre-seed or seed, explain what customers have tried and who on the founding team owns product, sales and operations.'],
      ['maya-capital','If you need a lead investor, show who has already invested and how much of the proposed round is still available.'],
      ['magma-partners','For the investment memo, build a revenue model from customer counts and annual spend. Separate marketplace transaction volume from revenue you retain.']
    ],
    exercise:'Build a market-by-market revenue bridge',
    steps:[
      'Start with one Mexican customer segment. List active customers, revenue per customer and how long a sale takes.',
      'Model an expansion country separately. Replace domestic assumptions about acquisition cost, payments and distribution with local interviews or pilot results.',
      'For example, a 5% fee on $10 million of marketplace volume produces $500,000 in fees before costs. State the currency and explain the fee assumption.'
    ]
  },
  {
    slug:'uk-pre-seed-angel-round', country:'GB', place:'United Kingdom',
    title:'UK pre-seed funding and angel round requirements',
    question:'A UK startup can meet a sector preference and still miss an eligibility rule. Review fundraising history, equity ownership and incorporation before preparing a pitch.',
    choices:[
      ['playfair','Prepare a dated financing history including any previous institutional investors. Identify who could join a co-investment round.'],
      ['cambridge-angels','For a business selling technical products to companies, document who owns the intellectual property and which customer has tested it.'],
      ['angel-academe','Check founder ownership before the new shares are issued. Confirm tax-scheme eligibility with a qualified adviser and budget for the introduction fee.']
    ],
    exercise:'Prepare a one-page eligibility file',
    steps:[
      'List the registered company, where it operates and all prior financing dates and amounts. Highlight financing that still converts into shares.',
      'Show the ownership calculation for each founder and mark who is leading fundraising. Check which denominator each network uses.',
      'If £100,000 were subject to a 5% introduction fee, £5,000 would go to that fee before other costs. Confirm which capital the fee covers.'
    ]
  },
  {
    slug:'nigeria-startup-angels-and-seed-funds', country:'NG', place:'Nigeria',
    title:'Finding angel and seed funding in Nigeria',
    question:'A Nigerian startup with repeat customers can use the same operating data to test three distinct routes to early capital.',
    choices:[
      ['lagos-angel-network','Build a short, shareable pitch with team biographies. Ask how individual commitments are coordinated after screening.'],
      ['firstcheck-africa','At pre-seed or seed, explain the founding team’s operating responsibilities and show how the business addresses demand beyond one pilot.'],
      ['launch-africa','If you are raising before Series A, name the operating milestone that would make the next financing plausible.']
    ],
    exercise:'Measure demand beyond the pilot',
    steps:[
      'Group customers by first paid month. Show how many are still paying after three months and how much cash has actually arrived.',
      'Separate recurring contracts from one-time projects. For each currency, state what you collect from customers and what you owe suppliers.',
      'Connect the raise to a measurable target, such as converting three existing pilots into paying contracts. Assign an owner and a deadline.'
    ]
  },
  {
    slug:'singapore-southeast-asia-seed-investors', country:'SG', place:'Singapore',
    title:'How to compare Singapore seed investors',
    question:'Selling in Southeast Asia, incorporating in Singapore and having a Singapore holding company are separate facts. Different investors care about different ones.',
    choices:[
      ['bansea','At seed or Series A, prepare an operating history and a concrete regional entry plan. A network’s suggested raise size says little about any individual angel’s cheque.'],
      ['cocoon-capital','For an enterprise or deep technology company, check whether your proposed equity structure, lead role and governance terms can work together.'],
      ['monks-hill-capital','A consumer or fintech team already expanding across markets may be closer to growth equity. Check for evidence of market leadership before adding this firm.']
    ],
    exercise:'Draw the proposed financing structure',
    steps:[
      'Label each operating company, the parent entity, the owner of the intellectual property and the entity issuing the new shares.',
      'List every existing convertible instrument and the board seats already allocated. Flag potential conflicts with a proposed lead investor.',
      'Before paying to reorganize, ask which conditions must hold at application and which only apply at closing. Review any restructuring with local counsel.'
    ]
  },
  {
    slug:'india-first-cheque-for-deep-tech', country:'IN', place:'India',
    title:'A first investment for an Indian deep tech startup',
    question:'For an Indian team commercializing research, the first funding conversation should explain what the next technical milestone will prove to a buyer.',
    choices:[
      ['ideaspring-capital','Show the difference between a consulting project and a repeatable product. Identify the buyer and the test that could lead to adoption.'],
      ['all-in-capital','For a pre-seed or seed lead, describe who else is considering the round. Confirm the current investment range directly before assigning a lead allocation.'],
      ['100x-vc','If considering an India SAFE Note, request the current instrument and check conversion scenarios with counsel. Verify the intake process first.']
    ],
    exercise:'Turn a prototype into a funded experiment',
    steps:[
      'Choose a benchmark your buyer cares about, such as false alarms per thousand inspections. Record the incumbent system’s baseline.',
      'Price the prototype, validation run and customer integration separately. Explain what your team will do if the test misses its target.',
      'Name the next commercial decision and the person responsible for it. Label paid deployments, unpaid trials and letters of intent separately.'
    ]
  },
  {
    slug:'hong-kong-seed-funding-greater-bay-area', country:'HK', place:'Hong Kong',
    title:'Hong Kong seed funding for Greater Bay Area teams',
    question:'A Hong Kong incorporation document answers only one location question. Investors can also ask where founders work, research happens and customers buy.',
    choices:[
      ['prd-angels','For a seed round, include a working demonstration, your operating locations and the total capital sought across all investors.'],
      ['jimhang-capital','For a university spinout, document research ownership, licensing rights and which commercial milestone the round would finance.'],
      ['alibaba-hk','For a strategic pitch, identify one integration or distribution experiment and the internal resources required on each side.']
    ],
    exercise:'Create a location and licensing appendix',
    steps:[
      'Map the registered entity, operating teams, development facilities and customer contracts to their actual locations.',
      'List which party controls the research, patents and software. Identify any licence terms still under negotiation.',
      'For each potential investor, highlight the exact regional condition you meet and one point that still needs written clarification.'
    ]
  },
  {
    slug:'uae-seed-funding-mena', country:'AE', place:'United Arab Emirates',
    title:'UAE startup funding for a MENA seed round',
    question:'A UAE headquarters and a regional customer base are separate parts of a fundraising case. Show both when comparing Middle East and North Africa investors.',
    choices:[
      ['shorooq-bedaya','For an idea or pre-seed business, explain the specific problem a founding team can test before a large commercial rollout.'],
      ['raed-ventures','Show where the company is legally based alongside a separate breakdown of customers and revenue by market.'],
      ['plus-vc','For an initial seed investment, use the published form. If you need a new Series A lead, remove this route from that shortlist.']
    ],
    exercise:'Prove the next market is reachable',
    steps:[
      'Prepare one row per market with paying customers, local partners, sales cycle length and customer support requirements.',
      'Separate expansion commitments from exploratory calls. Include the evidence behind the strongest customer commitment.',
      'Tie a tranche of the budget to one local milestone, such as a paid launch through a named distribution channel. Describe what would cause you to stop.'
    ]
  },
  {
    slug:'australia-startup-accelerator-or-angel-round', country:'AU', place:'Australia',
    title:'Accelerator or priced seed round for an Australian startup?',
    question:'An Australian founder testing a concept and a team selling a working prototype may want different investors and different financing terms.',
    choices:[
      ['startmate','Check the cohort calendar and founder availability first. Previous financing can affect the terms offered by the accelerator.'],
      ['melbourne-angels','For a priced seed round, prepare a prototype demonstration and a defensible explanation of how the business could reach break-even.'],
      ['cocoon-capital','For an Australian enterprise technology startup considering an overseas lead, investigate the required structure and governance before spending on legal work.']
    ],
    exercise:'Compare the cost of each path',
    steps:[
      'Write down the next technical or commercial milestone, its expected cost and how much founder time the program would require.',
      'Calculate dilution under the proposed terms. A hypothetical A$120,000 investment at A$1.5 million post-money represents 8% before later dilution.',
      'List existing financing terms and ask how the new investor would treat them. Confirm whether the current intake is an application or an expression of interest.'
    ]
  }
]

const origin = 'https://pinebrief.boardx.us'
const esc = (s:string) => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export const guidePaths:string[] = guides.map(g => '/guides/' + g.slug)

export function founderGuide(path:string):string|null {
  const index = guidePaths.indexOf(path)
  if (index < 0) return null
  const guide = guides[index]
  const profiles = guide.choices.map(([id, action]) => {
    const p = investors.find(v=>v.id===id)
    if (!p) throw new Error('Missing investor guide evidence for ' + id)
    const sources = [...new Set([p.source,...('evidence' in p ? p.evidence ?? [] : []),...(p.check ? [p.check.url] : [])])]
    return `<section><h2><a href="/investors/${id}">${esc(p.name)}</a></h2>
      <p>${esc(p.focus)} ${esc(p.constraint)}</p><p><strong>Prepare</strong> · ${esc(action)}</p>
      <p><small>Checked ${esc(p.checked)} · ${sources.map((url,n)=>`<a href="${esc(url)}" rel="noreferrer">${n ? 'Source '+(n+1) : 'Official source'} ↗</a>`).join(' · ')}</small></p></section>`
  })
  const related = [1,2].map(i => (index+i)%guides.length)
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(guide.title)} · Pinebrief</title><meta name="description" content="${esc(guide.question)}">
<link rel="canonical" href="${origin}${path}"><link rel="stylesheet" href="/founders.css"><link rel="icon" href="/pine.svg">
</head><body><main class="permalink"><header><a class="brand" href="/"><img src="/pine.svg" width="27" height="32" alt="">Pinebrief</a><a href="/">Find investors</a></header>
<article><p class="eyebrow">Founder guide · ${esc(guide.place)}</p>
<h1>${esc(guide.title)}</h1><p>${esc(guide.question)}</p>
${profiles.join('')}
<h2>${esc(guide.exercise)}</h2><ol>${guide.steps.map(s=>`<li><p>${esc(s)}</p></li>`).join('')}</ol>
<p><a href="/network/?country=${guide.country}">Explore the ${esc(guide.place)} office directory →</a> Office location alone does not establish investment eligibility.</p>
<h2>Prepare your shortlist</h2>
<p>Review the current criteria on each official site. Confirm whether the investor is considering new companies, which entity can apply and what terms are available. Funding and introductions are never guaranteed.</p>
<p><a href="/reports/sample">Read the free sample</a> before deciding whether you need a report. The optional $29 report covers 1–10 selected investor profiles in a single purchase.</p>
<a class="primary" href="/report/">Choose profiles for a report →</a></article>
<footer><h2>More founder guides</h2><ul>${related.map(i=>`<li><a href="${guidePaths[i]}">${esc(guides[i].title)}</a></li>`).join('')}</ul></footer>
</main></body></html>`
}
