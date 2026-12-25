"""Every council title in places/, read with the filter for private names. A failure names the entry and never the title, because everybody can read what a test says."""
import unittest

from engine import councils, registry, source


class CouncilNames(unittest.TestCase):
    def test_no_title_we_hold_may_name_a_private_person(self):
        held, found = 0, []
        for path in sorted(source.PLACES.glob("*/*/**/entries.csv")):
            place = registry.place("/".join(path.relative_to(source.PLACES).parts[:2]))
            if not place or place.kind in ("state", "country"):
                continue
            item = source.read(path.parent, figures=False)
            if councils.about_votes(item):
                held += len(item.entries)
            found += [f"{item.id} {id}: write \"{plain}\"" for id, plain in councils.named(item, item.meta.get("not_private") or ()).items()]
        self.assertGreater(held, 0)
        self.assertEqual(found, [])
