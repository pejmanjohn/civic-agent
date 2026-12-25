"""Whether yearly counts have earned "up" or "down". The rule of site/src/country/sure.ts, for the sentences on the pages.

The question box and find_data run the TypeScript one. mcp/test/meaning.test.mjs runs both on the same thousands of lists, so
they can't drift apart."""

from math import sqrt

ENOUGH = 100  # Chance alone moves a count of 100 by about 28 from one year to another. Below it, only the counts are given.
STEP = 0.05  # In a city of millions a step of 2% is more than chance, and it is still no turn.
SAME = 0.15  # Beyond this, two counts that chance can explain are neither the same nor different.
JUMP = 1.5  # Half again as many in one year, or less than half. Police departments change how they count.


NUMBERS = ("three", "four", "five", "six", "seven", "eight", "nine", "ten")


def years(n):
    """four years"""
    return f"{NUMBERS[n - 3] if 3 <= n <= 10 else n} years"


def _apart(a, b):
    """How far apart two counts are, in steps of what chance alone would do."""
    return (b - a) / sqrt(max(1, a + b))


def jump_in(years):
    """The first place in the list that people alone don't explain, or -1."""
    return next((i for i in range(1, len(years)) if years[i] > years[i - 1] * JUMP or years[i] * 2 < years[i - 1]), -1)


def _beyond(a, b):
    """More than three times what chance does, and more than a twentieth."""
    return abs(_apart(a, b)) >= 3 and abs(b / a - 1) >= STEP


def way_of_counts(years):
    """up, down, lowest, highest, same or mixed. Nothing when there is too little to say anything, or a jump."""
    if len(years) < 3 or max(years) < ENOUGH or jump_in(years) > 0:
        return ""
    first, last, low, high = years[0], years[-1], min(years), max(years)
    way = (last > first) - (last < first)
    # Memphis rose 6% once and then fell by a quarter, and that is down.
    back = any(_beyond(a, b) and ((b > a) - (b < a)) == -way and abs(b - a) * 2 >= abs(last - first) for a, b in zip(years, years[1:]))
    if _beyond(first, last) and not back:
        return "up" if way > 0 else "down"
    # Chicago's last year is the lowest of four by far, whichever year somebody compares with.
    least, most = min(years[:-1]), max(years[:-1])
    if last < least and _beyond(least, last):
        return "lowest"
    if last > most and _beyond(most, last):
        return "highest"
    if _beyond(low, high) and high / low >= 1.1:
        return "mixed"
    return "same" if abs(last / first - 1) <= SAME else ""
