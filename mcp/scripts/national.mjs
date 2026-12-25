import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { answerParts } from "./answers.mjs";

// The answers about the whole country travel as files beside the pages. In the national database, one new word in an
// answer would mean loading all of it again.
const build = process.env.MCP_BUILD ?? "../build";
const answers = JSON.parse(
  execFileSync("python3", ["-I", "-B", "scripts/national.py", build], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  }),
);
const folder = build + "/site/national";
rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });
const index = answers.map(({ here, ...answer }) => {
  const { slug, question, answer: said } = answer.summary;
  const { page, parts } = answerParts(answer);
  writeFileSync(`${folder}/${slug.slice(3)}.json`, JSON.stringify({ document: page, ...parts }));
  return { slug, question, answer: said, here };
});
writeFileSync(folder + "/index.json", JSON.stringify(index));
console.log("Checked", index.length, "answers about the country");
