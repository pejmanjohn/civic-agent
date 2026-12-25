/* Finds layout mistakes in the page that is open: sideways scroll, words past the edge of the
   screen, words cut off, words printed over other words, and parts that run over the foot. Plain script, so it runs in a console
   or through any browser tool. Returns a list of problems. npm run check:layout runs it everywhere. */
(() => {
  const problems = [], width = document.documentElement.clientWidth;
  const name = (el) => { const e = el.nodeType === 3 ? el.parentElement : el; return `${e.tagName.toLowerCase()}${e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : ''}`; };
  if (document.documentElement.scrollWidth > width) problems.push(`page scrolls sideways: ${document.documentElement.scrollWidth} in ${width}`);
  /* A slide of a story measures its own words when it is drawn. */
  const skip = '.sr, .ghost, .list, .tip, .maptip, .hop-list, script, style, noscript, option, svg.sheet';
  /* The words of a chart are listed under it for screen readers alone when they are already on it. */
  const unseen = (el) => ['.told-list', '.told-list li'].some((q) => { const e = el.closest(q); return e && getComputedStyle(e).clipPath !== 'none'; });
  const boxes = [], walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node; (node = walker.nextNode());) {
    const el = node.parentElement;
    if (!node.textContent.trim() || el.closest(skip) || unseen(el) || !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    const range = document.createRange(); range.selectNodeContents(node);
    const size = parseFloat(getComputedStyle(el).fontSize), scroller = el.closest('.tbl, .scroll, .instate, .tree, .addr span');
    for (const r of range.getClientRects()) {
      if (r.width < 2) continue;
      /* The letters, not the line box around them. */
      const middle = (r.top + r.bottom) / 2, half = Math.min(r.height, size) * 0.36;
      if (!scroller && (r.left < -0.5 || r.right > width + 0.5)) problems.push(`off the screen: "${node.textContent.trim().slice(0, 40)}" ${name(node)} ${Math.round(r.left)} to ${Math.round(r.right)}`);
      /* The bar that offers a story stays at the foot of the screen, over whatever is being read. */
      if (!scroller && !el.closest('.watch')) boxes.push({ node, l: r.left, r: r.right, t: middle - half, b: middle + half });
    }
  }
  boxes.sort((a, b) => a.t - b.t);
  boxes.forEach((a, i) => {
    for (let j = i + 1; j < boxes.length && boxes[j].t < a.b; j++) {
      const b = boxes[j];
      if (a.node !== b.node && Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1.5 && Math.min(a.b, b.b) - b.t > 1.5) problems.push(`words overlap: "${a.node.textContent.trim().slice(0, 30)}" ${name(a.node)} and "${b.node.textContent.trim().slice(0, 30)}" ${name(b.node)}`);
    }
  });
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest(skip) || unseen(el) || !el.checkVisibility()) continue;
    const s = getComputedStyle(el);
    if (!el.closest('[data-cut]') && /hidden|clip/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 1 && el.textContent.trim()) problems.push(`cut off: ${name(el)} "${el.textContent.trim().slice(0, 40)}"`);
    /* A closed blank shows its name in a layer that wraps. The input under it is see-through. */
    if (el.tagName === 'INPUT' && el.type === 'text' && s.opacity !== '0') {
      const pen = document.createElement('canvas').getContext('2d'); pen.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      /* clientWidth leaves out an input's padding in newer browsers, so start from the whole box. */
      const text = el.value || el.placeholder, edges = ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'].reduce((n, k) => n + parseFloat(s[k]), 0), room = el.getBoundingClientRect().width - edges;
      if (pen.measureText(text).width + (parseFloat(s.letterSpacing) || 0) * text.length > room + 1) problems.push(`cut off: input "${text}"`);
    }
  }
  /* A part that floats can fall out of a section that has nothing else in it, and land on what comes after the page. */
  const foot = document.querySelector('body > footer, footer')?.getBoundingClientRect().top;
  if (foot !== undefined) for (const el of document.querySelectorAll('main > *, main > * > *, main > * > * > *')) {
    const box = el.getBoundingClientRect();
    if (box.height && box.bottom > foot + 1 && !el.closest('dialog, .watch') && getComputedStyle(el).position !== 'fixed' && el.checkVisibility()) problems.push(`over the foot of the page: ${name(el)} ends ${Math.round(box.bottom - foot)} below its top`);
  }
  return [...new Set(problems)];
})()
