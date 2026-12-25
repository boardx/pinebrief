import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {homedir} from 'node:os'
const cached=homedir()+'/Library/Caches/ms-playwright/chromium-1234/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'
const base=process.argv[2]||'http://127.0.0.1:8796'
const browser=await chromium.launch({headless:true,executablePath:existsSync(cached)?cached:undefined})
try{
  for(const width of [375,1360]){
    const p=await browser.newPage({viewport:{width,height:900}})
    const problems=[]
    p.on('pageerror',e=>problems.push(e.message))
    const events=[]
    await p.route('**/api/founder-event',route=>{
      const message=route.request().postDataJSON()
      assert.deepEqual(Object.keys(message),['action'])
      events.push(message.action)
      return route.fulfill({status:204})
    })
    await p.route('**/api/founder-order',route=>{problems.push('unexpected live checkout');return route.abort()})
    p.setDefaultTimeout(28000)
    const fit=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),p.url())
    await p.goto(base+'/?lang=zh')
    await p.locator('#find').fill('RIVERSIDE PARTNERS')
    await p.waitForSelector('#summary a.more-results')
    await p.click('#summary a.more-results')
    await p.waitForSelector('[data-save]')
    assert.equal(await p.locator('article').count(),2)
    await fit()
    await p.locator('[data-save]').first().click()
    await p.click('#saved')
    assert.equal(await p.locator('article').count(),1)
    const download=p.waitForEvent('download')
    await p.click('#export')
    assert.match((await download).suggestedFilename(),/csv$/i)
    await p.click('#all')
    await p.fill('#q','')
    await p.selectOption('#country','JP')
    await p.selectOption('#tier','filing')
    await p.selectOption('#kind','vc')
    assert.equal(await p.locator('article').count(),20)
    await p.click('#next')
    await fit()
    await p.goto(base+'/report/?lang=zh&id=seedcamp&report=paid')
    await p.waitForSelector('#buy')
    assert.equal(await p.locator('#download').count(),0)
    assert.equal(await p.locator('.row[data-investor=seedcamp]').getAttribute('aria-pressed'),'true')
    await fit()
    await p.click('#buy')
    assert.equal(await p.locator('#checkout').isDisabled(),true)
    await p.locator('#safe').check()
    assert.equal(await p.locator('#checkout').isEnabled(),true)
    await fit()
    await p.goto(base+'/reports/sample?lang=zh')
    assert.match(await p.locator('body').innerText(),/免费样本/)
    await fit()
    await p.goto(base+'/guides/singapore-southeast-asia-seed-investors')
    await fit()
    await p.goto(base+'/network-sources/')
    await fit()
    assert.ok(events.includes('network')&&events.includes('review'))
    assert.deepEqual(problems,[])
    console.log(width,'directory, filters, CSV, report review, sample and guide OK')
    await p.close()
  }
}finally{await browser.close()}
