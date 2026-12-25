/* An isolate serves one release, so what every request reads can be kept between them. Only finished values are. A read that is
   still running belongs to the request that began it: when that visitor leaves, it may never end, and everybody who waited
   for it would wait forever. Two requests at the same time read twice, and that is fine. */

export function keeping<T>() {
  const values = new Map<string, T>();
  /** `make` runs until it gives something once. An error or nothing isn't kept. */
  return async (key: string, make: () => Promise<T>): Promise<T> => {
    const had = values.get(key);
    if (had !== undefined) return had;
    const made = await make();
    if (made !== undefined) values.set(key, made);
    return made;
  };
}
