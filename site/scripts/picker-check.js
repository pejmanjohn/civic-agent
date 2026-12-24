/* Tries every blank in the page that is open: click it, pick from the list, type and pick, type and leave.
   Plain script, like layout-check.js. Returns a list of problems. npm run check:pickers runs it. */
(async () => {
  const problems = [], frame = () => new Promise((done) => { requestAnimationFrame(() => setTimeout(done, 60)); });
  const until = async (test) => { for (let i = 0; i < 50 && !test(); i++) await frame(); return test(); };
  /* What a browser does with a press. Safari on a phone sends mousedown whatever happened to pointerdown,
     then clicks what is under the finger by that time. Focus leaves the box unless mousedown is cancelled. */
  const press = (el) => {
    const r = el.getBoundingClientRect(), at = { bubbles: true, cancelable: true, clientX: r.left + 12, clientY: r.top + r.height / 2 };
    el.dispatchEvent(new PointerEvent('pointerdown', at));
    if (el.dispatchEvent(new MouseEvent('mousedown', at))) { if (el.matches('input')) el.focus(); else document.activeElement.blur(); }
    document.elementFromPoint(at.clientX, at.clientY)?.dispatchEvent(new MouseEvent('click', at));
  };
  for (const id of [...document.querySelectorAll('.blank > input')].map((i) => i.id)) {
    const input = () => document.getElementById(id), list = () => document.getElementById(`${id}-list`), rows = () => (list().hidden ? [] : [...list().querySelectorAll('[role="option"]:not([aria-disabled])')]);
    const say = (text) => problems.push(`${id}: ${text}`), type = (text) => document.execCommand('insertText', false, text);
    input().scrollIntoView({ block: 'center' });
    await frame();
    const first = input().value, page = () => input().closest('section, .wrap').innerText;
    press(input());
    if (!(await until(() => rows().length > 1))) { say(`a click on ${first} lists ${rows().length}`); continue; }
    const box = list().getBoundingClientRect(), all = rows().length;
    if (box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight) say('the list runs off the screen');
    if (rows()[0].getBoundingClientRect().height < 44) say('rows are too low to tap');
    if (parseFloat(getComputedStyle(input()).fontSize) < 16) say('words under 16px make a phone zoom in');
    const pick = async (row, how) => {
      const name = row.firstElementChild.textContent, before = page();
      row.scrollIntoView({ block: 'nearest' });
      press(row);
      if (!(await until(() => input().value === name && list().hidden))) say(`${how} ${name} leaves ${input().value}`);
      else if (name !== first && !(await until(() => page() !== before))) say(`${how} ${name} changes nothing else`);
      return name;
    };
    const near = rows().findIndex((r) => r.getAttribute('aria-selected') === 'true');
    const second = await pick(rows()[near ? near - 1 : 1], 'picking');
    press(input());
    await frame();
    if (rows().length !== all) say(`opening it again lists ${rows().length} of ${all}`);
    type(first);
    await frame();
    if (input().value !== first) say(`typing ${first} over ${second} gives ${input().value}`);
    if (input().scrollWidth > input().clientWidth + 1) say(`typing ${first} is cut off`);
    if (rows().length) await pick(rows()[0], 'typing and picking'); else say(`typing ${first} finds nothing`);
    press(input());
    type('zz');
    input().blur();
    if (input().value !== first) say(`leaving without a choice gives ${input().value}`);
  }
  return [...new Set(problems)];
})()
