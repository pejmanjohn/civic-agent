/* What the site knows about a government. The tables are described in docs/build.md. */
export type RecordId = 'officials' | 'meetings' | 'laws' | 'elections' | 'budget' | 'spending' | 'taxes' | 'payments' | 'services' | 'results' | 'audits' | 'lawsuits';
export type Kind = 'country' | 'state' | 'county' | 'city' | 'town' | 'school' | 'district' | 'tribe';

/** One square. `{}` means nobody has looked yet. */
export interface Square { own?: 'loaded' | 'link' | 'none'; first_period?: string; last_period?: string; sources?: string[]; national?: boolean; elsewhere?: string; /** Its newest number or entry. */ say?: Said }
export interface Lead { record: string; title: string; url: string }
export interface Card {
  id: string; name: string; kind: Kind; state: string; county: string; population: number | null; website: string;
  /** Only the squares that apply to this kind of government. */
  squares: Partial<Record<RecordId, Square>>;
  /** The sources behind its lit squares. National ones are left out. */
  sources?: { id: string; title: string }[];
  leads: Lead[];
  /** How many squares hold loaded records of its own. */
  lit: number;
}

export interface Named { id: string; name: string }
export interface Other extends Named { kind: Kind; function: string }

/** A question about a place and its answer. The number in the answer is between ** marks. */
export interface Said { question: string; answer: string }
/** One thing national records say, worked out by engine/facts.py. */
export interface Fact {
  id: string; record: string; question: string; say: string; short: string; label: string; by: string; url: string; source: string; through: string;
  /** The place itself first, then two others. */
  bars?: { id: string; name: string; value: number; through: string }[];
}

/** The nearest place of the same kind with records, and what it can say. */
export interface Neighbor extends Named { state: string; stateName: string; miles: number; said: Said[] }

/** What a lit square shows, and where it leads. */
export interface Held extends Said { href: string }

export interface View {
  card: Card;
  held: Partial<Record<RecordId, Held>>;
  stateName: string;
  /** What a special government does, in the Census Bureau's words. */
  does: string;
  counties: Named[];
  facts: Fact[];
  others: Other[];
  neighbor?: Neighbor;
  /** Where the lights end near here, such as "the river" or "the Washington line". Only when it is true. */
  edge?: string;
  /** The part of the state's map to show: left, top, width and height in the map's own units. */
  crop?: [number, number, number, number];
  spot?: { lat: number; lon: number };
}

/** Anything that can answer SQL: the file at build time, D1 in the Worker. */
export interface Sql { all<T>(sql: string, ...values: (string | number)[]): Promise<T[]> }
