// Washington keeps one file for each stretch of years, and its source names only the newest. Each figure links to its own.
// The years are from the state's catalog, such as https://data.wa.gov/api/views/j8mi-eris.json.
const graduation: [from: string, file: string][] = [
  ["2025-26", "j8mi-eris"],
  ["2024-25", "isxb-523t"],
  ["2023-24", "76iv-8ed4"],
  ["2022-23", "kigx-4b2d"],
  ["2021-22", "i23g-ymbg"],
  ["2014-15", "9dvy-pnhx"],
];
const tests: typeof graduation = [
  ["2021-22", "9fjj-2374"],
  ["2020-21", "5ch8-ymne"],
  ["2017-18", "6rue-47ak"],
  ["2014-15", "7a92-jdsy"],
];
const files: Record<string, typeof graduation> = {
  "wa/results-schools/student_graduation": graduation,
  "wa/results-schools/student_ela": tests,
  "wa/results-schools/student_math": tests,
  "wa/results-schools/student_attendance": [["2014-15", "a8jp-e4w6"]],
};

/** The official file that holds this figure. */
export function fileOf(measure: string, period: string, url: string) {
  const file = files[measure]?.find(([from]) => period >= from)?.[1];
  return file ? "https://data.wa.gov/d/" + file : url;
}
