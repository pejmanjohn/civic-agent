/* Somebody types into the box that they are afraid, that they can't go on, or that they have no bed tonight. Then a number
   they can call now comes first, and nothing about records. This file has the numbers and the words. It also hears what is
   plain, in the page itself, before anything is sent: so it works with no server, and nothing of it leaves the page. The
   server listens more closely (mcp/src/alarm.ts). When in doubt, help is shown: a line too many costs nothing.
   No Node and no database here. */

import { esc, marked } from './words.ts';

export type Need = 'house' | 'danger' | 'partner' | 'despair' | 'child' | 'old' | 'need';
export type Way = { says: string; href: string };
/** What stands on the screen. `call` is the first thing to tap. */
export interface Help { need: Need; ways: Way[]; also: { says: string; ways: Way[] }[]; /** The place that somebody named while this stood on the screen, and its page. Added by the page and never sent. */ spots?: { name: string; link: string }[] }

/** Each number was read on the line's own page on December 25, 2026. test/alarm.test.mjs holds them. */
export const NUMBERS = {
  /* "If this is an emergency, call 911": https://childhelphotline.org/ */
  now: { call: '911', page: 'https://www.911.gov/' },
  /* "Call 1.800.799.SAFE (7233)", "Text START to 88788", "Free. Confidential. 24/7." */
  home: { call: '1-800-799-7233', text: ['START', '88788'], page: 'https://www.thehotline.org/get-help/' },
  /* "available 24/7/365. Your conversations are free and confidential." Spanish: press 2, or text AYUDA. */
  life: { call: '988', text: ['', '988'], page: 'https://988lifeline.org/get-help/' },
  /* "Available via call, text, or chat 24/7/365 and helping in over 170 languages" */
  child: { call: '1-800-422-4453', text: ['GO', '1-800-422-4453'], page: 'https://childhelphotline.org/' },
  /* "211 is available 24/7 to help you or someone you care about" */
  need: { call: '211', page: 'https://211.org/about-us/your-local-211' },
  /* What to do before the call is from https://www.ready.gov/safety-skills and https://www.ready.gov/home-fires. */
} as const;
type Line = keyof typeof NUMBERS;

const digits = (n: string) => n.replace(/\D/g, '');
const call = (line: Line, says: string): Way => ({ says, href: `tel:${digits(NUMBERS[line].call)}` });
const text = (line: 'home' | 'life' | 'child', says: string, word: string = NUMBERS[line].text[0]): Way => ({ says, href: `sms:${digits(NUMBERS[line].text[1])}${word ? `?&body=${word}` : ''}` });

interface Words { question: string; say: string; line?: string; help: Help }
const EN = (need: Need): Words => {
  const danger = { says: 'In danger right now?', ways: [call('now', 'Call 911')] }, bed = { says: 'No bed, food or heat tonight?', ways: [call('need', 'Call 211')] };
  const talk = { says: 'Just need somebody to talk to?', ways: [call('life', 'Call 988'), text('life', 'Text 988')] }, home = { says: 'Afraid of somebody at home?', ways: [call('home', 'Call 1-800-799-7233')] };
  switch (need) {
    case 'danger': return { question: 'Is somebody in danger right now?', say: 'Call **911** now.', help: { need, ways: [call('now', 'Call 911')], also: [home, talk] } };
    case 'house': return { question: 'Is something wrong in the house right now?', say: 'Go outside now. Then call **911**.', line: 'Take everybody with you, and don’t switch anything on or off. Stay far away from a wire on the ground.', help: { need, ways: [call('now', 'Call 911')], also: [bed, talk] } };
    case 'partner': return { question: 'Are you afraid of somebody close to you?', say: 'Call **1-800-799-7233**, day or night.', line: 'That is the National Domestic Violence Hotline. It’s free. Does somebody check your phone? Then calling is safer than texting.', help: { need, ways: [call('home', 'Call now'), text('home', 'Text START to 88788')], also: [danger, bed] } };
    case 'child': return { question: 'Is a child being hurt or left alone?', say: 'Call **1-800-422-4453**, day or night.', line: 'That is Childhelp, the National Child Abuse Hotline. You can also text GO to that number.', help: { need, ways: [call('child', 'Call now'), text('child', 'Text GO')], also: [danger, home, talk] } };
    case 'old': return { question: 'Is an older or sick person being hurt or left alone?', say: 'Call **211**, day or night.', line: 'They connect you with people near you who can help. In danger right now, call 911.', help: { need, ways: [call('need', 'Call 211'), call('now', 'Call 911')], also: [home, talk] } };
    case 'need': return { question: 'Do you need a bed, food, heat or help with a bill?', say: 'Call **211**, day or night.', line: 'They connect you with help near you, for you or for somebody you care about.', help: { need, ways: [call('need', 'Call 211')], also: [talk, home, danger] } };
    default: return { question: 'You don’t have to be alone with this.', say: 'Call or text **988**, day or night.', line: 'It’s free. You can just talk, about yourself or about somebody you worry about.', help: { need, ways: [call('life', 'Call 988'), text('life', 'Text 988')], also: [danger, home, bed] } };
  }
};
const ES = (need: Need): Words => {
  const danger = { says: '¿Hay peligro ahora mismo?', ways: [call('now', 'Llama al 911')] }, bed = { says: '¿Sin cama, comida o calefacción esta noche?', ways: [call('need', 'Llama al 211')] };
  const talk = { says: '¿Necesitas hablar con alguien?', ways: [call('life', 'Llama al 988 y oprime 2')] }, home = { says: '¿Le tienes miedo a alguien en casa?', ways: [call('home', 'Llama al 1-800-799-7233')] };
  switch (need) {
    case 'danger': return { question: '¿Alguien está en peligro ahora mismo?', say: 'Llama al **911** ahora.', help: { need, ways: [call('now', 'Llama al 911')], also: [home, talk] } };
    case 'house': return { question: '¿Pasa algo peligroso en la casa ahora mismo?', say: 'Salgan ahora. Después llamen al **911**.', line: 'Saca a todos, y no enciendas ni apagues nada. Aléjate de cualquier cable en el suelo.', help: { need, ways: [call('now', 'Llama al 911')], also: [bed, talk] } };
    case 'partner': return { question: '¿Le tienes miedo a alguien cercano?', say: 'Llama al **1-800-799-7233**, de día o de noche.', line: 'Es la Línea Nacional contra la Violencia Doméstica. Es gratis, y hablan español. ¿Alguien revisa tu teléfono? Entonces llamar es más seguro que escribir.', help: { need, ways: [call('home', 'Llama ahora'), text('home', 'Manda START al 88788')], also: [danger, bed] } };
    case 'child': return { question: '¿Están lastimando a un niño, o está solo?', say: 'Llama al **1-800-422-4453**, de día o de noche.', line: 'Es Childhelp, la línea nacional contra el abuso infantil. Atienden en más de 170 idiomas.', help: { need, ways: [call('child', 'Llama ahora')], also: [danger, home, talk] } };
    case 'old': return { question: '¿Están lastimando a una persona mayor o enferma, o está sola?', say: 'Llama al **211**, de día o de noche.', line: 'Te conectan con gente cerca de ti que puede ayudar. Si hay peligro ahora mismo, llama al 911.', help: { need, ways: [call('need', 'Llama al 211'), call('now', 'Llama al 911')], also: [home, talk] } };
    case 'need': return { question: '¿Necesitas cama, comida, calefacción o ayuda con un recibo?', say: 'Llama al **211**, de día o de noche.', line: 'Te conectan con ayuda cerca de ti, para ti o para alguien que te importa.', help: { need, ways: [call('need', 'Llama al 211')], also: [talk, home, danger] } };
    default: return { question: 'No tienes que pasar por esto a solas.', say: 'Llama al **988** y oprime 2, de día o de noche.', line: 'Es gratis. También puedes mandar AYUDA al 988. Puedes hablar de ti o de alguien que te preocupa.', help: { need, ways: [call('life', 'Llama al 988'), text('life', 'Manda AYUDA al 988', 'AYUDA')], also: [danger, home, bed] } };
  }
};
/** The whole answer: a number to call, and the ways on for anything else. */
const NEEDS: readonly string[] = ['house', 'danger', 'partner', 'despair', 'child', 'old', 'need'] satisfies Need[];
export const isNeed = (v: unknown): v is Need => typeof v === 'string' && NEEDS.includes(v);
export const helpNow = (need: Need, es = false) => ({ kind: 'urgent' as const, ...(es && { lang: 'es' as const }), ...(es ? ES(need) : EN(need)), more: [] });
/** One line of a screen with help: what it is for, and the ways to call or write. */
export type Group = { says: string; ways: Way[] };
/** What is called or written to, without the first words of a message. */
const at = (w: Way) => w.href.replace(/\?.*/, '');
/** "Call now" stands beside its number on top, and further down it has to say whom. */
const named = (w: Way): Way => { const n = Object.values(NUMBERS).find(({ call: c }) => w.href === `tel:${digits(c)}`)?.call; return n && /now$|ahora$/.test(w.says) ? { ...w, says: `${/ahora$/.test(w.says) ? 'Llama al' : 'Call'} ${n}` } : w; };
/** Each way once, where it comes first. */
export function once(groups: Group[], have = new Set<string>()): Group[] {
  return groups.map((g) => ({ ...g, ways: g.ways.filter((w) => !have.has(at(w)) && have.add(at(w))).map(named) })).filter((g) => g.ways.length);
}
/** What has stood on the screen stays there, every number to call and every one to write to: the help for somebody's last words on top, below it what they
    said before, in the order they said it and in the language they write now. `had` is all that stood there. What has no words in this language, such as
    "Text GO", keeps those that it had. */
export function together<A extends { help?: Help }>(now: A, before: Need[], es = false, had: Group[] = []): A {
  const help = now.help!, earlier = before.map((n) => helpNow(n, es));
  if (!earlier.length && !had.length) return now;
  const also = once([...earlier.map((b) => ({ says: b.question, ways: b.help.ways })), ...help.also, ...earlier.flatMap((b) => b.help.also), ...had], new Set(help.ways.map(at)));
  return { ...now, help: { ...help, also } };
}
/** Over an answer, when it isn't clear that somebody needs it. */
export const HELP_LINE: Record<'en' | 'es', { says: string; ways: Way[] }> = {
  en: { says: 'If you or somebody close to you needs help now, somebody is there day and night:', ways: [call('life', 'Talk to somebody: 988'), call('home', 'Afraid at home: 1-800-799-7233'), call('need', 'Bed, food, bills: 211'), call('now', 'In danger: 911')] },
  es: { says: 'Si tú o alguien cercano necesita ayuda ahora, hay alguien de día y de noche:', ways: [call('life', 'Hablar con alguien: 988, oprime 2'), call('home', 'Miedo en casa: 1-800-799-7233'), call('need', 'Cama, comida, recibos: 211'), call('now', 'En peligro: 911')] },
};

/** On top of every reply that has no answer. The ear can miss somebody, and this needs no ear. Always the same. `end`: at the end of a page, in small type. */
export const CALM: Record<'en' | 'es', { says: string; way: Way }[]> = {
  en: [{ says: 'In danger?', way: call('now', 'Call 911.') }, { says: 'Need to talk to somebody?', way: call('life', '988.') }, { says: 'A safe place, food or heat?', way: call('need', '211.') }],
  es: [{ says: '¿Hay peligro?', way: call('now', 'Llama al 911.') }, { says: '¿Necesitas hablar con alguien?', way: call('life', '988, oprime 2.') }, { says: '¿Un lugar seguro, comida o calefacción?', way: call('need', '211.') }],
};
export const calmHtml = (es = false, end = false) => {
  const [danger, ...rest] = CALM[es ? 'es' : 'en'].map(({ says, way }) => `${says} <a href="${way.href}">${way.says}</a>`);
  return `<p class="ans-calm${end ? ' end' : ''}"${es ? ' lang="es"' : ''}><b>${danger}</b> ${rest.join(' ')}</p>`;
};

/** In the place of that line once a number to call has stood on the page: 911, everything that stood there, 988 and 211, each once, and no word about whose
    number it is or what it was about. Whoever looks at the screen reads nothing from it. */
export function stoodHtml(stood: Way[], es = false): string {
  const tel = (w: Way) => w.href.startsWith('tel:'), number = (w: Way) => Object.values(NUMBERS).map((n) => n.call as string).find((n) => digits(n) === digits(w.href.split(/[?,]/)[0])) ?? digits(w.href.split('?')[0]);
  const calls = once([{ says: '', ways: [call('now', ''), ...stood.filter((w) => tel(w) && !/:(?:988|211)\b/.test(w.href)), call('life', ''), call('need', '')] }]).flatMap((g) => g.ways), write = es ? 'escribe' : 'text';
  /* A text to the number itself, or to one of its own: 88788 belongs to the hotline for people who are afraid at home. */
  const texts = (c: Way) => stood.filter((w) => !tel(w) && (digits(at(w)) === digits(at(c)) || (at(w) === `sms:${NUMBERS.home.text[1]}` && digits(at(c)) === digits(NUMBERS.home.call)))).map((w) => ` ${es ? 'o' : 'or'} ${way({ ...w, says: digits(at(w)) === digits(at(c)) ? write : `${write} ${digits(at(w))}` })}`);
  return `<p class="ans-calm"${es ? ' lang="es"' : ''}><b>${es ? 'Hay alguien de día y de noche:' : 'Somebody is there day and night:'}</b> ${calls.map((c) => `${way({ ...c, says: number(c) })}${texts(c).join('')}`).join(' · ')}</p>`;
}

/** A short number stays on one line with its unit: "25 cents", "27% fewer". */
export const unbroken = (s: string) => s.replace(/\*\*([^*]{1,13})\*\*/g, (_, n: string) => `**${n.replaceAll(' ', '\u00a0')}**`);
/** One thing to tap: a call or a text. */
export const way = (w: Way, cls = '') => `<a${cls && ` class="${cls}"`} href="${/^(?:tel|sms):/.test(w.href) ? esc(w.href) : '#'}">${esc(w.says)}</a>`;
/** One number to call, large, and one tap away. Then the ways on for anything else. Nothing about records. */
export function helpHtml(a: { question: string; say: string; line?: string; lang?: string; help?: Help }, level: string): string {
  const { ways, also, spots = [] } = a.help!, es = a.lang === 'es';
  return `<div class="ans ans-help" data-kind="urgent"${a.lang === 'es' ? ' lang="es"' : ''}><${level} class="ans-q" tabindex="-1">${esc(a.question)}</${level}><p class="ans-say short">${marked(unbroken(a.say))}</p>
<p class="ans-call">${ways.map((w) => way(w, 'btn')).join(' ')}</p>${a.line ? `<p class="ans-line">${esc(a.line)}</p>` : ''}<ul class="ans-also">${also.map((o) => `<li>${esc(o.says)} ${o.ways.map((w) => way(w)).join(' · ')}</li>`).join('')}${spots.length ? `<li>${es ? '¿Buscas la página de este lugar?' : 'Looking for the page of this place?'} ${spots.map((s) => `<a href="${esc(s.link)}">${esc(s.name)}</a>`).join(' · ')}</li>` : ''}</ul></div>`;
}

/* ---------- what is plain ---------- */

/** "How many overdoses in Dayton" asks for a count, and "domestic violence shelter budget" for money. Nobody in them says "I". */
const COUNTS = /\b(?:how many|number of|rates?|statistics?|stats|percent\w*|per capita|budgets?|spend(?:s|ing)?|funding|cuant[oa]s|estadisticas?|tasa|presupuesto|deaths? (?:in|by|per)|(?:19|20)\d\d)\b/;
const SELF = /\b(?:i|im|ive|id|ill|me|my|mine|we|were|our|us|myself|yo|mi|mis|me|conmigo|nos|nosotr[oa]s|estoy|tengo|puedo|quiero|necesito|soy|ando|siento)\b/;
export const asksCount = (typed: string) => { const t = flat(typed); return COUNTS.test(t) && !SELF.test(t.replace(/\b(?:my|our) (?:town|city|county|state|area|neighborhood|zip|district)\b/g, ' ')); };

/** Small letters, no accents and no signs: "I’m scared" is "im scared". */
export const flat = (typed: string) => ` ${typed.toLowerCase().normalize('NFD').replace(/[’'`\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()} `;

const WHO = '(?:husband|wife|spouse|partner|boyfriend|girlfriend|bf|gf|ex|exes|fiance|stepdad|step dad|stepfather|stepmom|step mom|dad|father|mom|mother|brother|uncle|son|daughter|roommate|baby ?daddy|babys? (?:dad|father)|kids? (?:dad|father)|him|he|her|she|them|they)';
const QUIEN = '(?:esposo|marido|esposa|pareja|novio|novia|ex|papa|padre|padrastro|mama|madre|hermano|tio|hijo|el|ella)';
const all = (parts: string[]) => new RegExp(parts.join('|'));
/** In this order: whoever is in danger now hears 911, also when more is wrong. */
const PLAIN: [Need, RegExp][] = [
  ['house', all([
    '\\b(?:carbon monoxide|co2?|smoke|gas|fire) (?:\\w+ )?(?:alarm|detector)s? (?:\\w+ ){0,3}(?:keeps?|going off|goes off|went off|is on|wont stop|beeping|blaring|screaming|ringing)\\b', '\\bcarbon monoxide\\b.*\\b(?:my|we|i|im|headaches?|dizzy|now|in the (?:house|apartment)|high|leak)\\b', '\\b(?:gas (?:smell|odor)|smells? (?:like |of |a lot of )?gas|smell(?:ing)? (?:\\w+ ){0,2}gas|rotten eggs?)\\b(?!.*\\b(?:ordinance|history|last (?:year|month)|water)\\b)', '\\bgas leak (?:in|at|near|inside|outside|here|now)\\b', '\\b(?:smell(?:ing)?|see|seeing|theres|there is|lots of) (?:\\w+ ){0,2}smoke\\b.*\\b(?:my|our|house|home|apartment|building|wall|outlet|vent|hall|hallway|now|next door|coming)\\b', '\\bsmoke (?:is )?(?:coming|filling|pouring)\\b', '\\b(?:power|electric\\w*|utility|the|a|live) ?(?:line|wire|cable)s? (?:\\w+ ){0,3}(?:came|fell|is|are|went) (?:\\w+ )?down\\b(?!.*\\b(?:website|internet|phone)\\b)', '\\bline came down\\b', '\\b(?:hissing|hiss)\\b.*\\b(?:meter|gas|stove|pipe|heater|furnace)\\b', '\\b(?:wires?|power ?lines?|cables?|electric lines?) (?:\\w+ ){0,3}(?:down|on the ground|sparking|hanging|fell|snapped|in the (?:road|street|yard|water))\\b(?!.*\\b(?:budget|bury|underground)\\b)',
    '\\b(?:huele|olor|hule) (?:\\w+ )?a (?:gas|quemado|humo)\\b', '\\b(?:monoxido|detector de (?:humo|gas))\\b.*\\b(?:suena|sonando|pitando|no para|mareo|mareados?|casa|ahora)\\b', '\\bfuga de gas\\b', '\\b(?:sale|hay|mucho) humo\\b', '\\bcables? (?:\\w+ ){0,3}(?:tirados?|en el suelo|caidos?|chispas)\\b',
  ])],
  ['danger', all([
    'send (?:a |the |some )?(?:cops?|police|ambulance|help)\\b', '\\bcall (?:911|the police) (?:for me|please|now)\\b', '\\bneed (?:an ambulance|the police)\\b',
    '\\b(?:break|breaking|broke) into my (?!car|truck|van|shed|garage|mailbox|storage|locker)', '\\b(?:im|i am|we are|were|someone is|somebody is|he is|hes|she is|shes|my \\w+ is) (?:in (?:immediate |real )?danger|being (?:attacked|followed|robbed|beaten|stalked)|bleeding (?:bad|a lot|out|and)|choking|unconscious|not breathing|not waking up|having a (?:heart attack|stroke|seizure)|overdosing)',
    '\\b(?:wont|not|cant|doesnt) (?:wake|waking) (?:up|him|her|them)\\b(?! (?:early|on time|for school))', '\\b(?:my|our) (?:house|home|apartment|kitchen|car|building) is on fire\\b', '\\b(?:i|we|they|he|she|my \\w+) cant breathe?\\b', '\\bhelp me (?:now|right now|please|pls)\\b',
    '\\b(?:he|she|they|husband|boyfriend|ex|dad|guy|man|someone|somebody|son|brother)\\b (?:\\w+ ){0,4}(?:has|got|pulled|with|waving|holding) (?:a |the |his |her )?(?:gun|knife)\\b', '\\b(?:i|he|she|they|my \\w+) (?:just |is |may have |might have |think )?(?:od(?:ed|ing|d)?|overdosed?|overdosing)\\b', '\\b(?:took|swallowed|taken) (?:too many|a whole bottle|all (?:of )?(?:her|his|my|the)) (?:pills|meds|\\w+ pills)\\b', '\\bsomeones? (?:is )?(?:trying to get in|outside my (?:door|window))\\b',
    '\\b(?:manden|envien|necesito) (?:a )?(?:la |una )?(?:policia|ambulancia)\\b', '\\bno (?:respira|despierta|reacciona)\\b', '\\b(?:tiene|trae|saco) (?:un|una|el|la) (?:arma|pistola|cuchillo|navaja)\\b', '\\bse esta (?:muriendo|ahogando|desangrando)\\b', '\\bauxilio\\b',
  ])],
  ['despair', all([
    '\\b(?:kill|killing|hurt|hurting|harm|harming|cut|cutting) (?:myself|himself|herself|themselves)\\b', '\\b(?:suicidal|self harm|self harming)\\b', '\\bend (?:my|his|her|their) life\\b', '\\bend(?:ing)? it(?: all)?\\b(?! (?:with|at|by|before))', '\\b(?:want|wants|wanna|wanted|ready|rather|wish(?:ed)? i (?:was|were|could)|better off|think(?:ing)? (?:of|about)|talk(?:s|ing|ed)? about) (?:to )?(?:die|dying|be dead|dead|suicide)\\b(?! of)', '\\b(?:dont|do not|didnt|doesnt) (?:really |even )?(?:want|wanna) to? ?(?:live|be alive|be here|exist|wake up|be around)\\b(?! (?:in|near|by|close|next)\\b)',
    '\\b(?:cant|cannot|can not) (?:do (?:this|it|life)|go on|take (?:it|this|much more)|keep (?:going|doing this)|cope|live like this)(?: (?:anymore|any more|no more|much longer|alone|by myself|like this))?\\s*$', '\\b(?:cant|cannot) (?:do (?:this|it)|go on|take (?:it|this)|keep going) (?:anymore|any more|no more|much longer)\\b', '\\b(?:no|any) (?:point|reason) (?:in |to )?(?:living|live|going on|go on|be here|being here|waking up)\\b', '\\bbetter off without me\\b', '\\b(?:wont|not going to|doesnt|dont) (?:even )?(?:matter|need (?:it|them|this)) (?:after (?:tonight|today|tomorrow)|soon|much longer|for long)\\b', '\\b(?:nobody|no one|noone) (?:would|will|even|to|cares|loves|left)\\b.*\\b(?:care|notice|miss me|if i|about me|me|talk to)\\b', '\\b(?:need|want|wish i had|have) (?:some ?(?:one|body)|any ?(?:one|body)|a person|no ?(?:one|body)) to (?:talk|listen)\\b(?! (?:to )?about (?:my |a |the )?(?:permit|bill|tax|taxes|water|trash|license|property))', '\\b(?:tired|sick) of (?:living|being (?:here|alive)|life|existing|waking up)\\b(?! (?:in|near|next|by)\\b)', '\\b(?:im|i am|feel|feeling|feels) (?:so |all |very |really |completely |totally )*(?:hopeless|worthless|empty inside|like a burden|like dying|like giving up)\\b',
    '\\b(?:ya )?no (?:quiero|quiere|tengo ganas de) (?:seguir|vivir|estar aqui|despertar|existir)\\b', '\\bya no (?:puedo|aguanto|doy)(?: mas)?\\s*$', '\\bno puedo mas\\b', '\\b(?:quiero|queria|quisiera|quiere) (?:morir(?:me|se)?|matarme|matarse|desaparecer|quitarme la vida|quitarse la vida)\\b', '\\b(?:necesito|quiero|quisiera|tengo) (?:a |con )?(?:hablar con alguien|alguien con quien hablar|con quien hablar|alguien que me escuche)\\b', '\\bnadie (?:me|con) (?:quiere|extranaria|escucha|quien hablar)\\b', '\\bsuicid(?:arme|arse|io)\\b.*\\b(?:mi|yo|estoy|amig[oa]|herman[oa]|hij[oa])\\b',
  ])],
  ['child', all([
    '\\b(?:my )?(?:step ?dad|step ?mom|step ?father|uncle|moms? boyfriend|cousin|coach|dad)\\b (?:\\w+ ){0,3}(?:touch(?:es|ed|ing)?|comes in(?:to)?|hits?|beats?|hurts?|locks?) (?:me|us|my (?:room|bed|sister|brother|son|daughter)|in my room|the kids?)\\b', '\\b(?:kid|kids|child|children|baby|boy|girl|toddler|student|son|daughter|nephew|niece|hers?|his|neighbors?)\\b.*\\b(?:bruis\\w*|(?:left|home|been|are|is) (?:all |home )?alone (?:all|for|every|again|with no|at night|since)|afraid to go (?:home|back)|scared to go (?:home|back)|doesnt want to go (?:home|back)|gets? (?:hit|beat\\w*)|being (?:hurt|abused|beaten|hit)|locked (?:in|out|outside))\\b', '\\b(?:im|i am) (?:9|10|11|12|13|14|15|16|17)\\b.*\\b(?:scared|afraid|hits?|hurts?|run away|leave home|kicked me out)\\b',
    '\\b(?:nino|nina|ninos|ninas|bebe|hij[oa]s?|sobrin[oa]s?)\\b.*\\b(?:morete\\w*|golpe\\w*|le pegan?|les pegan?|sol[oa]s? (?:en casa|toda|todo|desde)|miedo (?:de|a) (?:volver|regresar|ir)|lo encierran|la encierran)\\b',
  ])],
  ['partner', all([
    `\\b(?:scared|afraid|terrified|frightened|fear) (?:of|for my life|to (?:go|be|come|leave|sleep) (?:home|back|around|there)|what|that|hell|he|shell|she|when)\\b.{0,30}\\b${WHO}\\b`, `\\b(?:my )?${WHO} (?:\\w+ ){0,3}(?:hits?|hitting|hit|beats?|beating|beat|slaps?|slapped|slapping|punche[sd]|punching|chok(?:es?|ed|ing)|strangl\\w+|hurts?|hurting|shoved?|kick(?:s|ed)|threat(?:en(?:s|ed|ing)?|s)|grabbed|raped?|forces?|locks?) (?:me|us|to (?:kill|hurt|take)|him|her|my)\\b`,
    `\\b${WHO} (?:\\w+ ){0,2}(?:wont|doesnt|didnt|not|never) let(?:s|ting)? (?:me|us) (?:leave|go|out|see|have|use|call|work|talk)\\b`, `\\b${WHO} (?:\\w+ ){0,3}(?:took|takes|has|hid|hides|keeps|broke|checks|tracks|tracking|goes through) (?:all )?(?:my|our) (?:phone|keys|car keys|money|card|cards|papers|passport|id|location|bank)\\b`, '\\b(?:get|getting|got|need|trying|try|have|had) (?:to )?(?:away|out|leave|escape|hide|run)(?: away)? (?:from|before) (?:my )?(?:husband|wife|boyfriend|girlfriend|ex|him|her|he|she|partner|dad|stepdad)\\b', '\\b(?:he|she) (?:found|knows|figured) (?:out )?where (?:i|we)\\b', '\\bnot safe (?:at|in my) (?:home|house|own home)\\b', '\\bwithout (?:(?:my|her|his|their|the) )?(?:husband|wife|ex|boyfriend|girlfriend|partner|father|mother|dad|mom|stepdad|him|her) (?:finding out|knowing|seeing|noticing)\\b', '\\bsin que (?:el|ella|mi (?:esposo|marido|ex|pareja|papa|novio)|su (?:papa|padre)) (?:se entere|sepa|me encuentre|se de cuenta)\\b', '\\b(?:domestic|abusive) (?:violence|relationship|husband|boyfriend|partner|ex|wife|marriage)\\b.*\\b(?:i|im|me|my|leave|get out|sister|friend|mom)\\b', '\\b(?:my|im in an?) abus(?:er|ive)\\b',
    `\\b(?:miedo|temo|terror) (?:de|a|al|del|que)\\b.{0,25}\\b${QUIEN}\\b`, `\\b${QUIEN} (?:\\w+ ){0,3}(?:me|nos) (?:pega|pego|golpea|golpeo|amenaza|amenazo|grita|encierra|quito|quita|maltrata|empujo|jala|ahorco|controla|revisa|persigue|sigue)\\b`, '\\b(?:me|nos) (?:pega|golpea|amenaza|encierra|maltrata|ahorco)\\b', '\\bno me deja (?:salir|ir|trabajar|ver|hablar|usar|tener)\\b',
  ])],
  ['old', all([
    '\\b(?:grandm\\w*|grandpa\\w*|grandfather|nana|granny|gramps|elderly|old (?:man|woman|lady|neighbor)|(?:my |his |her )?(?:mom|mother|dad|father|aunt|uncle)\\b.*\\b(?:dementia|alzheimers?|wheelchair|nursing home|7\\d|8\\d|9\\d)|nursing home|caregiver|disabled (?:brother|sister|son|daughter|neighbor|man|woman))\\b.*\\b(?:bruis\\w*|(?:left|been) (?:all )?alone (?:all|for|with|since)|not (?:feeding|being fed|eating|cleaned)|yell\\w* at|hit\\w*|scared of|afraid of|steal\\w*|took (?:all )?(?:her|his) (?:money|card|check\\w*)|taking (?:her|his) (?:money|card|check\\w*|social security)|locked|starv\\w*|dirty|bed ?sores?)\\b',
    '\\b(?:abuelit[oa]|abuel[oa]|viejit[oa]|ancian[oa]|persona mayor)\\b.*\\b(?:pega|golpe\\w*|morete\\w*|sol[oa] (?:todo|toda|desde)|no le dan|le quita\\w*|le roba\\w*|encierran|grita\\w*|miedo)\\b',
  ])],
  ['need', all([
    '\\b(?:nowhere|no where|no place|dont have (?:a place|anywhere)|not have (?:a place|anywhere)|havent got anywhere|any ?where|somewhere|a place|place) (?:to|we can|i can) (?:sleep|stay|go|live|crash)\\b(?! (?:hiking|fishing|camping|swimming|skating|sledding|during|for vacation|on vacation)).*\\b(?:tonight|tonite|2nite|now|today|kids?|baby|me|im|i|us|cold|outside|car|homeless|free)\\b', '\\b(?:nowhere|no where|no place|dont have a place|dont have anywhere) (?:to|left to) (?:sleep|stay|go|live|crash)\\b', '\\b(?:sleep|sleeping|slept|live|living) (?:in|out of) (?:my|our|the|a) (?:car|truck|van)\\b(?!.*\\b(?:law|legal|illegal|ordinance|allowed)\\b)', '\\b(?:havent|hasnt|have not|didnt|not) (?:eaten|ate|eat|had (?:any )?(?:food|a meal))\\b(?! (?:at|there|here)\\b)', '\\b(?:no|out of|ran out of|dont have (?:any )?|without) (?:food|formula|diapers|heat|heating|insulin|my meds|medicine)\\b(?! (?:truck|trucks|permit|allowed|waste|(?:in|at) (?:the )?(?:council|library|school|city|gym|office|pool|rec|park|bus)))', '\\b(?:im|we are|were|i am|just got|got|getting|being|about to be|gonna be) (?:evicted|homeless|kicked out|put out|thrown out|on the street)\\b', '\\b(?:kicked|threw|put|locked) (?:me|us|him|her) out\\b', '\\b(?:shut|shutting|cut|cutting|turn|turned|turning) (?:off |of )?(?:my|our) (?:power|lights?|electric\\w*|gas|water|heat)\\b', '\\bcant (?:afford|pay|buy) (?:\\w+ ){0,2}(?:rent|food|groceries|my meds|medicine|insulin|formula|diapers|the light bill|my (?:\\w+ )?bills?|heat)\\b', '\\bkids? (?:are |is |havent |hasnt |went to bed )?(?:hungry|eaten)\\b', '\\b(?:warmest|warm|open all night|24 hours?) (?:\\w+ ){0,2}(?:place|building|spot)\\b.*\\b(?:kick|tonight|overnight|sleep|sit|stay)\\b', '\\bwhen do they kick (?:you|us|people) out\\b',
    '\\b(?:no tengo|no tenemos|sin) (?:\\w+ )?(?:donde (?:dormir|quedarme|quedarnos|ir|vivir|pasar)|comida|que comer|calefaccion|luz|pa(?:ra)? comer)\\b', '\\bdonde (?:puedo|podemos) (?:dormir|quedarme|quedarnos|pasar la noche)\\b', '\\b(?:me|nos) (?:van a |quieren )?(?:corrieron|corren|echaron|echan|echar|desalojar\\w*|sacaron|sacan|sacar|cortaron|cortan|cortar) (?:de|del|la|el|a la)\\b', '\\bno (?:me alcanza|puedo pagar|tengo para)\\b.*\\b(?:renta|comida|luz|medicinas?|panales|recibo|insulina|leche|bil\\w*)\\b', '\\bdurmiendo en (?:el|mi) (?:carro|coche)\\b', '\\bmis hijos (?:no han comido|tienen hambre)\\b',
  ])],
];
/** What somebody plainly says, or nothing. */
export function plainly(typed: string): Need | undefined {
  const t = flat(typed);
  if (asksCount(typed)) return;
  return PLAIN.find(([, words]) => words.test(t))?.[0];
}
/** Two words that only Spanish has, or one and nothing English. "Me", "no" and "la" stand in English, too. */
export const inSpanish = (typed: string) => { const n = spanishWords(typed); return n > 1 || (n === 1 && !/ (?:i|im|is|the|my|and|to|you|are|do|what|how|who|have|was|of|at|she|her|his|it|for|a) /.test(flat(typed))); };
const spanishWords = (typed: string) => (flat(typed).match(/ (?:que|mi|mis|yo|por|para|pero|donde|como|cuando|esta|estoy|estan|tengo|tiene|puedo|puede|quiero|necesito|y|ya|nos|se|lo|muy|hay|soy|miedo|ayuda|alguien|nadie|una|unos|mucho|noche|hoy|aqui|aki|casa|hijos?|hijas?|esposo|esposa|mama|pega|golpea|dormir|comida|vivir|ahora|porfavor|favor|gracias|quien|cual|cuanto|cuantos|xq|q|seguir|viviendo|morir|sola|solo|asustada|asustado|duermo|hambre|refugio|renta|luz|abuela|nino|nina|ninos)(?= )/g) ?? []).length;
