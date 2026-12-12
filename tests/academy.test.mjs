// node --test tests/academy.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import core from '../academy.js';

test('clampIndex keeps the step inside the walkthrough', () => {
  assert.equal(core.clampIndex(-1, 4), 0);
  assert.equal(core.clampIndex(2, 4), 2);
  assert.equal(core.clampIndex(9, 4), 3);
});

test('hotspotStyle places the ring by physical left/top, in percent (the screenshot is not mirrored in RTL)', () => {
  assert.equal(core.hotspotStyle({ x: 10, y: 80.5, w: 30, h: 6 }), 'left:10%;top:80.5%;width:30%;height:6%');
});

test('stepLabel speaks Arabic digits', () => {
  assert.equal(core.toArabicDigits(12), '١٢');
  assert.equal(core.stepLabel(0, 4), 'الخطوة ١ من ٤');
});

test('arrowDelta follows the reading direction', () => {
  assert.equal(core.arrowDelta('ArrowLeft', true), 1);   // RTL: left is forward
  assert.equal(core.arrowDelta('ArrowRight', true), -1);
  assert.equal(core.arrowDelta('ArrowRight', false), 1); // LTR: right is forward
  assert.equal(core.arrowDelta('ArrowLeft', false), -1);
  assert.equal(core.arrowDelta('ArrowUp', true), 0);
  assert.equal(core.arrowDelta('Enter', false), 0);
});

// ---------------------------------------------------------------------------
// Build invariants (Task 11). They read data/academy.json when it exists; in a checkout
// without it (before the first publish) the data-driven ones pass vacuously.
// ---------------------------------------------------------------------------
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const data = existsSync(new URL('data/academy.json', root)) ? JSON.parse(read('data/academy.json')) : { lessons: [] };
const published = data.lessons.filter((l) => l.media);

test('every published lesson has its page, video, poster and step images', () => {
  for (const l of published) {
    assert.ok(existsSync(new URL(`academy/${l.id}.html`, root)), `academy/${l.id}.html`);
    for (const p of [l.media.video, l.media.poster, ...l.media.steps.map((s) => s.image)]) {
      assert.ok(existsSync(new URL(`.${p}`, root)), p);
    }
  }
});

test('an unpublished lesson has no page and is linked from nowhere', () => {
  const index = existsSync(new URL('academy.html', root)) ? read('academy.html') : '';
  for (const l of data.lessons.filter((x) => !x.media)) {
    assert.equal(existsSync(new URL(`academy/${l.id}.html`, root)), false, l.id);
    assert.equal(index.includes(`/academy/${l.id}"`), false, l.id);
    for (const p of published) assert.equal(read(`academy/${p.id}.html`).includes(`/academy/${l.id}"`), false, `${p.id} links ${l.id}`);
    assert.equal(read('llms.txt').includes(`/academy/${l.id})`), false, `llms.txt lists ${l.id}`);
  }
});

test('each lesson page carries a parseable VideoObject and BreadcrumbList', () => {
  for (const l of published) {
    const html = read(`academy/${l.id}.html`);
    const m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(m, l.id);
    const ld = JSON.parse(m[1]);
    const video = ld['@graph'].find((n) => n['@type'] === 'VideoObject');
    assert.equal(video.duration, l.media.duration);
    assert.ok(video.thumbnailUrl[0].endsWith(l.media.poster));
    assert.ok(ld['@graph'].some((n) => n['@type'] === 'BreadcrumbList'), `${l.id}: breadcrumbs`);
    assert.ok(html.includes(`<link rel="canonical" href="https://www.iqrra.com/academy/${l.id}">`), `${l.id}: canonical`);
  }
});

test('the sitemap lists exactly the published Academy pages', () => {
  const sitemap = read('sitemap.xml');
  const listed = [...sitemap.matchAll(/<loc>https:\/\/www\.iqrra\.com(\/academy[^<]*)<\/loc>/g)].map((m) => m[1]).sort();
  const want = published.length ? ['/academy', ...published.map((l) => `/academy/${l.id}`)].sort() : [];
  assert.deepEqual(listed, want);
});

test('"try it" links go to sign-up with an encoded next', () => {
  for (const l of published) {
    const html = read(`academy/${l.id}.html`);
    const href = l.tryPath === '/' ? 'https://app.iqrra.com/register"' : `https://app.iqrra.com/register?next=${encodeURIComponent(l.tryPath)}"`;
    assert.ok(html.includes(href), `${l.id}: ${href}`);
  }
});

test('the walkthrough markup meets the player contract: alt, size, and a valid hotspot or none', () => {
  for (const l of published) {
    const html = read(`academy/${l.id}.html`);
    const items = [...html.matchAll(/<li class="walk-step"([^>]*)>([\s\S]*?)<\/li>/g)];
    assert.equal(items.length, l.media.steps.length, `${l.id}: step count`);
    for (const [, attrs, inner] of items) {
      const img = inner.match(/<img ([^>]*)>/)[1];
      assert.match(img, /\balt="[^"]+"/, `${l.id}: alt`);
      assert.match(img, /\bwidth="780"/, `${l.id}: width`);
      assert.match(img, /\bheight="1688"/, `${l.id}: height`);
      assert.ok(/<figcaption>[^<]+<\/figcaption>/.test(inner), `${l.id}: caption`);
      const got = ['x', 'y', 'w', 'h'].map((k) => attrs.match(new RegExp(`data-${k}="([^"]*)"`))?.[1]);
      if (got.every((v) => v === undefined)) continue;
      assert.ok(got.every((v) => v !== undefined && v !== ''), `${l.id}: hotspot attributes come together`);
      const [x, y, w, h] = got.map(Number);
      assert.ok([x, y, w, h].every(Number.isFinite), `${l.id}: finite`);
      assert.ok(w > 0 && h > 0 && x >= 0 && y >= 0 && x + w <= 100.5 && y + h <= 100.5, `${l.id}: ${got} inside the screenshot`);
    }
  }
});

test('JSON-LD never carries a raw "<" (it cannot close its own script tag)', () => {
  for (const l of published) {
    for (const [, body] of read(`academy/${l.id}.html`).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      assert.equal(body.includes('<'), false, l.id);
    }
  }
});

const HEADER_LINK = /<a class="btn-sm" href="\/academy">الأكاديمية<\/a>/;
test('the generators and the home page nav carry the «الأكاديمية» link', () => {
  assert.match(read('tools-build-blog.mjs'), HEADER_LINK);
  assert.match(read('tools-build-curriculum.mjs'), HEADER_LINK);
  assert.match(read('tools-build-academy.mjs'), HEADER_LINK);
  // The home page's header row is already full (section links + two buttons wrap it at 1280px
  // with a third), so there the link is in the nav, which phones get inside the menu.
  assert.match(read('index.html'), /<nav id="site-nav">[\s\S]*<a href="\/academy">الأكاديمية<\/a>[\s\S]*<\/nav>/);
});

test('once the Academy is built, every generated blog and curriculum page has the header link', () => {
  if (!published.length) return; // the generated pages are rebuilt, and committed, with the first publish
  const files = ['blog.html', 'manhaj.html',
    ...readdirSync(new URL('blog/', root)).filter((f) => f.endsWith('.html')).map((f) => `blog/${f}`),
    ...readdirSync(new URL('manhaj/', root)).filter((f) => f.endsWith('.html')).map((f) => `manhaj/${f}`)];
  for (const f of files) assert.match(read(f), HEADER_LINK, f);
});

// A throwaway site: the builder, plus a data file we control. Hermetic: no real data needed.
function buildFixture(lessons, tracks = [{ id: 't', title: 'مسار <تجربة>' }]) {
  const dir = mkdtempSync(join(tmpdir(), 'academy-build-'));
  mkdirSync(join(dir, 'data'));
  writeFileSync(join(dir, 'tools-build-academy.mjs'), read('tools-build-academy.mjs'));
  writeFileSync(join(dir, 'data', 'academy.json'), JSON.stringify({ generatedAt: '2026-12-09', tracks, lessons }));
  const run = () => spawnSync(process.execPath, ['tools-build-academy.mjs'], { cwd: dir, encoding: 'utf8' });
  return { dir, run };
}
const step = (over = {}) => ({ image: '/academy/media/x/step-1.webp', caption: 'اضغط «ابدأ»', hotspot: null, ...over });
const lesson = (over = {}) => ({
  id: 'x', track: 't', minutes: 2, title: 'عنوان', summary: 'ملخص', steps: ['خطوة'], tips: ['نصيحة'], tryPath: '/ai-tools/quiz',
  media: { video: '/academy/media/x/video.mp4', poster: '/academy/media/x/poster.jpg', duration: 'PT12S', recordedAt: '2026-12-09', steps: [step()] },
  ...over,
});

test('builder: hostile text is escaped in HTML and cannot break out of JSON-LD', () => {
  const evil = '</script><img src=x onerror=alert(1)> & "q"';
  const { dir, run } = buildFixture([lesson({ title: evil, summary: evil, steps: [evil], tips: [evil], media: { ...lesson().media, steps: [step({ caption: evil })] } })]);
  try {
    const r = run();
    assert.equal(r.status, 0, r.stderr);
    const html = readFileSync(join(dir, 'academy', 'x.html'), 'utf8');
    assert.equal(html.includes('<img src=x'), false);
    assert.equal(html.includes('</script><img'), false);
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    assert.equal(blocks.length, 1);
    const g = JSON.parse(blocks[0][1])['@graph'];
    assert.equal(g.find((n) => n['@type'] === 'VideoObject').name, evil, 'the data survives the escaping');
    assert.ok(readFileSync(join(dir, 'academy.html'), 'utf8').includes('&lt;/script&gt;'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('builder: a malformed hotspot fails the build instead of shipping a ring in the wrong place', () => {
  const bad = [
    { x: 'a', y: 1, w: 1, h: 1 }, { x: 1, y: 1, w: 0, h: 1 }, { x: 1, y: 1, w: 1, h: -2 }, { x: -1, y: 1, w: 1, h: 1 },
    { x: 90, y: 1, w: 20, h: 1 }, { x: 1, y: 99, w: 1, h: 5 }, { x: 1, y: 1, w: 1 }, { x: null, y: 1, w: 1, h: 1 },
  ];
  for (const hotspot of bad) {
    const { dir, run } = buildFixture([lesson({ media: { ...lesson().media, steps: [step({ hotspot })] } })]);
    try {
      const r = run();
      assert.notEqual(r.status, 0, JSON.stringify(hotspot));
      assert.match(r.stderr, /hotspot/, JSON.stringify(hotspot));
      assert.equal(existsSync(join(dir, 'academy', 'x.html')), false, 'nothing is written on a failed build');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
});

test('builder: a valid hotspot and a missing one both render; null means no data-* at all', () => {
  const { dir, run } = buildFixture([lesson({ media: { ...lesson().media, steps: [step({ hotspot: { x: 10, y: 20.5, w: 30, h: 4 } }), step({ image: '/academy/media/x/step-2.webp' })] } })]);
  try {
    assert.equal(run().status, 0);
    const html = readFileSync(join(dir, 'academy', 'x.html'), 'utf8');
    assert.ok(html.includes('<li class="walk-step" data-x="10" data-y="20.5" data-w="30" data-h="4">'));
    assert.ok(html.includes('<li class="walk-step"><figure>'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('builder: media: null is not published, and a lesson that lost its media loses its page', () => {
  const { dir, run } = buildFixture([lesson(), lesson({ id: 'y', media: null })]);
  try {
    assert.equal(run().status, 0);
    assert.ok(existsSync(join(dir, 'academy', 'x.html')));
    assert.equal(existsSync(join(dir, 'academy', 'y.html')), false);
    const index = readFileSync(join(dir, 'academy.html'), 'utf8');
    assert.equal(index.includes('/academy/y"'), false);
    writeFileSync(join(dir, 'academy', 'y.html'), 'stale');
    assert.equal(run().status, 0);
    assert.equal(existsSync(join(dir, 'academy', 'y.html')), false, 'stale page removed');
    writeFileSync(join(dir, 'data', 'academy.json'), JSON.stringify({ tracks: [], lessons: [lesson({ media: null })] }));
    assert.equal(run().status, 0);
    assert.equal(existsSync(join(dir, 'academy.html')), false, 'no published lesson, no index');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('builder: the video is not autoplayed, the demo-data note and the other lessons are on the page', () => {
  const { dir, run } = buildFixture([lesson(), lesson({ id: 'y', title: 'الدرس الآخر' })]);
  try {
    assert.equal(run().status, 0);
    const html = readFileSync(join(dir, 'academy', 'x.html'), 'utf8');
    assert.match(html, /<video class="academy-video" controls playsinline preload="metadata" poster="\/academy\/media\/x\/poster\.jpg"/);
    // 780x2024 is the recorder's output: 1688 app frame + 240 caption band + 96 controls gutter.
    assert.match(html, /<video [^>]*width="780" height="2024">/);
    assert.equal(/autoplay/.test(html), false);
    assert.ok(html.includes('بيانات تجريبية'));
    assert.ok(html.includes('href="/academy/y"'));
    assert.equal(html.includes('href="/academy/x"'), false, 'a page does not list itself among the others');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('css: on a wide screen the tall phone recording is fitted to the window, not left 934px tall', () => {
  const css = read('academy.css');
  const rule = css.match(/@media \(min-width: 700px\) \{\s*\.academy-video \{([^}]*)\}/);
  assert.ok(rule, 'a wide-screen rule for .academy-video');
  assert.match(rule[1], /aspect-ratio:\s*780\s*\/\s*2024/);
  assert.match(rule[1], /100vh/);
});

test('css: on a wide screen the walkthrough puts the screenshot beside its caption and sizes it by the window', () => {
  const css = read('academy.css');
  const rule = css.match(/@media \(min-width: 800px\) \{([\s\S]*?)\n\}/);
  assert.ok(rule, 'a wide-screen block for the walkthrough player');
  assert.match(rule[1], /\.walk-player \{[^}]*display: grid/);
  assert.match(rule[1], /\.walk-img \{[^}]*100vh/);
  assert.match(rule[1], /\.walk-frame \{[^}]*fit-content/);
});
