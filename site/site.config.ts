/* The one place for the site's name and public address.
   Set SITE_ADDRESS when you build to try another address without editing this file. */
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

/** Where the code, the data and the answers are kept. Anyone can suggest a change there. */
const repo = 'https://github.com/pejmanjohn/civic-agent';

export const site = {
  name: 'civic.sh',
  address: (env.SITE_ADDRESS ?? 'https://civic.sh').replace(/\/$/, ''),
  /** The mission: the headline of the home page, the line beside the name on the others, the title of the tab and the picture of a link.
      That this is no government website stands at the foot of every page. */
  mission: 'America, on the record.',
  /** The one line under it, about what is in there. */
  tagline: 'What your state, county, city and schools spend, who decides, and how it’s going.',
  description: 'See what your city, county, school district and state decided, what it cost and what came of it, from the official record.',
  repo,
  /** Who signs the site, and one line on why they made it and who pays. Both come from the owner. While they are empty,
      the page says one person started it, and names nobody. */
  signed: { name: '', line: '' },
  mcpPath: '/mcp',
  /* On a phone they stand at the foot of the page only, in the words of `foot`. */
  nav: [
    { label: 'All answers', brief: 'Answers', href: '/us/answers' },
    { label: 'Help add a place', brief: 'Help', href: '/build' },
    { label: 'Use it in your own AI', brief: 'Your AI', href: '/ask' },
    { label: 'About', href: '/about' },
  ] as { label: string; brief?: string; href: string }[],
  /** The same at the foot of every page, in words that say what each one is. */
  foot: [
    { label: 'All answers', href: '/us/answers' },
    { label: 'Help add a place', href: '/build' },
    { label: 'Use civic.sh in your own AI', href: '/ask' },
    { label: 'About, and how we check', href: '/about', beside: { label: 'How often are we wrong?', href: '/accuracy' } },
  ] as { label: string; href: string; beside?: { label: string; href: string } }[],
};

export const mcpUrl = site.address + site.mcpPath;

/* Ways to take part. Each opens a form on GitHub, or a file there. What people send is public. */
const form = (template: string, more: Record<string, string> = {}) => `${site.repo}/issues/new?${new URLSearchParams({ template: `${template}.yml`, ...more })}`;
const RECORD = /\/(officials|meetings|laws|elections|budget|spending|taxes|payments|services|results|audits|lawsuits|about)(?:-[a-z0-9-]+)?$/;
/** Fills in what the address of the page already says, and the line it is about, such as item-500394. The owner can hide that line with one word. */
export function correctionUrl(path: string, line = '') {
  const record = RECORD.exec(path)?.[1], place = path.replace(RECORD, '').replace(/\/(answers|stories|compare|payments|sources|places|spending)(\/.*)?$/, '').slice(1);
  return form('correction', { place: /^([a-z]{2}|tribes\/)/.test(place) && !/^(ask|build|records)/.test(place) ? place : 'us', ...(record && path.includes('/', 1) ? { record } : {}), link: site.address + path + (line && `#${line}`) });
}
export const questionUrl = form('question');
/** Point to an official record. The form asks for the place, the kind of record and the link. */
export const linkUrl = (place = '') => form('link', place ? { place } : {});
/** Only the people who run the project can read what is sent here. */
export const privateUrl = `${site.repo}/security/advisories/new`;
export const editUrl = (slug: string) => `${site.repo}/edit/main/places/${slug.startsWith('us/') ? `us/answers/${slug.slice(3)}` : `wa/answers/${slug}`}/page.md`;
export const licenseUrl = (file: string) => `${site.repo}/blob/main/licenses/${file}`;
