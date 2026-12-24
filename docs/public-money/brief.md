# How civic.sh works

## What we are building

One dataset about public money in Washington State, served two ways.

1. **A website.** Anyone can open it and get a clear answer to a question they care about. It runs no AI model. Every answer is worked out ahead of time and checked. Interactive parts work in the browser from static data.
2. **An MCP server.** People add it to Claude, ChatGPT or another agent to run their own analysis on the same data.

The reader is a Washington resident with no budget background. A local reporter or council aide should also trust it. [interesting.md](interesting.md) describes that reader and what makes an answer worth publishing. [answers.md](answers.md) explains how to write one, and [stories.md](stories.md) how to tell it in slides.

Scope is public money: budgets, actual spending, payments to vendors, revenue, property tax and school finance. We also keep the few facts of life that tell a resident whether the money is a lot and what it bought: population, prices, incomes, crime, homelessness and student results. Those appear next to spending, never as a section of their own.

## Rules for data

- Official sources only. Record the exact URL, the fetch date, and what the source leaves out.
- Never estimate, fill a gap, or carry a value forward. If a figure is missing, leave the row out.
- Publish official figures as filed, even when they look wrong, and attach a note that says so.
- Keep budget, actual, payment, levy and forecast figures as separate measures. The `basis` field says which one it is.
- Store dollars, not thousands. Check the unit against a published total.
- Category labels are plain English. Put the official code or name in the measure definition if it matters.
- Every extractor ends by checking its output against at least two totals published by the source, and exits with an error if they differ.
- Read the whole source. An early version of this project read one of two sheets in each workbook, so every two-year total was half what it should have been. Compare row counts, sheet lists, page counts and years covered.
- Extractors use the Python standard library only. Some hosts need certifi's certificates: `SSL_CERT_FILE=$(uv run --no-project --with certifi python -c 'import certifi;print(certifi.where())')`.
- Never commit `build/payments.csv.gz`. It holds the names of private people. The public version is `pipeline/sources/state_payments/payments_public.csv.gz`.

`pipeline/contract.py` defines the shape every figure takes, and the build rejects anything else.

## Rules for words

- Lead with the answer. Short sentences. Plain words.
- No long dashes and no hype.
- Say what a figure does not include whenever a reader could draw the wrong conclusion.
- Describe what the numbers show. Do not take a political side or guess at motives.

## How an answer is checked

1. The writer recomputes the main figures a second way, usually from the official file.
2. Someone else recomputes every figure with their own queries, opens every cited page, and looks for sentences that claim more than the evidence shows.
3. After editing, a second check covers only what changed.
