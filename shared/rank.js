import matrix from "./similarity.json" with { type: "json" };

// Weighted item-to-item cosine similarity. Repeated views decay with recency.
export function rank(
  products,
  { views = [], saved = [], cart = {}, purchased = [] } = {},
) {
  const weights = new Map();
  const signal = (id, strength) => {
    const key = Number(id);
    if (matrix[key]) weights.set(key, (weights.get(key) || 0) + strength);
  };
  views
    .slice(-24)
    .reverse()
    .forEach((id, i) => signal(id, 1.6 * Math.pow(0.8, i)));
  saved.forEach((id) => signal(id, 3));
  Object.keys(cart).forEach((id) => signal(id, 4));
  purchased.slice(-16).forEach((id) => signal(id, 5));
  const exclude = new Set([
    ...Object.keys(cart).map(Number),
    ...purchased,
    ...saved,
    views.at(-1),
  ]);
  const scored = products
    .filter((p) => p.stock > 0)
    .map((p, i) => {
      let score = 0,
        best = 0,
        source;
      for (const [id, weight] of weights) {
        if (id === p.id) continue;
        const contribution = weight * (matrix[id][p.id] || 0);
        score += contribution;
        if (contribution > best) {
          best = contribution;
          source = id;
        }
      }
      return { id: p.id, source, score, seen: exclude.has(p.id), index: i };
    });
  return scored.sort(
    (a, b) =>
      Number(a.seen) - Number(b.seen) || b.score - a.score || a.index - b.index,
  );
}
