"""Reviewed agency figures. Each citation has an exact amount to check in the publication."""

import html
import re

DOT = "https://wsdot.wa.gov/construction-planning/major-projects/"
GRAY = "https://wsdot.wa.gov/about/data/gray-notebook/gnbhome/stewardship/completedproject/default.htm"
ST = "https://www.soundtransit.org/get-to-know-us/news-events/news-releases/"
IBR = "https://www.interstatebridge.org/CostEstimate"
# Amounts in millions. The year for undated project pages is the observation year.
CITATIONS = [
    (
        "wsdot_cost",
        "Alaskan Way Viaduct replacement",
        2026,
        3350,
        DOT + "alaskan-way-viaduct-replacement-program",
        "estimated to cost $3.35 billion",
        "Completed, 2007 to 2025",
    ),
    (
        "wsdot_cost",
        "Ferry system electrification",
        2026,
        6000,
        DOT + "ferry-system-electrification",
        "estimated to cost $6 billion",
        "Program",
    ),
    (
        "wsdot_funding",
        "SR 520 bridge and HOV program",
        2026,
        5690,
        DOT + "sr-520-bridge-replacement-and-hov-program",
        "$5.69 billion",
        "Construction through 2031",
    ),
    (
        "wsdot_funding",
        "Puget Sound Gateway",
        2026,
        2830,
        DOT + "puget-sound-gateway-program",
        "$2.83 billion",
        "Construction through 2030",
    ),
    (
        "wsdot_funding",
        "North Spokane Corridor",
        2026,
        1900,
        DOT + "north-spokane-corridor",
        "$1.9 Billion",
        "Construction through 2030",
    ),
    (
        "wsdot_funding",
        "I-90 from Stampede Pass interchange to Easton",
        2015,
        426,
        DOT + "i-90-snoqualmie-pass-east-project",
        "In 2015, the Legislature secured $426 million",
        "First two corridor phases completed by 2019. Full corridor timeline through 2033.",
    ),
    (
        "wsdot_funding",
        "I-5 Tacoma HOV program",
        2026,
        1400,
        DOT + "i-5-sr-16-tacomapierce-county-hov-program",
        "$1.4 Billion",
        "Completed",
    ),
    (
        "wsdot_completion",
        "I-405 at NE 132nd Street (L1000110)",
        2024,
        85.6,
        GRAY,
        "completed for $85.6 million",
        "Operational 2024-04-30",
    ),
    (
        "wsdot_completion",
        "SR 520 Overlake ramp (L1100101)",
        2023,
        74.8,
        GRAY,
        "completed for $74.8 million",
        "Operational 2023-12-04",
    ),
    (
        "wsdot_completion",
        "I-90 Eastgate to SR 900 (L2000201)",
        2022,
        73,
        GRAY,
        "completed for approximately $73.0 million",
        "Operational 2022-07-11",
    ),
    (
        "ibr_cost",
        "I-5 Interstate Bridge, full five miles",
        2026,
        14400,
        IBR,
        "likely cost of $14.4 billion",
        "70th percentile, both states. Full completion timeline through 2045",
    ),
    (
        "ibr_cost",
        "I-5 Interstate Bridge, core projects",
        2026,
        7090,
        IBR,
        "$7.09 billion",
        "Subset of the full program",
    ),
    (
        "sound_transit_low",
        "Lynnwood Link",
        2015,
        1500,
        ST + "lynnwood-link-light-rail-extension-completes-environmental",
        "$1.5 billion to $1.7 billion",
        "Early estimate",
    ),
    (
        "sound_transit_high",
        "Lynnwood Link",
        2015,
        1700,
        ST + "lynnwood-link-light-rail-extension-completes-environmental",
        "$1.5 billion to $1.7 billion",
        "Early estimate",
    ),
    (
        "sound_transit_low",
        "Lynnwood Link",
        2016,
        1500,
        ST + "lynnwood-link-moves-final-design",
        "$1.5 to $1.7 billion",
        "Design",
    ),
    (
        "sound_transit_high",
        "Lynnwood Link",
        2016,
        1700,
        ST + "lynnwood-link-moves-final-design",
        "$1.5 to $1.7 billion",
        "Design",
    ),
    (
        "sound_transit_cost",
        "Lynnwood Link with supporting vehicles and facility",
        2016,
        2300,
        ST + "lynnwood-link-moves-final-design",
        "total project cost to approximately $2.3 billion",
        "Including 34 cars and part of a maintenance facility",
    ),
    (
        "sound_transit_budget",
        "Lynnwood Link",
        2019,
        2900,
        ST + "sound-transit-breaks-ground-lynnwood-link-extension",
        "$2.9 billion project budget",
        "Groundbreaking",
    ),
    (
        "sound_transit_budget",
        "Lynnwood Link",
        2020,
        2900,
        ST + "construction-progress-marks-anniversary-lynnwood-link",
        "$2.9 billion project budget",
        "Construction",
    ),
    (
        "sound_transit_budget",
        "Lynnwood Link",
        2021,
        3100,
        ST + "construction-lynnwood-link-extension-reaches-fifty-percent",
        "$3.1 billion project budget",
        "Construction",
    ),
    (
        "sound_transit_budget",
        "Lynnwood Link",
        2024,
        3100,
        ST + "light-rail-to-lynnwood-opens",
        "$3.1 billion project budget",
        "Opened 2024-08-30",
    ),
    (
        "sound_transit_budget",
        "Federal Way Link",
        2020,
        3100,
        ST + "sound-transit-breaks-ground-federal-way-link-extension",
        "$3.1 billion light rail project",
        "Groundbreaking",
    ),
    (
        "sound_transit_budget",
        "Federal Way Link",
        2021,
        3100,
        ST + "construction-federal-way-link-extensions-first-elevated",
        "$3.1 billion project",
        "Construction",
    ),
    (
        "sound_transit_low",
        "West Seattle Link",
        2024,
        6700,
        ST + "sound-transit-board-selects-final-west-seattle-link",
        "$6.7 and $7.1 billion",
        "Alternative selection",
    ),
    (
        "sound_transit_high",
        "West Seattle Link",
        2024,
        7100,
        ST + "sound-transit-board-selects-final-west-seattle-link",
        "$6.7 and $7.1 billion",
        "Alternative selection",
    ),
]


def checked(pages):
    for measure, title, year, millions, url, phrase, status in CITATIONS:
        text = html.unescape(re.sub("<[^>]*>", " ", pages[url].decode()))
        if phrase not in " ".join(text.split()) or (
            url.startswith(ST) and f'datetime="{year}-' not in pages[url].decode()
        ):
            raise ValueError(f"Recheck {phrase} in {url}")
        record = dict(
            measure=measure,
            title=title,
            year=year,
            dollars=round(millions * 1e6),
            url=url,
            status=status,
        )
        if measure == "wsdot_completion":
            record.update(
                pin=title.split("(")[-1].rstrip(")"),
                county="King",
                operational_date=status.split()[-1],
            )
        yield record
