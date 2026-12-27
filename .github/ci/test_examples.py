from pretend import World


class Examples(World):
    def test_checks_the_questions_again_before_listing_the_answers(self):
        self.hub.later(days=4)
        self.meta["watch"] = "These are appropriations."
        self.proof["examples"] = [dict(ask=f"Police in {period}?", measure="approved", period=period, category="Police", **({"answer": value} if value else {}))
                                  for period, value in (("FY2026", "101433245"), ("FY2027", "105117980"), ("FY2028", ""))]
        self.hub.pull(7, self.folder())
        self.assertEqual(self.checked(7), "")
        body = self.hub.last(7).partition("<details>")[0]
        self.assertIn("No answer in this record.", body)
        self.assertIn("#page=2", body)
        self.proof["examples"][0]["answer"] = "105117980"
        self.hub.pull(7, self.folder(), update=True)
        self.assertIn("Example 1", self.check(7))
