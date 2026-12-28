"""Recount the named columns in the voting log excerpts transcribed in proof.json."""
import csv
import json
from pathlib import Path


# Agenda bills, meeting dates, motion descriptions and locations in the log.
MOTIONS = [
    ('ab-6177', '2022-12-06', 'Adopt the 2023–24 city budget (Ordinance No. 22-23)', 'page 59, AB 6177, 22-23'),
    ('ab-6251', '2023-04-25', 'Amend the 2023–24 budget after the 2022 year-end report (Ordinance No. 23-05)', 'page 46, AB 6251, 23-05'),
    ('ab-6269', '2023-05-16', 'Amend the 2023–24 budget after the first quarter (Ordinance No. 23-06)', 'page 47, AB 6269, 23-06'),
    ('ab-6327', '2023-09-05', 'Amend the 2023–24 budget after the second quarter (Ordinance No. 23-12)', 'page 49, AB 6327, 23-12'),
    ('ab-6383', '2023-12-05', 'Amend the 2023–24 budget at its midpoint (Ordinance No. 23-20)', 'page 51, AB 6383, 23-20'),
    ('ab-6451', '2024-05-07', 'Amend the 2023–24 budget after the 2023 year-end report (Ordinance No. 24-04)', 'page 36, AB 6451, 24-04'),
    ('ab-6474', '2024-05-21', 'Amend the 2023–24 budget after the first quarter of 2024 (Ordinance No. 24-11)', 'page 36, AB 6474, 24-11'),
    ('ab-6542', '2024-10-01', 'Amend the 2023–24 budget after the second quarter of 2024 (Ordinance No. 24-13)', 'page 40, AB 6542, 24-13'),
    ('ab-6585', '2024-12-03', 'Adopt the 2025–26 city budget (Ordinance No. 24-21)', 'page 42, AB 6585, 24-21'),
    ('ab-6679', '2025-05-20', 'Amend the 2025–26 budget after the 2024 year-end report (Ordinance No. 25-10)', 'page 20, AB 6679, 25-10'),
    ('ab-6776', '2025-09-16', 'Amend the 2025–26 budget after the second quarter (Ordinance No. 25-25)', 'page 27, AB 6776, 25-25'),
    ('ab-6814', '2025-11-18', 'Amend the 2025–26 budget at its midpoint (Ordinance No. 25-33)', 'page 29, AB 6814, 25-33'),
    ('ab-6831', '2026-01-06', 'Elect David Rosenbaum as mayor for 2026 and 2027', 'page 1, AB 6831, mayoral election'),
    ('ab-6875', '2026-03-03', 'Approve the telecommunications franchise agreement with Forged Fiber 37 (Ordinance No. 26-01)', 'page 3, AB 6875, 26-01'),
    ('ab-6890', '2026-03-03', 'Authorize the hearing examiner to hold hearings and recommend site-specific rezones (Ordinance No. 26C-03)', 'page 3, AB 6890, 26C-03'),
    ('ab-6886', '2026-03-17', 'Adopt interim rules for emergency shelters and housing, transitional housing and permanent supportive housing (Ordinance No. 26-02)', 'page 4, AB 6886, 26-02'),
    ('ab-6902', '2026-04-07', 'Approve the amended Deane’s Children’s Park site plan', 'page 4, AB 6902 main motion as amended, continued on page 5'),
    ('ab-6919', '2026-05-05', 'Adopt the 2027–32 Transportation Improvement Program', 'page 6, AB 6919, Adopt the 2027-2032'),
    ('ab-6921', '2026-05-05', 'Amend the 2025–26 budget after the 2025 year-end report (Ordinance No. 26-04)', 'page 6, AB 6921, 26-04'),
    ('ab-6943', '2026-06-16', 'Renew interim rules on middle housing and accessory dwelling units (Ordinance No. 26-05)', 'page 8, AB 6943, 26-05'),
    ('ab-6944', '2026-06-16', 'Renew interim rules for unit lot subdivisions (Ordinance No. 26-06)', 'page 8, AB 6944, 26-06'),
    ('ab-6968', '2026-07-21', 'Amend the comprehensive plan and establish a station area plan (Ordinance No. 26-09)', 'page 9, AB 6968, 26-09'),
    ('ab-6969', '2026-07-21', 'Change the development code to implement the comprehensive plan amendments (Ordinance No. 26C-10)', 'page 9, AB 6969, 26C-10'),
    ('ab-6965', '2026-07-21', 'Require on-site stormwater detention for development in Town Center and other designated drainage basins (Ordinance No. 26C-11)', 'page 9, AB 6965, 26C-11'),
    ('ab-6995', '2026-09-15', 'Authorize the purchase and financing of a fire pumper (Ordinance No. 26-12)', 'page 10, AB 6995, 26-12'),
    ('ab-7007', '2026-10-06', 'Approve the telecommunications franchise agreement with Ezee Fiber (Ordinance No. 26-14)', 'page 11, AB 7007, 26-14'),
    ('ab-7013', '2026-10-20', 'Approve the 2027–28 ARCH administrative budget and work program', 'page 12, AB 7013, Approve the ARCH 2027-2028'),
    ('ab-7015-deer', '2026-10-20', 'Add a study of deer population control options to the proposed work plan', 'page 12, AB 7015, Add item 3.8'),
    ('ab-7015-housing', '2026-10-20', 'Add talks with ARCH about permanent supportive housing to the proposed work plan', 'page 12, AB 7015, Add item 4.7'),
    ('ab-7015-funding', '2026-10-20', 'Raise the proposed annual ARCH Housing Trust Fund contribution from $35,000 to $75,000', 'page 13, AB 7015 continued from page 12, Housing Trust Fund'),
]


def results(quotes):
    names = next(line.split() for line in quotes if line.startswith("Anderl "))
    vote = next(line for line in quotes if " Pass " in line or " Fail " in line)
    marks = vote.upper().split()[-len(names):]
    if set(marks) - {"Y", "N"}:
        raise ValueError("Review this roll call for abstentions, absences or a changed column order")
    yes = [name for name, mark in zip(names, marks) if mark == "Y"]
    no = [name for name, mark in zip(names, marks) if mark == "N"]
    outcome = "Passed" if " Pass " in vote else "Failed"
    text = f"{outcome} {len(yes)} to {len(no)}. Yes: {', '.join(yes)}."
    if no:
        text += f" No: {', '.join(no)}."
    return text


def main():
    proof = json.loads(Path("proof.json").read_text(encoding="utf-8"))
    doc, = proof["documents"]
    with open("entries.csv", "w", newline="", encoding="utf-8") as output:
        writer = csv.writer(output, lineterminator="\n")
        writer.writerow("id place record date until title text status url doc where".split())
        for key, day, title, spot in MOTIONS:
            quotes = [q["as_printed"] for q in proof["words"] if q["entry"] == key]
            writer.writerow([key, "wa/mercer-island", "laws", day, "", title, results(quotes),
                             "done", doc["url"], doc["id"], spot])


if __name__ == "__main__":
    main()
