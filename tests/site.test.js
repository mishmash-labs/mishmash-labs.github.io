const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const apps = require('../assets/apps.json');
const { generateSite, renderPolicy } = require('../scripts/build.js');

const root = path.resolve(__dirname, '..');
const files = generateSite();
const pages = [...files].filter(([name]) => name.endsWith('.html'));
const decode = (text) => text.replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) => ({
  '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'"
})[entity]);
const normalize = (text) => text.replace(/\s+/g, ' ').trim();

test('all apps have a complete static product page and privacy page', () => {
  assert.equal(apps.length, 9);
  assert.equal(new Set(apps.map((app) => app.slug)).size, 9);
  assert.equal(pages.length, 2 + apps.length * 2);
  for (const app of apps) {
    const product = files.get(path.join('apps', app.slug, 'index.html'));
    const policy = files.get(path.join('privacy', app.slug, 'index.html'));
    assert.ok(product && policy, app.name);
    assert.ok(product.includes(`privacy/${app.slug}/index.html`), app.name);
    assert.equal((product.match(/<details>/g) || []).length, app.faqs.length);
    assert.equal(app.features.length, 6);
    assert.equal(app.steps.length, 3);
    assert.ok(product.includes('Illustrative layout'));
    assert.ok(product.includes('View original policy (Markdown)'));
    if (app.comingSoon) {
      assert.match(product, /<span class="store-button store-coming-soon" role="status">Coming soon<\/span>/, app.name);
      assert.doesNotMatch(product, /href="https:\/\/(?:play\.google\.com|apps\.apple\.com)\//, app.name);
      assert.match(files.get('index.html'), /<article class="app-card yellow"[^>]*>[\s\S]*?<span>Coming soon<\/span>/, app.name);
      assert.equal(app.googlePlay, undefined, app.name);
      assert.equal(app.appStore, undefined, app.name);
    } else {
      assert.ok(product.includes(app.googlePlay.replaceAll('&', '&amp;')), app.name);
      assert.equal(Boolean(app.appStore), app.platforms.includes('iOS'), app.name);
    }
    if (app.appStore) assert.ok(product.includes(app.appStore), app.name);
  }
});

test('product pages use distinct app themes while the homepage and privacy pages stay studio-themed', () => {
  const themeColors = new Set();
  for (const app of apps) {
    const product = files.get(path.join('apps', app.slug, 'index.html'));
    const policy = files.get(path.join('privacy', app.slug, 'index.html'));
    themeColors.add(app.theme.paper);
    assert.match(product, new RegExp(`<body data-app-theme="${app.slug}" style="[^"]*--accent: ${app.theme.accent};`), app.name);
    assert.match(product, new RegExp(`<meta name="theme-color" content="${app.theme.paper}">`), app.name);
    assert.match(product, /<main id="main" class="app-page">/, app.name);
    assert.doesNotMatch(policy, /data-app-theme=/, app.name);
  }
  assert.equal(themeColors.size, apps.length);
  assert.doesNotMatch(files.get('index.html'), /data-app-theme=|--accent:/);
});

test('every generated page has metadata, a single h1, and accessible landmarks', () => {
  for (const [name, html] of pages) {
    assert.match(html, /<html lang="en">/, name);
    assert.match(html, /<meta name="viewport"/, name);
    assert.match(html, /<meta name="description" content="[^"]+">/, name);
    assert.match(html, /<link rel="canonical" href="https:\/\/mishmash-labs.github.io\//, name);
    assert.match(html, /<main id="main"/, name);
    assert.match(html, /class="skip-link" href="#main"/, name);
    assert.equal((html.match(/<h1(?:\s|>)/g) || []).length, 1, name);
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(ids.length, new Set(ids).size, `Duplicate id in ${name}`);
    for (const match of html.matchAll(/<img\b[^>]*>/g)) {
      assert.match(match[0], /\balt="[^"]*"/, `Missing alt in ${name}`);
      assert.match(match[0], /\bwidth="\d+"/, `Missing width in ${name}`);
      assert.match(match[0], /\bheight="\d+"/, `Missing height in ${name}`);
    }
    for (const match of html.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)) {
      assert.match(match[0], /rel="noopener noreferrer"/, name);
    }
  }
});

test('homepage replaces the hero actions with both developer store buttons', () => {
  const home = files.get('index.html');
  const hero = home.match(/<section class="hero container"[^>]*>[\s\S]*?<\/section>/);
  assert.ok(hero);
  const actions = hero[0].match(/<div class="store-links hero-actions">[\s\S]*?<\/div>/);
  assert.ok(actions);
  const links = [...actions[0].matchAll(/<a class="store-button" href="([^"]+)" target="_blank" rel="noopener noreferrer">/g)];
  assert.deepEqual(links.map((link) => decode(link[1])), [
    'https://play.google.com/store/apps/dev?id=5114658008790714296',
    'https://apps.apple.com/pk/developer/fawad-khan/id1542221013'
  ]);
  assert.match(actions[0], /Google Play<\/span>/);
  assert.match(actions[0], /App Store<\/span>/);
  assert.doesNotMatch(home, /Find your next app|Meet the studio|catalog-stores|store-spotlight/);
});

test('homepage hero artwork is studio-led and does not repeat the app catalog', () => {
  const home = files.get('index.html');
  const hero = home.match(/<section class="hero container"[^>]*>([\s\S]*?)<\/section>/);
  assert.ok(hero);
  const art = hero[1].match(/<div class="hero-art" aria-hidden="true">([\s\S]*?)<\/div>/);
  assert.ok(art);
  assert.match(art[1], /assets\/brand-mark\.svg/);
  assert.doesNotMatch(art[1], /apps\/[^/]+\/index\.html|showcase-app|app-icon/);
});

test('homepage catalog uses uniform cards in the requested order', () => {
  const home = files.get('index.html');
  const catalog = home.match(/<div class="app-grid">([\s\S]*?)<\/section>/);
  assert.ok(catalog);
  const cards = [...catalog[1].matchAll(/<article class="([^"]*)"[^>]*>[\s\S]*?<h3><a href="apps\/([^/]+)\/index\.html"/g)];
  assert.equal(cards.length, apps.length);
  assert.deepEqual(cards.map(([, , slug]) => slug).slice(0, 4), [
    'ascendant-path', 'vesperwick', 'profpl', 'autofolio'
  ]);
  assert.deepEqual(new Set(cards.map(([, , slug]) => slug)), new Set(apps.map((app) => app.slug)));
  assert.ok(cards.every(([, classes]) => classes.split(' ').length === 2));
  assert.doesNotMatch(catalog[1], /featured-card|product-visual/);
});

test('Autofolio, Konvertr, Explore Lahore, and Ascendant Path link to their iOS listings', () => {
  const listings = [
    ['autofolio', 'https://apps.apple.com/pk/app/autofolio-car-fuel-tracker/id6819736354'],
    ['konvertr', 'https://apps.apple.com/pk/app/konvertr-unit-converter/id6810574816'],
    ['explore-lahore', 'https://apps.apple.com/pk/app/explore-lahore-city-guide/id6807859042'],
    ['ascendant-path', 'https://apps.apple.com/pk/app/progress-knight-ascendant-path/id6833315105']
  ];
  for (const [slug, appStore] of listings) {
    const app = apps.find((candidate) => candidate.slug === slug);
    const product = files.get(path.join('apps', slug, 'index.html'));
    assert.ok(app);
    assert.notEqual(app.comingSoon, true);
    assert.deepEqual(app.platforms, ['Android', 'iOS']);
    assert.equal(app.appStore, appStore);
    assert.ok(product.includes(app.appStore));
    assert.match(product, /App Store<\/span>/);
  }
  const ascendant = files.get(path.join('apps', 'ascendant-path', 'index.html'));
  assert.equal(apps.find(({ slug }) => slug === 'ascendant-path').googlePlay, 'https://play.google.com/store/apps/details?id=com.mishmash.pkap');
  assert.match(ascendant, /Available on Google Play and the App Store/);
  assert.match(ascendant, /Download Ascendant Path on Google Play or the App Store/);
});

test('every page has accessible icon-only social links in the shared footer', () => {
  const expected = [
    ['https://www.instagram.com/mishmash.labs/', 'Instagram'],
    ['https://www.threads.com/@mishmash.labs', 'Threads'],
    ['https://x.com/mishmashlabs1', 'X'],
    ['https://github.com/mishmash-labs', 'GitHub'],
    ['https://www.linkedin.com/in/fawadakhan93/', 'LinkedIn']
  ];
  for (const [name, html] of pages) {
    const footer = html.match(/<footer class="site-footer">[\s\S]*?<\/footer>/);
    assert.ok(footer, name);
    const socials = footer[0].match(/<div class="footer-social">([\s\S]*?)<\/div>/);
    assert.ok(socials, name);
    const links = [...socials[1].matchAll(/<a href="([^"]+)" target="_blank" rel="noopener noreferrer" aria-label="([^"]+)" title="([^"]+)">([\s\S]*?)<\/a>/g)];
    assert.deepEqual(links.map((link) => [link[1], link[2]]), expected, name);
    assert.equal((socials[1].match(/<a\b/g) || []).length, expected.length, name);
    for (const [, , label, title, content] of links) {
      assert.equal(title, label, name);
      assert.match(content, /^<svg\b[^>]*aria-hidden="true">[\s\S]+<\/svg>$/, name);
      assert.equal((content.match(/<svg\b/g) || []).length, 1, name);
      assert.equal(content.replace(/<[^>]*>/g, ''), '', name);
    }
  }
});

test('studio biography and every shared footer omit the maker location', () => {
  assert.match(files.get('index.html'), /<p>I'm Fawad Khan, a Senior Flutter Developer and the person behind Mishmash Labs\.<\/p>/);
  for (const [name, html] of pages) {
    assert.match(html, /<span>Independent by design\.<\/span>/, name);
  }
});

test('every page links to website privacy and no visitor counter remains', () => {
  for (const [name, html] of pages) {
    assert.match(html, /href="[^"]*privacy\/index\.html#website-privacy">Website privacy<\/a>/, name);
    assert.doesNotMatch(html, /hits\.sh|busuanzi|pageview-counter|data-counter-|footer-pageviews/, name);
  }
  const privacy = files.get(path.join('privacy', 'index.html'));
  assert.match(privacy, /id="website-privacy"/);
  assert.match(privacy, /does not include visitor counters, analytics, advertising, or tracking scripts/);
  assert.match(privacy, /GitHub Pages hosts this website/);
  assert.match(privacy, /fonts load from Google Fonts/);
  const script = fs.readFileSync(path.join(root, 'assets', 'site.js'), 'utf8');
  assert.doesNotMatch(script, /hits\.sh|busuanzi|pageview-counter|counterSrc|createElement|fetch\(/);
});

test('all local links, fragments, scripts, and images resolve, including file previews', () => {
  for (const [name, html] of pages) {
    for (const match of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
      const href = decode(match[1]);
      if (/^(?:https?:|mailto:)/.test(href)) continue;
      assert.ok(!href.startsWith('/'), `Root-relative path in ${name}: ${href}`);
      const [relative, fragment] = href.split('#');
      const target = relative ? path.normalize(path.join(path.dirname(name), relative)) : name;
      assert.ok(files.has(target) || fs.existsSync(path.join(root, target)), `${name} -> ${href}`);
      if (fragment) {
        const targetHtml = files.get(target);
        assert.ok(targetHtml && targetHtml.includes(`id="${fragment}"`), `${name} -> ${href}`);
      }
    }
  }
});

test('rendered policies preserve every word of the original legal content', () => {
  for (const app of apps) {
    const markdown = fs.readFileSync(path.join(root, 'privacy_policies', app.policy), 'utf8');
    const { html, headings } = renderPolicy(markdown);
    const sourceText = markdown
      .replace(/^# .+\r?\n/, '')
      .replace(/^#{2,3} /gm, '')
      .replace(/^- /gm, '')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1')
      .replace(/<(https?:\/\/[^>]+)>/g, '$1')
      .replace(/\*\*|`/g, '');
    const renderedText = decode(html.replace(/<\/(?:p|li|h[23])>|<br>/g, ' ').replace(/<[^>]*>/g, ''));
    assert.equal(normalize(renderedText), normalize(sourceText), app.name);
    const expectedHeadings = [...markdown.matchAll(/^#{2,3} (.+)$/gm)];
    assert.equal(headings.length, expectedHeadings.length, app.name);
  }
});

test('every policy publishes a revision date and a direct privacy contact', () => {
  for (const app of apps) {
    const markdown = fs.readFileSync(path.join(root, 'privacy_policies', app.policy), 'utf8');
    assert.match(markdown.replace(/\*\*/g, ''), /^(?:Effective date|Last updated): [A-Z][a-z]+ \d{1,2}, \d{4}[ \t]*\r?$/m, app.name);
    assert.ok(markdown.includes('mishmash.labs@gmail.com'), app.name);
    const policy = files.get(path.join('privacy', app.slug, 'index.html'));
    assert.ok(policy.includes('mishmash.labs@gmail.com'), app.name);
  }
});

test('Vesperwick has a release-ready listing and privacy policy', () => {
  const app = apps.find(({ slug }) => slug === 'vesperwick');
  assert.ok(app);
  assert.equal(app.comingSoon, false);
  assert.equal(app.googlePlay, 'https://play.google.com/store/apps/details?id=com.mishmash.vesperwick');
  assert.equal(app.appStore, 'https://apps.apple.com/pk/app/arcanum-vesperwick-idle-rpg/id6843625619');
  assert.deepEqual(app.platforms, ['Android', 'iOS']);
  const policySource = fs.readFileSync(path.join(root, 'privacy_policies', app.policy), 'utf8');
  assert.match(policySource, /\*\*Publisher:\*\* Mishmash Labs/);
  assert.match(policySource, /mishmash\.labs@gmail\.com/);
  assert.match(policySource, /not directed to children\s+under 13/);
  assert.doesNotMatch(policySource, /\[(?:Developer or legal entity name|privacy contact email)\]/);
  assert.match(files.get(path.join('apps', app.slug, 'index.html')), /href="https:\/\/play\.google\.com\/store\/apps\/details\?id=com\.mishmash\.vesperwick"/);
  assert.match(files.get(path.join('apps', app.slug, 'index.html')), /href="https:\/\/apps\.apple\.com\/pk\/app\/arcanum-vesperwick-idle-rpg\/id6843625619"/);
  assert.match(files.get(path.join('apps', app.slug, 'index.html')), /Available on Google Play and the App Store/);
  assert.match(files.get(path.join('apps', app.slug, 'index.html')), /App Store<\/span>/);
  assert.ok(files.get('index.html').includes(`apps/${app.slug}/index.html`));
  assert.match(files.get(path.join('privacy', app.slug, 'index.html')), /mishmash\.labs@gmail\.com/);
});

test('policy renderer handles wrapped lists, hard breaks, links, and safe inline markup', () => {
  const { html } = renderPolicy('# Policy\n\n## Section\n\nFirst  \nsecond.\n\n- **Store:** a wrapped\n  item with `code`, `https://example.com/code`, and <https://example.com/privacy>\n- [Another provider](https://example.com/terms?a=1&b=2)\n\n<script>alert("x")</script>');
  assert.match(html, /First<br>second\./);
  assert.match(html, /<li><strong>Store:<\/strong> a wrapped item with <code>code<\/code>/);
  assert.match(html, /<code>https:\/\/example\.com\/code<\/code>/);
  assert.doesNotMatch(html, /href="https:\/\/example\.com\/code"/);
  assert.match(html, /href="https:\/\/example.com\/terms\?a=1&amp;b=2"/);
  assert.ok(!html.includes('<script>'));
  assert.match(html, /&lt;script&gt;/);
  assert.throws(() => renderPolicy('# Policy\n\n```js\ncode\n```'), /Unsupported policy syntax/);
});

test('catalog categories and privacy directory include every app', () => {
  const home = files.get('index.html');
  const directory = files.get(path.join('privacy', 'index.html'));
  for (const app of apps) {
    assert.ok(home.includes(`href="apps/${app.slug}/index.html"`), app.name);
    assert.ok(directory.includes(`href="${app.slug}/index.html"`), app.name);
  }
  assert.equal(apps.filter((app) => app.category === 'Everyday tools').length, 3);
  assert.equal(apps.filter((app) => app.category === 'Lifestyle').length, 2);
  assert.equal(apps.filter((app) => app.category === 'Games & sport').length, 4);
  assert.match(home, /role="status" aria-live="polite"/);
  assert.match(home, /class="app-filters"[^>]* hidden/);
});

test('generated files on disk are current and the sitemap covers every page', () => {
  for (const [name, html] of files) {
    assert.equal(fs.readFileSync(path.join(root, name), 'utf8'), html, name);
  }
  const sitemap = files.get('sitemap.xml');
  assert.equal((sitemap.match(/<url>/g) || []).length, pages.length);
  assert.match(files.get('robots.txt'), /Sitemap: https:\/\/mishmash-labs.github.io\/sitemap.xml/);
});
