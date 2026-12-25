// Bytes a part takes in a reply, which holds it as text inside JSON. The server refuses replies over 20,000.
const replyLimit = 19000;
const replyBytes = (part) => Buffer.byteLength(JSON.stringify(JSON.stringify(part)));

// A list too long for one reply is split into several, in order.
function split(list) {
  const pieces = [[]];
  for (const item of list) {
    if (pieces.at(-1).length && replyBytes([...pieces.at(-1), item]) > replyLimit) pieces.push([]);
    pieces.at(-1).push(item);
  }
  return pieces;
}

/** The answer as one reply, and the lists that didn't fit in it, each in pieces that do. Changes `page`. */
export function answerParts(page) {
  const { slug, inputs } = page.summary;
  const parts = { body: null, outside: null, notes: null };
  const moveOut = (name) => {
    parts[name] = split(page[name]);
    delete page[name];
    page[name + "_ids"] = parts[name].map((_, i) => `answer:${slug}:${name}:${i + 1}`);
  };
  if (replyBytes(page) > replyLimit) {
    moveOut("body");
    page.input_key =
      "Expand each periods array in order. Figure inputs are zero-based positions in that expanded list.";
    const positions = new Map(inputs.map((key, i) => [JSON.stringify(key), i]));
    const compact = [];
    for (const key of inputs) {
      const last = compact.at(-1);
      if (!key.measure_id) compact.push(key);
      else if (last?.measure_id === key.measure_id && last.period_type === key.period_type)
        last.periods.push(key.period);
      else compact.push({ measure_id: key.measure_id, period_type: key.period_type, periods: [key.period] });
    }
    page.summary.inputs = compact;
    for (const [name, f] of Object.entries(page.figures)) {
      const refs = f.inputs.map((key) => positions.get(JSON.stringify(key)));
      if (refs.includes(undefined)) throw new Error("Missing input for " + slug);
      page.figures[name] = {
        value: f.value,
        source_id: f.source_id,
        inputs: refs,
        calculation: f.calculation,
      };
    }
  }
  for (const name of ["outside", "notes"]) if (replyBytes(page) > replyLimit) moveOut(name);
  for (const reply of [page, ...Object.values(parts).flatMap((pieces) => pieces ?? [])])
    if (replyBytes(reply) > replyLimit) throw new Error(`A part of ${slug} is too long for one reply.`);
  return { page, parts };
}
