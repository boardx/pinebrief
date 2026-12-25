import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {existsSync,mkdirSync} from 'node:fs'
import {homedir} from 'node:os'
const cached=homedir()+'/Library/Caches/ms-playwright/chromium-1234/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'
const base=process.argv[2]||'http://127.0.0.1:8796'
const browser=await chromium.launch({headless:true,executablePath:existsSync(cached)?cached:undefined})
const errors=[]
mkdirSync('.local',{recursive:true})
try{
  const get=async path=>{const r=await fetch(base+path,{redirect:'error',signal:AbortSignal.timeout(12000)});assert.ok(r.ok,path);return r}
  const {stats,records}=await (await get('/api/investors')).json()
  console.log(stats)
  assert.equal(stats.profiles,records.length)
  assert.ok((await (await get('/?offer=solo')).text()).includes('Federal grant radar'))
  assert.ok((await (await get('/radar/')).text()).includes('Federal grant radar'))
  const map=await (await get('/sitemap.xml')).text()
  assert.ok(records.every(p=>map.includes('/investors/'+p.id+'<')))
  assert.ok((await (await get('/investors/seedcamp?lang=zh')).text()).includes('欧洲'))
  for(const width of [1440,390,768,320]){
    const p=await browser.newPage({viewport:{width,height:width>800?980:882},locale:'en-US'})
    p.setDefaultTimeout(6800)
    p.on('pageerror',e=>errors.push(e.message))
    p.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,90))})
    const actions=[]
    // Do not write test events into production analytics.
    await p.route('**/api/founder-event',async route=>{
      const body=route.request().postDataJSON()
      assert.deepEqual(Object.keys(body),['action']);actions.push(body.action)
      await route.fulfill({status:204})
    })
    const click=name=>p.locator('[data-do="'+name+'"]').first().click()
    const fit=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll('dialog[open]')].every(d=>d.scrollWidth<=d.clientWidth+1)),width+' overflow')
    await p.goto(base,{waitUntil:'networkidle'})
    await p.screenshot({path:'.local/directory-'+width+'.png'})
    await p.locator('#find').waitFor()
    await fit()
    assert.equal(await p.locator('article').count(),10)
    await click('match')
    await click('example')
    await fit()
    await p.fill('[name=product]','Example for local test')
    await p.click('#criteria [type=submit]')
    assert.ok(await p.locator('[data-id=enza-capital]').isVisible())
    await p.locator('[data-id=enza-capital] .identity button').click()
    await fit()
    assert.ok((await p.locator('dialog').innerText()).includes('500,000'))
    await p.click('dialog .mark')
    await click('draft:enza-capital')
    assert.match(await p.locator('#draft').inputValue(),/Example for local test/)
    await click('close')
    await click('saved')
    assert.equal(await p.locator('article').count(),1)
    await p.selectOption('select.track','ready')
    const dl=p.waitForEvent('download')
    await click('export')
    assert.equal((await dl).suggestedFilename(),'Pinebrief-shortlist.csv')
    await p.reload()
    await click('saved')
    assert.equal(await p.locator('select.track').inputValue(),'ready')
    await click('browse')
    await p.fill('#find','Garry Tan')
    assert.equal(await p.locator('article').count(),1)
    await click('clear')
    await click('more')
    await p.selectOption('select[name=type]','angel')
    await p.click('#criteria [type=submit]')
    assert.ok((await p.locator('article').count())>=5)
    await click('lang')
    await fit()
    assert.ok((await p.locator('h1').innerText()).includes('投资人'))
    await p.screenshot({path:'.local/directory-zh-'+width+'.png'})
    await p.goto(base+'/?investor=cocoon-capital&lang=zh')
    await p.locator('dialog[open]').waitFor()
    assert.ok((await p.locator('dialog').innerText()).includes('新加坡'))
    await fit()
    await p.screenshot({path:'.local/investor-'+width+'.png'})
    assert.ok(actions.includes('save')&&actions.includes('plan')&&actions.includes('export'))
    console.log(width,'PASS',errors)
    await p.close()
  }
  assert.deepEqual(errors,[])
} catch(e){console.error(errors);throw e}
finally{await browser.close()}
