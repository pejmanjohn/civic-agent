/* What a school district is called in a sentence. "Paoli schools" for the Paoli Community School Corporation, where no other district of the state would be called so, and its whole
   name everywhere else. A county or a town that runs its schools itself is told apart by its seat in the explorer's list, which doesn't begin with "schools/". */
/** "St. Mary's County-op schools", or a system with a name of its own that a county or a town runs. */
export const ownName = (name) => { const n = name.replace(/ Sch\/.*$/, ' Schools').replace(/ Co-/, ' County-'); return / school system$/.test(n) ? `the ${n}` : /\b[Ss]chools?\b/.test(n) ? n : undefined; };
const cut = /\s+(?:(?:Community|Consolidated|Unified|Union(?= (?:Free|High|Elementary|School))|Free|High|Independent|Central(?= School)|Area(?= School)|Exempted Village|Local|Public|Municipal|Joint|Elementary|Township High|Reorganized|Unit|Cooperative|Common|Regional|Special)\s+)*Schools?\b.*$/, code = /\s+(?:R-?[IVXLC]+|RE-?\d+\w*|R-?\d+|C-?\d+|No\.? ?\d+|\d[\w-]*)(?=\s|$)/g;
export function shortNames(places) {
  const all = (places ?? []).map(([seat_, name]) => { if (!seat_.startsWith('schools/')) return ownName(name) ?? `${name}${/s$/.test(name) ? '’' : '’s'} schools`; const base = name.replace(code, '').replace(cut, ''); return base !== name && /^[A-Z][\w.’'-]*(?: |$)/.test(base) && base.length > 2 && !/^(?:School|Regional|Community|District|Unified|Consolidated|The|Union)$|^Schools? |\b(?:District|Number|No\.?)$/.test(base) ? `${base} schools` : ''; }), times = new Map();
  for (const n of all) times.set(n, (times.get(n) ?? 0) + 1);
  return all.map((n, i) => (n && times.get(n) === 1 ? n : places[i][1]));
}
