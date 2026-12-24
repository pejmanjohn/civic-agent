"""Turn links people sent with the issue form into folders that hold only a link."""
from __future__ import annotations

import json
from datetime import date

from engine import check, download, github, records, registry, source


def judge(sent: dict) -> tuple[str, str]:
    """('good', the folder's address) or ('look', what a person has to settle)."""
    place = registry.place(sent["place"].strip("/ ").lower())
    record = sent["record"].strip().lower()
    record = next((r for r, name in records.NAMES.items() if record in (r, name.lower())), "")
    if place is None:
        return "look", f'"{sent["place"][:60]}" isn\'t the address of a government.'
    if not record:
        return "look", "It names no record."
    problem = download.address_problem(sent["url"])
    if problem:
        return "look", f"The link {problem}."
    if (source.PLACES / place.id / record).exists():
        return "look", f"places/{place.id}/{record}/ is already there."
    host = check._host(sent["url"])
    if not check._is_official(host, check._hosts_of(place)):
        return "look", f"{host} isn't a government address. See who links to it."
    return "good", f"{place.id}/{record}"


def run(write: bool) -> int:
    found = github.links()
    if found is None:
        print("GitHub didn't answer. Try again in a few minutes.")
        return 2
    made = 0
    for sent in found:
        verdict, says = judge(sent)
        print(f"#{sent['number']}  {verdict}: {says}" + (f"  {sent['url']}" if verdict == "good" else ""))
        if verdict == "good" and write:
            _make(says, sent["url"])
            made += 1
    if not found:
        print("Nobody has sent a link that is still open.")
    elif write:
        print(f"\nMade {made} folder{'s' * (made != 1)}. Run ./civic check --changed, open each link, then commit them together.")
    else:
        print("\nTo make a folder for each good one: ./civic links --write")
    return 0


def _make(name, url):
    place_id, _, record = name.rpartition("/")
    place = registry.place(place_id)
    folder = source.PLACES / name
    folder.mkdir(parents=True)
    what = records.NAMES[record].lower()
    meta = {"title": f"{place.name}: {what}", "publisher": place.name, "url": url, "records": [record],
            "covers": "The official page. Nobody has loaded it yet.", "leaves_out": "Everything on the page. This is only a link.",
            "retrieved": date.today().isoformat()}
    (folder / "source.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
