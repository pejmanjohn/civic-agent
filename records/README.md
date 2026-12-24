# Choosing a record

[Three questions](questions.json) group twelve kinds of records. [About the place](about.json) sits beside them. Population or rent alone cannot fill a government record.

Each file starts with the name people see and one `line` on what belongs in it. We tested five wordings on 200 real documents and 100 questions, and these put the most of them in the right square. Change them only with a test.

Then comes a question for a resident. Its `look_for` list describes the documents that could answer it. Read `who_has_it` as a starting point. A school board may hold its own votes while a county counts the ballots. For a small district start with people in office, meetings, spending, taxes, services and audits.

[First](first.json) is the short list: what to look for before anything else in a county, a city, a school district or a water district, and where it usually is. `./civic show` reads it. If your state does it differently, tell us.

Use [topics](topics.json) to connect related questions. A police budget and a crime report both concern safety. Their numbers answer different questions.

## Comparing figures

Use `same_as` only if the record, unit, period, people or accounts covered, and calculation agree with a shared definition. For example, [spending per student](spending.json) uses fall enrollment. A district that divides by average full-time enrollment needs its own measure.

The spending total includes construction and interest. An operating budget or an annual filing that leaves those costs out cannot use the same definition. Use the listed spending categories exactly. A blank category is the total. Never add that total to the categories.

The national property tax figure covers receipts. A levy says what the government billed. General sales tax excludes taxes on specific goods. A source that groups both kinds of sales tax needs a different measure.

Compare survey estimates for like periods, in dollars of the same year, with their margins of error. Say when figures have been adjusted for inflation.
