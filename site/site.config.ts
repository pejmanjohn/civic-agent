/* The one place for the site's name and public address.
   Set SITE_ADDRESS when you build to try another address without editing this file. */
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

/** Where the code, the data and the answers are kept. Anyone can suggest a change there. */
const repo = 'https://github.com/pejmanjohn/civic-agent';

export const site = {
  name: 'civic.sh',
  address: (env.SITE_ADDRESS ?? 'https://civic.sh').replace(/\/$/, ''),
  tagline: "Plain questions about Washington's public money, answered from official records.",
  description: 'Is crime going up? Are taxes? What did the money buy? Plain questions about public money in Washington State, answered over many years and after inflation.',
  repo,
  mcpPath: '/mcp',
  /* `brief` is for a phone, where the links have to fit on one line. */
  nav: [
    { label: 'Answers', href: '/answers' },
    { label: 'Places', href: '/places' },
    { label: 'Compare', href: '/compare' },
    { label: 'Who got paid', href: '/payments' },
    { label: 'Use your AI', brief: 'Your AI', href: '/use-your-ai' },
  ] as { label: string; brief?: string; href: string }[],
  more: [
    { label: 'The state', href: '/state' },
    { label: 'Where the numbers come from', href: '/sources' },
    { label: 'About', href: '/about' },
    { label: 'The code', href: repo },
  ],
};

export const mcpUrl = site.address + site.mcpPath;

/* Ways to take part. Each opens a form or a file on GitHub. */
const form = (template: string, more = '') => `${site.repo}/issues/new?template=${template}.yml${more}`;
export const correctionUrl = (path: string) => form('correction', `&page=${encodeURIComponent(site.address + path)}`);
export const questionUrl = form('question');
/** Only the people who run the project can read what is sent here. */
export const privateUrl = `${site.repo}/security/advisories/new`;
export const editUrl = (slug: string) => `${site.repo}/edit/main/pipeline/answers/${slug}/page.md`;
export const licenseUrl = (file: string) => `${site.repo}/blob/main/licenses/${file}`;
