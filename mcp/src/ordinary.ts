import { Buffer } from "node:buffer";
import learned from "./listen.json" with { type: "json" };
import { numberOf, pieces } from "./listen.ts";

/* Whether a word stands in the 17,000 lines that listen.ts learned from, or its root does. "Concert" before a state is a concert, and no
   misspelled Concord. The words themselves aren't kept anywhere, only a number for each. */
let numbers: Uint32Array | undefined;
const known = () => (numbers ??= new Uint32Array(new Uint8Array(Buffer.from(learned.pieces, "base64")).buffer));
/** The numbers are in order. */
function has(list: Uint32Array, n: number): boolean {
  let [low, high] = [0, list.length - 1];
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (list[mid] === n) return true;
    if (list[mid] < n) low = mid + 1;
    else high = mid - 1;
  }
  return false;
}
export const isOrdinary = (word: string) => [...pieces([word]).keys()].some((piece) => /^[wr] /.test(piece) && has(known(), numberOf(piece)));
