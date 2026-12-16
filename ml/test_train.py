import json
from unittest import TestCase, main
from train import ROOT, train


class ModelTests(TestCase):
    def test_model_matches_catalog(self):
        data = json.loads((ROOT / "shared/catalog.json").read_text("utf-8"))
        m = train(data)
        self.assertEqual(m, json.loads((ROOT / "shared/similarity.json").read_text("utf-8")))
        for i, row in m.items():
            self.assertEqual(row[i], 1)
            for j, score in row.items():
                self.assertEqual(m[j][i], score)
                self.assertTrue(0 <= score <= 1)

    def test_similar_objects_are_closer(self):
        m = json.loads((ROOT / "shared/similarity.json").read_text("utf-8"))
        for anchor, related, unrelated in [("5","13","3"), ("2","8","12"), ("3","15","6")]:
            self.assertGreater(m[anchor][related], m[anchor][unrelated])


if __name__ == "__main__":
    main()

