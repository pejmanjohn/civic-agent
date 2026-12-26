import type { Facts } from './council-words.ts';
import type { Receipt } from './receipt.ts';
import type { Peers } from './view.ts';

/* What the site knows about a place. The tables are described in docs/build.md. */
export type RecordId = 'officials' | 'meetings' | 'laws' | 'elections' | 'budget' | 'spending' | 'taxes' | 'payments' | 'services' | 'results' | 'audits' | 'lawsuits';
export type Kind = 'country' | 'state' | 'county' | 'city' | 'town' | 'school' | 'district' | 'tribe';

/** One kind of record. `{}` means nobody has looked yet. */
export interface Square { own?: 'loaded' | 'link' | 'none'; first_period?: string; last_period?: string; sources?: string[]; national?: boolean; elsewhere?: string; /** Its newest number or entry, and the source it is from. */ say?: Said & { source?: string } }
export interface Lead { record: string; title: string; url: string }
export interface Card {
  id: string; name: string; kind: Kind; state: string; county: string; population: number | null; website: string; /** No program could tell whose this website is, so the page doesn't say that it is theirs. */ website_unsure?: boolean;
  /** It had one, and somebody else has that address by now. Only the Worker knows, so a finished page never has it. */ website_lost?: boolean;
  /** Only the squares that apply to this kind of government. */
  squares: Partial<Record<RecordId, Square>>;
  /** The sources behind its lit squares. National ones are left out. */
  sources?: { id: string; title: string; url?: string }[];
  leads: Lead[];
  /** Records that aren't here and that a program can bring in from the council's own meeting system, the easiest first. */
  easy?: RecordId[];
  /** What a file from the state says about many places at once, such as who sits in its legislature. The national facts are in the database. */
  facts?: Fact[];
  /** How many squares hold loaded records of its own. */
  lit: number;
}

/** Who added a source and who read it again, by their GitHub names. */
export interface Hands { added?: string; read?: string[] }
export interface Named { id: string; name: string }
export interface Other extends Named { kind: Kind; function: string }

/** A question about a place and its answer. The number in the answer is between ** marks. */
export interface Said { question: string; answer: string }
/** One thing national records say, worked out by engine/facts.py. */
export interface Fact {
  id: string; record: string; question: string; say: string; short: string; label: string; by: string; url: string; source: string; through: string;
  /** Only the opening has these: what it can't tell, the record that would, and how it sits beside others. */
  unknown?: string; add?: string; beside?: string; rule?: string;
  /** The place itself first, then two others. */
  bars?: { id: string; name: string; value: number; through: string }[];
  /** Only the facts called receipt and who-spends have it: the slips that open the page. */
  receipt?: Receipt;
  /** Another official number doesn't fit this one. It is told only with the sentence that says so. See registry/pairs.json. */
  apart?: true;
  /** A number about spending that nobody has confirmed. It opens nothing and stands on no picture. See checked.ts. */
  trust?: 'unchecked' | 'contradicted';
  /** How often such a number is off. It is in the sentence, too, and whoever prints only the number takes it from here. */
  careful?: string;
}

/** What is in a record that is here, and where it leads. */
export interface Held extends Said { href: string; /** The source it comes from. */ title: string; /** The GitHub name of who added it. */ by?: string; /** A picture of the first page of its document. */ cover?: string }
/** What opens the page of a place with records. `printed` and `picture` are finished HTML, worked out when the site is built. */
export interface News extends Held { /** The question as the card has it. */ asked?: string; peers?: Peers; printed?: string; picture?: string }

export interface View {
  card: Card;
  held: Partial<Record<RecordId, Held>>;
  /** For each record that is here, who added it and who read it. Records nobody put a name to are left out. */
  hands: { record: RecordId; added: string[]; read: string[] }[];
  /** The names of places that do one of its jobs, by their addresses. */
  elsewhere: Record<string, string>;
  /** The best first. Nothing for a place that has no record of its own. */
  news: News[];
  stateName: string;
  /** What a special government does, in the Census Bureau's words. */
  does: string;
  counties: Named[];
  facts: Fact[];
  /** Its county's facts called receipt and who-spends, for a city or a town. */
  countySlips: Fact[];
  /** Its state's fact called receipt, for a place that has none of its own. */
  stateSlip?: Fact;
  others: Other[];
  /** What a program knows of its council. Only pages that are built ahead have one. */
  council?: Facts;
  /** The school districts that serve a town, when there are a few. Otherwise `taught` says how many. */
  schools: Named[];
  taught: number;
}

/** Anything that can answer SQL: the file at build time, D1 in the Worker. */
export interface Sql { all<T>(sql: string, ...values: (string | number)[]): Promise<T[]> }
