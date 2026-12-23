// Dazzlea static build
// - renders CMS content (content/*.json) into the HTML pages
// - outputs an English site at /  and a French site at /fr/  (real, indexable pages + hreflang)
// - writes SEO head (title, description, canonical, hreflang, Open Graph, JSON-LD), sitemap.xml, robots.txt
// Usage: node cms/build.mjs   →  dist/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const SITE = 'https://www.dazzlea.agency';
const OG_DEFAULT = `${SITE}/assets/og/dazzlea-og.jpg`;
const LANGS = ['en', 'fr'];

const readJSON = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const work = readJSON('content/work.json');
const insights = readJSON('content/insights.json');
const site = readJSON('content/site.json');
const seo = readJSON('cms/seo.json');
const C = site.contact;

// ---------------------------------------------------------------- helpers
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const strip = (s) => String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const pick = (o, lang) => (o && (o[lang] || o[lang === 'fr' ? 'en' : 'fr'])) || '';
/** element with both translations; build pass later fills the content for the page language */
const T = (o, tag = 'span', attrs = '') => `<${tag}${attrs ? ' ' + attrs : ''} data-fr="${esc(pick(o, 'fr'))}" data-en="${esc(pick(o, 'en'))}">${pick(o, 'en')}</${tag}>`;
const L = (fr, en) => ({ fr, en });
const fmtDate = (iso, lang) => new Date(iso + 'T12:00:00Z').toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-US', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const hasPage = (a) => Array.isArray(a.blocks) && a.blocks.length > 0;
const slugOk = (s) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s || '');

function media(m = {}, cls = '', alt = '', style = '') {
  const st = style ? ` style="${style}"` : '';
  if (m.video) {
    return `<video class="${cls}" autoplay muted loop playsinline preload="metadata"${m.poster ? ` poster="${esc(m.poster)}"` : ''}${st}><source src="${esc(m.video)}" type="video/mp4"></video>`;
  }
  const src = m.image || m.poster;
  if (!src) return '';
  return `<img class="${cls}" src="${esc(src)}" alt="${esc(alt)}" loading="lazy" width="1200" height="800"${st}>`;
}

// ---------------------------------------------------------------- content renderers
const cases = work.filter((w) => slugOk(w.slug) && w.name);
const featured = cases.filter((w) => w.featured);

function homeCards() {
  const cards = featured.map((w) => `
        <div class="grid-card reveal-fade-up">
          <a class="card-link accent-overlay" href="case-${w.slug}">
            <div class="card-image-wrap">${media(w.media, 'card-img', w.name)}</div>
            <div class="card-caption">
              <div class="card-text-container">${T(w.cardTitle?.en || w.cardTitle?.fr ? w.cardTitle : L(w.name, w.name), 'h3', 'class="card-title"')}</div>
              <div class="client-logo-badge"><span class="logo-badge-text">${esc(w.badge || w.name)}</span></div>
            </div>
          </a>
        </div>`).join('');
  return cards + `
        <div class="grid-card explore-card reveal-fade-up${featured.length % 3 === 1 ? ' span-2' : ''}">
          <div class="explore-content-wrap">
            ${T(L('Nos<br><strong>Réalisations</strong>', 'Our<br><strong>Work</strong>'), 'h2', 'class="experience-title"')}
            ${T(L('Voir le portfolio', 'View all work'), 'a', 'href="portfolio" class="btn btn-outline-white"')}
          </div>
        </div>
      `;
}

function portfolioCards(keepHTML) {
  if (!keepHTML.trim()) keepHTML = `
        <div class="portfolio-card portfolio-card-cta" data-category="${POLES.map((p) => p.key).join(' ')}">
          <a href="contact">
            <div class="portfolio-card-img-wrap">
              <div class="portfolio-card-overlay">
                ${T(L('Votre projet', 'Your project'), 'span', 'class="portfolio-card-tag"')}
                ${T(L('Le prochain projet ?', 'The next project?'), 'p', 'class="portfolio-card-title"')}
              </div>
            </div>
          </a>
        </div>`;
  const poleNames = (w) => POLES.filter((p) => (w.categories || []).includes(p.key));
  return cases.map((w) => `
        <div class="portfolio-card" data-category="${esc((w.categories || []).join(' '))}">
          <a href="case-${w.slug}">
            <div class="portfolio-card-img-wrap">
              ${media(w.media, 'portfolio-card-img', w.name)}
              <div class="portfolio-card-overlay">
                ${T(w.tag, 'span', 'class="portfolio-card-tag"')}
                <p class="portfolio-card-title">${esc(w.name)}</p>
                <span class="portfolio-card-poles">${poleNames(w).map((p) => T(p.short, 'span')).join('')}</span>
              </div>
            </div>
          </a>
        </div>`).join('') + '\n' + keepHTML;
}

function statsHTML() {
  return site.stats.map((s) => `
        <div class="stat-item">
          <div class="stat-value-wrap">
            <span class="stat-number" data-target="${Number(s.value) || 0}">0</span>
            <span class="stat-suffix">${esc(s.suffix)}</span>
          </div>
          ${T(s.label, 'span', 'class="stat-label"')}
        </div>`).join('') + '\n      ';
}

function articleMeta(a, long) {
  const fr = `${long ? "Par l'équipe Dazzlea · " : ''}${fmtDate(a.date, 'fr')} · ${a.readMinutes} min${long ? ' de lecture' : ''}`;
  const en = `${long ? 'By the Dazzlea team · ' : ''}${fmtDate(a.date, 'en')} · ${a.readMinutes} min${long ? ' read' : ''}`;
  return T(L(fr, en), 'p', 'class="article-meta"');
}

function insightsGrid() {
  const list = insights.filter((a) => slugOk(a.slug));
  const feat = list.find((a) => a.featured) || list[0];
  const card = (a, isFeat) => {
    const tag = hasPage(a) ? 'a' : 'div';
    const href = hasPage(a) ? ` href="blog-${a.slug}"` : '';
    const w = isFeat ? 800 : 600, h = isFeat ? 533 : 400;
    return `
        <${tag}${href} class="${isFeat ? 'article-card-featured' : 'article-card'}" data-cat="${esc(a.category)}">
          <div class="article-img-wrap">
            <img src="${esc(a.image)}" width="${w}" height="${h}" loading="lazy" alt="${esc(a.imageAlt || strip(pick(a.title, 'en')))}">
          </div>
          <div class="article-content">
            ${T(a.tag, 'span', 'class="article-tag"')}
            ${T(a.title, 'p', 'class="article-title"')}
            ${T(a.excerpt, 'p', 'class="article-excerpt"')}
            ${articleMeta(a, isFeat)}
          </div>
        </${tag}>`;
  };
  const rest = list.filter((a) => a !== feat);
  return `${feat ? card(feat, true) : ''}
        <div class="insights-list">${rest.map((a) => card(a, false)).join('')}
        </div>
      `;
}

// ---------------------------------------------------------------- the three business poles
const POLES = [
  { key: 'marketing', icon: 'fa-solid fa-bullhorn',
    title: L('Communication, Digital &amp; Création', 'Communication, Digital &amp; Creative'),
    short: L('Communication &amp; Digital', 'Communication &amp; Digital'),
    desc: L('Penser la marque, créer ses contenus et l’amplifier sur tous les canaux.', 'Shaping the brand, creating its content and amplifying it on every channel.'),
    chips: [L('Branding', 'Branding'), L('Contenus &amp; films', 'Content &amp; films'), L('Web &amp; IA', 'Web &amp; AI'), L('Social media', 'Social media'), L('RP &amp; influence', 'PR &amp; influence')] },
  { key: 'events', icon: 'fa-solid fa-star',
    title: L('Événementiel, Expériences, Scénographie, Logistique &amp; Catering', 'Events, Experiences, Scenography, Logistics &amp; Catering'),
    short: L('Événementiel &amp; Scénographie', 'Events &amp; Scenography'),
    desc: L('Concevoir, produire et faire vivre l’événement, du concept au démontage.', 'Designing, producing and bringing events to life, from concept to teardown.'),
    chips: [L('Événements', 'Events'), L('Scénographie', 'Scenography'), L('Production live', 'Live production'), L('Logistique', 'Logistics'), L('Catering', 'Catering')] },
  { key: 'innovation', icon: 'fa-solid fa-rocket',
    title: L('Business Development, Innovation &amp; Consulting', 'Business Development, Innovation &amp; Consulting'),
    short: L('Business Dev &amp; Innovation', 'Business Dev &amp; Innovation'),
    desc: L('Engager, mesurer, former, innover et créer de nouveaux relais de croissance.', 'Engaging, measuring, training, innovating and creating new growth drivers.'),
    chips: [L('Incentive', 'Incentives'), L('Sponsoring', 'Sponsorship'), L('Data &amp; ROI', 'Data &amp; ROI'), L('Formation', 'Training'), L('Conseil', 'Consulting')] },
  { key: 'retail', icon: 'fa-solid fa-bag-shopping',
    title: L('Marketing &amp; Retail', 'Marketing &amp; Retail'),
    short: L('Marketing &amp; Retail', 'Marketing &amp; Retail'),
    desc: L('Faire vendre la marque sur le terrain : trade, point de vente, activation, objets.', 'Selling the brand in the field: trade, point of sale, activation, merchandise.'),
    chips: [L('Trade marketing', 'Trade marketing'), L('POSM / PLV', 'POSM'), L('Activation', 'Activation'), L('Goodies', 'Goodies')] },
];

// ---------------------------------------------------------------- the 360° offer explorer (content/offer.json)
const offer = fs.existsSync(path.join(ROOT, 'content/offer.json')) ? readJSON('content/offer.json') : { poles: [] };
const offerServices = (m) => (m.services || []).filter((s) => offer.showFlagged || !s.flag);
function offerHTML() {
  const poles = offer.poles || [];
  if (!poles.length) return '';
  const nMetiers = poles.reduce((a, p) => a + p.metiers.length, 0);
  const nServices = poles.reduce((a, p) => a + p.metiers.reduce((b, m) => b + offerServices(m).length, 0), 0);
  const svcLabel = nServices >= 250 ? '250+' : `${Math.floor(nServices / 10) * 10}+`;
  const count = (p) => {
    const s = p.metiers.reduce((b, m) => b + offerServices(m).length, 0);
    return L(`${p.metiers.length} métiers · ${s} services`, `${p.metiers.length} specialities · ${s} services`);
  };
  const tabs = poles.map((p, i) => `
          <button type="button" class="offer-tab${i ? '' : ' active'}" role="tab" aria-selected="${i ? 'false' : 'true'}" data-pole="${p.key}" id="offre-tab-${p.key}">
            <span class="offer-tab-n">${esc(p.n)}</span>
            <i class="${esc(p.icon)}" aria-hidden="true"></i>
            ${T(p.name, 'span', 'class="offer-tab-name"')}
            ${T(count(p), 'span', 'class="offer-tab-count"')}
          </button>`).join('');
  const panels = poles.map((p, i) => `
        <div class="offer-panel" role="tabpanel" data-pole="${p.key}" id="offre-${p.key}"${i ? ' hidden' : ''}>
          ${T(p.tagline, 'p', 'class="offer-tagline"')}
          <div class="offer-metiers">${p.metiers.map((m) => {
            const list = offerServices(m);
            return `
            <details class="offer-metier">
              <summary>
                <i class="${esc(m.icon)} offer-m-icon" aria-hidden="true"></i>
                <span class="offer-m-n">${esc(m.n)}</span>
                ${T(m.name, 'span', 'class="offer-m-name"')}
                <span class="offer-m-count">${list.length}</span>
                <i class="fa-solid fa-plus offer-m-toggle" aria-hidden="true"></i>
              </summary>
              <ul class="offer-services">${list.map((s) => `
                ${T(s, 'li')}`).join('')}
              </ul>
            </details>`;
          }).join('')}
          </div>
        </div>`).join('');
  return `
      <div class="sv-inner offer-inner">
        <div class="offer-head reveal-fade-up">
          <div>
            ${T(L('L’offre 360°', 'The 360° offer'), 'span', 'class="kicker"')}
            ${T(L(`${poles.length} pôles · ${nMetiers} métiers · <span>${svcLabel} services</span>`, `${poles.length} poles · ${nMetiers} specialities · <span>${svcLabel} services</span>`), 'h2', 'class="sv-title"')}
            ${T(L('De la marque au point de vente, de l’idée à l’événement. Choisissez un pôle, ouvrez un métier — ou cherchez directement un service.', 'From brand to point of sale, from idea to event. Pick a pole, open a speciality — or search for a service directly.'), 'p', 'class="sv-lede"')}
          </div>
          <label class="offer-search">
            <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
            <input type="search" autocomplete="off" data-ph-fr="Rechercher un service : drone, stand, goodies…" data-ph-en="Search a service: drone, booth, goodies…" placeholder="Search a service: drone, booth, goodies…" aria-label="Search a service">
          </label>
        </div>
        <div class="offer-tabs" role="tablist">${tabs}
        </div>
        <div class="offer-results" hidden></div>
        <div class="offer-panels">${panels}
        </div>
      </div>`;
}
const poleCount = (k) => cases.filter((w) => (w.categories || []).includes(k)).length;

function polesHTML() {
  return POLES.map((p, i) => `
        <a class="pole-card" href="portfolio?filter=${p.key}#projects" data-pole="${p.key}">
          <span class="pole-n">0${i + 1}</span>
          <i class="${p.icon} pole-icon" aria-hidden="true"></i>
          ${T(p.title, 'h3', 'class="pole-title"')}
          ${T(p.desc, 'p', 'class="pole-desc"')}
          <div class="pole-chips">${p.chips.map((c) => T(c, 'span')).join('')}</div>
          <span class="pole-foot">${T(L(`${poleCount(p.key)} projet${poleCount(p.key) > 1 ? 's' : ''} référencé${poleCount(p.key) > 1 ? 's' : ''}`, `${poleCount(p.key)} referenced project${poleCount(p.key) > 1 ? 's' : ''}`))} <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></span>
        </a>`).join('') + '\n      ';
}
function workFilters() {
  return `
          ${T(L('Tous', 'All'), 'button', 'class="filter-btn active" data-filter="all"')}
          ${POLES.map((p) => T(p.short, 'button', `class="filter-btn" data-filter="${p.key}"`)).join('\n          ')}
        `;
}
function clientsHTML() {
  return (site.clients || []).map((g) => `
          <div class="refs-group reveal-fade-up">
            <div class="refs-label"><i class="${esc(g.icon || 'fa-solid fa-circle')}" aria-hidden="true"></i>${T(g.group, 'span')}</div>
            <div class="refs-logos">${(g.logos || []).filter((l) => l.image).map((l) => `
              <div class="ref-logo${l.size === 'lg' ? ' ref-logo-lg' : ''}" title="${esc(l.name)}"><img src="${esc(l.image)}" alt="${esc(l.name)}" loading="lazy"></div>`).join('')}
            </div>
          </div>`).join('') + '\n        ';
}
function aboutStats() {
  return statsHTML();
}

// ---------------------------------------------------------------- professional-email gate (homepage, Work page, case pages)
function gateHTML(id) {
  return `
      <div class="work-gate" role="region" aria-labelledby="gateTitle-${id}">
        <div class="work-gate-card">
          <span class="work-gate-icon" aria-hidden="true"><i class="fa-solid fa-lock"></i></span>
          ${T(L('Accès privé', 'Private access'), 'span', 'class="work-gate-kicker"')}
          ${T(L('Nos références sont réservées aux professionnels', 'Our references are reserved for professionals'), 'h3', `class="work-gate-title" id="gateTitle-${id}"`)}
          ${T(L('Entrez votre email professionnel pour découvrir nos projets, clients et coulisses.', 'Enter your work email to unlock our projects, clients and behind-the-scenes.'), 'p', 'class="work-gate-text"')}
          <form class="work-gate-form" novalidate>
            <label for="gateEmail-${id}" class="visually-hidden">Email</label>
            <input type="email" id="gateEmail-${id}" name="email" autocomplete="email" inputmode="email" required placeholder="name@company.com">
            <input type="text" name="_gotcha" tabindex="-1" autocomplete="off" class="visually-hidden" aria-hidden="true">
            <button type="submit" class="work-gate-btn">${T(L('Voir les références', 'View references'))} <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></button>
          </form>
          <p class="work-gate-error" role="alert" aria-live="polite"></p>
          ${T(L('Emails professionnels uniquement (pas de Gmail, Hotmail, Yahoo…). Voir notre <a href="privacy-policy">politique de confidentialité</a>.', 'Work emails only (no Gmail, Hotmail, Yahoo…). See our <a href="privacy-policy">privacy policy</a>.'), 'p', 'class="work-gate-note"')}
        </div>
      </div>
      <script>(function(){var s=document.currentScript.parentNode;try{if(localStorage.getItem('dzzWorkAccess')==='1')return}catch(e){}s.classList.add('is-locked')})()</script>`;
}

// mega menu: poles instead of project names
function megaPoles() {
  return POLES.map((p) => `\n                  ${T(p.short, 'a', `class="mega-link" href="portfolio?filter=${p.key}#projects"`)}`).join('') + '\n                ';
}
function megaFormats() {
  const items = [
    [L('Galas &amp; cérémonies', 'Galas &amp; ceremonies'), 'services#events'],
    [L('Activations de marque', 'Brand activations'), 'services#events'],
    [L('Stands &amp; pavillons', 'Stands &amp; pavilions'), 'services#events'],
    [L('Goodies &amp; supports de vente', 'Goodies &amp; sales devices'), 'services#events'],
    [L('Conseil &amp; business development', 'Consulting &amp; business development'), 'services#our-services'],
  ];
  return items.map(([t, h]) => `\n                  ${T(t, 'a', `class="mega-link" href="${h}"`)}`).join('') + '\n                ';
}

const waURL = `https://wa.me/${C.whatsapp}`;
const waIcon = `<a href="${waURL}" class="wa-link" target="_blank" rel="noopener" aria-label="WhatsApp"><i class="fa-brands fa-whatsapp"></i></a>`;

function footerContact() {
  return `
            ${T(C.address, 'li', 'class="footer-address"')}
            <li><a href="tel:${esc(C.phone)}">${esc(C.phoneDisplay)}</a>${waIcon}</li>
            <li><a href="mailto:${esc(C.email)}">${esc(C.email)}</a></li>
            ${C.email2 ? `<li><a href="mailto:${esc(C.email2)}">${esc(C.email2)}</a></li>` : ''}
            <li>${T(L('Soumettre un Brief', 'Submit a Brief'), 'a', 'href="contact"')}</li>
          `;
}
const socialIcons = () => `
            ${C.instagram ? `<a href="${esc(C.instagram)}" target="_blank" rel="noopener" aria-label="Instagram"><i class="fa-brands fa-instagram"></i></a>` : ''}
            ${C.linkedin ? `<a href="${esc(C.linkedin)}" target="_blank" rel="noopener" aria-label="LinkedIn"><i class="fa-brands fa-linkedin-in"></i></a>` : ''}
            <a href="${waURL}" target="_blank" rel="noopener" aria-label="WhatsApp"><i class="fa-brands fa-whatsapp"></i></a>
          `;
const mobileContact = () => `
          <a href="tel:${esc(C.phone)}"><i class="fa-solid fa-phone"></i> ${esc(C.phoneDisplay)}</a>
          <a href="${waURL}" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp"></i> WhatsApp</a>
          <a href="mailto:${esc(C.email)}"><i class="fa-solid fa-envelope"></i> ${esc(C.email)}</a>
        `;

function contactDetails() {
  const d = (icon, label, value) => `
            <div class="contact-detail">
              <div class="contact-detail-icon"><i class="fa-solid ${icon}"></i></div>
              <div class="contact-detail-text">
                ${T(label, 'p', 'class="detail-label"')}
                ${value}
              </div>
            </div>`;
  const email2 = C.email2 || C.email;
  return `
            ${T(L('Informations de Contact', 'Contact Information'), 'h3')}
            ${d('fa-location-dot', L('Adresse', 'Address'), T(C.address, 'p', 'class="detail-value"'))}
            ${d('fa-phone', L('Téléphone', 'Phone'), `<p class="detail-value"><a href="tel:${esc(C.phone)}">${esc(C.phoneDisplay)}</a>${waIcon}</p>`)}
            ${d('fa-envelope', L('Email', 'Email'), `<p class="detail-value"><a href="mailto:${esc(C.email)}">${esc(C.email)}</a>${C.email2 ? `<br><a href="mailto:${esc(C.email2)}">${esc(C.email2)}</a>` : ''}</p>`)}
            ${d('fa-clock', L('Horaires', 'Hours'), T(C.hours, 'p', 'class="detail-value"'))}
            ${d('fa-handshake', L('Partenariats', 'Partnership Opportunities'), `<p class="detail-value"><a href="mailto:${esc(email2)}?subject=Partnership">${esc(email2)}</a></p>`)}
            ${d('fa-user-plus', L("Rejoindre l'équipe", 'Join Our Team'), `<p class="detail-value"><a href="mailto:${esc(C.email)}?subject=Careers">${esc(C.email)}</a></p>`)}
            `;
}

// ---------------------------------------------------------------- case study extras: story chapters, reel, slides, films, gallery
const srcOf = (x) => (typeof x === 'string' ? x : (x && x.src) || '');
function caseExtras(w) {
  const out = [];
  const chapters = (w.chapters || []).filter((c) => (c.images || []).length || pick(c.title, 'en'));
  if (chapters.length) {
    out.push(`
    <section class="story" aria-label="Story">
      <div class="story-inner">
        <div class="story-rail">
          <div class="story-sticky">
            ${T(L('L’histoire', 'The story'), 'span', 'class="kicker"')}
            <ol class="story-steps">${chapters.map((c, k) => `
              <li class="story-step${k ? '' : ' is-active'}" data-step="${k}">
                ${T(c.label, 'span', 'class="story-label"')}
                ${T(c.title, 'h3', 'class="story-title"')}
                ${T(c.text, 'p', 'class="story-text"')}
              </li>`).join('')}
            </ol>
            <div class="story-progress"><span></span></div>
          </div>
        </div>
        <div class="story-media">${chapters.map((c, k) => `
          <figure class="story-frame" data-step="${k}">
            ${T(c.label, 'figcaption', 'class="story-frame-label"')}
            ${(c.images || []).map(srcOf).filter(Boolean).map((src, j) => `<img src="${esc(src)}" alt="${esc(strip(pick(c.title, 'en')))}" loading="lazy" class="story-img${j ? ' story-img-2' : ''}" data-lightbox="story">`).join('')}
            <div class="story-mobile-text">${T(c.title, 'h3', 'class="story-title"')}${T(c.text, 'p', 'class="story-text"')}</div>
          </figure>`).join('')}
        </div>
      </div>
    </section>`);
  }
  if (w.reel && w.reel.video) {
    out.push(`
    <section class="reel-band">
      <div class="reel-inner">
        <div class="reel-copy">
          ${T(L('Le film', 'The film'), 'span', 'class="kicker"')}
          ${T(w.reel.title || L('Le best-of', 'The best-of'), 'h2', 'class="sv-title"')}
          ${T(L('Appuyez sur le son : la soirée, en format reel, telle que vue sur les réseaux.', 'Turn the sound on: the night as a reel, just as it ran on social media.'), 'p', 'class="sv-lede"')}
        </div>
        <div class="phone">
          <video class="phone-video" src="${esc(w.reel.video)}" poster="${esc(w.reel.poster || '')}" playsinline muted loop preload="metadata" data-autoplay-visible></video>
          <button type="button" class="phone-sound" aria-label="Sound"><i class="fa-solid fa-volume-xmark" aria-hidden="true"></i></button>
        </div>
      </div>
    </section>`);
  }
  if ((w.slides || []).length) {
    out.push(`
    <section class="slides-band">
      <div class="slides-head">
        ${T(L('Le cas en slides', 'The case in slides'), 'span', 'class="kicker"')}
        <div class="slides-nav"><button type="button" class="slides-prev" aria-label="Previous"><i class="fa-solid fa-arrow-left"></i></button><button type="button" class="slides-next" aria-label="Next"><i class="fa-solid fa-arrow-right"></i></button></div>
      </div>
      <div class="slides-track" tabindex="0">${w.slides.map(srcOf).filter(Boolean).map((src, k) => `
        <img src="${esc(src)}" alt="Slide ${k + 1}" loading="lazy" width="1080" height="1350" data-lightbox="slides">`).join('')}
      </div>
    </section>`);
  }
  if ((w.films || []).length) {
    out.push(`
    <section class="films-band">
      <div class="films-inner">
        ${T(L('Films', 'Films'), 'span', 'class="kicker"')}
        <div class="films-grid">${w.films.map((f) => `
          <button type="button" class="film-card${f.vertical ? ' is-vertical' : ''}" data-film="${esc(f.video)}" data-vertical="${f.vertical ? '1' : '0'}">
            <img src="${esc(f.poster || '')}" alt="${esc(pick(f.title, 'en'))}" loading="lazy">
            <span class="film-play"><i class="fa-solid fa-play" aria-hidden="true"></i></span>
            ${T(f.title, 'span', 'class="film-title"')}
          </button>`).join('')}
        </div>
      </div>
    </section>`);
  }
  if ((w.gallery || []).length) {
    out.push(`
    <section class="gallery-band">
      <div class="gallery-inner">
        ${T(L('En images', 'In pictures'), 'span', 'class="kicker"')}
        <div class="masonry">${w.gallery.map((g) => `
          <figure class="masonry-item"><img src="${esc(g.image)}" alt="${esc(pick(g.caption, 'en') || w.name)}" loading="lazy" data-lightbox="gallery">${pick(g.caption, 'en') ? T(g.caption, 'figcaption') : ''}</figure>`).join('')}
        </div>
      </div>
    </section>`);
  }
  return out.join('\n');
}

// ---------------------------------------------------------------- Work page: films wall + "in pictures" mosaic
function filmsWall() {
  const films = [];
  for (const w of cases) {
    if (w.reel && w.reel.video) films.push({ title: w.reel.title || L('Best-of', 'Best-of'), video: w.reel.video, poster: w.reel.poster, vertical: true, w });
    for (const f of w.films || []) films.push({ ...f, w });
  }
  if (!films.length) return '';
  return `
          <div class="wf-head">
            ${T(L('Films', 'Films'), 'span', 'class="kicker"')}
            ${T(L('Nos projets, en mouvement', 'Our projects, in motion'), 'h2', 'class="section-intro-title"')}
          </div>
          <div class="wf-grid">${films.map((f) => `
            <figure class="wf-item${f.vertical ? ' is-vertical' : ''}">
              <button type="button" class="film-card${f.vertical ? ' is-vertical' : ''}" data-film="${esc(f.video)}" data-vertical="${f.vertical ? '1' : '0'}">
                <img src="${esc(f.poster || '')}" alt="${esc(pick(f.title, 'en'))}" loading="lazy">
                <span class="film-play"><i class="fa-solid fa-play" aria-hidden="true"></i></span>
                ${T(f.title, 'span', 'class="film-title"')}
              </button>
              <figcaption><a href="case-${f.w.slug}">${esc(f.w.client || f.w.name)} <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></a></figcaption>
            </figure>`).join('')}
          </div>`;
}
function showcaseHTML() {
  const items = site.showcase || [];
  if (!items.length) return '';
  return `
          <div class="wf-head">
            ${T(L('En images', 'In pictures'), 'span', 'class="kicker"')}
            ${T(L('Notre savoir-faire, sur le terrain', 'Our craft, in the field'), 'h2', 'class="section-intro-title"')}
          </div>
          <div class="masonry">${items.map((g) => `
            <figure class="masonry-item"><img src="${esc(g.image)}" alt="${esc(pick(g.tag, 'en'))}" loading="lazy" data-lightbox="showcase">${T(g.tag, 'figcaption')}</figure>`).join('')}
          </div>`;
}

function caseMain(w, i) {
  const next = cases[(i + 1) % cases.length];
  const tags = (w.hero?.tags || []).map((t) => T(t, 'span', 'class="page-tag"')).join('\n          ');
  const facts = (w.facts || []).map((f) => `
          <div class="quick-fact-item">
            ${T(f.label, 'div', 'class="quick-fact-label"')}
            ${T(f.value, 'div', 'class="quick-fact-value"')}
          </div>`).join('');
  const rows = (w.sections || []).map((s, k) => `
      <div class="case-row${k % 2 ? ' case-row-reverse' : ''}">
        <div class="case-row-media">${media(s.media, '', strip(pick(s.heading, 'en')) || w.name, 'width:100%;height:100%;object-fit:cover;')}</div>
        <div class="case-row-text">
          ${T(s.label, 'span', 'class="section-label"')}
          ${T(s.heading, 'h3')}
          ${T(s.text, 'p')}
        </div>
      </div>`).join('');
  const kpis = (w.kpis || []).length ? `
    <div class="kpi-section">
      <div class="kpi-section-inner">
        <div class="kpi-section-header">
          ${T(L('Résultats &amp; Impact', 'Results &amp; Impact'), 'span', 'class="section-label"')}
          ${T(L("Des chiffres qui parlent d'eux-mêmes", 'Numbers that speak for themselves'), 'h2')}
        </div>
        <div class="kpi-grid">${w.kpis.map((k) => `
          <div class="kpi-card">
            <div class="kpi-number">${esc(k.number)}</div>
            ${T(k.text, 'div', 'class="kpi-description"')}
          </div>`).join('')}
        </div>
      </div>
    </div>` : '';
  const nextTitle = next.cardTitle && (next.cardTitle.en || next.cardTitle.fr)
    ? L(strip(next.cardTitle.fr || next.cardTitle.en), strip(next.cardTitle.en || next.cardTitle.fr)) : L(next.name, next.name);
  return `<main>

    <section class="page-hero">
      <div class="page-hero-img-wrap">
        <img src="${esc(w.hero?.image || w.media?.image || w.media?.poster || '')}" width="2070" height="1380" alt="${esc(w.name)}" class="page-hero-img" fetchpriority="high">
        <div class="page-hero-overlay"></div>
      </div>
      <div class="page-hero-content">
        <div class="page-tags">
          ${tags}
        </div>
        <h1 class="page-hero-title">${esc(w.name)}</h1>
        ${T(w.hero?.subtitle, 'p', 'class="page-hero-subtitle"')}
      </div>
    </section>

    <div class="breadcrumb-bar">
      <div class="breadcrumb-inner">
        ${T(L('Accueil', 'Home'), 'a', 'href="index"')}
        <span class="breadcrumb-sep"><i class="fa-solid fa-chevron-right"></i></span>
        ${T(L('Réalisations', 'Work'), 'a', 'href="portfolio"')}
        <span class="breadcrumb-sep"><i class="fa-solid fa-chevron-right"></i></span>
        <span>${esc(w.name)}</span>
      </div>
    </div>

    <div class="gate-area gate-case" data-gate>
    <div class="case-intro${(w.intro?.paragraphs || []).length ? '' : ' is-compact'}">
      <div class="case-intro-grid">
        <div class="case-intro-text">
          ${T(w.intro?.label, 'span', 'class="section-label"')}
          ${T(w.intro?.heading, 'h2')}
          ${(w.intro?.paragraphs || []).map((p) => T(p, 'p')).join('\n          ')}
        </div>
        <aside class="case-quick-facts">
          ${T(L('Fiche Projet', 'Project Sheet'), 'h4')}${facts}
        </aside>
      </div>
    </div>

    <div class="case-sections">${rows}
    </div>
${kpis}
${caseExtras(w)}
    </div>
    <div class="next-project">
      <div class="next-project-inner">
        <div>
          ${T(L('Projet Suivant', 'Next Project'), 'p', 'class="next-project-label"')}
          ${T(nextTitle, 'p', 'class="next-project-title"')}
        </div>
        <a href="case-${next.slug}" style="display:flex;align-items:center;gap:16px;text-decoration:none;" aria-label="${esc(next.name)}">
          <div class="next-project-arrow"><i class="fa-solid fa-arrow-right"></i></div>
        </a>
      </div>
    </div>

  </main>`;
}

function relatedHTML(a) {
  const pool = insights.filter((x) => x !== a && slugOk(x.slug) && hasPage(x));
  const rel = [...pool.filter((x) => x.category === a.category), ...pool.filter((x) => x.category !== a.category)].slice(0, 3);
  if (!rel.length) return '';
  return `
    <section class="article-related">
      ${T(L('À lire aussi', 'Keep reading'), 'h2', 'class="article-related-title"')}
      <div class="article-related-grid">${rel.map((x) => `
        <a href="blog-${x.slug}" class="article-card">
          <div class="article-img-wrap"><img src="${esc(x.image)}" width="600" height="400" loading="lazy" alt="${esc(x.imageAlt || strip(pick(x.title, 'en')))}"></div>
          <div class="article-content">${T(x.tag, 'span', 'class="article-tag"')}${T(x.title, 'p', 'class="article-title"')}</div>
        </a>`).join('')}
      </div>
    </section>`;
}

function articleMain(a) {
  const blocks = (a.blocks || []).map((b) => {
    if (b.type === 'heading') return T(b.text, 'h2');
    if (b.type === 'quote') return T(b.text, 'div', 'class="article-highlight"');
    if (b.type === 'cards') return `<div class="kpi-grid">${(b.items || []).map((it) => `
        <div class="kpi-card">
          ${T(it.title, 'div', 'class="kpi-label"')}
          ${T(it.text, 'p')}
        </div>`).join('')}
      </div>`;
    if (b.type === 'image') return `<figure class="article-figure">${media({ image: b.image }, '', strip(pick(b.caption, 'en')))}${pick(b.caption, 'en') ? T(b.caption, 'figcaption') : ''}</figure>`;
    if (b.type === 'html') return T(b.html, 'div', 'class="article-html"');
    if (b.type === 'list') return `<ul class="article-list">${(b.items || []).map((it) => T(it.text || it, 'li')).join('')}</ul>`;
    if (b.type === 'faq') return `<section class="article-faq">${T(L('Questions fréquentes', 'Frequently asked questions'), 'h2')}${(b.items || []).map((it) => `
        <details class="faq-item">${T(it.q, 'summary')}${T(it.a, 'p')}</details>`).join('')}</section>`;
    return T(b.text, 'p');
  }).join('\n\n      ');
  const cta = a.cta && (pick(a.cta.title, 'en')) ? `
      <div class="article-cta">
        ${T(a.cta.title, 'h3')}
        ${pick(a.cta.text, 'en') ? T(a.cta.text, 'p') : ''}
        ${T(pick(a.cta.button, 'en') ? a.cta.button : L('Parler à un expert', 'Talk to an expert'), 'a', `href="${esc(a.cta.href || 'contact')}" class="btn btn-hero"`)}
      </div>` : '';
  return `<main class="article-page">

    <div class="article-hero">
      ${T(a.tag, 'span', 'class="article-tag"')}
      ${T(a.title, 'h1', 'class="article-hero-title"')}
      <div class="article-meta">
        <span><i class="fa-regular fa-calendar"></i> ${T(L(fmtDate(a.date, 'fr'), fmtDate(a.date, 'en')))}</span>
        <span><i class="fa-regular fa-clock"></i> ${T(L(`${a.readMinutes} min de lecture`, `${a.readMinutes} min read`))}</span>
      </div>
      <img src="${esc(a.heroImage || a.image)}" width="1200" height="800" alt="${esc(a.imageAlt || strip(pick(a.title, 'en')))}" class="article-hero-img" fetchpriority="high">
    </div>

    <div class="article-body">
      <a href="insights" class="back-link">
        <i class="fa-solid fa-arrow-left"></i> ${T(L('Retour aux Insights', 'Back to Insights'))}
      </a>

      ${blocks}
${cta}
    </div>
${relatedHTML(a)}
  </main>`;
}

// ---------------------------------------------------------------- page list
const templates = {
  case: fs.readFileSync(path.join(ROOT, 'cms/templates/case.html'), 'utf8'),
  article: fs.readFileSync(path.join(ROOT, 'cms/templates/article.html'), 'utf8'),
};
const pages = [];
for (const f of fs.readdirSync(ROOT).filter((x) => x.endsWith('.html'))) {
  if (/^(case|blog)-/.test(f)) continue; // generated from content/
  pages.push({ name: f.replace(/\.html$/, ''), html: fs.readFileSync(path.join(ROOT, f), 'utf8'), kind: 'page' });
}
cases.forEach((w, i) => pages.push({ name: `case-${w.slug}`, html: templates.case.replace('{{MAIN}}', caseMain(w, i)), kind: 'case', item: w }));
insights.filter((a) => slugOk(a.slug) && hasPage(a)).forEach((a) => pages.push({ name: `blog-${a.slug}`, html: templates.article.replace('{{MAIN}}', articleMain(a)), kind: 'article', item: a }));
const pageNames = new Set(pages.map((p) => p.name));

// ---------------------------------------------------------------- SEO head
const urlFor = (name, lang) => {
  const p = name === 'index' ? '' : name;
  return lang === 'fr' ? `${SITE}/fr${p ? '/' + p : ''}` : `${SITE}/${p}`;
};

function seoFor(page, lang) {
  const base = seo.pages[page.name];
  if (page.kind === 'case') {
    const w = page.item;
    const d = pick(w.seo?.description, lang) || strip(pick(w.hero?.subtitle, lang));
    return {
      title: lang === 'fr' ? `${w.name} — Étude de cas | Dazzlea` : `${w.name} — Case Study | Dazzlea`,
      description: d, image: ((u) => (u && u.startsWith('/') ? SITE + u : u))((w.hero?.image || '').replace(/w=\d+/, 'w=1200')) || OG_DEFAULT, type: 'article',
      crumbs: [[lang === 'fr' ? 'Accueil' : 'Home', 'index'], [lang === 'fr' ? 'Réalisations' : 'Work', 'portfolio'], [w.name, page.name]],
    };
  }
  if (page.kind === 'article') {
    const a = page.item;
    return {
      title: `${strip(pick(a.title, lang))} | Dazzlea`,
      description: pick(a.seo?.description, lang) || strip(pick(a.excerpt, lang)),
      image: ((u) => (u && u.startsWith('/') ? SITE + u : u))((a.heroImage || a.image || '').replace(/w=\d+/, 'w=1200')) || OG_DEFAULT, type: 'article',
      crumbs: [[lang === 'fr' ? 'Accueil' : 'Home', 'index'], ['Insights', 'insights'], [strip(pick(a.title, lang)), page.name]],
    };
  }
  if (!base) throw new Error(`cms/seo.json has no entry for page "${page.name}"`);
  return { title: base.title[lang], description: base.description[lang], image: base.image || OG_DEFAULT, type: 'website', noindex: !!base.noindex, crumbs: base.crumb ? [[lang === 'fr' ? 'Accueil' : 'Home', 'index'], [base.crumb[lang], page.name]] : null };
}

function jsonLd(page, lang, s) {
  const blocks = [];
  const org = {
    '@type': 'ProfessionalService', '@id': `${SITE}/#organization`, name: 'Dazzlea', alternateName: 'Dazzlea Agency',
    url: `${SITE}/`, logo: `${SITE}/android-chrome-512x512.png`, image: OG_DEFAULT,
    description: seo.pages.index.description[lang], telephone: C.phone, email: C.email, priceRange: '$$',
    address: { '@type': 'PostalAddress', streetAddress: strip(C.address.fr).replace(/,?\s*Casablanca.*$/i, ''), addressLocality: 'Casablanca', addressRegion: 'Casablanca-Settat', addressCountry: 'MA' },
    areaServed: [{ '@type': 'Country', name: 'Morocco' }, { '@type': 'Place', name: 'Middle East and North Africa (MENA)' }, { '@type': 'Place', name: 'Africa' }],
    openingHoursSpecification: [{ '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], opens: '09:00', closes: '18:00' }],
    knowsAbout: ['Gen Z marketing', 'Youth marketing', 'Campus activation', 'Influencer marketing', 'Event management', 'Experiential marketing', 'Brand activation', 'Scenography', 'Communication', 'Digital marketing', 'Public relations'],
    sameAs: [C.instagram, C.linkedin].filter(Boolean),
    contactPoint: [{ '@type': 'ContactPoint', telephone: C.phone, email: C.email, contactType: 'sales', availableLanguage: ['French', 'English', 'Arabic'] }],
  };
  if (page.name === 'index') {
    blocks.push(org);
    blocks.push({ '@type': 'WebSite', '@id': `${SITE}/#website`, url: `${SITE}/`, name: 'Dazzlea', inLanguage: lang === 'fr' ? 'fr-MA' : 'en', publisher: { '@id': `${SITE}/#organization` } });
  }
  if (page.name === 'contact') blocks.push({ ...org, '@type': 'ProfessionalService' });
  if (page.kind === 'article') {
    const a = page.item;
    blocks.push({
      '@type': 'BlogPosting', headline: strip(pick(a.title, lang)).slice(0, 110), description: s.description, image: [s.image],
      datePublished: a.date, dateModified: a.updated || a.date, inLanguage: lang === 'fr' ? 'fr' : 'en',
      mainEntityOfPage: urlFor(page.name, lang), articleSection: strip(pick(a.tag, lang)),
      ...(a.keywords ? { keywords: pick(a.keywords, lang) } : {}),
      wordCount: (a.blocks || []).map((b) => strip(pick(b.text, lang)) + ' ' + (b.items || []).map((it) => strip(pick(it.text || it, lang) || pick(it.q, lang) + ' ' + pick(it.a, lang) + ' ' + pick(it.text, lang))).join(' ')).join(' ').split(/\s+/).filter(Boolean).length,
      author: { '@type': 'Organization', name: 'Dazzlea', url: `${SITE}/` },
      publisher: { '@type': 'Organization', name: 'Dazzlea', logo: { '@type': 'ImageObject', url: `${SITE}/android-chrome-512x512.png` } },
    });
  }
  if (page.kind === 'article') {
    const faq = (page.item.blocks || []).find((b) => b.type === 'faq');
    if (faq) blocks.push({ '@type': 'FAQPage', mainEntity: faq.items.map((it) => ({ '@type': 'Question', name: strip(pick(it.q, lang)), acceptedAnswer: { '@type': 'Answer', text: strip(pick(it.a, lang)) } })) });
  }
  if (page.name === 'insights') {
    blocks.push({ '@type': 'Blog', '@id': urlFor('insights', lang) + '#blog', name: 'Dazzlea News & Insights', url: urlFor('insights', lang), inLanguage: lang === 'fr' ? 'fr' : 'en', publisher: { '@id': `${SITE}/#organization` },
      blogPost: insights.filter((x) => slugOk(x.slug) && hasPage(x)).map((x) => ({ '@type': 'BlogPosting', headline: strip(pick(x.title, lang)).slice(0, 110), url: urlFor('blog-' + x.slug, lang), datePublished: x.date, image: /^https?:/.test(x.image) ? x.image : SITE + x.image })) });
  }
  if (page.name === 'gen-z-lab') {
    blocks.push({ '@type': 'Service', name: 'Dazzlea Gen Z Lab', serviceType: 'Gen Z marketing, events and brand activation', provider: { '@id': `${SITE}/#organization` }, areaServed: ['Morocco', 'Africa'], url: urlFor('gen-z-lab', lang), description: s.description });
  }
  if (s.crumbs) {
    blocks.push({ '@type': 'BreadcrumbList', itemListElement: s.crumbs.map(([n, p], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: urlFor(p, lang) })) });
  }
  if (!blocks.length) return '';
  return `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': blocks }).replace(/</g, '\\u003c')}</script>`;
}

function headBlock(page, lang) {
  const s = seoFor(page, lang);
  const url = urlFor(page.name, lang);
  const is404 = page.name === '404';
  const alt = is404 ? '' : `
  <link rel="canonical" href="${url}">
  <link rel="alternate" hreflang="en" href="${urlFor(page.name, 'en')}">
  <link rel="alternate" hreflang="fr" href="${urlFor(page.name, 'fr')}">
  <link rel="alternate" hreflang="x-default" href="${urlFor(page.name, 'en')}">`;
  return `
  <title>${esc(s.title)}</title>
  <meta name="description" content="${esc(s.description)}">
  <meta name="robots" content="${s.noindex || is404 ? 'noindex, follow' : 'index, follow, max-image-preview:large, max-snippet:-1'}">${alt}
  <meta property="og:site_name" content="Dazzlea">
  <meta property="og:type" content="${s.type}">
  <meta property="og:title" content="${esc(s.title)}">
  <meta property="og:description" content="${esc(s.description)}">
  <meta property="og:url" content="${url}">
  <meta property="og:image" content="${esc(s.image)}">
  <meta property="og:image:alt" content="Dazzlea — ${lang === 'fr' ? 'Agence événementielle & marketing expérientiel, Casablanca' : 'Event & experience marketing agency, Casablanca'}">
  <meta property="og:locale" content="${lang === 'fr' ? 'fr_FR' : 'en_US'}">
  <meta property="og:locale:alternate" content="${lang === 'fr' ? 'en_US' : 'fr_FR'}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(s.title)}">
  <meta name="twitter:description" content="${esc(s.description)}">
  <meta name="twitter:image" content="${esc(s.image)}">
  <link rel="icon" href="/favicon.ico" sizes="48x48">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="icon" href="/favicon-96x96.png" type="image/png" sizes="96x96">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <link rel="manifest" href="/site.webmanifest">
  <meta name="theme-color" content="#111111">
  ${seo.googleSiteVerification ? `<meta name="google-site-verification" content="${esc(seo.googleSiteVerification)}">` : ''}
  ${jsonLd(page, lang, s)}
`;
}

// ---------------------------------------------------------------- page transform
const ASSET_ATTRS = ['src', 'href', 'poster'];
const isRelAsset = (v) => v && !/^(https?:|\/\/|\/|#|mailto:|tel:|data:|javascript:)/i.test(v);

function render(page, lang) {
  const root = parse(page.html, { comment: true });
  const head = root.querySelector('head');

  // 1. CMS regions
  const q = (s) => root.querySelector(s);
  if (page.name === 'index') {
    q('#work .grid-container')?.set_content(homeCards());
    q('.stats-container')?.set_content(statsHTML());
  }
  if (page.name === 'portfolio') {
    const grid = q('.portfolio-grid-page');
    if (grid) {
      const keep = grid.querySelectorAll('.portfolio-card').filter((c) => !(c.querySelector('a')?.getAttribute('href') || '').startsWith('case-')).map((c) => c.toString()).join('\n');
      grid.set_content(portfolioCards(keep));
    }
  }
  if (page.name === 'insights') q('.insights-grid-inner')?.set_content(insightsGrid());
  if (page.name === 'contact') q('.contact-info-card')?.querySelectorAll('h3, .contact-detail').forEach((n, i) => (i === 0 ? n.replaceWith(contactDetails()) : n.remove()));
  root.querySelectorAll('.mega-col').forEach((col) => {
    if (col.querySelector('a.mega-link[href^="case-"]')) {
      col.set_content(T(L('Nos savoir-faire', 'Signature formats'), 'span', 'class="mega-col-title"') + megaFormats());
    } else if (col.querySelector('a.mega-link[href^="portfolio?filter="]')) {
      col.set_content(T(L('Par pôle', 'By pole'), 'span', 'class="mega-col-title"') + megaPoles());
    }
  });
  if (page.name === 'about') q('.stats-section .stats-inner')?.set_content(aboutStats());
  root.querySelectorAll('[data-cms="poles"]').forEach((n) => n.set_content(polesHTML()));
  root.querySelectorAll('[data-cms="work-filters"]').forEach((n) => n.set_content(workFilters()));
  root.querySelectorAll('[data-cms="clients"]').forEach((n) => n.set_content(clientsHTML()));
  root.querySelectorAll('[data-cms="films"]').forEach((n) => n.set_content(filmsWall()));
  root.querySelectorAll('[data-cms="showcase"]').forEach((n) => n.set_content(showcaseHTML()));
  root.querySelectorAll('[data-cms="offer"]').forEach((n) => n.set_content(offerHTML()));
  root.querySelectorAll('[data-ph-' + lang + ']').forEach((n) => n.setAttribute('placeholder', n.getAttribute('data-ph-' + lang)));
  root.querySelectorAll('[data-gate]').forEach((n, i) => n.insertAdjacentHTML('beforeend', gateHTML(`${page.name}-${i}`)));
  // Gen Z Lab: global nav, mobile nav and footer links
  root.querySelectorAll('ul.nav-links').forEach((ul) => {
    if (ul.querySelector('a[href="gen-z-lab"]')) return;
    const ins = ul.querySelector('a.nav-item[href="insights"]')?.parentNode;
    if (ins) ins.insertAdjacentHTML('beforebegin', '<li><a href="gen-z-lab" class="nav-item nav-genz" data-fr="Gen Z Lab" data-en="Gen Z Lab">Gen Z Lab</a></li>');
  });
  root.querySelectorAll('ul.mobile-nav-links').forEach((ul) => {
    if (ul.querySelector('a[href="gen-z-lab"]')) return;
    const ins = ul.querySelector('a[href="insights"]')?.parentNode;
    if (!ins) return;
    ins.insertAdjacentHTML('beforebegin', '<li><a href="gen-z-lab" class="mobile-nav-item nav-genz"><span class="mn-n">00</span><span data-fr="Gen Z Lab" data-en="Gen Z Lab">Gen Z Lab</span></a></li>');
    ul.childNodes.filter((c) => c.tagName === 'LI').forEach((li, i) => { li.setAttribute('style', '--i:' + i); const n = li.querySelector('.mn-n'); if (n) n.set_content(String(i + 1).padStart(2, '0')); });
  });
  root.querySelectorAll('.footer-col ul.footer-links').forEach((ul) => {
    const ins = ul.querySelector('a[href="insights"]')?.parentNode;
    if (ins && !ul.querySelector('a[href="gen-z-lab"]')) ins.insertAdjacentHTML('beforebegin', '<li><a href="gen-z-lab" data-fr="Dazzlea Gen Z Lab" data-en="Dazzlea Gen Z Lab">Dazzlea Gen Z Lab</a></li>');
  });
  root.querySelectorAll('ul.footer-contact-list').forEach((u) => u.set_content(footerContact()));
  root.querySelectorAll('.footer-about-col .social-icons, .mobile-nav-social').forEach((u) => u.set_content(socialIcons()));
  root.querySelectorAll('.mobile-nav-contact').forEach((u) => u.set_content(mobileContact()));

  // 2. Language: write the right language into the HTML (what Google indexes)
  root.querySelectorAll('[data-fr]').forEach((el) => {
    const v = el.getAttribute(`data-${lang}`);
    if (v) el.set_content(v);
  });
  root.querySelector('html')?.setAttribute('lang', lang === 'fr' ? 'fr' : 'en');

  // 3. Links & assets: absolute paths so /fr/ pages work; page links stay inside the language
  const prefix = lang === 'fr' ? '/fr' : '';
  root.querySelectorAll('[src], [href], [poster]').forEach((el) => {
    for (const a of ASSET_ATTRS) {
      const v = el.getAttribute(a);
      if (!isRelAsset(v)) continue;
      const m = v.match(/^([a-z0-9-]+)(\?[^#]*)?(#.*)?$/i);
      if (el.tagName === 'A' && m && pageNames.has(m[1])) {
        const p = m[1] === 'index' ? (prefix || '/') : `${prefix}/${m[1]}`;
        el.setAttribute(a, p + (m[2] || '') + (m[3] || ''));
      } else if (el.tagName === 'A' && m) {
        el.setAttribute(a, `${prefix}/${v}`);
      } else {
        el.setAttribute(a, '/' + v.replace(/^\.\//, ''));
      }
    }
  });
  // language switch → the real alternate URL
  root.querySelectorAll('.lang-btn').forEach((b) => {
    const l = b.getAttribute('data-lang');
    b.setAttribute('data-href', urlFor(page.name, l).replace(SITE, '') || '/');
    if (l === lang) b.classList.add('active'); else b.classList.remove('active');
  });

  // 4. SEO head: drop old SEO/icon tags, inject the generated block after the viewport meta
  head.querySelectorAll('title, meta[name="description"], meta[name="robots"], meta[name="theme-color"], meta[name^="twitter:"], meta[property^="og:"], link[rel="canonical"], link[rel="alternate"], link[rel="icon"], link[rel="apple-touch-icon"], link[rel="manifest"], script[type="application/ld+json"], meta[name="google-site-verification"]').forEach((n) => n.remove());
  const vp = head.querySelector('meta[name="viewport"]');
  if (vp) vp.insertAdjacentHTML('afterend', headBlock(page, lang)); else head.insertAdjacentHTML('afterbegin', headBlock(page, lang));

  return '<!DOCTYPE html>\n' + root.toString().replace(/^\s*<!DOCTYPE html>\s*/i, '').replace(/\n\s*\n\s*\n/g, '\n\n');
}

// ---------------------------------------------------------------- write
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(path.join(DIST, 'fr'), { recursive: true });

const SKIP = new Set(['dist', 'node_modules', 'cms', 'api', 'content', '.git', '.vercel', '.claude', 'package.json', 'package-lock.json', 'vercel.json', 'Wodz', 'dazzle & connect', 'Référence', 'Case study', 'README.md', '.gitignore', '.env', '.env.local', 'robots.txt', 'sitemap.xml']);
for (const f of fs.readdirSync(ROOT)) {
  if (SKIP.has(f) || f.endsWith('.html') || f.startsWith('.') || /.jpe?g$/i.test(f)) continue;
  fs.cpSync(path.join(ROOT, f), path.join(DIST, f), { recursive: true });
}

for (const page of pages) {
  for (const lang of LANGS) {
    const out = lang === 'fr' ? path.join(DIST, 'fr', page.name + '.html') : path.join(DIST, page.name + '.html');
    fs.writeFileSync(out, render(page, lang));
  }
}

// sitemap with hreflang alternates
const today = new Date().toISOString().slice(0, 10);
const prio = { index: '1.0', services: '0.9', 'gen-z-lab': '0.9', portfolio: '0.9', contact: '0.8', about: '0.8', insights: '0.7' };
const indexable = pages.filter((p) => p.name !== '404' && !(seo.pages[p.name] && seo.pages[p.name].noindex));
const sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">'];
for (const p of indexable) {
  const lastmod = p.kind === 'article' ? (p.item.updated || p.item.date) : today;
  for (const lang of LANGS) {
    sm.push(`  <url><loc>${urlFor(p.name, lang)}</loc><lastmod>${lastmod}</lastmod><priority>${prio[p.name] || (p.kind === 'page' ? '0.5' : '0.6')}</priority>` +
      LANGS.map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${urlFor(p.name, l)}"/>`).join('') +
      `<xhtml:link rel="alternate" hreflang="x-default" href="${urlFor(p.name, 'en')}"/></url>`);
  }
}
sm.push('</urlset>');
fs.writeFileSync(path.join(DIST, 'sitemap.xml'), sm.join('\n') + '\n');
fs.writeFileSync(path.join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${SITE}/sitemap.xml\n`);

console.log(`Built ${pages.length} pages × ${LANGS.length} languages → dist/  (${cases.length} case studies, ${pages.filter((p) => p.kind === 'article').length} articles)`);
