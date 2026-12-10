/**
 * Builds /academy and its lesson pages from data/academy.json (written by Iqraa's
 * e2e/academy/publish.mjs). Same contract as tools-build-blog.mjs: run by hand, commit
 * what it writes, no build on deploy. A lesson with `media: null` is not published.
 *
 *   node tools-build-academy.mjs && node tools-build-curriculum.mjs
 *
 * The second command writes the sitemap and llms.txt, which list the pages this one made.
 *
 * ## Fail closed
 *
 * Everything is validated and rendered before the first file is written, so a bad data
 * file leaves the previous pages untouched. In particular a malformed hotspot FAILS THE
 * BUILD rather than being dropped: the ring is what tells a visitor where to tap, and a
 * step that silently lost it (or showed it off the screenshot) is a recorder bug that
 * should be seen by whoever is publishing, not shipped. A step with no hotspot at all is
 * valid (`hotspot: null`): it gets no data-* attributes and the player shows a «التالي» button.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, unlinkSync } from 'node:fs';

const root = new URL('./', import.meta.url);
const SITE = 'https://www.iqrra.com';
const APP = 'https://app.iqrra.com';
const SOCIAL_IMAGE = '/img/og.jpg'; // 1200x630: the lesson poster is 780x2024, which no social card shows well
const SHOT = { w: 780, h: 1688 }; // the walkthrough screenshots; the poster and video are 780x2024

const dataFile = new URL('./data/academy.json', root);
if (!existsSync(dataFile)) {
  console.error('data/academy.json is missing: publish the recordings first (node academy/publish.mjs <this checkout>, from the Iqraa repo\'s e2e/).');
  process.exit(1);
}
const data = JSON.parse(readFileSync(dataFile, 'utf8'));
const published = data.lessons.filter((l) => l.media);
const trackTitle = new Map(data.tracks.map((t) => [t.id, t.title]));

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const arabicNum = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
const tryHref = (l) => (l.tryPath === '/' ? `${APP}/register` : `${APP}/register?next=${encodeURIComponent(l.tryPath)}`);
// "<" is escaped so no string in the data can close the script element; JSON.parse gives it back.
const ld = (obj) => `\n<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;
const minutesLabel = (n) => (n === 1 ? 'دقيقة واحدة' : n === 2 ? 'دقيقتان' : n >= 3 && n <= 10 ? `${arabicNum(n)} دقائق` : `${arabicNum(n)} دقيقة`);

function fail(where, what) {
  console.error(`academy build failed — ${where}: ${what}`);
  process.exit(1);
}

const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
/** A hotspot is null or four finite numbers that lie inside the screenshot (percent). */
function checkHotspot(where, h) {
  if (h === null || h === undefined) return null;
  const { x, y, w, h: ht } = h;
  if (![x, y, w, ht].every(isNum)) fail(where, `hotspot needs four finite numbers (x, y, w, h), got ${JSON.stringify(h)}`);
  if (!(w > 0 && ht > 0 && x >= 0 && y >= 0 && x + w <= 100.5 && y + ht <= 100.5)) {
    fail(where, `hotspot ${JSON.stringify(h)} is not inside the screenshot (w, h > 0; x, y >= 0; x + w and y + h <= 100.5)`);
  }
  return { x, y, w, h: ht };
}

for (const l of published) {
  const at = `lesson "${l.id}"`;
  if (!/^[a-z0-9][a-z0-9-]*$/.test(String(l.id))) fail(at, 'id must be lowercase letters, digits and hyphens (it is a URL)');
  for (const k of ['title', 'summary', 'tryPath']) if (!isText(l[k])) fail(at, `${k} is empty`);
  if (!l.tryPath.startsWith('/')) fail(at, 'tryPath must start with "/"');
  if (!isNum(l.minutes)) fail(at, 'minutes must be a number');
  for (const k of ['steps', 'tips']) if (!Array.isArray(l[k]) || !l[k].length || !l[k].every(isText)) fail(at, `${k} must be a non-empty list of text`);
  const m = l.media;
  for (const k of ['video', 'poster', 'duration', 'recordedAt']) if (!isText(m[k])) fail(at, `media.${k} is empty`);
  if (!Array.isArray(m.steps) || !m.steps.length) fail(at, 'media.steps is empty');
  m.steps.forEach((s, k) => {
    if (!isText(s.image)) fail(`${at}, step ${k + 1}`, 'image is empty');
    // The caption is the image's alt and the figcaption: a step without one is unreadable to a screen reader.
    if (!isText(s.caption)) fail(`${at}, step ${k + 1}`, 'caption is empty');
    s.hotspot = checkHotspot(`${at}, step ${k + 1}`, s.hotspot);
  });
}

const head = (title, description, path, jsonld) => `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<!-- Google Tag Manager -->
<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','GTM-MVPZSS5S');</script>
<!-- End Google Tag Manager -->
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="canonical" href="${SITE}${path}">
<meta property="og:type" content="website">
<meta property="og:url" content="${SITE}${path}">
<meta property="og:locale" content="ar_JO">
<meta property="og:site_name" content="إقرأ">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${SITE}${SOCIAL_IMAGE}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:type" content="image/jpeg">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${SITE}${SOCIAL_IMAGE}">
<meta name="theme-color" content="#0C3B2E">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Amiri:wght@700&family=IBM+Plex+Sans+Arabic:wght@400;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/manhaj.css">
<link rel="stylesheet" href="/blog.css">
<link rel="stylesheet" href="/academy.css">
<script src="/ph.js" defer></script>${jsonld}
</head>
<body>
<!-- Google Tag Manager (noscript) -->
<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-MVPZSS5S"
height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>
<!-- End Google Tag Manager (noscript) -->

<header>
  <div class="wrap">
    <a class="brand" href="/">
      <img src="/logo-lockup.svg" width="90" height="40" alt="إقرأ">
    </a>
    <div class="head-cta">
      <a class="btn-sm btn-sm-primary" href="${APP}">ابدأ الآن</a>
      <a class="btn-sm" href="/academy">الأكاديمية</a>
      <a class="btn-sm" href="/manhaj">المناهج</a>
    </div>
  </div>
</header>
`;

const footer = (script) => `
<footer>
  <div class="wrap">
    <p><a href="/">إقرأ</a> · مساعد المعلم العربي · الأردن ٢٠٢٦</p>
    <p><a href="/academy">الأكاديمية</a> · <a href="/blog">المدونة</a> · <a href="/manhaj">المناهج</a> · <a href="/privacy">سياسة الخصوصية</a></p>
  </div>
</footer>
${script ? '<script src="/academy.js" defer></script>\n' : ''}</body>
</html>
`;

const crumbs = (trail) => ({
  '@type': 'BreadcrumbList',
  itemListElement: trail.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + path })),
});

const INDEX_TITLE = 'أكاديمية إقرأ: تعلّم استخدام إقرأ في دقائق';
const INDEX_DESC = 'دروس قصيرة بالفيديو وخطوات تفاعلية تشرح كيف يحضّر المعلم درسه واختباره ويقرأ نتائج طلابه في إقرأ.';

function lessonPage(l) {
  const m = l.media;
  const others = published.filter((x) => x.id !== l.id);
  const path = `/academy/${l.id}`;
  const graph = ld({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'VideoObject', name: l.title, description: l.summary, inLanguage: 'ar',
        thumbnailUrl: [SITE + m.poster], uploadDate: m.recordedAt, duration: m.duration, contentUrl: SITE + m.video,
      },
      crumbs([['إقرأ', '/'], ['الأكاديمية', '/academy'], [l.title, path]]),
    ],
  });
  const steps = m.steps.map((s, k) => {
    const hot = s.hotspot ? ` data-x="${s.hotspot.x}" data-y="${s.hotspot.y}" data-w="${s.hotspot.w}" data-h="${s.hotspot.h}"` : '';
    return `    <li class="walk-step"${hot}><figure><img src="${esc(s.image)}" width="${SHOT.w}" height="${SHOT.h}" alt="${esc(s.caption)}" loading="${k ? 'lazy' : 'eager'}"><figcaption>${esc(s.caption)}</figcaption></figure></li>`;
  }).join('\n');
  return `${head(`${l.title} | أكاديمية إقرأ`, l.summary, path, graph)}
<main class="wrap">
<section class="academy-hero">
  <p class="academy-meta"><a href="/academy">الأكاديمية</a> · ${esc(trackTitle.get(l.track) ?? '')} · ${minutesLabel(l.minutes)}</p>
  <h1>${esc(l.title)}</h1>
  <p class="lede">${esc(l.summary)}</p>
</section>
<video class="academy-video" controls playsinline preload="metadata" poster="${esc(m.poster)}" width="780" height="2024">
  <source src="${esc(m.video)}" type="video/mp4">
</video>
<p class="academy-meta">التسجيل أعلاه من حساب تجريبي: الصف والطلبة والنتائج فيه بيانات تجريبية، وفي تطبيقك ترى صفوفك وطلبتك ونتائجهم.</p>
<section class="academy-section" data-walkthrough>
  <h2>الشرح خطوة بخطوة</h2>
  <ol class="walk-steps">
${steps}
  </ol>
</section>
<section class="academy-section">
  <h2>الخطوات</h2>
  <ol>
${l.steps.map((s) => `    <li>${esc(s)}</li>`).join('\n')}
  </ol>
</section>
<section class="academy-section">
  <h2>نصائح</h2>
  <ul class="academy-tips">
${l.tips.map((s) => `    <li>${esc(s)}</li>`).join('\n')}
  </ul>
</section>
<div class="academy-try">
  <a class="btn btn-primary try-link" href="${tryHref(l)}">جرّبها الآن</a>
  <span class="academy-meta">مجانًا، وتحتاج إلى حساب معلم.</span>
</div>${others.length ? `
<section class="academy-section">
  <h2>دروس أخرى في الأكاديمية</h2>
  <ul>
${others.map((o) => `    <li><a href="/academy/${o.id}">${esc(o.title)}</a></li>`).join('\n')}
  </ul>
</section>` : ''}
</main>
${footer(true)}`;
}

function indexPage() {
  const graph = ld({ '@context': 'https://schema.org', '@graph': [crumbs([['إقرأ', '/'], ['الأكاديمية', '/academy']])] });
  const tracks = data.tracks.map((t) => {
    const ls = published.filter((l) => l.track === t.id);
    if (!ls.length) return '';
    return `<section class="academy-track">
  <h2>${esc(t.title)}</h2>
  <ul class="academy-cards">
${ls.map((l) => `    <li class="academy-card"><a href="/academy/${l.id}"><img src="${esc(l.media.poster)}" width="780" height="1000" alt="" loading="lazy"><span>${esc(l.title)}</span></a></li>`).join('\n')}
  </ul>
</section>`;
  }).filter(Boolean).join('\n');
  return `${head(INDEX_TITLE, INDEX_DESC, '/academy', graph)}
<main class="wrap">
<section class="academy-hero">
  <h1>أكاديمية إقرأ</h1>
  <p class="lede">${esc(INDEX_DESC)}</p>
</section>
${tracks}
</main>
${footer(false)}`;
}

// Render first, write after: a failure above leaves the previous build untouched.
const pages = published.length
  ? [['academy.html', indexPage()], ...published.map((l) => [`academy/${l.id}.html`, lessonPage(l)])]
  : [];

mkdirSync(new URL('./academy/', root), { recursive: true });
// A lesson that lost its media must lose its page too.
for (const f of readdirSync(new URL('./academy/', root))) {
  if (f.endsWith('.html') && !published.some((l) => `${l.id}.html` === f)) unlinkSync(new URL(`./academy/${f}`, root));
}
for (const [file, html] of pages) writeFileSync(new URL(`./${file}`, root), html, 'utf8');
if (!published.length && existsSync(new URL('./academy.html', root))) unlinkSync(new URL('./academy.html', root));
console.log(`wrote academy: ${published.length} of ${data.lessons.length} lessons published`);
