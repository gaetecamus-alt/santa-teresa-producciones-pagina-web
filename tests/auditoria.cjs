// Desde la raíz, con Playwright y Chrome instalados: node tests/auditoria.cjs
// Todas las solicitudes se interceptan. No hay tráfico hacia proveedores ni producción.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const origin = 'https://local.test';
const pages = [...fs.readFileSync('sitemap.xml','utf8').matchAll(/<loc>https:\/\/steresa.cl([^<]*)/g)].map(m => m[1]);
const errors = [];
async function visit(browser, url, width, delay = 0) {
  const p = await browser.newPage({ viewport: { width, height: width === 1440 ? 900 : 844 }, serviceWorkers: 'block' });
  p.setDefaultTimeout(5000);
  p.on('pageerror', e => errors.push(String(e)));
  await p.addInitScript(() => {
    window.shift = 0;
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) window.shift += e.value;
    }).observe({ type: 'layout-shift', buffered: true });
  });
  let submissions = 0;
  await p.route('**/*', async route => {
    const u = new URL(route.request().url());
    if (u.href === 'https://api.web3forms.com/submit') {
      return route.fulfill({ json: { success: ++submissions > 1 }, headers: { 'access-control-allow-origin': '*' } });
    }
    if (u.origin !== origin || u.pathname.startsWith('/api/')) return route.abort();
    const resource = u.pathname === '/' ? '/index.html' : u.pathname;
    const file = path.resolve('.' + resource + (path.extname(resource) ? '' : '.html'));
    if (!file.startsWith(process.cwd() + path.sep) || !fs.existsSync(file)) {
      errors.push(u.pathname);
      return route.abort();
    }
    if (delay && file.endsWith('.woff2')) await new Promise(resolve => setTimeout(resolve, delay));
    return route.fulfill({ path: file });
  });
  await p.goto(origin + url);
  await p.evaluate(() => document.fonts.ready);
  return p;
}
async function run(browser) {
  assert.equal(pages.length, 12);
  for (const width of [320,390,1440]) {
    for (const url of pages) {
      const p = await visit(browser,url,width);
      assert.equal(await p.locator('main#contenido').count(),1);
      assert.equal(await p.locator('h1').count(),1);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), url + width);
      if (url === '/') {
        await p.keyboard.press('Tab');
        await p.keyboard.press('Enter');
        assert.equal(await p.evaluate(() => document.activeElement.id),'contenido');
        await p.locator('#nombre').focus();
        await p.locator('.wa-float').waitFor({state:'hidden'});
        await p.locator('#nombre').evaluate(el => el.scrollIntoView({behavior:'instant',block:'center'}));
        await p.waitForSelector('.wa-float[hidden]',{state:'attached'});
        await p.locator('#nombre').blur();
        await p.waitForTimeout(350);
        assert.ok(await p.locator('.wa-float').isHidden());
        await p.evaluate(() => scrollTo({top:0,behavior:'instant'}));
        await p.locator('.wa-float').waitFor({state:'visible'});
      } else if (width === 390 && url !== '/politica-de-privacidad') {
        const wa = p.locator('a[href^="https://wa.me/"]').first();
        const msg = new URL(await wa.getAttribute('href')).searchParams.get('text');
        assert.match(msg,/quisiera cotizar/);
        await wa.evaluate(a => {
          a.addEventListener('click', e => e.preventDefault());
          a.click();
          a.click();
        });
        assert.equal((decodeURIComponent(await wa.getAttribute('href')).match(/Ref:/g)||[]).length,1);
        const direct = p.locator('a[href$="#contactForm"]').first();
        const link = await direct.count() ? direct : p.locator('main a[href$="#contacto"]').first();
        await link.click();
        await p.waitForURL('**/*cotizar=*');
        await p.waitForLoadState('load');
        assert.equal((await p.inputValue('#detalle')).trim(),msg);
        if (p.url().endsWith('#contactForm')) {
          await p.waitForTimeout(900);
          const {y} = await p.locator('#nombre').boundingBox();
          assert.ok(y>55 && y<800, url+' '+y);
        }
        await p.goBack();
        assert.equal(p.url(),origin+url);
      }
      await p.close();
    }
    console.log('OK',width,pages.length);
  }
  for (const [url,width] of [['/matrimonios',1440],['/arriendo-equipamiento-gastronomico',320]]) {
    for (const delay of [0,250,600]) {
      const p = await visit(browser,url,width,delay);
      await p.waitForTimeout(delay+350);
      const shift = await p.evaluate(() => window.shift);
      console.log(url,delay,shift);
      assert.ok(shift <= .10);
      await p.close();
    }
  }
  const p = await visit(browser,'/?cotizar=desconocido#contactForm',390);
  assert.equal(await p.inputValue('#detalle'),'');
  await p.fill('#nombre','Prueba');
  await p.fill('#email','prueba@example.invalid');
  await p.fill('#detalle','Prueba local');
  const leads = () => p.evaluate(() => dataLayer.filter(d => d.event === 'generate_lead').length);
  await p.click('.form-submit');
  await p.getByText('Error al enviar.',{exact:false}).waitFor();
  assert.equal(await leads(),0);
  await p.click('.form-submit');
  await p.locator('#formSuccess').waitFor();
  assert.equal(await leads(),1);
  assert.deepEqual(errors,[]);
  console.log('OK formulario y analítica simulados');
}
(async () => {
  const browser = await chromium.launch({ channel:'chrome' });
  try { await run(browser); } finally { await browser.close(); }
})();
