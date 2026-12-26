/* An isolate serves one release, so what every request reads can be kept between them. Only finished values are. A read that is
   still running belongs to the request that began it: when that visitor leaves, it may never end, and everybody who waited
   for it would wait forever. Two requests at the same time read twice, and that is fine. */

/** `day` says what the values are true for. When it changes, they are read again. */
export function keeping<T>(day: () => string = () => "") {
  const values = new Map<string, T>();
  let of = "";
  /** `make` runs until it gives something once. An error or nothing isn't kept. */
  return async (key: string, make: () => Promise<T>): Promise<T> => {
    const now = day();
    if (now !== of) {
      values.clear();
      of = now;
    }
    const had = values.get(key);
    if (had !== undefined) return had;
    const made = await make();
    // One that was begun the day before is still right for whoever asked then, and for nobody after.
    if (made !== undefined && now === of) values.set(key, made);
    return made;
  };
}
