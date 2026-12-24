/* Names and labels from the checkbook, made readable. Nothing here changes a name except its capital
   letters, and "PASCO CITY OF" to "City of Pasco". The payee page always lists the name as filed. */

const UPPER = new Set(('LLC LLP LP PLLC PLC PS PC PUD YMCA YWCA USA US UW UI WA OR NW NE SW SE II III IV VI VII VIII IX XII NO1 ' +
  'ABC ADT AFSCME ABB ACH ACI AMCE AMN APS AT&T BHC BNSF CAH CCH CDC CDM CDW CEI CFS CGI CHG CHMC CIC CPM CRH CTS DBA DC DOC DOI DSHS DVA EMS ESD FAA FD FPD FS GMMB HCA HDR HIV HMA HMH HNTB HP HQ HVAC ' +
  'IBM ICF IBI IT JBK JLS KBT KLB KMB KPFF KRCI KRE KUOW LTC MBB MDSI MSI MV NA NDC NGP OB OEM OFM OSPI PNW PTBA QEA RCCH RCFB RFH RHF RWC SAO SCH SEIU SHC SHI SMS SNF SPS SRCX TKO TRS TV UPS USDA USPS WCC WSDOT WSP WSU WWU ' +
  'ABAM AB AG AI AV CI CPAA ED EMT GIG GS IDEA JV NAACP NASA PBS PCL PPC PRR REI RN STEM TALX TTI UFCW').split(' '));
const LOWER = new Set(['of', 'the', 'and', 'for', 'at', 'in', 'on', 'to', 'by', 'a', 'an', 'de', 'la', 'del', 'with', 'or']);
/* Short words without a vowel that are not initials. */
const WORDS = new Set('CTR CNTR CNTY SVC SVCS SVS SRVS SRVCS MGMT MNGT MNGMT BLDG DR ST MT JR SR LTD PKWY RD BD BR DPT FT GRP HWY INTL MR MRS MS PRTN RSRC RSRCH WKS CMSN CNCL ASSN'.split(' '));

const PROPER: Record<string, string> = {
  PEACEHEALTH: 'PeaceHealth', SEATAC: 'SeaTac', KEYBANK: 'KeyBank', KINDERCARE: 'KinderCare', CENTURYLINK: 'CenturyLink', HOPESOURCE: 'HopeSource', MULTICARE: 'MultiCare',
  PERKINELMER: 'PerkinElmer', TRANSCORE: 'TransCore', NEIGHBORCARE: 'Neighborcare', TRANSUNION: 'TransUnion', LEXISNEXIS: 'LexisNexis', GLAXOSMITHKLINE: 'GlaxoSmithKline', MACDONALD: 'MacDonald', IVOXY: 'IVOXY',
};

function word(w: string, first: boolean, last: boolean): string {
  const bare = w.replace(/[^A-Z0-9&]/g, '');
  if (!bare) return w;
  if (PROPER[bare] && w.includes(bare)) return w.replace(bare, PROPER[bare]);
  if (bare === 'DOT' && first) return w;
  if (/^OF-/.test(w)) return 'of-' + word(w.slice(3), true, last);
  if (bare === 'LL' && last) return w;
  if (UPPER.has(bare) && !(bare === 'OR')) return w;
  if (!first && LOWER.has(w.toLowerCase())) return w.toLowerCase();
  if (/^\d+(ST|ND|RD|TH)$/.test(bare)) return w.toLowerCase();
  if (/\d/.test(bare)) return w;
  if (bare.length <= 4 && !/[AEIOUY]/.test(bare) && !WORDS.has(bare)) return w;
  return w.toLowerCase()
    .replace(/(^|[^a-z'])([a-z])/g, (_, before: string, c: string) => before + c.toUpperCase())
    .replace(/^([A-Z])'([a-z]{3,})/, (_, a: string, b: string) => `${a}'${b[0].toUpperCase()}${b.slice(1)}`)
    .replace(/^Mc([a-z]{3,})/, (_, b: string) => `Mc${b[0].toUpperCase()}${b.slice(1)}`);
}

/* A name that stops at one of these was cut off. */
const DANGLING = /\b(in|and|of|the|for|to|at|by|with)$/;
export function tidy(raw: string): string {
  /* A name with small letters has been through review already. */
  if (/[a-z]/.test(raw)) return raw;
  let name = raw.replace(/\s+/g, ' ').trim();
  const place = name.match(/^(.+?),? (CITY|TOWN|PORT|COUNTY|DIOCESE|UNIVERSITY) OF$/);
  if (place) name = `${place[2]} OF ${place[1]}`;
  const the = name.match(/^(.+?),? THE$/);
  if (the) name = `THE ${the[1]}`;
  const words = name.split(' ');
  const done = words.map((w, i) => word(w, i === 0, i === words.length - 1)).join(' ');
  return DANGLING.test(done) || /[&-]$/.test(done) ? `${done.replace(/ ?-$/, '')}\u2026` : done;
}

/** The checkbook stops at 32 characters. */
export const cutOff = (raw: string) => raw.length >= 32 && !/\b(INC|LLC|LLP|LP|CORP|CO|ASSN|SVCS|DISTRICT|AUTHORITY|\d+)$/.test(raw);

/* ---------- what a payment was for ---------- */

/* The state's own subcategories in plain words. Any not listed keep the state's words. */
const PLAIN: Record<string, string> = {
  'Direct Payments to Providers': 'Direct payments to service providers',
  'Other Grants/Benefits/Client Svcs': 'Grants, benefits and other client services',
  'Other grants, benefits and client services': 'Grants, benefits and other client services',
  'Public Employee Benefit-BH/CH': 'Public employee benefits', 'Public employee benefits (BH/CH)': 'Public employee benefits',
  'Loan Disbursements': 'Loans', 'Highway Construction': 'Highway construction', 'Buildings': 'Building projects',
  'Improvements Other Than Buildings': 'Construction other than buildings', 'Architectural & Engineering Service': 'Architects and engineers',
  'Furnishings and Equipment': 'Furniture and equipment', 'Furnishings, Equipment & Software': 'Furniture, equipment and software',
  'Noncapitalized Assets': 'Smaller equipment and assets', 'Noncapitalized Furnishings, Equip': 'Smaller furniture and equipment',
  'Other Contractual Services': 'Other contract services', 'Supplies and Materials': 'Supplies and materials',
  'Software Licenses and Maintenance': 'Software licenses and upkeep', 'Other Professional Services': 'Other professional services',
  'Computer/Information Services': 'Computer and information services', 'Management/Organizational Services': 'Management and organizational services',
  'Data Processing Services': 'Data processing', 'Land and Buildings': 'Rent for land and buildings', 'Facilities and Services': 'Shared facilities and services',
  'Attorney General Services': 'Legal services from the Attorney General', 'Administrative Hearings Services': 'Administrative hearings',
  'Vehicle Maintenance & Operating Cst': 'Vehicle upkeep and running costs', 'Vehicle maintenance and operating costs': 'Vehicle upkeep and running costs',
  'Rentals & Leases-Furn/Equip/Softwr': 'Renting furniture, equipment and software', 'Furniture, equipment and software rentals and leases': 'Renting furniture, equipment and software',
  'Repairs, Alterations & Maintenance': 'Repairs, alterations and maintenance', 'Communications/Telecommunications': 'Phones and communications',
  'Technical Research Services': 'Technical research', 'Social Research Services': 'Social research', 'Legal/Expert Witness Services': 'Legal and expert witness services',
  'Printing and Reproduction': 'Printing', 'Archives & Records Management Svcs': 'Archives and records', 'Motor Pool Services': 'State motor pool',
  'Personnel Services': 'Personnel services', 'Other Goods and Services': 'Other goods and services', 'Employee Prof Development & Training': 'Training for employees',
  'Employee development and training': 'Training for employees', 'Employee Prof Dev & Training': 'Training for employees', 'Art Collections, Lib, Mus, Historic': 'Art, library and museum collections',
  'Art, library, museum and historical collections': 'Art, library and museum collections', 'State Owned/Leased Fac Energy Costs': 'Energy for state buildings', 'OMWBE Services': "Services from the Office of Minority and Women's Business Enterprises",
  'Other Travel Expenses': 'Other travel costs', 'Noncapitalized Software': 'Smaller software purchases', 'Other Debt Costs': 'Other costs', 'Other Debt Services': 'Other costs', 'Energy for state-owned or leased facilities': 'Energy for state buildings',
};
const GROUP: Record<string, string> = { 'Debt Service': 'Debt payments', 'Intra-Agency Reimbursements': 'Transfers within an agency', 'Interagency Reimbursements': 'Transfers between agencies', 'Cost Of Goods Sold': 'Goods for resale', Travel: 'Travel' };

/** "Capital Outlays / Highway Construction" becomes "Highway construction". */
export function purpose(kind: string): string {
  const [group, ...rest] = kind.split(' / '), part = rest.join(' / ');
  if (!part) return group;
  const quiet = PLAIN[part] ?? part[0] + part.slice(1).replace(/[A-Z][a-z]+/g, (w) => w.toLowerCase()).replaceAll(' & ', ' and ');
  if (GROUP[group] && !(group === 'Travel' && PLAIN[part])) return part === 'Unidentified' ? GROUP[group] : `${GROUP[group]}: ${quiet[0].toLowerCase()}${quiet.slice(1)}`;
  return quiet;
}

/* ---------- agencies ---------- */

const AGENCY: Record<string, string> = {
  'State Parks and Recreation Comm': 'State Parks', 'Criminal Justice Training Cmsn': 'Criminal Justice Training Commission', 'Utilities and Transportation Cmsn': 'Utilities and Transportation Commission',
  'Workforce Trng & Educ Coord Board': 'Workforce Training and Education Coordinating Board', 'Public Employment Relations Cmsn': 'Public Employment Relations Commission',
  'Environ & Land Use Hearings Office': 'Environmental and Land Use Hearings Office', 'Freight Mobility Strategic Investmt': 'Freight Mobility Strategic Investment Board',
  "Minority & Women's Business Enterp": "Minority and Women's Business Enterprises", 'Special Approps to the Governor': 'Special appropriations to the Governor',
  'Energy Facility Site Eval Council': 'Energy Facility Site Evaluation Council', 'Bd of Reg Prof Eng & Land Surveyors': 'Board of Registration for Professional Engineers and Land Surveyors',
  'Joint Leg Audit & Review Committee': 'Joint Legislative Audit and Review Committee', 'Office of Legislative Support Svcs': 'Office of Legislative Support Services',
  'Eastern WA State Historical Society': 'Eastern Washington State Historical Society', 'Washington Charter School Comm': 'Washington Charter School Commission',
  'Pollution Liability Insurance Prog': 'Pollution Liability Insurance Program', 'Veterans\' Affairs': 'Veterans Affairs', 'Archaeology & Historic Preservation': 'Archaeology and Historic Preservation', 'Economic & Revenue Forecast Council': 'Economic and Revenue Forecast Council',
};
export const agency = (name: string) => AGENCY[name] ?? name;

const DEPARTMENTS = new Set(['Social and Health Services', 'Transportation', 'Commerce', 'Children, Youth, and Families', 'Health', 'Ecology', 'Corrections', 'Natural Resources', 'Enterprise Services', 'Labor and Industries', 'Fish and Wildlife', 'Agriculture', 'Licensing', 'Revenue', 'Veterans\' Affairs', 'Financial Institutions', 'Early Learning', 'Retirement Systems']);
const OFFICES: Record<string, string> = {
  'Financial Management': 'the Office of Financial Management', 'Public Schools': 'the state public schools office', 'Attorney General': "the Attorney General's Office", Auditor: "the State Auditor's Office",
  'State Parks and Recreation Comm': 'State Parks', 'State Patrol': 'the State Patrol', 'Washington Technology Solutions': 'Washington Technology Solutions', 'Public Defense': 'the Office of Public Defense',
  'Civil Legal Aid': 'the Office of Civil Legal Aid', Treasurer: "the State Treasurer's Office", Governor: "the Governor's Office", 'Lieutenant Governor': "the Lieutenant Governor's Office", 'Secretary of State': "the Secretary of State's Office",
  'Insurance Commissioner': "the Insurance Commissioner's Office", 'Deaf and Hard of Hearing Youth': 'the Center for Deaf and Hard of Hearing Youth', Senate: 'the Senate', 'Bond Retirement and Interest': "the state's bond retirement account", 'Tax Appeals': 'the Board of Tax Appeals',
  'Independent Investigations': 'the Office of Independent Investigations', Accountancy: 'the Board of Accountancy', 'Innovate Washington': 'Innovate Washington', 'Archaeology & Historic Preservation': 'the Department of Archaeology and Historic Preservation',
  'Services for the Blind': 'the Department of Services for the Blind', 'Administrative Hearings': 'the Office of Administrative Hearings', 'Hispanic Affairs': 'the Commission on Hispanic Affairs', 'African American Affairs': 'the Commission on African American Affairs',
  'Asian Pacific American Affairs': 'the Commission on Asian Pacific American Affairs', 'Pilotage Commissioners': 'the Board of Pilotage Commissioners', 'Industrial Insurance Appeals': 'the Board of Industrial Insurance Appeals',
  'Special Approps to the Governor': 'special appropriations to the Governor', Actuary: 'the Office of the State Actuary', 'Indian Affairs': "the Governor's Office of Indian Affairs", 'Historical Society': 'the Washington State Historical Society',
  "Minority & Women's Business Enterp": "the Office of Minority and Women's Business Enterprises", 'Judicial Conduct': 'the Commission on Judicial Conduct', 'Salaries for Elected Officials': 'the Commission on Salaries for Elected Officials',
  'State Legislative Labor Relations': 'the Office of State Legislative Labor Relations', 'Sundry Claims': 'sundry claims', 'Volunteer Firefighters': 'the Board for Volunteer Firefighters',
};
/** For a sentence: "the Department of Transportation", "the Health Care Authority". */
export const agencyWords = (name: string) =>
  OFFICES[name] ?? (DEPARTMENTS.has(name) ? `the Department of ${agency(name)}` : `the ${agency(name)}`);
export const upper = (text: string) => text[0].toUpperCase() + text.slice(1);
