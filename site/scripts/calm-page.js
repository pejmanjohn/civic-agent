/* How much is going on in the page that is open. Plain script, so it runs in a console or through any browser tool.
   What is folded away, said to screen readers alone, or printed on a chart, a picture with words (data-drawn) or a receipt isn't counted: each is one picture.
   check-calm.mjs runs it on every kind of page. */
(() => {
  const main = document.querySelector('main') ?? document.body, tall = innerHeight, top = (e) => e.getBoundingClientRect().top + scrollY, one = (n) => Math.round(n * 10) / 10, px = (e) => Math.round(parseFloat(getComputedStyle(e).fontSize));
  const seen = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none' && !e.closest('details:not([open]) > :not(summary)') && !e.closest('.sr'); };
  /* A story is measured before its telling begins and after it ends. The telling can be as long as it holds people. */
  const telling = [...main.querySelectorAll('[data-telling]')].filter(seen), told = (e) => telling.some((t) => t.contains(e));
  const story = telling.length > 0, begins = story ? Math.min(...telling.map(top)) : 0, ends = story ? Math.max(...telling.map((t) => t.getBoundingClientRect().bottom + scrollY)) : 0, foot = main.getBoundingClientRect().bottom + scrollY;
  const at = { words: 0, first: 0, after: 0, big: 0 }, numbers = [], sizes = new Set(), colors = new Set(), said = new Map(), walk = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const node = walk.currentNode, e = node.parentElement, text = node.textContent.trim().replace(/\s+/g, ' ');
    if (!text || !e || e.closest('script,style,svg,noscript,template,[data-chart],[data-drawn],.votes,.slip') || !seen(e)) continue;
    const words = text.split(' ').length, y = top(e);
    at.words += words;
    if (y < tall) { at.first += words; sizes.add(px(e)); if (!e.closest('button,.btn')) colors.add(getComputedStyle(e).color); if (px(e) >= 28) at.big += words; }
    if (story && y >= ends - 1) at.after += words;
    if (words >= 6 && !told(e)) said.set(text.toLowerCase(), (said.get(text.toLowerCase()) ?? 0) + 1);
    /* A year says when, and isn't what anybody came for. */
    if (/\d/.test(text.replace(/\b(?:19|20)\d\d(?:-\d\d)?\b/g, '')) && !told(e)) numbers.push({ size: px(e), text: text.slice(0, 40), y });
  }
  /* A map is one thing to tap, and so are the box for helping and any box with its button, which says so with data-one. */
  const ONE = '.usmap,.state-map,.onebox,[data-one]', taps = [...main.querySelectorAll(`a,button,summary,input,select,textarea,${ONE}`)].filter((e) => seen(e) && !e.parentElement.closest(ONE)), heads = [...main.querySelectorAll('h1,h2,h3')].filter((e) => seen(e) && !e.closest('.slip')), largest = Math.max(0, ...numbers.map((n) => n.size));
  const ground = (e) => { while (e && getComputedStyle(e).backgroundColor === 'rgba(0, 0, 0, 0)') e = e.parentElement; return e ? getComputedStyle(e).backgroundColor : ''; }, bands = new Set();
  for (let y = 4; y < tall; y += 12) bands.add(ground(document.elementFromPoint(4, y)));
  /* A receipt is made of numbers. */
  const paper = [...main.querySelectorAll('.slip')].filter(seen)[0], sky = [...main.querySelectorAll('.own2, .names3 b')].filter(seen)[0], large = paper ? { y: top(paper) } : sky ? /* The number over the light of the place, or over the first part of a dollar. */ { y: top(sky) } : numbers.filter((n) => n.size >= 24)[0], lines = [...main.querySelectorAll('pre')].filter((e) => seen(e) && /civic\.sh\/start/.test(e.textContent)).length;
  return {
    night: document.body.classList.contains('night'), map: !!main.querySelector('.state-map'), town: !!main.querySelector('.town1'), sky: !!sky, numbers: !!main.querySelector('.ex.tabbed'), screens: one(document.documentElement.scrollHeight / tall), words: at.words, heads: heads.length, taps: taps.length,
    first: at.first, first_heads: heads.filter((e) => top(e) < tall).length, first_taps: taps.filter((e) => top(e) < tall).length,
    header: Math.round((100 * (document.querySelector('body > header')?.getBoundingClientRect().height ?? 0)) / tall), number_at: large ? one(large.y / tall) : 0, /* Where the answer itself ends. */ answer_at: one(((e) => (e ? top(e) + e.getBoundingClientRect().height : 0))(main.querySelector('.ans-say')) / tall), big_words: at.big, sizes: sizes.size, colors: colors.size, bands: bands.size,
    twice: [...said.values()].filter((n) => n > 1).length, lines, copies: [...main.querySelectorAll('[data-copy]')].filter(seen).length, folds: [...main.querySelectorAll('details:not([open])')].filter((e) => seen(e) && !e.closest('.fig')).length,
    largest: numbers.filter((n) => n.size === largest).map((n) => n.text), size: largest,
    ...(story && { before: one(begins / tall), after: one((foot - ends) / tall), after_words: at.after, after_taps: taps.filter((e) => top(e) >= ends - 1).length }),
  };
})()
