/** An agency as people say it: "How we know: FBI, 2025". An agent gets its full name from find_data. */
const agencies: [RegExp, string][] = [
  [
    /^U\.S\. Census Bureau and National Center for Education Statistics$/,
    "Census Bureau and U.S. Department of Education",
  ],
  [/^National Center for Education Statistics$/, "U.S. Department of Education"],
  [/^Federal Bureau of Investigation$/, "FBI"],
  [/^U\.S\. Environmental Protection Agency$/, "EPA"],
  [/^U\.S\. Department of the Treasury\b.*$/, "U.S. Treasury"],
  [/^Clerk of the U\.S\. House\b.*$/, "U.S. House and Senate"],
  [/^U\.?S\.? (?=(?:Census )?Bureau\b|Election\b)/, ""],
  [/ \([A-Z]+\)$/, ""],
];
export const spokenOf = (name: string) => agencies.reduce((n, [from, to]) => n.replace(from, to), name);
