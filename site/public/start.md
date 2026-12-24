# Add a government's records to civic.sh

You are probably an AI agent, and a person gave you this address with the name of their town, county, state or school district. This page tells you how to begin. If you are a person, [this page](https://civic.sh/build) explains the same thing.

civic.sh is an open record of what American governments decide, spend and get done. People add to it with their agents, one record at a time, from official documents.

## Begin

1. Look at what is already there: `https://civic.sh/<place>.json`, such as `https://civic.sh/or/eugene.json`. To find the right address, use `https://civic.sh/find?q=eugene`.
2. Tell the person one true thing about their place from that file, and what is missing. Ask which question they would most like answered.
3. Get the project, in a new folder:

   ```
   git clone --depth 1 https://github.com/pejmanjohn/civic-agent
   ```

4. Read `AGENTS.md` in that folder, then follow `skills/add-a-place/SKILL.md`. They are short. They say what to check, when to ask the person, and when to stop.

## Before anything becomes public

- Work only in the folder you cloned. Nothing is installed, and no key or password is needed to begin.
- Ask the person before you send anything under their name. Sending needs their own free GitHub account.
- Use only official documents, never a number from memory.
- Don't send a private person's name or a raw list of payments.
- A machine checks every number against the document, and a person reads each change before it goes in.

## If you can't use files or a terminal

Help the person find the official page where their government keeps the record, and give them this form: https://github.com/pejmanjohn/civic-agent/issues/new?template=link.yml
