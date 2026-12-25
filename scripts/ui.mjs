import {chromium} from 'playwright'
import {strict as assert} from 'node:assert'
import {existsSync,mkdirSync} from 'node:fs'
import {homedir} from 'node:os'
const cached=homedir()+'/Library/Caches/ms-playwright/chromium-1234/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'
const base=process.argv[2]||'http://127.0.0.1:8792'
const browser=await chromium.launch({headless:true,executablePath:existsSync(cached)?cached:undefined})
const errors=[]
mkdirSync('.local',{recursive:true})
try{
  for(const [width,height] of [[1440,990],[390,844]]){
    const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:1})
    p.setDefaultTimeout(12000)
    p.on('pageerror',err=>errors.push(String(err)))
    p.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text().slice(0,200))})
    const click=sel=>p.locator(sel).first().click()
    const photo=async name=>p.screenshot({path:'.local/'+name+'-'+width+'.png'})
    await p.goto(base+"/radar/",{waitUntil:'domcontentloaded'})
    await p.locator('.grant').first().waitFor()
    await p.waitForLoadState('networkidle')
    await photo('radar')
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    console.log(width,await p.locator('#total').innerText(),await p.locator('#status').innerText())
    if(process.argv.includes('--view'))continue
    await click('.grant')
    await p.locator('.drawer .note').waitFor()
    await photo('brief')
    await click('.drawer .save')
    await p.locator('.drawer .saved').waitFor()
    await click('.close')
    await click('[data-tab="saved"]')
    await p.locator('#total').getByText('1',{exact:true}).or(p.locator('#total:text-is("1")')).first().waitFor()
    await click('.save')
    await p.getByText('Your shortlist is empty').waitFor()
    await click('[data-tab="discover"]')
    await click('[data-act="filter"]')
    await p.locator('input[name="q"]').fill('forest')
    await click('#criteria .primary')
    await p.locator('.grant').first().waitFor()
    await click('[data-act="new"]')
    await p.locator('input[name="name"]').fill('Forest programs')
    await click('#criteria .primary')
    await p.locator('.watch').waitFor()
    await photo('monitors')
    await click('[data-act="feed"]')
    await p.locator('#ics').waitFor()
    await click('.close')
    await p.reload()
    await click('[data-tab="monitors"]')
    await p.locator('.watch').waitFor()
    await click('[data-act="edit"]')
    await p.locator('input[name="name"]').fill('Updated forest programs')
    await click('#criteria .primary')
    await p.getByText('Updated forest programs',{exact:true}).waitFor()
    await click('[data-act="new"]')
    await p.getByText(/reached your monitor limit/).waitFor()
    assert.match(await p.locator('.price.solo').innerText(),/\$19/)
    await click('.close')
    await click('[data-act="delete"]')
    await click('[data-act="confirmDelete"]')
    await p.getByText('Start tracking a funding area').waitFor()
    await click('.tools [data-act="plans"]')
    await p.locator('.price').first().waitFor()
    await p.goto(base+'/funding/health')
    await p.locator('a[href="/?topic=health"]').first().click()
    await p.locator('#criteria').waitFor()
    assert.equal(await p.locator('[name="category"]').inputValue(),'Health')
    await p.close()
  }
  assert.deepEqual(errors,[])
  console.log('PASS browser')
}catch(e){console.log(errors);for(const p of browser.contexts().flatMap(c=>c.pages())){await p.screenshot({path:'.local/error.png'});console.log((await p.locator('body').innerText()).slice(0,600))}throw e}
finally{
  for(const p of browser.contexts().flatMap(c=>c.pages())){
    if(new URL(p.url()).origin!==base)continue
    await p.evaluate(async()=>{
      const key=localStorage.getItem('pinebrief.key.v1')
      if(!key)return
      const send=data=>fetch('/api/workspace',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(data)}).then(r=>r.json())
      const {monitors}=await send({action:'state'})
      for(const m of monitors||[])await send({action:'delete',id:m.id})
    }).catch(()=>{})
  }
  await browser.close()
}
