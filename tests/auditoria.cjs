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
async function checkHero(p) {
  const c = await p.context().newCDPSession(p);
  await c.send('DOM.enable');
  await c.send('CSS.enable');
  const { root } = await c.send('DOM.getDocument');
  const heading = await p.locator('.hero-title').count() ? '.hero-title' : 'main h1';
  const selectors = [heading];
  if (await p.locator(heading + ' em').count()) selectors.push(heading + ' em');
  for (const selector of selectors) {
    const { nodeId } = await c.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    const { fonts } = await c.send('CSS.getPlatformFontsForNode', { nodeId });
    assert.ok(fonts.length && fonts.every(f => f.isCustomFont && f.familyName.includes('Cormorant')),
      JSON.stringify(fonts));
  }
  if (heading === 'main h1') {
    for (const selector of ['.page-lead', '.hf-intro p', 'main h2']) {
      const { nodeId } = await c.send('DOM.querySelector', { nodeId: root.nodeId, selector });
      if (!nodeId) continue;
      const { fonts } = await c.send('CSS.getPlatformFontsForNode', { nodeId });
      assert.ok(fonts.every(f => f.isCustomFont), selector + JSON.stringify(fonts));
    }
  }
  await c.detach();
  if (heading === '.hero-title') assert.ok(await p.evaluate(() => window.shift <= .10));
}

async function run(browser) {
  assert.equal(pages.length, 12);
  for (const width of [320,390,1440]) {
    for (const url of pages) {
      const p = await visit(browser,url,width);
      assert.equal(await p.locator('main#contenido').count(),1);
      assert.equal(await p.locator('h1').count(),1);
      assert.equal(await p.locator('footer a[href*="11p7_65kw9"]').count(),1);
      await p.evaluate(() => document.querySelectorAll('script[type="application/ld+json"]')
        .forEach(tag => JSON.parse(tag.textContent)));
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), url + width);
      assert.equal(await p.locator('link[rel="canonical"]').getAttribute('href'), 'https://steresa.cl' + url);
      if (await p.locator('video').count()) {
        assert.equal(await p.locator('.case-notes #montaje').count(), 1);
        assert.ok(await p.locator('.case-notes a').count() > 0);
        await p.locator('video').evaluate(v => { v.textTracks[0].mode = 'hidden'; });
        await p.waitForFunction(() => document.querySelector('video').textTracks[0].cues?.length > 0);
      }
      await checkHero(p);
      if (url === '/arriendo-carpas-eventos') {
        const budget = p.locator('.quote-compare output');
        await p.fill('#budget-a', '1200000');
        await p.fill('#budget-b', '1440000');
        assert.match(await budget.innerText(), /10.000.*12.000.*A cuesta .*240.000 menos/);
        await p.fill('#budget-a', '1440000');
        assert.match(await budget.innerText(), /mismo/);
        await p.fill('#budget-a', '1500000');
        assert.match(await budget.innerText(), /B cuesta .*60.000 menos/);
        for (const value of ['', '0', '501', '2.5']) {
          await p.fill('#budget-guests', value);
          assert.match(await budget.innerText(), /Ingresa/);
        }
        await p.fill('#budget-guests', '120');
        await p.fill('#budget-b', '-1');
        assert.match(await budget.innerText(), /Ingresa/);
        for (const [guests, expected] of [['120','15 mesas'],['180','23 mesas'],['8','1 mesa'],['0','Ingresa'],['501','Ingresa'],['1.5','Ingresa']]) {
          await p.fill('#guest-count', guests);
          assert.ok((await p.innerText('.table-planner output')).startsWith(expected));
        }
      }
      if (url === '/') {
        await p.locator('.map-link').evaluate(a => {
          a.addEventListener('click', e => e.preventDefault());
          a.click();
        });
        assert.equal(await p.evaluate(() => dataLayer.filter(d => d.event === 'maps_click').length), 1);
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
        const direct = p.locator('a[href$="#contactForm"]:not([href*="desglose"])');
        const link = await direct.count() ? direct.last() : p.locator('main a[href$="#contacto"]').first();
        await link.click();
        await p.waitForURL('**/*cotizar=*');
        await p.waitForLoadState('load');
        assert.equal((await p.inputValue('#detalle')).trim(),msg);
        assert.equal(await p.inputValue('input[name=servicio]'), url.slice(1));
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
  for (const width of [320,390,1440]) {
    const home = await visit(browser,'/',width,900);
    await checkHero(home);
    await home.close();
  }
  for (const url of [...pages.slice(1), '/404']) {
    const page = await visit(browser,url,390,900);
    await checkHero(page);
    await page.close();
  }
  const carousel = await visit(browser,'/',390);
  carousel.setDefaultTimeout(9000);
  await carousel.waitForSelector('.hero-slide:nth-child(2).is-active');
  await carousel.click('.hero-slide-toggle');
  assert.equal(await carousel.innerText('.hero-slide-toggle'),'Reproducir imágenes');
  await carousel.close();
  console.log('OK fuentes, carrusel y cálculo de mesas');
  const quote = await visit(browser,'/arriendo-carpas-eventos',390);
  await quote.locator('a[href*="desglose=1"]').click();
  await quote.waitForURL('**/*desglose=1*');
  assert.match(await quote.inputValue('#detalle'), /total con IVA/);
  await quote.close();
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
  assert.deepEqual(await p.evaluate(() => dataLayer.filter(d => d.event === 'quote_form_start')
    .map(d => d.quote_topic)), ['general']);
  assert.deepEqual(errors,[]);
  console.log('OK formulario y analítica simulados');
}
(async () => {
  const browser = await chromium.launch({ channel:'chrome' });
  try { await run(browser); } finally { await browser.close(); }
})();
