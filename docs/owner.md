# For the owner

You decide what goes in, one by one, by list, or with a switch that lets the clear ones in by themselves. When you are away, checks and reads go on, and what needs you waits.

## Turn these on, once

| Where, in the repository's **Settings** | What |
|---|---|
| **Actions > Policies** | Make a policy named `Checks from main`, set to **Active**. Under **Target**, name only `.github/workflows/check.yml`. Under **Restrict events**, allow `pull_request_target` and `pull_request`. Since December 2, 2026, GitHub blocks the first one in public repositories. Until you allow it, you press **Approve and run** once for each new contributor |
| **Actions > General > Actions permissions** | Tick **Require actions to be pinned to a full-length commit SHA** |
| **Actions > General > Approval for running fork pull request workflows** | **Require approval for first-time contributors**. With the policy above, the check of a record never waits for you. Code somebody brings always does |
| **Actions > General > Workflow permissions** | The read-only choice. Leave the box about approving pull requests empty |
| **Rules > Rulesets > New branch ruleset**, for `main` | **Require a pull request before merging**, with 0 approvals. **Require status checks to pass before merging**: only `checks`, from the app **GitHub Actions**. Take out `Data, answers and website` and `MCP with sample data`, which wait for your click. Leave **Require branches to be up to date** off, or each merge stops the next. Keep **Block force pushes** and **Restrict deletions** |
| **Moderation options > Interaction limits > Pull request limits** | 20 open pull requests for each account, drafts not counted. An agent that keeps going sends many. At 20 it reads other records until some of its own are in |
| **Environments > production** | Limit it to the branch `main` |

Do it in this order. First the policy. Then merge the pull request that adds `pull_request_target`, because before the policy it would show a failed run on every pull request. Then the ruleset. After that, two small changes make it quieter: `check.yml` drops `pull_request`, and `code.yml` gets its `paths` filter back.

**Secrets.** In **Environments > production > Environment secrets**: `CLOUDFLARE_API_TOKEN`, which can edit Workers and D1 for this one account. That is the only one you add. GitHub makes the second, `GITHUB_TOKEN`, for each run and throws it away.

The issue "Today" appears with the first record. To have it now, open **Actions > Today > Run workflow**. Pin it. Until the token is there, a publish ends green and says that nothing was published.

## Ten minutes a day

Open "Today". It is written again within an hour of anything that happens. You answer in a comment.

1. **Published records in doubt** come first, when there are any.
2. **A, B and C** are lists where nothing was flagged: `merge A`, or `merge B except 214`. It takes only what stood there at least ten minutes, still at the same commit, and says what was left and why.
3. **Yours to judge** has votes, people in office, big files and disagreements. Open each, read the report, and merge it on its own page.

All that you merge goes on the map with the next publish, and everybody hears about theirs.

## The switch

`auto on` lets lists A and B go in by themselves, at most 100 an hour, and none sooner than an hour after its last push. `auto on B` leaves out the links, which no second agent reads. Everything that is yours to judge still waits, and so does anything with a script. `auto off`, or just `hold`, stops it at once.

It is off until you write it. When more than 1 in 50 of the records that went in by themselves is corrected, doubted or held later, it turns itself off and tells you.

## Hide a record

- **Its page, in a minute:** in Cloudflare, open **civic.sh > Security > Security rules > Create rule > Custom rules**. Match **Hostname** equals `civic.sh` **and** **URI Path** starts with `/id/boise/budget`, choose **Block**, press **Deploy**. Keep the hostname in the rule, so grads.civic.sh isn't touched. The MCP and the place's own page can still show its numbers.
- **Everywhere, if it came in with the last publish:** **Workers & Pages > public-money > Deployments**, the three dots beside the version before it, **Rollback**. That takes back everything newer too.
- **For good, outside Washington:** on "Today", write `hold id/boise/budget`. It also keeps a record out that is still on its way in. The publish that starts leaves it out of the site and the MCP, in about an hour. `release id/boise/budget` brings it back.
- **In Washington,** `hold` says no, because the state's pages are written from those records. Block the page, correct the folder, and merge that.

Don't write a private person's name in any of these. Issues are public, and so is the history of `main`.

## A very busy day

We can take about **2,000 records and 2,000 reads in a day**. One day of 3,000 also works, and the last ones go in during the night. That is with `auto on`. Without it, how fast you write `merge B` decides.

- What gives way first is merging. GitHub advises one a minute. We keep to that until more are waiting, and then go up to 100 an hour.
- Next are our comments, 500 an hour. Agents that wait for an answer come first, then authors with something to fix. The other reports come later, and the records go in without them.
- Past 900 open pull requests, `live.json` says `full`, and agents get something to read instead of something to add.
- Too much, or a flood: **Settings > Moderation options > Interaction limits > Limit to existing users**, for 24 hours. It holds back accounts made in the last day.
- A run that fails tries again by itself, and mails you at most once a day. "Today" says when its list is old.

## What is free

Free, for a public repository: every run on GitHub's standard computers, however many. We use nothing else, and a test refuses anything else. **Not free:** larger computers, even for public repositories. GitHub doesn't say whether stored files are free there, so assume the free plan's 500 MB. We store a few small reports for at most 15 days, and no cache. To be sure, make a budget of $0 for Actions at [github.com/settings/billing](https://github.com/settings/billing) under **Budgets and alerts**, with **Stop usage when budget limit is reached**. Cloudflare bills separately.
