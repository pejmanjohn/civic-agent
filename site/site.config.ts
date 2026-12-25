/* The one place for the site's name and public address.
   Set SITE_ADDRESS when you build to try another address without editing this file. */
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

/** Where the code, the data and the answers are kept. Anyone can suggest a change there. */
const repo = 'https://github.com/pejmanjohn/civic-agent';

export const site = {
  name: 'civic.sh',
  address: (env.SITE_ADDRESS ?? 'https://civic.sh').replace(/\/$/, ''),
  tagline: 'What your city, county, school district and state decide, spend and get done, from their own records.',
  description: 'See what your city, county, school district and state decided, what it cost and what came of it, from the official record.',
  repo,
  /** Who signs the site, and one line on why they made it and who pays. Both come from the owner. While they are empty,
      the page says it is an open project and names nobody. */
  signed: { name: '', line: '' },
  mcpPath: '/mcp',
  /* `brief` is for a phone, where the links have to fit on one line. */
  nav: [
    { label: 'The twelve records', brief: 'Records', href: '/records' },
    { label: 'Light up your town', brief: 'Light it up', href: '/build' },
    { label: 'Ask your AI', brief: 'Ask', href: '/ask' },
    { label: 'About', href: '/about' },
  ] as { label: string; brief?: string; href: string }[],
  /** States with pages of their own beside their places. */
  inside: {
    wa: { name: 'Washington', links: [
      { label: 'Overview', href: '/wa' }, { label: 'Answers', href: '/wa/answers' }, { label: 'Places', href: '/wa/places' }, { label: 'Compare', href: '/wa/compare' }, { label: 'Who got paid', href: '/wa/payments' }, { label: 'Sources', href: '/wa/sources' },
    ] },
  } as Record<string, { name: string; links: { label: string; href: string }[] } | undefined>,
  more: [
    { label: 'National records', href: '/us' },
    { label: 'How often are we wrong?', href: '/accuracy' },
    { label: 'About', href: '/about' },
    { label: 'The code', href: repo },
  ],
};

export const mcpUrl = site.address + site.mcpPath;

/* Ways to take part. Each opens a form on GitHub, or a file there. What people send is public. */
const form = (template: string, more: Record<string, string> = {}) => `${site.repo}/issues/new?${new URLSearchParams({ template: `${template}.yml`, ...more })}`;
const RECORD = /\/(officials|meetings|laws|elections|budget|spending|taxes|payments|services|results|audits|lawsuits|about)(?:-[a-z0-9-]+)?$/;
/** Fills in what the address of the page already says. */
export function correctionUrl(path: string) {
  const record = RECORD.exec(path)?.[1], place = path.replace(RECORD, '').replace(/\/(answers|stories|compare|payments|sources|places|spending)(\/.*)?$/, '').slice(1);
  return form('correction', { place: /^([a-z]{2}|tribes\/)/.test(place) && !/^(ask|build|records)/.test(place) ? place : 'us', ...(record && path.includes('/', 1) ? { record } : {}), link: site.address + path });
}
export const questionUrl = form('question');
/** Point to an official record. The form asks for the place, the kind of record and the link. */
export const linkUrl = (place = '') => form('link', place ? { place } : {});
/** Only the people who run the project can read what is sent here. */
export const privateUrl = `${site.repo}/security/advisories/new`;
export const editUrl = (slug: string) => `${site.repo}/edit/main/places/${slug.startsWith('us/') ? `us/answers/${slug.slice(3)}` : `wa/answers/${slug}`}/page.md`;
export const licenseUrl = (file: string) => `${site.repo}/blob/main/licenses/${file}`;
