import unittest

from check_tracked import findings


class TrackedChecks(unittest.TestCase):
    def test_sensitive_values_report_only_the_rule_and_line(self):
        examples = [
            ("local path", "/" + "Users/sample/project"),
            ("local path", "C:" + r"\Users\sample\project"),
            ("local path", "/" + "tmp/result"),
            ("agent directory", "." + "codex/settings"),
            ("email", "example" + "@mail.invalid"),
            ("key or token", "ghp_" + "x" * 32),
            ("credential", "api_key=" + "x" * 24),
            ("private share", "https://figshare.com/" + "s/sample"),
            ("private share", "https://ndownloader.figshare.com/files/1?" + "private_link=sample"),
        ]
        for rule, sample in examples:
            with self.subTest(rule=rule):
                self.assertEqual(list(findings("safe\n" + sample)), [(rule, 2)])

    def test_public_and_fixture_strings(self):
        for sample in ["person@example.org", "/home/example.webp", "hf_xet-1.0.whl",
                       "https://figshare.com/articles/1", "process.env.API_KEY"]:
            self.assertFalse(list(findings(sample)))


if __name__ == "__main__":
    unittest.main()
