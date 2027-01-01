// Navegación instantánea (Chrome y Edge): al acercarse a un enlace interno, la página siguiente
// se prepara en segundo plano. Google Tag Manager espera a que se vea (ver el <head>).
if (HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules')) {
  const not = ['a[target="_blank"]', 'a[href^="#"]', 'a[download]'];
  if (location.pathname === '/') not.push('a[href^="/#"]');
  const rules = document.createElement('script');
  rules.type = 'speculationrules';
  rules.textContent = JSON.stringify({
    prerender: [{
      where: { and: [
        { href_matches: '/*' },
        { not: { href_matches: '/(api|img)/*' } },
        { not: { selector_matches: not.join(', ') } },
      ] },
      eagerness: 'moderate',
    }],
  });
  document.head.append(rules);
}

// Menú móvil: el botón solo existe si hay JavaScript
const nav = document.querySelector('nav');
const navLinks = nav && nav.querySelector('.nav-links');
if (navLinks) {
  navLinks.id = 'nav-links';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'nav-toggle';
  toggle.setAttribute('aria-controls', 'nav-links');
  toggle.innerHTML = '<span></span><span></span><span></span>';
  const setOpen = (open) => {
    nav.classList.toggle('nav-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
  };
  setOpen(false);
  nav.append(toggle);
  toggle.addEventListener('click', () => setOpen(!nav.classList.contains('nav-open')));
  navLinks.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
  document.addEventListener('click', (e) => { if (!nav.contains(e.target)) setOpen(false); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && nav.classList.contains('nav-open')) { setOpen(false); toggle.focus(); }
  });
}

// Parallax del hero (solo en la home)
const heroBg = document.getElementById('heroBg');
if (heroBg) {
  window.addEventListener('scroll', () => {
    heroBg.style.transform = `scale(1.04) translateY(${window.scrollY * 0.25}px)`;
  }, { passive: true });
}

// Animación de entrada. Si el navegador no soporta IntersectionObserver,
// se muestra todo de inmediato.
const revealEls = document.querySelectorAll('.reveal');
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    });
  }, { rootMargin: '0px 0px 10% 0px' });
  revealEls.forEach(el => observer.observe(el));
} else {
  revealEls.forEach(el => el.classList.add('visible'));
}

// Videos de eventos: parten solos y sin sonido al llegar a ellos, y se pausan al salir de la
// pantalla. Si la persona pausa, no vuelven a partir. Se respeta el ahorro de datos y la
// preferencia de menos movimiento; si el navegador lo impide, queda el botón de reproducir.
const autoVideos = document.querySelectorAll('.hf-video video');
const saveData = navigator.connection && navigator.connection.saveData;
if (autoVideos.length && 'IntersectionObserver' in window && !saveData && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  autoVideos.forEach((video) => {
    let started = false;
    let stoppedByUser = false;
    let pausing = false;

    video.addEventListener('play', () => { stoppedByUser = false; });
    video.addEventListener('pause', () => {
      if (!pausing && !document.hidden) stoppedByUser = true;
      pausing = false;
    });

    const watch = () => new IntersectionObserver((entries) => {
      const visible = entries[entries.length - 1].intersectionRatio > 0.35;
      if (visible && video.paused && !stoppedByUser) {
        if (!started) { video.muted = true; video.loop = true; started = true; }
        video.play().catch(() => {});
      } else if (!visible && !video.paused) {
        pausing = true;
        video.pause();
      }
    }, { threshold: [0, 0.4] }).observe(video);

    // Primero termina de cargar la página
    if (document.readyState === 'complete') watch();
    else window.addEventListener('load', watch, { once: true });
  });
}

// ── Medición: eventos para GTM (GA4, Google Ads, Meta) ──
window.dataLayer = window.dataLayer || [];
const pageService = location.pathname.replace(/^\/|\.html$|\/$/g, '') || 'home';
const track = (event, params = {}) => window.dataLayer.push({ event, page_service: pageService, ...params });

// Google Ads — cuenta de búsqueda Santa Teresa (sin modificar el GTM existente).
// Se mide el clic de WhatsApp y por separado el formulario confirmado. No se envían datos
// de contacto ni valores monetarios a esta integración.
const santaAdsId = 'AW-18663042820';
const santaAdsEvents = {
  whatsapp: 'AW-18663042820/9vr9CKTL7NgdEITencNF',
  quote: 'AW-18663042820/JYtYCPzS7NgdEITencNF',
};
function santaAdsGtag() { window.dataLayer.push(arguments); }
let santaAdsReady = false;
function initSantaAds() {
  if (santaAdsReady) return;
  santaAdsReady = true;
  santaAdsGtag('js', new Date());
  santaAdsGtag('config', santaAdsId, { allow_ad_personalization_signals: false });
  const tag = document.createElement('script');
  tag.async = true;
  tag.src = 'https://www.googletagmanager.com/gtag/js?id=' + santaAdsId;
  document.head.append(tag);
}
if (document.prerendering) {
  document.addEventListener('prerenderingchange', initSantaAds, { once: true });
} else {
  initSantaAds();
}
function reportSantaAdsConversion(type) {
  if (!santaAdsEvents[type]) return;
  try {
    initSantaAds();
    santaAdsGtag('event', 'conversion', { send_to: santaAdsEvents[type] });
  } catch (_) { /* la medición no debe interrumpir el contacto */ }
}


const store = {
  get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} },
};
const TTL = 90 * 24 * 60 * 60 * 1000;

// Origen de la visita (primera parte, 90 días): se guarda el último origen no directo,
// para que el formulario y el código de WhatsApp sepan de qué campaña/keyword vino el lead.
const ATTR_KEYS = ['gclid', 'gbraid', 'wbraid', 'fbclid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];
const attribution = (() => {
  const params = new URLSearchParams(location.search);
  const fromUrl = {};
  ATTR_KEYS.forEach(k => { const v = params.get(k); if (v) fromUrl[k] = v.slice(0, 200); });
  let referrer = '';
  try {
    if (document.referrer && !new URL(document.referrer).hostname.endsWith('steresa.cl')) referrer = document.referrer.slice(0, 200);
  } catch {}

  if (Object.keys(fromUrl).length || referrer) {
    const a = { ...fromUrl, referrer, landing: location.pathname, ts: Date.now() };
    if (!a.utm_source && (a.gclid || a.gbraid || a.wbraid)) Object.assign(a, { utm_source: 'google', utm_medium: 'cpc' });
    else if (!a.utm_source && a.fbclid) Object.assign(a, { utm_source: 'facebook', utm_medium: 'social' });
    store.set('st_attr', a);
    return a;
  }
  const saved = store.get('st_attr');
  return saved && Date.now() - saved.ts < TTL ? saved : { landing: location.pathname };
})();

// Código de referencia por visitante (90 días) que viaja al final del mensaje de WhatsApp
const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function getRef() {
  const saved = store.get('st_ref');
  if (saved && Date.now() - saved.ts < TTL) return saved.ref;
  const ref = [...crypto.getRandomValues(new Uint8Array(4))].map(b => REF_ALPHABET[b % 32]).join('');
  store.set('st_ref', { ref, ts: Date.now() });
  return ref;
}

function linkLocation(el) {
  if (el.closest('.wa-float')) return 'flotante';
  if (el.closest('.faq-a')) return 'faq';
  if (el.closest('footer')) return 'footer';
  if (el.closest('.cta-band')) return 'cta_final';
  if (el.closest('#hero, .page-hero')) return 'hero';
  if (el.closest('#contacto')) return 'contacto';
  if (el.closest('nav')) return 'nav';
  return 'otro';
}

// Registra en el Worker el ref con su origen; al cerrar una venta por WhatsApp se busca el
// ref del chat para obtener el gclid y subir la conversión offline a Google Ads.
function saveLeadRef(ref, where) {
  const { ts, ...attr } = attribution;
  const body = JSON.stringify({ ...attr, ref, page: location.pathname, link_location: where, quote_topic: quoteKey });
  try {
    if (!navigator.sendBeacon('/api/lead-ref', new Blob([body], { type: 'application/json' }))) throw 0;
  } catch {
    fetch('/api/lead-ref', { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(() => {});
  }
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  if (!a) return;
  const href = a.href;
  const where = linkLocation(a);

  if (href.startsWith('https://wa.me/')) {
    const ref = getRef();
    const url = new URL(href);
    const text = url.searchParams.get('text') || '';
    if (!/\(Ref: [A-Z2-9]{4}\)$/.test(text)) {
      url.search = '?text=' + encodeURIComponent(`${text} (Ref: ${ref})`);
      a.href = url.toString();
    }
    track('whatsapp_click', { link_location: where, wa_ref: ref, quote_topic: quoteKey });
    reportSantaAdsConversion('whatsapp');
    saveLeadRef(ref, where);
  } else if (/cloudfront\.net\/steresa\/.+\.pdf$/i.test(href)) {
    track('catalog_download', { link_location: where });
  } else if (href.startsWith('mailto:')) {
    track('email_click', { link_location: where });
  } else if (href.startsWith('https://www.google.com/maps/place/')) {
    track('maps_click', { link_location: where });
  } else if (href.includes('instagram.com/')) {
    track('instagram_click', { link_location: where });
  }
});

// Solo se aceptan identificadores públicos. Nunca trasladar texto del visitante a la URL.
const quoteTopics = new Map([
  ['arriendo-carpas-eventos', 'el arriendo de una carpa beduina'],
  ['arriendo-mobiliario-eventos', 'el arriendo de mobiliario'],
  ['arriendo-equipamiento-gastronomico', 'el arriendo de equipamiento gastronómico'],
  ['banqueteria-catering', 'banquetería para mi evento'],
  ['decoracion', 'decoración y ambientación'],
  ['produccion-tecnica', 'producción técnica'],
  ['matrimonios', 'la producción de mi matrimonio'],
  ['eventos-corporativos', 'un evento corporativo'],
  ['huechuraba-fest', 'un montaje con dos zonas como en Huechuraba Fest'],
  ['canal-13', 'un montaje como el de Canal 13'],
  ['matrimonio-noviciado', 'un matrimonio como el de Noviciado'],
  ['fundo-el-molino', 'un evento de empresa como el de Fundo El Molino'],
]);
const quotePage = location.pathname.replace(/^\//, '').replace(/(\.html|\/)$/, '');
const requestedTopic = quotePage === 'index' || !quotePage
  ? new URLSearchParams(location.search).get('cotizar')
  : quotePage;
const quoteTopic = quoteTopics.get(requestedTopic);
const quoteKey = quoteTopic ? requestedTopic : 'general';
if (quoteTopic) {
  const breakdown = quoteKey === 'arriendo-carpas-eventos' &&
    new URLSearchParams(location.search).get('desglose') === '1';
  const message = 'Hola Santa Teresa, quisiera cotizar ' + quoteTopic + '.' +
    (breakdown ? ' ¿Me pueden detallar carpa, traslado, montaje, retiro, extras y total con IVA?' : '');
  const detail = document.getElementById('detalle');
  if (detail && !detail.value) detail.value = message + ' ';
  document.querySelectorAll('a[href^="https://wa.me/"]').forEach(link => {
    const url = new URL(link.href);
    url.searchParams.set('text', message);
    link.href = url.href;
  });
}

// Formulario de contacto (Web3Forms), solo existe en la home
const contactForm = document.getElementById('contactForm');
if (contactForm) {
  const floatingLink = document.querySelector('.wa-float');
  if (floatingLink && 'IntersectionObserver' in window) {
    const visibility = new IntersectionObserver(entries => {
      floatingLink.hidden = entries[entries.length - 1].isIntersecting;
    });
    visibility.observe(contactForm);
  }

  // Campos ocultos: cada correo de cotización llega con su origen y keyword
  const setField = (name, value) => { const input = contactForm.querySelector(`input[name="${name}"]`); if (input) input.value = value || ''; };
  let origen = [attribution.utm_source, attribution.utm_medium].filter(Boolean).join(' / ');
  if (!origen) { try { origen = attribution.referrer ? new URL(attribution.referrer).hostname : 'directo'; } catch { origen = 'directo'; } }
  setField('servicio', quoteKey);
  setField('origen', origen);
  contactForm.addEventListener('input', () => {
    track('quote_form_start', { quote_topic: quoteKey });
  }, { once: true });
  setField('campana', attribution.utm_campaign);
  setField('keyword', attribution.utm_term);
  setField('gclid', attribution.gclid || attribution.gbraid || attribution.wbraid);
  setField('pagina_entrada', attribution.landing);

  contactForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    if (form.querySelector('button[type=submit]').disabled) return;
    const ref = getRef();
    setField('referencia', ref);
    const btn = form.querySelector('button[type=submit]');
    btn.textContent = 'Enviando...';
    btn.disabled = true;
    try {
      const res = await fetch('https://api.web3forms.com/submit', {
        method: 'POST', body: new FormData(form)
      });
      const data = await res.json();
      if (data.success) {
        reportSantaAdsConversion('quote');
        // Solo se cuenta el lead cuando Web3Forms confirma el envío
        track('generate_lead', {
          form_name: 'cotizacion',
          quote_topic: quoteKey,
          event_type: form.tipo.value.trim().slice(0, 100),
          wa_ref: ref,
          user_data: { email: form.email.value.trim().toLowerCase() },
        });
        form.style.display = 'none';
        document.getElementById('formSuccess').style.display = 'block';
      } else {
        btn.textContent = 'Error al enviar. Intenta de nuevo.';
        btn.disabled = false;
      }
    } catch {
      btn.textContent = 'Error de conexión. Intenta de nuevo.';
      btn.disabled = false;
    }
  });
}

// Estimación de mesas de ocho. La cantidad de invitados queda en el navegador.
const planner = document.querySelector('.table-planner');
if (planner) {
  const count = planner.querySelector('input');
  const result = planner.querySelector('output');
  const update = () => {
    const guests = count.valueAsNumber;
    if (!Number.isInteger(guests) || !count.validity.valid) {
      result.value = 'Ingresa un número entero de 1 a 500.';
      return;
    }
    const tables = Math.ceil(guests / 8);
    result.value = tables === 1 ? '1 mesa de ocho.' : tables + ' mesas de ocho.';
  };
  count.addEventListener('input', update);
  update();
  planner.hidden = false;
}
