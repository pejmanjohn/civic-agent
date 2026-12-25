/* The shape every chart takes. It is the shape in engine/answers.py plus a few
   optional fields, so a chart from an answer file can be drawn as it is. */
import type { Unit } from '../lib/format.ts';

export type Kind = 'bars' | 'columns' | 'lines' | 'dots' | 'steps' | 'shares' | 'multiples' | 'scatter' | 'map' | 'versus' | 'pace' | 'grew' | 'strands' | 'dotmap' | 'tally' | 'slip';

export interface Point {
  label: string;
  value: number;
  /** The period is not over, or its count is not complete. A period that has not happened is a forecast: see Chart. */
  partial?: boolean;
  note?: string;
  link?: string;
  /** Blue. On a line it adds a dot with the value and the period, for a peak or a low. */
  highlight?: boolean;
  /** Dots only. Sets the area of the circle, such as residents. */
  size?: number;
  /** Bars only. A second place in a comparison, drawn in the text ink. Dots name it and draw it in ink. */
  second?: boolean;
  /** Dots only. Name this one without coloring it. */
  named?: boolean;
  /** Small gray words after the label. */
  sub?: string;
  /** Extra lines in the tooltip. */
  more?: string[];
  /** Scatter only. Where the point sits from left to right. The value sets its height. */
  x?: number;
  /** Bars only. The name of the total this bar is a part of. The total is added up and drawn above its parts. */
  part_of?: string;
  /** Versus only. Each row can have its own unit. */
  unit?: Unit;
}

export interface Series {
  name: string;
  points: Point[];
  /** Multiples and versus. The page for this place. */
  link?: string;
  /** Strands. The id of the state this line is about, such as "oh". */
  place?: string;
}

export interface Mark {
  value: number;
  label: string;
  /** Draw the line in blue because it is the answer. */
  answer?: boolean;
}

/** Words over the years they are about. The first sentence is the headline. In page.md: `@ 2021 to 2022: Prices jumped.` */
export interface Callout { from: string; to?: string; text: string }

export interface Chart {
  kind: Kind;
  title: string;
  unit: Unit;
  series: Series[];
  source_ids?: string[];
  note?: string;
  /** A dashed line across the chart: an average, a median, a recommended level, an amount to hold the bars against. */
  ref?: Mark;
  /** Columns, lines and pace. The first period that has not happened yet. That one and every later one are
      drawn as a forecast. `note` says whose: "staff projections". */
  forecast?: { from: string; note?: string };
  /** Columns and lines. A shorter chart, for a small item. Set by Chart.astro. */
  compact?: boolean;
  /** Lines only. The name of the series drawn in blue. */
  lead?: string;
  /** Shares only. Amounts to hold the whole against, on the same scale, such as how much is needed. */
  marks?: Mark[];
  /** Columns and lines. On bars and shares the words go under the label, as `sub`. */
  callouts?: Callout[];
  /** Show a plus sign on gains. For changes and differences, never for amounts. */
  plus?: boolean;
  /** Words after each value, such as " days". */
  suffix?: string;
  /** What one mark stands for, for screen readers and the table: "City", "Fiscal year". */
  noun?: string;
  /** What the value is, for the table heading. Defaults to the series name. */
  measure?: string;
  /** Dots only. Start the scale at zero. */
  zero?: boolean;
  /** Scatter only. What the horizontal scale measures. `log` spreads out sizes that range from tiny to huge. */
  x?: { label: string; unit: Unit; log?: boolean };
  /** Map only. Where one shade ends and the next begins, up to four. Worked out from the values if left out. */
  breaks?: number[];
  /** Multiples only. A line drawn in every panel, such as the statewide figure. */
  compare?: Series;
  /** Strands only. The lines the page is about, in blue, with their names at the end. */
  picked?: string[];
  /** Strands only. The reader's own state, by id. The page sets it. It is never in the data. */
  own?: string;
  /** Dotmap only. What the two colors mean. The first is blue. The dots themselves are in a file beside the page. */
  sides?: string[];

  /* Pace only: money over time against what it would take to keep up. The first series is the amount
     as spent. The next three are yearly figures in any base, because only their growth is used. */
  /** A price index. Also turns dollars as spent into dollars of the last full year. */
  prices?: Series;
  /** People, or students for schools. */
  people?: Series;
  /** Income per person or per household, for "are taxes rising faster than pay?" */
  incomes?: Series;
  /** What the amount is held against. Prices and people when both are given. */
  keep_up?: ('prices' | 'incomes' | 'people')[];
  /** Words for people who are not residents: { one: "student", many: "enrollment" }. */
  people_words?: { one: string; many: string };
  look?: 'line' | 'columns';
  /** What was done with the money. "Spent" unless the chart says otherwise. */
  verb?: 'spent' | 'billed' | 'collected' | 'paid';
  /** What the money was for, in its own panel with its own scale, on the same years. */
  result?: { title: string; unit: Unit; series: Series[]; suffix?: string; source_ids?: string[] };
}
