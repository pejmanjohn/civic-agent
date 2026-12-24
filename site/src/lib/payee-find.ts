/* How the search on /wa/payments splits a name into words. The build and the browser share it. */
export const payeeWords = (text: string) => text.normalize('NFKD').replace(/[\u0300-\u036f'\u2019.]/g, '').toLowerCase().replace(/&/g, ' and ').split(/[^a-z0-9]+/).filter(Boolean);
/** Words in thousands of names. They still count when they are all the reader typed. */
export const SKIP = new Set(['inc', 'llc', 'of', 'and', 'the', 'co', 'corp', 'corporation', 'company', 'llp', 'lp', 'ltd', 'for', 'a', 'at', 'in', 'incorporated', 'services', 'service', 'svcs']);
/** "the City of Tacoma", but "King County". For the middle of a sentence. */
export const withThe = (name: string) => (/^(Department|City|Town|Port|County|University|Office|Association|Housing Authority|State Board|Superintendent|Confederated Tribes|Archdiocese|Diocese|Corporation|Washington (State )?(Department|Health Benefit Exchange|Institute|Association)) ?(of|for|Exchange)?\b/.test(name) && !/^(City|Port|University|Office|Department|County) (?!of\b|for\b)/.test(name) ? `the ${name}` : name);
