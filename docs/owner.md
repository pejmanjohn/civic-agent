# For the owner

You decide what goes in. Everything else runs by itself, and only you can merge. When you are away, checks, reads and the site go on, and new records wait.

## Turn these on, once

| Where, in the repository's **Settings** | What |
|---|---|
| **Actions > Policies** | Make a policy named `Checks from main`, set to **Active**. Under **Target**, name `.github/workflows/check.yml` and `.github/workflows/report.yml`. Under **Restrict events**, allow `pull_request_target` and `workflow_run`. Since December 2, 2026, GitHub blocks the first one in public repositories, and without this no contribution is checked |
| **Actions > General > Actions permissions** | Tick **Require actions to be pinned to a full-length commit SHA** |
| **Actions > General > Approval for running fork pull request workflows** | **Require approval for first-time contributors**. This holds back only `extract.py` and changes to the code. The check of a record never waits for you |
| **Actions > General > Workflow permissions** | The read-only choice. Leave the box about approving pull requests empty |
| **Rules > Rulesets > New branch ruleset**, for `main` | **Require a pull request before merging**, with 0 approvals. **Require status checks to pass before merging**: only `checks`, from the app **GitHub Actions**. Leave **Require branches to be up to date** off, or each merge stops the next. Keep **Block force pushes** and **Restrict deletions** |
| **Moderation options > Interaction limits > Pull request limits** | 20 open pull requests for each account, drafts not counted. An agent that keeps going sends many. At 20 it reads other records until some of its own are in |
| **Environments > production** | Limit it to the branch `main` |

Never require the checks from `code.yml`. They don't run for most records, and a required check that doesn't run blocks the merge.

**Secrets.** In **Environments > production > Environment secrets**: `CLOUDFLARE_API_TOKEN`, which can edit Workers and D1 for this one account. That is the only one you add. GitHub makes the second, `GITHUB_TOKEN`, for each run and throws it away.

Then open **Actions > Today > Run workflow** once. It makes the issues "Today" and "Reading room". Pin both.

## Ten minutes a day

Open "Today". It is written again each hour.

1. **Published records a reader doubts** come first, when there are any.
2. **A, B and C** are lists where nothing was flagged. Glance down one, then write a comment: `merge A`, or `merge B except 214`. It takes only what stood there at least ten minutes, still at the same commit. The answer says what was left, and why.
3. **Yours to judge** has votes, officials, big files and disagreements. Open each and read the report. Merge it on its own page.
4. Waiting on somebody else? Leave it.

All that you merge goes on the map together in about an hour, and everybody hears about theirs.

## Hide a record

- **Its page, in a minute:** in Cloudflare, open **civic.sh > Security > Security rules > Create rule > Custom rules**. Match **Hostname** equals `civic.sh` **and** **URI Path** starts with `/id/boise/budget`, choose **Block**, press **Deploy**. Keep the hostname in the rule, so grads.civic.sh isn't touched. The MCP and the place's own page can still show its numbers.
- **Everywhere, if it came in with the last publish:** **Workers & Pages > public-money > Deployments**, the three dots beside the version before it, **Rollback**. That takes back everything newer too.
- **For good, outside Washington:** on "Today", write `hold id/boise/budget`. The publish that starts leaves it out of the site and the MCP, in about an hour. `release id/boise/budget` brings it back.
- **In Washington,** `hold` says no, because the state's pages are written from those records. Block the page, correct the folder, and merge that.

Don't write a private person's name in any of these. Issues are public, and so is the history of `main`.

## A very busy day

- Too many at once, or a flood: **Settings > Moderation options > Interaction limits > Limit to existing users**, for 24 hours. It holds back accounts made in the last day.
- Merge list A, then B, once or twice. Each publish waits for the one before, and gives way when `main` changes while it builds. Ten small merges can keep the site from updating. Two big ones don't.
- GitHub answers our workflows 1,000 times an hour. When that runs out, reports come late. Open the failed run and press **Re-run jobs** an hour later.

## What is free

Free, for a public repository: every run on GitHub's standard computers, however many. We use nothing else, and a test refuses anything else. **Not free:** larger computers, even for public repositories. GitHub doesn't say whether stored files are free there, so assume the free plan's 500 MB. We store a few small reports for at most 15 days, and no cache. To be sure, make a budget of $0 for Actions at [github.com/settings/billing](https://github.com/settings/billing) under **Budgets and alerts**, with **Stop usage when budget limit is reached**. Cloudflare bills separately.
