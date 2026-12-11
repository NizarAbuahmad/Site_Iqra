/**
 * Builds the /manhaj curriculum pages from data/curriculum.json.
 *
 * Run it by hand after replacing the snapshot, then commit what it writes:
 *
 *   node tools-build-curriculum.mjs
 *
 * There is deliberately no build step on deploy. Vercel serves this repo as
 * static files; keeping the generated HTML in git means what ships is exactly
 * what was reviewed, and a broken generator cannot take the site down.
 *
 * ## Where the data comes from
 *
 * data/curriculum.json is a snapshot exported from the Iqraa repo's
 * lib/curriculum catalog — it is NOT authored here. Regenerate it there when
 * the curriculum changes. A grade/subject whose lessons carry no objectives and
 * no key terms arrives as a stub (`books: []`, real counts, no lesson titles),
 * because a page listing nothing but lesson titles is exactly the thin page
 * Google's scaled-content policy is aimed at. That is the point: a page we
 * cannot make genuinely useful should not exist. /manhaj still lists such a
 * subject as a «قريبًا» tile so a teacher can see it is on the way, but it
 * gets no URL. Raising the publish threshold to include them would be the
 * easiest way to undo this work.
 *
 * ## Why unit descriptions are not rendered
 *
 * The catalog's unit descriptionAr is, for 339 of 379 units, that unit's own
 * lesson titles joined with a middot. Printing it above the lesson list would
 * show a reader the same words twice and hand a search engine a page padded
 * with its own content. The unit contributes its name; the lessons carry the
 * rest.
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';

const SITE = 'https://www.iqrra.com';
const all = JSON.parse(readFileSync(new URL('./data/curriculum.json', import.meta.url), 'utf8'));

/**
 * A page earns its URL by carrying the learning outcomes, not by existing.
 *
 * The snapshot holds every grade/subject the catalog can describe. Eleven of
 * them — social studies, geography, history, civics, PE — print no نتاجات
 * التعلُّم in their NCCD books at all, so their lessons arrive with key terms
 * and nothing else. Rendered, that is a table of contents with vocabulary
 * tags: little for a teacher to read and nothing a search engine has not seen
 * on the ministry's own site. Google's quality assessment is site-wide, so
 * eleven weak pages are not a neutral addition to thirty-eight strong ones.
 *
 * The gate lives here rather than in the export so it is visible in review and
 * so a later snapshot — the same subjects with outcomes extracted — starts
 * publishing them by simply being regenerated. Lower this number and you are
 * choosing page count over the thing that makes the pages worth having.
 */
const MIN_OBJECTIVE_COVERAGE = 0.5;

const coverage = (p) => {
  const ls = p.books.flatMap((b) => b.units.flatMap((u) => u.lessons));
  return ls.length ? ls.filter((l) => l.objectivesAr.length).length / ls.length : 0;
};

const data = all.filter((p) => coverage(p) >= MIN_OBJECTIVE_COVERAGE);
const dropped = all.filter((p) => coverage(p) < MIN_OBJECTIVE_COVERAGE);

/** HTML-escape. Arabic needs no transliteration; quotes and angle brackets do. */
const esc = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * grade-10 + chemistry -> grade-10-chemistry. Latin slugs on purpose: an
 * Arabic path percent-encodes into an unreadable URL the moment anyone copies
 * it into a message, which is how teachers actually pass links around.
 */
const slug = (p) => p.gradeId + '-' + p.subjectId;

/**
 * Lesson pages: /manhaj/grade-10-mathematics/<lesson>.
 *
 * data/practice-grade10-math.json is exported from the Iqraa repo's practice
 * bank (scripts/export-site-practice.ts there) for the lessons whose bank items
 * are about that lesson and no other. A lesson page earns its URL the way the
 * subject pages do: it carries what the ministry's PDF does not — one worked
 * example and practice questions with the working shown — and a lesson with no
 * export gets neither a page nor a link. Do not add a lesson here by hand:
 * the export refuses families shared by two lessons, because two pages
 * printing the same questions are the thin-content pattern this site avoids.
 *
 * The questions are the bank's own, not the textbook's. Nothing on the page
 * says they were verified by the maths service, because this build has not
 * asked it.
 */
const PRACTICE_SUBJECT = 'grade-10-mathematics';
const lessonPath = (e) => `/manhaj/${PRACTICE_SUBJECT}/${e.slug}`;

let practiceLessons = [];
try {
  practiceLessons = JSON.parse(
    readFileSync(new URL('./data/practice-grade10-math.json', import.meta.url), 'utf8'),
  ).lessons;
} catch (err) {
  if (err.code !== 'ENOENT') throw err;
}
/** title -> export entry, for the subject page to link a lesson that has one. */
const practiceByTitle = new Map(practiceLessons.map((e) => [e.titleAr, e]));
{
  // The export keys lessons by id in the app; this site has titles only. Make
  // sure each entry still names a lesson of the published subject, so a
  // renamed or withdrawn lesson cannot leave a page behind.
  const subject = data.find((p) => slug(p) === PRACTICE_SUBJECT);
  const titles = new Set(subject ? subject.books.flatMap((b) => b.units.flatMap((u) => u.lessons.map((l) => l.titleAr))) : []);
  for (const e of practiceLessons) {
    if (!titles.has(e.titleAr)) throw new Error(`practice export names a lesson not in ${PRACTICE_SUBJECT}: ${e.titleAr}`);
  }
  if (practiceByTitle.size !== practiceLessons.length) throw new Error('practice export repeats a lesson title');
}

const head = (title, desc, path, ld) => `<!doctype html>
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
<meta name="description" content="${esc(desc)}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="canonical" href="${SITE}${path}">
<meta property="og:type" content="article">
<meta property="og:url" content="${SITE}${path}">
<meta property="og:locale" content="ar_JO">
<meta property="og:site_name" content="إقرأ">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${SITE}/img/og.jpg">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#1E1B5E">
<script type="application/ld+json">
${JSON.stringify(ld, null, 1)}
</script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Amiri:wght@700&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/manhaj.css">
<script src="/ph.js" defer></script>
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
      <a class="btn-sm btn-sm-primary" href="https://app.iqrra.com">ابدأ الآن</a>
      <a class="btn-sm" href="/academy">الأكاديمية</a>
      <a class="btn-sm" href="https://play.google.com/store/apps/details?id=com.iqra.teachingassistant"><span class="lg">حمّل تطبيق أندرويد</span><span class="sm">التطبيق</span></a>
    </div>
  </div>
</header>
`;

const foot = `
<footer>
  إقرأ — مساعدك في التحضير، ومساحة أكبر للتعليم.
  <br>نسخة تجريبية · الأردن
  <br>للتواصل: <a class="mail" href="mailto:info@iqrra.com">info@iqrra.com</a>
  <br><a class="mail" href="/#feedback">اقترح ميزة أو أداة تحتاجها</a>
  <br><a href="/privacy">سياسة الخصوصية</a>
</footer>
</body>
</html>
`;

/** BreadcrumbList is the one type here Google still renders as a rich result. */
const crumbs = (items) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map((it, i) => ({
    '@type': 'ListItem',
    position: i + 1,
    name: it.name,
    item: SITE + it.path,
  })),
});

/**
 * Counts are labelled rather than agreed: "الوحدات: 8", never "8 وحدات".
 * Arabic counted nouns take four forms depending on the number, so any
 * template interpolating the noun gets most of them wrong. A label carries no
 * number agreement at all, so nothing here can drift out of grammar.
 */
const countPair = (units, lessons) => `الوحدات: ${units} · الدروس: ${lessons}`;

/**
 * The longest suffix that keeps the title under TITLE_MAX characters.
 *
 * One fixed suffix ran to 98 characters for the longest subject name, and 55
 * of the site's 70 titles overran what a results page shows — Google cuts the
 * tail, and with a right-to-left title the tail is the brand. The subject and
 * grade are what a teacher searches for, so they never shrink; the descriptive
 * suffix gives way first, in steps, and the shortest title still names the
 * subject, the grade and the site. Subjects short enough keep the full wording.
 */
const TITLE_MAX = 65;
const TITLE_SUFFIXES = [
  ' — الوحدات والدروس ونتاجات التعلّم',
  ' — الدروس ونتاجات التعلّم',
  ' — نتاجات التعلّم',
  '',
];
const pageTitle = (p) => {
  const titles = TITLE_SUFFIXES.map((s) => `منهاج ${p.subjectAr} ${p.gradeAr}${s} | إقرأ`);
  return titles.find((t) => t.length <= TITLE_MAX) ?? titles.at(-1);
};

function subjectPage(p) {
  // "لكل درس" only when it is true. Coverage runs from 66% to 100%, and a lede
  // promising outcomes on every lesson of a 66% page is a claim the reader can
  // disprove by scrolling — the fastest way to lose someone who came from search.
  const everyLesson = coverage(p) > 0.95;
  const outcomesPhrase = everyLesson ? 'نتاجات التعلّم لكل درس' : 'نتاجات التعلّم';

  const title = pageTitle(p);
  const desc = `وحدات ودروس منهاج ${p.subjectAr} ${p.gradeAr} في الأردن (${countPair(p.counts.units, p.counts.lessons)}) `
    + `مع ${outcomesPhrase}، وفق مناهج وزارة التربية والتعليم.`;
  const path = `/manhaj/${slug(p)}`;

  const ld = crumbs([
    { name: 'إقرأ', path: '/' },
    { name: 'المناهج', path: '/manhaj' },
    { name: `${p.subjectAr} ${p.gradeAr}`, path },
  ]);

  let b = `<main class="wrap">
<nav class="crumbs" aria-label="مسار التنقل">
  <a href="/">الرئيسية</a> <span aria-hidden="true">←</span> <a href="/manhaj">المناهج</a> <span aria-hidden="true">←</span> <span class="here">${esc(p.subjectAr)} ${esc(p.gradeAr)}</span>
</nav>
<h1>منهاج ${esc(p.subjectAr)} ${esc(p.gradeAr)}</h1>
<p class="lede">
  شجرة منهاج ${esc(p.subjectAr)} ${esc(p.gradeAr)} كما يصدرها المركز الوطني لتطوير المناهج:
  ${countPair(p.counts.units, p.counts.lessons)}، مع ${outcomesPhrase} والمفاهيم الأساسية.
  يبني إقرأ من هذه النتاجات نفسها خطة درس وورقة عمل واختبار قصير.
</p>
<p class="cta-inline"><a class="btn btn-primary" href="https://app.iqrra.com">حضّر درسًا من هذا المنهاج</a></p>
`;

  // Unit ids are assigned once, up front, so the jump-nav below and the
  // sections further down agree without recomputing a counter twice.
  let unitIndex = 0;
  const unitIds = p.books.map((bk) => bk.units.map(() => `unit-${unitIndex++}`));

  // Only past a threshold: on a 4-unit page a reader has already seen every
  // unit by the time they'd reach a jump-nav, and it would be chrome with no
  // job to do. Past it, this is the only way to reach a specific unit on a
  // page with no other addressable structure.
  if (p.counts.units > 6) {
    b += `<nav class="jump" aria-label="الانتقال إلى وحدة">\n`;
    p.books.forEach((bk, bi) => {
      b += `<div class="jump-sem"><span class="jump-label">${esc(bk.semester)}</span><ul class="pills">\n`;
      bk.units.forEach((u, ui) => {
        b += `<li><a href="#${unitIds[bi][ui]}">${esc(u.nameAr)}</a></li>\n`;
      });
      b += `</ul></div>\n`;
    });
    b += `</nav>\n`;
  }

  p.books.forEach((bk, bi) => {
    b += `\n<section class="sem">\n<h2>${esc(bk.semester)}</h2>\n`;
    bk.units.forEach((u, ui) => {
      b += `<article class="unit" id="${unitIds[bi][ui]}">\n<h3>${esc(u.nameAr)}</h3>\n`;
      if (u.lessons.length) {
        b += `<ol class="lessons">\n`;
        for (const l of u.lessons) {
          const lp = slug(p) === PRACTICE_SUBJECT ? practiceByTitle.get(l.titleAr) : undefined;
          b += lp
            ? `<li>\n<span class="ltitle"><a href="${lessonPath(lp)}">${esc(l.titleAr)}</a><span class="tag">مثال محلول وأسئلة تدريب</span></span>\n`
            : `<li>\n<span class="ltitle">${esc(l.titleAr)}</span>\n`;
          if (l.objectivesAr.length) {
            b += `<div class="obj"><span class="lbl">نتاجات التعلّم</span>\n<ul>\n`;
            for (const o of l.objectivesAr) b += `<li>${esc(o)}</li>\n`;
            b += `</ul>\n</div>\n`;
          }
          if (l.keywordsAr.length) {
            b += `<div class="terms"><span class="lbl">المفاهيم والمصطلحات</span> `
              + l.keywordsAr.map((k) => `<span class="term">${esc(k)}</span>`).join(' ')
              + `</div>\n`;
          }
          b += `</li>\n`;
        }
        b += `</ol>\n`;
      }
      b += `</article>\n`;
    });
    b += `</section>\n`;
  });

  // Sideways links. Without these every page is a dead end reachable only from
  // /manhaj, and a crawler has to return to the index between each one.
  const sibs = data.filter((o) => o.gradeId === p.gradeId && o.subjectId !== p.subjectId);
  if (sibs.length) {
    b += `\n<section class="siblings">\n<h2>مواد أخرى في ${esc(p.gradeAr)}</h2>\n<ul class="pills">\n`;
    for (const s of sibs) b += `<li><a href="/manhaj/${slug(s)}">${esc(s.subjectAr)}</a></li>\n`;
    b += `</ul>\n</section>\n`;
  }

  b += `\n<section class="closing">
<h2>حضّر حصّة من منهاج ${esc(p.subjectAr)}</h2>
<p>اختر الدرس من شجرة المنهاج، واطلب خطة درس أو ورقة عمل أو اختبارًا قصيرًا — بالعربية، جاهزًا للطباعة.</p>
<p><a class="btn btn-primary" href="https://app.iqrra.com">جرّب إقرأ مجانًا</a></p>
</section>
</main>`;

  return head(title, desc, path, ld) + b + foot;
}

/**
 * Maths inside Arabic text.
 *
 * The bank stores maths as plain text with Latin letters and digits (`x`, `2^x`,
 * `a_n`). Dropped into a right-to-left sentence as it is, the neutral
 * characters between two Latin runs take the paragraph's direction and
 * «x = 5» is drawn «5 = x». So each run of maths is wrapped in a left-to-right
 * isolate, and `^`/`_` become real superscripts and subscripts.
 *
 * The run is built from maths characters only, so Arabic letters can never be
 * pulled inside an isolate (they would be laid out backwards). Punctuation
 * touching a run belongs to the sentence and stays outside it, and a run with
 * no letter, digit, π or √ in it — a lone «(» or «…» — is left alone.
 *
 * Latin x and digits are kept on purpose: this site shows what the bank holds.
 * The app converts to «س» and Arabic digits at display time; that conversion
 * lives in the app's renderer and has not been ported, so these pages read
 * differently from the app on that one point.
 */
const MATH_SET = 'A-Za-z0-9^_{}()\\[\\]=+\\-−×÷·/.,:،<>|√π°²³¹⁰-⁹⁺⁻ⁿ∘∩∪≤≥≠⟨⟩…θ%';
const MATH_RUN = new RegExp(`[${MATH_SET}]+(?:[  ]+[${MATH_SET}]+)*`, 'g');
const HAS_MATH = /[A-Za-z0-9π√]/;
const sup = (s) => s
  .replace(/\^\{([^}]*)\}/g, '<sup>$1</sup>')
  .replace(/\^\(([^()]*)\)/g, '<sup>$1</sup>')
  .replace(/\^([A-Za-z0-9]+)/g, '<sup>$1</sup>')
  .replace(/_\{([^}]*)\}/g, '<sub>$1</sub>')
  .replace(/_([A-Za-z0-9]+)/g, '<sub>$1</sub>');

function mathText(text) {
  let out = '';
  let last = 0;
  for (const m of text.matchAll(MATH_RUN)) {
    let run = m[0];
    let start = m.index;
    const lead = run.match(/^[.,:،]+/)?.[0] ?? '';
    run = run.slice(lead.length);
    start += lead.length;
    run = run.replace(/[.,:،]+$/, '');
    if (!run || !HAS_MATH.test(run)) continue;
    out += esc(text.slice(last, start)) + `<bdi class="m" dir="ltr">${sup(esc(run))}</bdi>`;
    last = start + run.length;
  }
  return out + esc(text.slice(last));
}

/** A stem: its first line is the ask, any further lines are equations, one per line. */
function problemHtml(stem) {
  const [first, ...eqs] = stem.split('\n');
  return `<p class="prob">${mathText(first)}${eqs.map((q) => `<span class="eq">${mathText(q)}</span>`).join('')}</p>`;
}

const stepsHtml = (steps) => `<ol class="steps">\n${steps.map((s) => `<li>${mathText(s)}</li>`).join('\n')}\n</ol>`;

/** Longest title that fits; the lesson's own name is never cut, the suffixes give way. */
const lessonTitle = (e) => {
  const titles = [
    `تحضير درس ${e.titleAr} — الصف العاشر | إقرأ`,
    `تحضير درس ${e.titleAr} — الصف العاشر`,
    `تحضير درس ${e.titleAr}`,
  ];
  return titles.find((t) => t.length <= TITLE_MAX) ?? titles.at(-1);
};

function lessonPage(e) {
  const subject = data.find((p) => slug(p) === PRACTICE_SUBJECT);
  const path = lessonPath(e);
  const title = lessonTitle(e);
  const desc = `تحضير درس «${e.titleAr}» للصف العاشر في الأردن: نتاجات التعلّم الرسمية، `
    + 'ومثال محلول بخطواته، وأسئلة تدريب مع الحل، وفق مناهج وزارة التربية والتعليم.';
  const { '@context': _ctx, ...trail } = crumbs([
    { name: 'إقرأ', path: '/' },
    { name: 'المناهج', path: '/manhaj' },
    { name: `${subject.subjectAr} ${subject.gradeAr}`, path: `/manhaj/${PRACTICE_SUBJECT}` },
    { name: e.titleAr, path },
  ]);
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      trail,
      {
        '@type': 'LearningResource',
        name: `تحضير درس ${e.titleAr}`,
        description: desc,
        url: SITE + path,
        inLanguage: 'ar',
        isAccessibleForFree: true,
        learningResourceType: 'ورقة تدريب',
        educationalLevel: subject.gradeAr,
        teaches: e.objectivesAr,
        publisher: { '@type': 'Organization', name: 'إقرأ', url: SITE + '/' },
      },
    ],
  };

  const others = practiceLessons.filter((o) => o.slug !== e.slug);
  let b = `<main class="wrap">
<nav class="crumbs" aria-label="مسار التنقل">
  <a href="/">الرئيسية</a> <span aria-hidden="true">←</span> <a href="/manhaj">المناهج</a> <span aria-hidden="true">←</span> <a href="/manhaj/${PRACTICE_SUBJECT}">${esc(subject.subjectAr)} ${esc(subject.gradeAr)}</a> <span aria-hidden="true">←</span> <span class="here">${esc(e.titleAr)}</span>
</nav>
<h1>تحضير درس: ${esc(e.titleAr)}</h1>
<p class="lede">
  من وحدة «${esc(e.unitAr)}» — ${esc(e.semesterAr)}، منهاج ${esc(subject.subjectAr)} ${esc(subject.gradeAr)}.
  هنا نتاجات الدرس الرسمية، ومثال محلول بخطواته، وأسئلة تدريب مع الحل.
</p>
<p class="cta-inline"><a class="btn btn-primary" href="https://app.iqrra.com">حضّر هذا الدرس في إقرأ</a></p>

<section class="blk">
<h2>نتاجات التعلّم</h2>
<ul class="outcomes">
${e.objectivesAr.map((o) => `<li>${esc(o)}</li>`).join('\n')}
</ul>
<p class="note">كما ترد في منهاج المركز الوطني لتطوير المناهج.</p>
</section>

<section class="blk">
<h2>مثال محلول</h2>
${problemHtml(e.worked.problem)}
${stepsHtml(e.worked.steps)}
</section>

<section class="blk">
<h2>أسئلة للتدريب</h2>
<p class="note">حاول الحل أولًا، ثم افتح الإجابة والحل لتقارن.</p>
<ol class="qs">
${e.practice.map((q) => `<li>
${problemHtml(q.problem)}
<details>
<summary>الإجابة والحل</summary>
<p class="ans"><span class="lbl">الإجابة</span>${mathText(q.answer)}</p>
${stepsHtml(q.steps)}
</details>
</li>`).join('\n')}
</ol>
<p class="note">أسئلة التدريب من بنك إقرأ وليست من نص الكتاب المدرسي. راجع الإجابات قبل اعتمادها مع طلبتك.</p>
</section>
`;

  if (others.length) {
    b += `\n<section class="siblings">\n<h2>دروس أخرى فيها أسئلة تدريب</h2>\n<ul class="pills">\n`;
    for (const o of others) b += `<li><a href="${lessonPath(o)}">${esc(o.titleAr)}</a></li>\n`;
    b += `</ul>\n<p class="note"><a href="/manhaj/${PRACTICE_SUBJECT}">كل دروس منهاج ${esc(subject.subjectAr)} ${esc(subject.gradeAr)}</a></p>\n</section>\n`;
  }

  b += `\n<section class="closing">
<h2>حضّر هذا الدرس بنفسك</h2>
<p>اختر الدرس في إقرأ واطلب خطة درس أو ورقة عمل أو اختبارًا قصيرًا — بالعربية، جاهزًا للطباعة.</p>
<p><a class="btn btn-primary" href="https://app.iqrra.com">جرّب إقرأ مجانًا</a></p>
</section>
</main>`;

  return head(title, desc, path, ld) + b + foot;
}

function indexPage() {
  const title = 'المناهج الأردنية: الصفوف والمواد والوحدات | إقرأ';
  const desc = 'تصفّح الصفوف والمواد والوحدات والدروس ونتاجات التعلّم المتاحة في المنهاج الأردني، '
    + 'وابدأ تحضير مواد حصّتك باستخدام إقرأ.';
  const ld = crumbs([{ name: 'إقرأ', path: '/' }, { name: 'المناهج', path: '/manhaj' }]);

  const grades = [...new Set(all.map((p) => p.gradeId))]
    .sort((a, x) => Number(x.split('-')[1]) - Number(a.split('-')[1]));

  let b = `<main class="wrap">
<nav class="crumbs" aria-label="مسار التنقل">
  <a href="/">الرئيسية</a> <span aria-hidden="true">←</span> <span class="here">المناهج</span>
</nav>
<h1>تصفّح المناهج الأردنية</h1>
<p class="lede">
  اختر الصف، ثم المادة، لتصل إلى الوحدات والدروس ونتاجات التعلّم في المنهاج الأردني.
  نضيف صفوفًا ومواد جديدة باستمرار.
</p>
`;
  for (const g of grades) {
    const subs = data.filter((p) => p.gradeId === g);
    const soon = dropped.filter((p) => p.gradeId === g);
    const units = subs.reduce((n, p) => n + p.counts.units, 0);
    const lessons = subs.reduce((n, p) => n + p.counts.lessons, 0);
    b += `\n<section class="grade">
<h2>${esc(all.find((p) => p.gradeId === g).gradeAr)}</h2>
<p class="gmeta">المواد المتاحة: ${subs.length} · ${countPair(units, lessons)}</p>
<ul class="cards">\n`;
    for (const p of subs) {
      b += `<li><a href="/manhaj/${slug(p)}">
  <span class="cname">${esc(p.subjectAr)}</span>
  <span class="cmeta">${countPair(p.counts.units, p.counts.lessons)}</span>
</a></li>\n`;
    }
    // Held back from publishing, not from the list: no link, no URL.
    for (const p of soon) {
      b += `<li><div class="soon">
  <span class="cname">${esc(p.subjectAr)}</span>
  <span class="cmeta">نتاجات التعلّم قريبًا</span>
</div></li>\n`;
    }
    b += `</ul>\n</section>\n`;
  }
  // Some grade/subject pairs are withheld as too thin to publish, so a
  // reader whose subject is missing needs somewhere to go other than away.
  b += `\n<p class="missing">لم تجد صفّك أو مادتك؟ <a href="/#feedback">أخبرنا بما تحتاجه</a> وسنعمل على إضافته.</p>\n`;
  b += `</main>`;
  return head(title, desc, '/manhaj', ld) + b + foot;
}

const root = new URL('./', import.meta.url);
mkdirSync(new URL('./manhaj/', root), { recursive: true });

writeFileSync(new URL('./manhaj.html', root), indexPage(), 'utf8');
for (const p of data) {
  writeFileSync(new URL(`./manhaj/${slug(p)}.html`, root), subjectPage(p), 'utf8');
}
if (practiceLessons.length) mkdirSync(new URL(`./manhaj/${PRACTICE_SUBJECT}/`, root), { recursive: true });
for (const e of practiceLessons) {
  writeFileSync(new URL(`.${lessonPath(e)}.html`, root), lessonPage(e), 'utf8');
}

// The sitemap is generated here so it cannot drift from what was written.
// /editorial stays out: it is noindex, and listing a noindex
// URL in a sitemap is a contradiction Search Console reports as an error.
// /privacy is hand-written rather than generated, but it belongs in the
// sitemap: Google Play requires a reachable privacy URL, and a page nothing
// links to from a crawlable path is a page Google may never confirm exists.
// The blog's own generator (tools-build-blog.mjs) deliberately does not write
// the sitemap: two writers of one file is how a sitemap drifts. It reads the
// same data/blog-posts.json this line does, so adding a post updates both.
const blogPosts = JSON.parse(
  readFileSync(new URL('./data/blog-posts.json', root), 'utf8'),
).posts;
// The Academy (tools-build-academy.mjs): only lessons with a recording are published.
// No data file yet means no Academy, and nothing of it in the sitemap or llms.txt.
const academyFile = new URL('./data/academy.json', root);
const academy = existsSync(academyFile) ? JSON.parse(readFileSync(academyFile, 'utf8')).lessons.filter((l) => l.media) : [];
// <lastmod> only where it is true: a blog post's own date (from the data file,
// not the file's mtime, which every unrelated regeneration would change). The
// curriculum pages are rebuilt wholesale from one snapshot, so a lastmod there
// would claim a freshness the content did not earn. /blog moves with its
// newest post.
const lastmod = new Map([
  ['/blog', blogPosts.map((p) => p.updated || p.date).sort().at(-1)],
  ...blogPosts.map((p) => [`/blog/${p.slug}`, p.updated || p.date]),
  ...academy.map((l) => [`/academy/${l.id}`, l.media.recordedAt]),
  ...(academy.length ? [['/academy', academy.map((l) => l.media.recordedAt).sort().at(-1)]] : []),
]);
const urls = [
  '/', '/manhaj', '/privacy', '/blog',
  ...blogPosts.map((p) => `/blog/${p.slug}`),
  ...(academy.length ? ['/academy', ...academy.map((l) => `/academy/${l.id}`)] : []),
  ...data.map((p) => `/manhaj/${slug(p)}`),
  ...practiceLessons.map(lessonPath),
];
writeFileSync(new URL('./sitemap.xml', root),
  `<?xml version="1.0" encoding="UTF-8"?>
<!--
  Generated by tools-build-curriculum.mjs — edit that, not this file.
  No <priority> or <changefreq>: Google ignores both and they only rot.
-->
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map((u) => `  <url><loc>${SITE}${u}</loc>${lastmod.has(u) ? `<lastmod>${lastmod.get(u)}</lastmod>` : ''}</url>`)
  .join('\n')}
</urlset>
`, 'utf8');

// llms.txt — the overview file ChatGPT, Claude and Perplexity read when they
// meet the domain (llmstxt.org). Generated rather than hand-written for the
// same reason the sitemap is: it quotes coverage numbers, and a hand-typed
// count goes stale the first time a catalog lands. The numbers below come from
// the same snapshot that builds /manhaj, so the file cannot claim coverage the
// site does not have.
//
// Google does not need this file and says so. ChatGPT, Claude and Perplexity
// do read it, and it costs one small text file to be legible to them.
const totals = data.reduce(
  (acc, p) => ({
    units: acc.units + (p.counts?.units ?? 0),
    lessons: acc.lessons + (p.counts?.lessons ?? 0),
  }),
  { units: 0, lessons: 0 },
);
const gradeCount = new Set(data.map((p) => p.gradeId)).size;
const subjectCount = new Set(data.map((p) => p.subjectId)).size;
const today = new Date().toISOString().slice(0, 10);

writeFileSync(new URL('./llms.txt', root), `# \u0625\u0642\u0631\u0623 (Iqrra)

> \u0645\u0633\u0627\u0639\u062f \u062a\u062d\u0636\u064a\u0631 \u0639\u0631\u0628\u064a \u0644\u0644\u0645\u0639\u0644\u0645\u064a\u0646 \u0641\u064a \u0627\u0644\u0623\u0631\u062f\u0646. \u064a\u062e\u062a\u0627\u0631 \u0627\u0644\u0645\u0639\u0644\u0645 \u0627\u0644\u0635\u0641 \u0648\u0627\u0644\u0645\u0627\u062f\u0629 \u0648\u0627\u0644\u0648\u062d\u062f\u0629
> \u0648\u0627\u0644\u062f\u0631\u0633\u060c \u0641\u064a\u0628\u0646\u064a \u0625\u0642\u0631\u0623 \u062e\u0637\u0629 \u062f\u0631\u0633 \u0623\u0648 \u0648\u0631\u0642\u0629 \u0639\u0645\u0644 \u0623\u0648 \u0627\u062e\u062a\u0628\u0627\u0631\u064b\u0627 \u0642\u0635\u064a\u0631\u064b\u0627 \u0623\u0648 \u0646\u0634\u0627\u0637\u064b\u0627 \u0635\u0641\u064a\u064b\u0627 \u0623\u0648
> \u0634\u0631\u0627\u0626\u062d \u0639\u0631\u0636\u060c \u0645\u0628\u0646\u064a\u0629 \u0639\u0644\u0649 \u0646\u062a\u0627\u062c\u0627\u062a \u0627\u0644\u062a\u0639\u0644\u0651\u0645 \u0627\u0644\u0645\u0639\u062a\u0645\u062f\u0629 \u0641\u064a \u0627\u0644\u0645\u0646\u0647\u0627\u062c \u0627\u0644\u0623\u0631\u062f\u0646\u064a.
>
> An Arabic-native lesson-preparation assistant for teachers in Jordan. The
> teacher picks a grade, subject, unit and lesson; Iqrra builds a lesson plan,
> worksheet, short quiz, classroom activity or slide deck grounded in that
> lesson's official NCCD learning outcomes, editable and ready to print or
> project.

## What it is, precisely

- Country and curriculum: Jordan \u2014 National Center for Curriculum Development (NCCD/MoE).
- Published coverage: ${data.length} grade/subject pairs across ${gradeCount} grades and ${subjectCount} subjects, covering ${totals.units} units and ${totals.lessons} lessons with their official learning outcomes.
- Product language: Arabic-native, right-to-left. Not a translation of an English tool.
- User: the teacher. Students reach assessments through a link the teacher shares.
- Price: free beta for teachers. 0 JOD.
- Platforms: browser (desktop, phone, tablet). Android app on Google Play (https://play.google.com/store/apps/details?id=com.iqra.teachingassistant). iPhone app in development.
- Status: beta.

## What it produces

Lesson plan, worksheet, short quiz, classroom activity, slide deck,
link-shared auto-marked assessment, parent message, Arabic dictation passage.

Not offered: homework sheets and full exam papers are present in the code but
switched off, so they are deliberately absent from this list.

## What it does not do

- It is not a general chatbot: each output is tied to a curriculum lesson, not a free-text topic.
- It does not replace the teacher's judgement: every output is shown for review and editing before use.
- It does not cover curricula outside Jordan.

## Links

- [Home](${SITE}/): what it is, how it works, FAQ.
- [Curriculum browser](${SITE}/manhaj): every published grade and subject, with units, lessons and official learning outcomes \u2014 one page per grade/subject pair.
${practiceLessons.map((e) => `- [تحضير درس ${e.titleAr}](${SITE}${lessonPath(e)}): official learning outcomes, one worked example and practice questions with solutions (Grade 10 mathematics).`).join('\n')}
- [Blog](${SITE}/blog): practical tools for teachers.
${blogPosts.map((b) => `- [${b.title}](${SITE}/blog/${b.slug}): ${b.description}`).join('\n')}${academy.length ? `
- [أكاديمية إقرأ](${SITE}/academy): short video lessons and click-through walkthroughs of the app.
${academy.map((l) => `- [${l.title}](${SITE}/academy/${l.id}): ${l.summary}`).join('\n')}` : ''}
- [The app](https://app.iqrra.com): the product itself.
- [Android app on Google Play](https://play.google.com/store/apps/details?id=com.iqra.teachingassistant): the same account works in the app and in the browser.
- [Privacy policy](${SITE}/privacy)

## For citation

Iqrra (\u0625\u0642\u0631\u0623) \u2014 Arabic teaching assistant for the Jordanian national curriculum.
${SITE}/ \u00b7 info@iqrra.com

Coverage figures generated from the same curriculum snapshot that builds
${SITE}/manhaj. Last generated: ${today}.
`, 'utf8');

/**
 * The hero's proof line, from the same published set as the pages above, so
 * it can never claim a subject the site does not show. Outcomes are floored to
 * the hundred and read «أكثر من», so the line stays true between snapshots.
 */
{
  const ar = (n) => n.toLocaleString('ar-EG', { useGrouping: true });
  const grades = new Set(data.map((p) => p.gradeId)).size;
  const subjects = new Set(data.map((p) => p.subjectId)).size;
  const outcomes = data.flatMap((p) => p.books).flatMap((b) => b.units).flatMap((u) => u.lessons)
    .reduce((n, l) => n + l.objectivesAr.length, 0);
  const floored = Math.floor(outcomes / 100) * 100;
  const line = `<p class="stats"><b>${ar(grades)}</b> صفوف · <b>${ar(subjects)}</b> مادة · أكثر من <b>${ar(floored)}</b> نتاج تعلّم من مناهج المركز الوطني لتطوير المناهج</p>`;
  const url = new URL('./index.html', root);
  const html = readFileSync(url, 'utf8');
  const START = '<!-- stats:start'; const END = '<!-- stats:end -->';
  const a = html.indexOf(START); const b = html.indexOf(END);
  if (a < 0 || b < a) throw new Error('index.html is missing the stats start/end markers');
  const open = html.indexOf('-->', a) + 3;
  const pad = String.fromCharCode(10) + '    ';
  writeFileSync(url, html.slice(0, open) + pad + line + pad + html.slice(b));
  console.log(`wrote hero stats: ${grades} grades, ${subjects} subjects, ${outcomes} outcomes`);
}
console.log(`wrote manhaj.html + ${data.length} subject pages + sitemap.xml (${urls.length} urls) + llms.txt`);
if (dropped.length) {
  console.log(`\nheld back ${dropped.length} with objective coverage under ${MIN_OBJECTIVE_COVERAGE * 100}%:`);
  for (const p of dropped) {
    console.log(`  ${p.gradeId}/${p.subjectId} — ${Math.round(coverage(p) * 100)}% of ${p.counts.lessons} lessons`);
  }
  console.log('These publish themselves once their books\' outcomes reach the snapshot.');
}
