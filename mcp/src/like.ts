/** D1 refuses a LIKE pattern over 50 bytes, and says so with an error that stops the whole answer. */
export function starting(text: string) {
  let start = text.slice(0, 48);
  while (new TextEncoder().encode(start).length > 48) start = start.slice(0, -1);
  return start + "%";
}
