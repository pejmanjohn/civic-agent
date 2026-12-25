/* Sends a link to an official page, with no account: POST /send takes the place, the record and the link, and keeps
   nothing about who sent it. The Worker answers with words that are ready to show. */
export interface Said { ok: boolean; say: string; why?: string; page?: string; github?: string }

/** The answer, or nothing when nobody is there to give one. */
export async function sendLink(data: FormData): Promise<Said | undefined> {
  const field = (name: string) => String(data.get(name) ?? '').trim(), typed = field('link'), link = /^[a-z][a-z0-9+.-]*:/i.test(typed) ? typed : `https://${typed}`;
  const reply = await fetch('/send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ place: field('place'), record: field('record'), link }) });
  if (!reply.headers.get('content-type')?.includes('json')) return undefined;
  const said = (await reply.json()) as Said;
  return typeof said.ok === 'boolean' && typeof said.say === 'string' ? said : undefined;
}
/** Shows it, with the way forward when there is one. Everything is set as text, and only our own page or the form on GitHub is a link. */
export function tell(at: HTMLElement, { say, page, github }: Said) {
  at.replaceChildren(say);
  const link = (href: string, words: string) => at.append(' ', Object.assign(document.createElement('a'), { href, textContent: words }));
  if (page?.startsWith(`${location.origin}/`)) link(page, 'See it');
  if (github?.startsWith('https://github.com/')) link(github, 'Send it with GitHub');
}
