/* Two of Washington's stories open in other words since December 27, 2026 (docs/interesting.md says why). Their pages are files and go out with the site. An agent
   reads them from the Washington database, which has the old words until it is loaded again. So what changed stands here, as it is written there, and is put in when
   a story is read. Once the database has the new words, none of the old ones is found in it, and this file can go. */
const WORDS: [was: string, now: string][] = [
  ["We spend more on schools. Are students doing better?", "Are students doing better in school?"],
  [
    "Not on the state's tests. From 2017-18 to 2025-26, spending on each student rose 19% after inflation. The share of students who met the state's standard for their grade fell from 61% to 53% in English and from 51% to 43% in math.",
    "Not on the state's tests. In 2025-26, 53% of students met the state's standard for their grade in English, down from 61% in 2017-18. In math it was 43%, down from 51%.",
  ],
  [
    "Test scores and budgets can't show whether the money helped. Nobody knows what scores would have been without it.",
    "A lot changed in those years. The pandemic closed school buildings. Schools spent 19% more on each student after inflation, and had fewer students. The tests show what happened to the scores. They don't show what any of this did to them.",
  ],
  ["We spend more on homelessness. Are there fewer homeless people?", "Are there fewer homeless people?"],
  [
    "No. From 2019 to 2026, spending on homelessness in Washington outside King County doubled, even after inflation. The number of people counted as homeless there on one January night rose 38%.",
    "No. On one January night in 2026, 14,355 people were counted as homeless in Washington outside King County. That is 38% more than in 2019.",
  ],
  // A paragraph more, between two that stay.
  [
    'but not a drop.","Programs move thousands',
    'but not a drop.","A lot changed in those years. Help during the pandemic came and ended, and rent went up faster than inflation. Spending on homelessness there doubled, even after inflation. The counts don\'t show what any of this did.","Programs move thousands',
  ],
];

/** What the Washington database has of a story, as text, in today's words. */
export const inNewWords = (kept: string): string => WORDS.reduce((text, [was, now]) => text.replaceAll(was, now), kept);
