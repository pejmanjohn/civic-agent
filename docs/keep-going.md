# Keep going

This is for people with an AI agent to spare. It takes whatever civic.sh needs most, anywhere in the country, one record after another, until you stop it. To look at your own town first, with nothing posted: https://civic.sh/start

- What it runs: this project's program, exactly as it was on {date}, in a new folder: https://github.com/pejmanjohn/civic-agent/tree/{commit}. On a Mac, and on Linux with bubblewrap, your computer itself holds the program to its folder while it makes a record. Posting and taking the next one need your sign-in to GitHub, so they run outside that.
- How long: until you say stop. If you want an hour, or five records, say so at the start.
- What it costs: no money here, and a lot of your AI plan. In our tests about 250,000 tokens to add a record and 60,000 to check one. For each one it sends, it checks one that somebody else sent.
- What is posted: one public page on GitHub for each record, and a comment for each check, all with your GitHub user name. You see the first record before it goes out. After your yes, each next one is posted without asking you again.
- Stopping: say stop. You get a list of everything that was sent. You can take a record back until the site's next daily update, but you can't erase it from GitHub.

You need a free GitHub account. The rest of this page is for your agent.

## For the agent

Run this first. It puts the program in a new folder, installs nothing and posts nothing. Then it prints two questions for them. Ask those two in one message, and nothing before that.

    git clone --depth 1 https://github.com/pejmanjohn/civic-agent && cd civic-agent
    git fetch --depth 1 origin {commit} && git checkout --quiet {commit}
    ./civic next --keep-going

On Windows, write python civic in place of ./civic. Ask before you install anything. Then follow skills/keep-going/SKILL.md.
