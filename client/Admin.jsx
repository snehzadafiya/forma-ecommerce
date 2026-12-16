import { useState } from "react";
import {
  money,
  picture,
  Order,
  Empty,
  Search,
  PackageCheck,
  Icon,
  RefreshCw,
} from "./ui";
function InventoryRow({ product: p, update, busy }) {
  const [price, setPrice] = useState(String(p.price)),
    [stock, setStock] = useState(String(p.stock));
  const dirty = +price !== p.price || +stock !== p.stock;
  return (
    <form
      className="inventory-row"
      onSubmit={(e) => {
        e.preventDefault();
        update("admin/product", {
          id: p.id,
          price: +price,
          stock: +stock,
          oldPrice: p.price,
          oldStock: p.stock,
        });
      }}
    >
      <div className="line">
        <img src={picture(p)} alt="" />
        <span>
          {p.name}
          <small>{p.color}</small>
        </span>
      </div>
      <label>
        <span>Price (₹)</span>
        <input
          aria-label={p.name + " price"}
          type="number"
          min="50"
          max="999999"
          required
          value={price}
          onChange={(e) => setPrice(e.target.value)}
        />
      </label>
      <label>
        <span>Stock</span>
        <input
          aria-label={p.name + " stock"}
          type="number"
          min="0"
          max="9999"
          required
          value={stock}
          onChange={(e) => setStock(e.target.value)}
        />
      </label>
      <button className="secondary" disabled={!dirty || busy}>
        Save
      </button>
    </form>
  );
}
export default function Admin({
  products,
  orders,
  update,
  busy,
  refresh,
  mode,
}) {
  const [tab, setTab] = useState("Orders"),
    [term, setTerm] = useState("");
  const confirmed = orders.filter((o) => ["paid", "demo"].includes(o.payment));
  const revenue = confirmed.reduce((s, o) => s + o.total, 0);
  const low = products.filter((p) => p.stock <= 5);
  const visible = products.filter(
    (p) =>
      p.name.toLowerCase().includes(term.toLowerCase()) &&
      (tab !== "Low stock" || p.stock <= 5),
  );
  return (
    <section className="admin page">
      <div className="between">
        <h1>Store dashboard</h1>
        <Icon label="Refresh store" disabled={busy} onClick={refresh}>
          <RefreshCw size={21} />
        </Icon>
      </div>
      <p className="muted">
        {mode.stripe
          ? "Stripe test mode. All values are in INR."
          : "Demo checkout is enabled. No money is collected."}
      </p>
      <div className="metrics">
        {[
          [mode.stripe ? "Order value" : "Demo order value", money(revenue)],
          ["Orders", confirmed.length],
          ["Products", products.length],
          ["Low stock", low.length],
        ].map(([l, n]) => (
          <div key={l}>
            <p>{l}</p>
            <h2>{n}</h2>
          </div>
        ))}
      </div>
      <div className="tabs">
        {["Orders", "Inventory", "Low stock"].map((name) => (
          <button
            key={name}
            aria-pressed={name === tab}
            onClick={() => {
              setTab(name);
              setTerm("");
            }}
          >
            {name}
          </button>
        ))}
      </div>
      {tab === "Orders" ? (
        orders.length ? (
          <div className="orders">
            {orders.map((o) => (
              <Order
                key={o.id}
                order={o}
                busy={busy}
                advance={(id, status) => update("admin/status", { id, status })}
              />
            ))}
          </div>
        ) : (
          <Empty
            symbol={<PackageCheck />}
            title="No orders yet"
            detail="New orders will appear here after checkout."
          />
        )
      ) : (
        <>
          <label className="search-field">
            <Search size={20} />
            <input
              placeholder="Find a product"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
          </label>
          <div className="inventory-row head">
            <span>Product</span>
            <span>Price (₹)</span>
            <span>Stock</span>
            <span />
          </div>
          {visible.map((p) => (
            <InventoryRow
              key={p.id + "-" + p.stock + "-" + p.price}
              product={p}
              update={update}
              busy={busy}
            />
          ))}
          {!visible.length && <p className="empty">No matching inventory.</p>}
        </>
      )}
    </section>
  );
}
