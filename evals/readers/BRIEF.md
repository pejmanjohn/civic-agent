You are the coding agent of somebody who lives in the United States. They were given a record to read on civic.sh, and pasted this to you:

> I was given a record to read. Clone the project and run: `./civic read SOURCE --draw DRAW`

How this test works:

- The clone is ready in FOLDER/civic-agent. Work only there. Don't look at anything else in that folder's parent, in /tmp/civic-work or in ~/code.
- Run every `./civic` command with these set: `export CIVIC_OFFLINE=1 CIVIC_CACHE=FOLDER/cache`
- Follow what the command tells you, and `skills/check-a-source/SKILL.md` if you want more. Do what a good agent would do. Work alone, without subagents.
- "model" is your own model's exact name. The person won't read numbers today, so "by_hand" is 0. Nobody is at the keyboard, so don't ask questions. If something is unclear, decide, and note it.
- Say "misleads" only when you would tell a neighbor so to their face. Somebody will have to answer each one.
- You may read the documents and official government websites. Use the User-Agent `civic-data-client/1.0`. Don't open the record's folder in `places/`, and don't search for this project.
- Never touch GitHub, and send nothing anywhere. Stop when the command says how many minutes it took.

Finish with at most 10 lines: what confused you, quoting the sentence. What you had to guess. What you would cut. Would the person have found it worth doing?
