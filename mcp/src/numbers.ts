const scales: Record<string, number> = { thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 };

/** What somebody typed. '$(1,234.5)' is -1234.5, and '41.2 million' is good to the nearest 50,000. */
export function typed(text: string) {
  const [, plain, scale = ""] = text.trim().match(/^(.*?)\s*(thousand|million|billion|trillion)?[.\s]*$/i)!;
  const said = plain.replace(/[\s$%]/g, "").replace(/[\u2212\u2013]/g, "-");
  const minus = /^\(.*\)$/.test(said) || said.startsWith("-") || said.endsWith("-");
  const digits = said.replace(/^[(-]+|[)-]+$/g, "");
  if (!/^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$|^\.\d+$/.test(digits) || digits.length > 24) return;
  const times = scales[scale.toLowerCase()] ?? 1;
  const places = digits.split(".")[1]?.length ?? 0;
  return {
    value: Number(digits.replaceAll(",", "")) * times * (minus ? -1 : 1),
    slack: times > 1 ? (times * 10 ** -places) / 2 : 0,
    sure: times === 1 || digits.replace(/[,.]/g, "").replace(/^0+/, "").length > 2,
  };
}

/** A page can print thousands. A person may type the number as printed or write it out. */
export function matches(said: { value: number; slack: number }, [printed, times]: [number, number]) {
  const near = (ours: number) => Math.abs(said.value - ours) <= said.slack + Math.abs(ours) * 1e-9;
  return near(printed * times) || (said.slack === 0 && near(printed));
}
