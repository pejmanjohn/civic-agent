import { UserError } from "./figures.ts";
export const dictionary = {
  governments: "id name kind county detail",
  measures: "id label basis unit definition source_id",
  figures: "government_id measure_id category period_type period value status data_through likely_error",
  notes: "government_id measure_id category period kind note",
  sources: "id title publisher url retrieved_at data_through covers leaves_out update_cadence",
  payments: "fiscal_year agency_code agency category subcategory raw_vendor vendor amount payments",
  payments_by_year: "fiscal_year amount payments row_count",
  payments_by_agency: "fiscal_year agency_code agency amount payments row_count",
  payments_by_category: "fiscal_year category amount payments row_count",
  payments_by_vendor: "fiscal_year vendor amount payments row_count",
  vendor_totals: "vendor amount payments row_count",
  vendor_aliases: "vendor raw_vendor",
};
const help =
  "Use a read-only SELECT with bounded tables and nonrecursive CTEs. Use single quotes for values.";
const safeFunctions = new Set(
  "abs avg cast coalesce count ifnull length lower max min nullif round row_number rank dense_rank lag lead substr sum total trim upper".split(
    " ",
  ),
);
const keywords = new Set(
  "select from as distinct join inner left on and or not between case when then else end where group by having order asc desc null is in like limit offset over partition integer real text true false".split(
    " ",
  ),
);

const reject = () => {
  throw new UserError(help);
};

export function tokenize(sql: string) {
  const pattern =
    /\s+|'(?:''|[^'\0])*'|[a-z_][a-z_0-9]*|\d+(?:\.\d+)?(?:e[+-]?\d+)?|==|<>|!=|<=|>=|[(),.*+/%=<>-]/iy;
  const tokens: string[] = [];
  let depth = 0;
  const input = sql.replace(/;$/, "");
  for (let i = 0; i < input.length;) {
    pattern.lastIndex = i;
    const token = pattern.exec(input)?.[0];
    if (!token || input.startsWith("--", i) || input.startsWith("/*", i)) throw new UserError(help);
    i = pattern.lastIndex;
    if (!token.trim()) continue;
    if (token === "(") depth++;
    if (token === ")") depth--;
    if (depth < 0 || depth > 10 || tokens.length >= 300) reject();
    tokens.push(token === "==" ? "=" : token.startsWith("'") ? token : token.toLowerCase());
  }
  if (depth !== 0) reject();
  return tokens;
}

type Table = keyof typeof dictionary;
type Shape = { columns: string[]; key: string[] };
export type Filter = { op: string; values: string[] };
export type Read = {
  table: Table;
  alias: string;
  filters: Map<string, Filter>;
  replace: (sql: string) => void;
};
type Relation = Shape & { alias: string; table: string; filters: Map<string, Filter> };
type Field = { relation: Relation; column: string };
type Edge = { a: Field; b: Field; left: boolean };

const clauses = new Set(["where", "group", "order", "having", "limit"]);
const joins = new Set(["join", "inner", "left"]);
const name = (t: string) => /^[a-z][a-z_0-9]*$/.test(t ?? "") && !keywords.has(t);
const joinError = (): never => {
  throw new UserError(
    "Join on unique keys. Match figures by government_id and period, with one measure and category per side, or fix both periods explicitly.",
  );
};
const primary: Partial<Record<Table, string[]>> = {
  governments: ["id"],
  measures: ["id"],
  sources: ["id"],
  figures: ["government_id", "measure_id", "category", "period"],
};
function close(tokens: string[], open: number) {
  let depth = 0;
  for (let i = open; i < tokens.length; i++) {
    if (tokens[i] === "(") depth++;
    if (tokens[i] === ")" && --depth === 0) return i;
  }
  throw new UserError(help);
}
function split(tokens: string[], delimiter: string) {
  const groups: string[][] = [[]];
  let depth = 0;
  for (const t of tokens) {
    if (t === "(") depth++;
    if (t === ")") depth--;
    if (depth === 0 && t === delimiter) groups.push([]);
    else groups.at(-1)!.push(t);
  }
  return groups;
}

function field(tokens: string[], sources: Relation[]): Field | undefined {
  const column = tokens.at(-1)!;
  const relation =
    tokens.length === 3 && tokens[1] === "."
      ? sources.find((s) => s.alias === tokens[0])
      : tokens.length === 1
        ? sources.find((s) => s.columns.includes(column))
        : undefined;
  if (relation?.columns.includes(column)) return { relation, column };
}

// Read only whole conjuncts. A disjunction, expression or CASE cannot establish a bound.
function predicates(parts: string[], sources: Relation[], join?: Relation, left = false) {
  const edges: Edge[] = [];
  if (split(parts, "or").length > 1 || parts.some((t) => ["case", "between"].includes(t))) {
    if (join) joinError();
    return edges;
  }
  for (const term of split(parts, "and")) {
    const i = term.findIndex((t) => ["=", "like", "in", "<>", "!=", ">", "<", ">=", "<="].includes(t));
    const a = field(term.slice(0, i), sources);
    const rhs = term.slice(i + 1);
    const b = field(rhs, sources);
    if (
      join &&
      a &&
      b &&
      term[i] === "=" &&
      a.relation !== b.relation &&
      (a.relation === join || b.relation === join)
    ) {
      edges.push(a.relation === join ? { a: b, b: a, left } : { a, b, left });
      continue;
    }
    const values =
      term[i] === "in" &&
      rhs[0] === "(" &&
      rhs.at(-1) === ")" &&
      rhs.slice(1, -1).every((v, j) => j % 2 === 0 || v === ",")
        ? rhs.slice(1, -1).filter((v) => v !== ",")
        : rhs.length === 1
          ? rhs
          : [];
    if (
      i > 0 &&
      a &&
      (!join || a.relation === join) &&
      values.length &&
      values.every((v) => v.startsWith("'") || /^\d+(?:\.\d+)?$/.test(v))
    ) {
      const old = a.relation.filters.get(a.column);
      if (!old || term[i] === "=") a.relation.filters.set(a.column, { op: term[i], values });
    } else if (join) joinError();
  }
  if (join && !edges.length) joinError();
  return edges;
}

function validateExpressions(tokens: string[], sources: Relation[], aliases: Set<string>) {
  const functions = new Set([
    "in",
    "where",
    "and",
    "or",
    "not",
    "select",
    "when",
    "then",
    "else",
    "having",
    "by",
    "distinct",
    "over",
  ]);
  let windows = 0;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === "in" && tokens[i + 1] !== "(" && !tokens[i + 1]?.startsWith("(SELECT ")) reject();
    if (t === "over") {
      if (
        ++windows > 3 ||
        tokens[i + 1] !== "(" ||
        tokens[i - 1] !== ")" ||
        tokens.slice(i + 2, close(tokens, i + 1)).includes("over")
      )
        throw new UserError("Use independent windows, without nested windows.");
      for (let j = 0; j < i; j++)
        if (tokens[j] === "(" && close(tokens, j) > i && tokens[close(tokens, j) + 1] === "over")
          throw new UserError("Nested windows are not supported.");
    }
    if (
      t === "like" &&
      (!tokens[i + 1]?.startsWith("'") || new TextEncoder().encode(tokens[i + 1]).length > 52)
    )
      throw new UserError("Use LIKE with a literal pattern of at most 50 characters.");
    if ((t === "limit" || t === "offset") && !/^\d{1,4}$/.test(tokens[i + 1])) reject();
    if (!/^[a-z_]/.test(t)) continue;
    if (tokens[i + 1] === "(" && !safeFunctions.has(t) && !functions.has(t))
      throw new UserError("Use simple arithmetic and supported SQL functions.");
    if (tokens[i + 1] === ".") {
      const s = sources.find((s) => s.alias === t);
      if (!s || (!s.columns.includes(tokens[i + 2]) && tokens[i + 2] !== "*"))
        throw new UserError("Unknown column or correlated scope. Use local aliases.");
      i += 2;
      continue;
    }
    if (
      keywords.has(t) ||
      safeFunctions.has(t) ||
      aliases.has(t) ||
      sources.some((s) => s.columns.includes(t))
    )
      continue;
    throw new UserError(
      `Unknown column ${t.slice(0, 40)}. ` +
        sources.map((s) => s.table + " has " + s.columns.join(" ")).join(". "),
    );
  }
}

// SQLite validates scalar syntax. This planner owns every relation and compiles
// each nested SELECT into an independent CTE so it cannot capture an outer row.
export function plan(tokens: string[]) {
  const windows = tokens.filter((t) => t === "over").length;
  if (windows > 3) throw new UserError("Use at most three independent windows across the query.");
  const reads: Read[] = [];
  const ctes = new Map<string, { shape: Shape; tokens: string[] }>();
  const tables = new Set<Table>();
  let selects = 0,
    anonymous = 0;
  function select(t: string[]): Shape {
    if (++selects > 6 || t[0] !== "select") reject();
    for (let i = 1; i < t.length; i++) {
      if (t[i] === "(" && t[i + 1] === "select") {
        if (t[i - 1] === "=")
          throw new UserError("Use IN (SELECT ...) instead of = (SELECT ...) for an independent lookup.");
        if (t[i - 1] !== "in" && t[i - 1] !== "from" && t[i - 1] !== "join") reject();
        const end = close(t, i),
          child = t.slice(i + 1, end);
        const id = "__sub" + ++anonymous;
        const shape = select(child);
        ctes.set(id, { tokens: child, shape });
        t.splice(i, end - i + 1, t[i - 1] === "in" ? "(SELECT * FROM " + id + ")" : id);
      }
    }
    const from = t.indexOf("from");
    if (from < 2 || t.lastIndexOf("from") !== from || t.lastIndexOf("select") !== 0) reject();
    const sources: Relation[] = [],
      edges: Edge[] = [];
    let pos = from + 1;
    function read() {
      const at = pos;
      const table = t[pos++] as Table;
      const cte = ctes.get(table);
      if (!cte && !Object.hasOwn(dictionary, table))
        throw new UserError("Unknown table. Use " + Object.keys(dictionary).join(", ") + ".");
      if (t[pos] === "as") pos++;
      const explicit = name(t[pos]);
      const alias = explicit ? t[pos++] : table;
      if (sources.some((s) => s.alias === alias)) reject();
      const relation: Relation = {
        alias,
        table,
        filters: new Map(),
        ...(cte?.shape ?? { columns: dictionary[table].split(" "), key: primary[table] ?? [] }),
      };
      sources.push(relation);
      if (!cte) {
        tables.add(table);
        reads.push({
          table,
          alias,
          filters: relation.filters,
          replace(sql) {
            t[at] = `(${sql})` + (explicit ? "" : " AS " + alias);
          },
        });
      }
      return relation;
    }
    read();
    while (joins.has(t[pos])) {
      const left = t[pos] === "left";
      if (t[pos] !== "join") pos++;
      if (t[pos++] !== "join") reject();
      const relation = read();
      if (t[pos++] !== "on") joinError();
      const start = pos;
      while (pos < t.length && !clauses.has(t[pos]) && !joins.has(t[pos])) pos++;
      edges.push(...predicates(t.slice(start, pos), sources, relation, left));
    }
    if (pos < t.length && !clauses.has(t[pos])) reject();
    if (t[pos] === "where") {
      const end = t.findIndex((x, i) => i > pos && clauses.has(x));
      predicates(t.slice(pos + 1, end < 0 ? undefined : end), sources);
    }
    for (const { a, b, left } of edges) {
      const x = a.relation.filters.get(a.column),
        y = b.relation.filters.get(b.column);
      if (x?.op === "=" && !y) b.relation.filters.set(b.column, x);
      if (!left && y?.op === "=" && !x) a.relation.filters.set(a.column, y);
    }
    for (const s of sources) s.key = s.key.filter((k) => s.filters.get(k)?.op !== "=");
    for (const s of sources.slice(1)) {
      const links = edges.filter((e) => e.b.relation === s);
      const fixed = (s: Relation) => s.table === "figures" || !!primary[s.table as Table] || s.key.length > 0;
      const unique = fixed(s) && s.key.every((k) => links.some((e) => e.b.column === k));
      const reverse =
        sources[0].table === "governments" &&
        s.table === "figures" &&
        sources.indexOf(s) === 1 &&
        links.some((e) => e.a.column === "id" && e.b.column === "government_id");
      if (!unique && !reverse) joinError();
      if (
        s.table === "figures" &&
        sources.some((r) => r !== s && r.table === "figures") &&
        !links.some((e) => e.b.column === "government_id" && ["government_id", "id"].includes(e.a.column))
      )
        joinError();
    }
    const aliases = new Set<string>(),
      columns: string[] = [];
    const key = new Set(sources.length === 1 ? sources[0].key : []);
    const projected = new Set<string>();
    for (const part of split(t.slice(t[1] === "distinct" ? 2 : 1, from), ",")) {
      const last = part.at(-1)!;
      const hasAlias =
        part.length > 1 &&
        name(last) &&
        (part.at(-2) === "as" ||
          part.at(-2) === ")" ||
          part.at(-2) === "end" ||
          name(part.at(-2)!) ||
          /^['0-9]/.test(part.at(-2)!));
      if (hasAlias) aliases.add(last);
      const expr = hasAlias ? part.slice(0, part.at(-2) === "as" ? -2 : -1) : part;
      const ref = field(expr, sources);
      if (ref && ref.column === last) projected.add(last);
      if (expr.length === 1 && last === "*") for (const s of sources) columns.push(...s.columns);
      else if (ref || hasAlias) columns.push(last);
    }
    const body = [...t.slice(0, from), ...t.slice(pos)];
    if (body.some((x) => joins.has(x) || x === "on" || x === "with")) reject();
    validateExpressions(body, sources, aliases);
    return {
      columns,
      key:
        [...key].every((k) => projected.has(k)) && columns.length === new Set(columns).size ? [...key] : [],
    };
  }
  let head = 0;
  if (tokens[0] === "with") {
    head++;
    do {
      const id = tokens[head++];
      if (
        !name(id) ||
        ctes.has(id) ||
        Object.hasOwn(dictionary, id) ||
        tokens[head++] !== "as" ||
        tokens[head] !== "("
      )
        reject();
      const end = close(tokens, head),
        child = tokens.slice(head + 1, end);
      const shape = select(child);
      ctes.set(id, { tokens: child, shape });
      head = end + 1;
    } while (tokens[head] === "," && ++head);
  }
  const root = tokens.slice(head);
  select(root);
  if (
    reads.length > 7 ||
    reads.filter((s) => s.table === "figures").length > 4 ||
    reads.filter((s) => s.table === "payments").length > 1
  )
    reject();
  const render = () =>
    (ctes.size
      ? "WITH " + [...ctes].map(([id, c]) => id + " AS (" + c.tokens.join(" ") + ")").join(", ") + " "
      : "") + root.join(" ");
  return { reads, tables, render, windows, root: selects === 1 };
}
