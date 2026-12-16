"""Fit a small content-based recommender. No network calls or Python packages."""
from collections import Counter
from math import log, sqrt
from pathlib import Path
import json
import re

ROOT = Path(__file__).resolve().parents[1]


def features(product):
    terms = re.findall(r"[a-z0-9]+", product["tags"].lower())
    counts = Counter(terms)
    # Words repeated in the display name are stronger evidence of product type.
    for term in set(re.findall(r"[a-z]+", product["name"].lower())) & set(terms):
        counts[term] += 1
    counts["category:" + product["category"]] += 3
    counts["color:" + product["color"]] += 1
    return counts


def train(products):
    documents = [features(p) for p in products]
    df = Counter(term for doc in documents for term in doc)
    vectors = []
    for doc in documents:
        weights = {t: (1 + log(n)) * (1 + log((len(documents)+1)/(df[t]+1)))
                   for t, n in doc.items()}
        # Colour can break a tie, but silver electronics need not be substitutes.
        for key in weights:
            if key.startswith("color:"):
                weights[key] *= 0.3
        length = sqrt(sum(x*x for x in weights.values()))
        vectors.append({t: w / length for t, w in weights.items()})
    return {
        str(p["id"]): {
            str(q["id"]): round(sum(w * b.get(t, 0) for t, w in a.items()), 6)
            for q, b in zip(products, vectors)}
        for p, a in zip(products, vectors)
    }


if __name__ == "__main__":
    catalog = json.loads((ROOT / "shared/catalog.json").read_text("utf-8"))
    matrix = train(catalog)
    out = ROOT / "shared/similarity.json"
    out.write_text(json.dumps(matrix, indent=2) + "\n", encoding="utf-8")
    print(f"Trained {len(matrix)} product vectors and wrote {out.name}")

