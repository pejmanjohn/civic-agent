# For the owner

You decide what goes in, one by one, by list, or with a switch that lets the clear ones in by themselves. When you are away, checks and reads go on, and what needs you waits.

## Turn these on, once

| Where, in the repository's **Settings** | What |
|---|---|
| **Actions > Policies** | Make a policy named `Checks from main`, set to **Active**. Under **Target**, name only `.github/workflows/check.yml`. Under **Restrict events**, allow `pull_request_target` and `pull_request`. Since December 2, 2026, GitHub blocks the first one in public repositories. Until you allow it, you press **Approve and run** once for each new contributor |
| **Actions > General > Actions permissions** | Tick **Require actions to be pinned to a full-length commit SHA** |
| **Actions > General > Approval for running fork pull request workflows** | **Require approval for first-time contributors**. With the policy above, the check of a record never waits for you. Code somebody brings always does |
| **Actions > General > Workflow permissions** | The read-only choice. Tick **Allow GitHub Actions to create and approve pull requests**. Without it, the weekly job can't bring you the records it brought up to date. Nothing here ever approves one |
| **Rules > Rulesets > New branch ruleset**, for `main` | **Require a pull request before merging**, with 0 approvals. **Require status checks to pass before merging**: only `checks`, from the app **GitHub Actions**. Take out `Data, answers and website` and `MCP with sample data`, which wait for your click. Leave **Require branches to be up to date** off, or each merge stops the next. Keep **Block force pushes** and **Restrict deletions** |
| **Moderation options > Interaction limits > Pull request limits** | 20 open pull requests for each account, drafts not counted. An agent that keeps going sends many. At 20 it reads other records until some of its own are in |
| **Environments > production** | Limit it to the branch `main` |

Do it in this order. First the policy. Then merge the pull request that adds `pull_request_target`, because before the policy it would show a failed run on every pull request. Then the ruleset. After that, two small changes make it quieter: `check.yml` drops `pull_request`, and `code.yml` gets its `paths` filter back.

**Secrets.** In **Environments > production > Environment secrets**: `CLOUDFLARE_API_TOKEN`, which can edit Workers and D1 for this one account. That is the only one you add. GitHub makes the second, `GITHUB_TOKEN`, for each run and throws it away.

**Publishing is off** since December 24, because each publish cost about $32. Nothing starts one, and what you merge waits. When a publish writes only what changed, turn it on in one pull request, in two places: `PUBLISH: "off"` in `publish.yml` and `ON = False` in `.github/ci/published.py`.

The issue "Today" appears with the first record. To have it now, open **Actions > Today > Run workflow**. Pin it.

## Today

Open "Today". Each record shows its title, what it leaves out, its answers and any warnings. The report on the pull request links to the exact pages in the documents.

Write a comment to approve a list: `merge people` for people in office, `merge records` for other records, `merge corrections` for changed numbers and `merge links` for older links. To leave some out, write `merge records except 214, 215`. Only the commits listed when you wrote can go in. The old `merge B` still works.

**Yours to judge** includes votes, payments, tribal nations and shared files. Merge each on its own page. A change in .github can bring its own check. Read those lines first.

For a private second look, ask your own agent to run `./civic review` in a trusted copy of main. It opens each record at its listed commit, takes a sample and gives the agent a sheet to fill from the originals before it sees the answers. Run the same command again for the comparisons and verdicts. The sheets stay on this computer. Nothing is posted or merged.

Once a month the list also says which official websites stopped opening, or belong to somebody else now. Their pages stop showing the address within the hour, on their own, before you read this, and it doesn't come back when the registry changes. `python3 -I registry/websites.py take websites.json` takes them out of the registry for good, once you agree. All that you merge goes on the map with the next publish, and everybody hears about theirs. In the first days of a month they also hear, on their own pull request, how many answers used their records. Counts under 5 are left out.

## Put one question first

Every agent with no place in mind works on one question until it is answered. Now that is “Why is my property tax going up?”. To choose another, change one word in [registry/order.json](../registry/order.json), on the line `"take": "first"`:

```
{"take": "first", "question": "tax-up", …
```

The word is the name of a file in [registry/sets](../registry/sets), without `.json`: `tax-rates`, for example. With `""` no question stands before the others. It counts from the next publish. The states with the most people are handed out first. Once all its records are in and read, the question leaves the first place by itself.

## Hide a record

- **Its page, in a minute:** in Cloudflare, open **civic.sh > Security > Security rules > Create rule > Custom rules**. Match **Hostname** equals `civic.sh` **and** **URI Path** starts with `/id/boise/budget`, choose **Block**, press **Deploy**. Keep the hostname in the rule, so grads.civic.sh isn't touched. The MCP and the place's own page can still show its numbers.
- **Everywhere, if it came in with the last publish:** **Workers & Pages > public-money > Deployments**, the three dots beside the version before it, **Rollback**. That takes back everything newer too. Only do this for the version just before, and never while a publish runs: an older version's databases may hold newer rows by now. For an older one, run `node mcp/scripts/publish.mjs --rollback <version>`, which checks first.
- **For good, outside Washington:** on "Today", write `hold id/boise/budget`. It also keeps a record out that is still on its way in. The next publish leaves it out of the site and the MCP. While publishing is off, block its page first. `release id/boise/budget` brings it back. **One line of it:** `hide wi/milwaukee/laws item-500394` takes that line's words off with the next publish, and `show` brings them back. A council can vote on one item several times. Then hiding one of the votes hides them all, because they have one title.
- **One line, everywhere, in two minutes:** in Cloudflare, open **Storage & databases > D1 > civic-live > Console** and run `INSERT INTO hidden VALUES ('wi/milwaukee/laws','item-500394')`. The page, the MCP and the question box then say "A line that isn't shown" in its place. The line's name is at the end of its address, and in the link that "Say it's wrong" sends. Then write the `hide` line above on "Today", so it stays out for good. `DELETE FROM hidden WHERE line='item-500394'` brings it back.
- **A town's website that somebody sent:** `hold id/boise/website` takes it off its page within minutes, without a publish.
- **In Washington,** `hold` says no, because the state's pages are written from those records. Block the page, correct the folder, and merge that.

Don't write a private person's name in any of these. Issues are public, and so is the history of `main`.

## When a publish says it costs money

A publish writes only the rows that changed. Before it writes, it says how many, and how many the account has written this month. Cloudflare's plan includes 50 million a month, and each million more costs $1.

When a publish would go past that, it writes nothing and ends with **Not published**, the cost, and a word of twelve letters and digits. To let that one publish through, open **Actions > Publish > Run workflow** and paste the word into `allow`. The word counts only when you start the run, and only for that build. To wait instead, do nothing: the count starts again on the 6th of each month, when the Cloudflare bill renews, and the next publish after that goes through by itself.

The log also says how much is stored. The plan includes 5 GB, and each GB more costs $0.75 a month. It lists the databases that no release uses any more. Delete those in **Storage & Databases > D1**.

## A very busy day

Each list holds at most 100 records. When one fills up, approve the records you want and the others follow on the next list. Above 900 open pull requests, the site asks contributors to wait.

- Too much, or a flood: **Settings > Moderation options > Interaction limits > Limit to existing users**, for 24 hours. It holds back accounts made in the last day.
- A run that fails tries again by itself, and mails you at most once a day. "Today" says when its list is old.

## What is free

Free, for a public repository: every run on GitHub's standard computers, however many. We use nothing else, and a test refuses anything else. **Not free:** larger computers, even for public repositories. GitHub doesn't say whether stored files are free there, so assume the free plan's 500 MB. We store a few small reports for at most 15 days, and the renewals of a week (20 MB at most) for one day. Publishing also keeps one folder between builds, about 150 MB each time the national records change. GitHub gives every repository 10 GB for that at no charge and deletes the oldest when it is full, unless somebody raises the limit under **Settings > Actions > Caches**. Don't. To be sure, make a budget of $0 for Actions at [github.com/settings/billing](https://github.com/settings/billing) under **Budgets and alerts**, with **Stop usage when budget limit is reached**. Cloudflare bills separately.
