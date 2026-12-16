import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { rank } from "../shared/rank.js";
import catalog from "../shared/catalog.json";
import Admin from "./Admin";
import {
  Logo,
  Hero,
  Products,
  ProductDetail,
  Order,
  Icon,
  Stepper,
  Empty,
  Panel,
  Spark,
  categories,
  money,
  picture,
  shortId,
  ShoppingBag,
  Search,
  UserRound,
  Menu,
  Heart,
  ChevronDown,
  ChevronRight,
  Plus,
  Check,
  Truck,
  Trash2,
  PackageCheck,
  LockKeyhole,
  ShieldCheck,
  Info,
} from "./ui";
import "./style.css";
import "./responsive.css";

async function api(path, body) {
  const resp = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const data = await resp
    .json()
    .catch(() => ({ error: "Store unavailable. Please try again." }));
  if (!resp.ok)
    throw Object.assign(new Error(data.error || "Please try again."), {
      status: resp.status,
    });
  return data;
}
const blank = () => ({ cart: {}, saved: [], views: [] });
function guest() {
  try {
    return JSON.parse(localStorage.getItem("forma-guest")) || blank();
  } catch {
    return blank();
  }
}
function merge(server, local) {
  return {
    saved: [...new Set([...local.saved, ...server.saved])],
    cart: { ...server.cart, ...local.cart },
    views: [...server.views, ...local.views].slice(-24),
  };
}
const pages = [
  "Shop all",
  "New arrivals",
  "Best sellers",
  "For you",
  "Saved",
  "Search",
  "Dashboard",
  ...categories,
];
const locationPage = () =>
  pages.find(
    (p) => "#" + p.toLowerCase().replaceAll(" ", "-") === location.hash,
  ) || "Store";
function App() {
  const [data, setData] = useState({
      products: catalog,
      user: null,
      orders: [],
    }),
    [profile, setProfile] = useState(guest),
    [page, setPage] = useState(locationPage),
    [panel, show] = useState(""),
    [menu, setMenu] = useState(false),
    [term, query] = useState(""),
    [sort, setSort] = useState("Featured"),
    [filter, setFilter] = useState("All"),
    [busy, pending] = useState(false),
    [toast, notify] = useState(""),
    [error, fail] = useState(""),
    [ready, setReady] = useState(false),
    [adminOrders, setAdmin] = useState(null),
    [returnTo, resume] = useState(""),
    [confirmation, confirmOrder] = useState(null);
  const { products, user, orders } = data;
  const timer = useRef(),
    queue = useRef(Promise.resolve()),
    requestId = useRef(null),
    nav = useRef(),
    input = useRef();
  const lookup = (id) => products.find((p) => p.id === +id),
    viewed = typeof panel === "number" ? lookup(panel) : null;
  const cart = Object.entries(profile.cart).map(([id, qty]) => ({
    ...lookup(id),
    qty,
  }));
  const count = cart.reduce((a, p) => a + p.qty, 0),
    total = cart.reduce((a, p) => a + p.price * p.qty, 0);
  const purchased = orders
    .filter((o) => ["paid", "demo"].includes(o.payment))
    .flatMap((o) => o.items.map((i) => i.id));
  const ranking = rank(products, { ...profile, purchased }),
    picks = ranking.map((r) => lookup(r.id)),
    reasons = Object.fromEntries(ranking.map((r) => [r.id, r.source]));
  const alert = (text) => {
    notify(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => notify(""), 2700);
  };
  const open = (name) => {
    setMenu(false);
    fail("");
    show(name);
  };
  const close = () => {
    open("");
    resume("");
  };
  const go = (name) => {
    close();
    setPage(name);
    setFilter("All");
    query("");
    setSort("Featured");
    const hash =
      name === "Store" ? "" : "#" + name.toLowerCase().replaceAll(" ", "-");
    if (location.hash !== hash) history.pushState(null, "", "/" + hash);
    window.scrollTo(0, 0);
    if (name === "Search") setTimeout(() => input.current?.focus(), 50);
  };
  async function run(fn) {
    if (busy) return;
    pending(true);
    fail("");
    try {
      await fn();
    } catch (e) {
      fail(e.message);
    } finally {
      pending(false);
    }
  }
  async function refresh(mergeGuest = false) {
    await queue.current;
    let shop = await api("shop");
    let current = shop.user ? shop.profile : guest();
    if (mergeGuest && shop.user) {
      const local = guest();
      if (
        local.views.length ||
        local.saved.length ||
        Object.keys(local.cart).length
      ) {
        current = merge(current, local);
        await api("profile", current);
        localStorage.removeItem("forma-guest");
      }
    }
    setData(shop);
    setProfile(current);
    setReady(true);
    return shop;
  }
  async function loadAdmin() {
    setAdmin(await api("admin/orders", {}));
  }
  useEffect(() => {
    let active = true,
      tid;
    (async () => {
      try {
        const shop = await refresh(true);
        const params = new URLSearchParams(location.search);
        if (params.get("order") || params.get("cancel")) {
          const id = params.get("order") || params.get("cancel");
          history.replaceState(null, "", "/");
          open("Orders");
          if (params.has("order")) {
            let attempts = 0;
            const poll = async (current) => {
              if (!active) return;
              const order = current.orders.find((o) => o.id === id);
              if (order?.payment === "paid") {
                confirmOrder(order);
                open("Confirmation");
                return;
              }
              if (order?.payment === "pending" && attempts++ < 8)
                tid = setTimeout(
                  () =>
                    refresh()
                      .then(poll)
                      .catch(() => {}),
                  1800,
                );
            };
            poll(shop);
          }
        }
      } catch (e) {
        fail("We couldn’t connect to the shop. Reload to try again.");
      }
    })();
    const back = () => {
      setPage(locationPage());
      setFilter("All");
      setSort("Featured");
      query("");
      close();
    };
    const click = (e) => {
      if (!nav.current?.contains(e.target)) setMenu(false);
    };
    const esc = (e) => {
      if (e.key === "Escape") setMenu(false);
    };
    window.addEventListener("popstate", back);
    document.addEventListener("pointerdown", click);
    document.addEventListener("keydown", esc);
    return () => {
      active = false;
      clearTimeout(tid);
      window.removeEventListener("popstate", back);
      document.removeEventListener("pointerdown", click);
      document.removeEventListener("keydown", esc);
    };
  }, []);
  useEffect(() => {
    if (page === "Dashboard" && user?.admin)
      loadAdmin().catch((e) => fail(e.message));
    document.title =
      page === "Store" ? "Forma — Everyday objects" : page + " · Forma";
  }, [page, user?.email]);
  function edit(next) {
    setProfile(next);
    if (user)
      queue.current = queue.current
        .then(() => api("profile", next))
        .catch(() => {
          fail("Changes couldn’t be saved. Please try again.");
        });
    else localStorage.setItem("forma-guest", JSON.stringify(next));
  }
  function view(id) {
    if (!ready) return;
    edit({ ...profile, views: [...profile.views, id].slice(-24) });
    open(id);
  }
  function favorite(id) {
    if (!ready) return;
    const saved = profile.saved.includes(id);
    edit({
      ...profile,
      saved: saved
        ? profile.saved.filter((i) => i !== id)
        : [id, ...profile.saved],
    });
    if (!panel)
      alert(saved ? "Removed from saved" : "Saved to your favourites");
  }
  function change(id, qty) {
    const cart = { ...profile.cart };
    if (qty > 0) cart[id] = qty;
    else delete cart[id];
    requestId.current = null;
    edit({ ...profile, cart });
  }
  function add(id, qty) {
    if (!ready) return;
    const amount = (profile.cart[id] || 0) + qty;
    if (amount > Math.min(10, lookup(id).stock)) {
      open("Bag");
      fail("You’ve reached the limit for this item.");
      return;
    }
    change(id, amount);
    open("Bag");
  }
  function account() {
    open(user ? "Account" : "Sign in");
  }
  function checkout() {
    if (!user) {
      resume("Checkout");
      open("Sign in");
    } else open("Checkout");
  }
  function authenticate(action, form = {}) {
    run(async () => {
      await queue.current;
      await api("auth/" + action, form);
      const shop = await refresh(action !== "logout");
      if (action === "logout") {
        setAdmin(null);
        go("Store");
        alert("Signed out");
        return;
      }
      const destination = returnTo;
      resume("");
      if (destination) open(destination);
      else if (action === "demo") go("Dashboard");
      else {
        close();
        alert("Welcome, " + shop.user.name.split(" ")[0]);
      }
    });
  }
  function order() {
    run(async () => {
      await queue.current;
      requestId.current ??= crypto.randomUUID();
      try {
        const result = await api("checkout", {
          requestId: requestId.current,
          cart: profile.cart,
          prices: Object.fromEntries(cart.map((p) => [p.id, p.price])),
        });
        if (result.redirect) {
          location.assign(result.redirect);
          return;
        }
        requestId.current = null;
        await refresh();
        if (result.payment === "cancelled") {
          open("Bag");
          fail("The checkout expired. Please try again.");
          return;
        }
        confirmOrder(result);
        open("Confirmation");
      } catch (e) {
        if (e.status !== 503) requestId.current = null;
        if (e.status === 409) {
          await refresh();
          open("Bag");
        }
        throw e;
      }
    });
  }
  const updateAdmin = (path, body) =>
    run(async () => {
      if (path) await api(path, body);
      await refresh();
      await loadAdmin();
      if (path) alert("Store updated");
    });
  const grid = (items, why = false) => (
    <Products
      items={items}
      saved={profile.saved}
      open={view}
      favorite={favorite}
      add={add}
      lookup={lookup}
      reasons={why ? reasons : null}
    />
  );
  const collection = (title, items, destination, spark = false) => (
    <section className="collection">
      <div className="section-head">
        <h2>
          {spark && <Spark size={30} />}
          {title}
        </h2>
        <button className="view-all" onClick={() => go(destination)}>
          View all
        </button>
      </div>
      {grid(items.slice(0, 4))}
    </section>
  );
  const arrivals = products.filter((p) => p.badge === "New"),
    bests = products.filter((p) => p.badge === "Best seller");
  let list =
    page === "For you"
      ? picks
      : page === "New arrivals"
        ? arrivals
        : page === "Best sellers"
          ? bests
          : page === "Saved"
            ? profile.saved.map(lookup)
            : categories.includes(page)
              ? products.filter((p) => p.category === page)
              : products;
  if (page === "Search")
    list = list.filter((p) =>
      (p.name + " " + p.color + " " + p.category + " " + p.tags)
        .toLowerCase()
        .includes(term.toLowerCase().trim()),
    );
  if (filter !== "All") list = list.filter((p) => p.category === filter);
  if (sort !== "Featured")
    list = [...list].sort((a, b) =>
      sort === "Low" ? a.price - b.price : b.price - a.price,
    );
  const auth = panel === "Sign in" || panel === "Create account";
  const problem = error && (
    <div role="alert" className="error">
      {error}
      {!ready && <button onClick={() => location.reload()}>Reload</button>}
    </div>
  );
  const inBag = cart.some((p) => p.qty > p.stock);
  return (
    <>
      <header className="wrap">
        <div className="header-row">
          <Icon
            className="mobile-menu"
            label="Open menu"
            onClick={() => open("Menu")}
          >
            <Menu />
          </Icon>
          <Logo home={() => go("Store")} />
          <nav className="nav" ref={nav}>
            <button
              className={menu ? "active" : ""}
              onClick={() => setMenu(!menu)}
              aria-expanded={menu}
            >
              Shop <ChevronDown size={15} />
            </button>
            {menu && (
              <div className="dropdown">
                {["Shop all", ...categories].map((c) => (
                  <button key={c} onClick={() => go(c)}>
                    {c}
                    <ChevronRight size={16} />
                  </button>
                ))}
              </div>
            )}
            {["New arrivals", "Best sellers", "For you"].map((c) => (
              <button
                key={c}
                className={page === c ? "active" : ""}
                onClick={() => go(c)}
              >
                {c}
                {c === "For you" && <Spark size={16} />}
              </button>
            ))}
          </nav>
          <div className="actions">
            <Icon label="Search" onClick={() => go("Search")}>
              <Search />
            </Icon>
            <Icon
              className="account-icon"
              label={user ? "My account" : "Sign in"}
              onClick={account}
            >
              <UserRound />
            </Icon>
            <Icon
              className="saved-icon"
              label="Saved items"
              onClick={() => go("Saved")}
            >
              <Heart />
              {!!profile.saved.length && <span className="saved-dot" />}
            </Icon>
            <button
              className="bag"
              aria-label={"Shopping bag, " + count + " items"}
              onClick={() => open("Bag")}
            >
              <ShoppingBag />
              <span>Bag</span>
              <b>{count}</b>
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        {!panel && problem}
        {page === "Store" ? (
          <>
            <Hero open={view} shop={go} />
            {collection("Picked for you", picks, "For you", true)}
            {collection(
              "New arrivals",
              [...arrivals].sort(
                (a, b) =>
                  Number(picks.slice(0, 4).includes(a)) -
                  Number(picks.slice(0, 4).includes(b)),
              ),
              "New arrivals",
            )}
          </>
        ) : page === "Dashboard" ? (
          user?.admin ? (
            adminOrders ? (
              <Admin
                products={products}
                orders={adminOrders}
                update={updateAdmin}
                refresh={() => updateAdmin()}
                busy={busy}
                mode={data}
              />
            ) : (
              <p className="empty">Loading orders…</p>
            )
          ) : (
            <Empty
              symbol={<LockKeyhole />}
              title="Administrator access"
              detail="Sign in with a store manager account."
              label={user ? "My account" : "Sign in"}
              action={account}
            />
          )
        ) : (
          <section className="page">
            <div className="page-title">
              <h1>
                {page === "For you" && <Spark size={38} />}
                {page === "Saved" ? "Saved items" : page}
              </h1>
              {page === "For you" && (
                <button
                  className="text-link"
                  onClick={() => open("Your recommendations")}
                >
                  <Info size={16} /> How it works
                </button>
              )}
            </div>
            {page === "Search" && (
              <label className="search-field">
                <Search size={22} />
                <input
                  type="search"
                  placeholder="Search products, colours and categories"
                  ref={input}
                  autoFocus
                  value={term}
                  onChange={(e) => query(e.target.value)}
                />
              </label>
            )}
            {page === "For you" && (
              <p className="muted">
                {Object.values(reasons).some(Boolean)
                  ? "Based on what you’ve viewed, saved and added to your bag."
                  : "Explore the collection to personalise these picks."}
              </p>
            )}
            <div className="filters">
              <div className="tabs">
                {!categories.includes(page) ? (
                  ["All", ...categories].map((c) => (
                    <button
                      key={c}
                      aria-pressed={filter === c}
                      onClick={() => setFilter(c)}
                    >
                      {c}
                    </button>
                  ))
                ) : (
                  <button onClick={() => go("Shop all")}>Shop all</button>
                )}
              </div>
              <label className="sort">
                <select
                  aria-label="Sort products"
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                >
                  <option value="Featured">Featured</option>
                  <option value="Low">Price low to high</option>
                  <option value="High">Price high to low</option>
                </select>
                <ChevronDown size={16} />
              </label>
            </div>
            {list.length ? (
              grid(list, page === "For you")
            ) : (
              <Empty
                symbol={page === "Saved" ? <Heart /> : <Search />}
                title={
                  page === "Saved" && !profile.saved.length
                    ? "No saved items yet"
                    : "No matching products"
                }
                detail={
                  page === "Saved" && !profile.saved.length
                    ? "Tap a heart to save a product here."
                    : "Try another category or search term."
                }
                action={() => go("Shop all")}
                label="Shop all"
              />
            )}
          </section>
        )}
      </main>
      <footer>
        <div className="wrap">
          <Logo home={() => go("Store")} />
          <div className="footer-nav">
            <button onClick={() => go("Shop all")}>Shop all</button>
            <button onClick={() => go("For you")}>For you</button>
            <button onClick={account}>My account</button>
            {(user?.admin || data.demoAdmin) && (
              <button
                onClick={() =>
                  user?.admin ? go("Dashboard") : open("Demo dashboard")
                }
              >
                Admin dashboard
              </button>
            )}
          </div>
          <span>© 2026 Forma</span>
        </div>
      </footer>
      {toast && !panel && (
        <div role="status" className="toast">
          <Check size={17} />
          {toast}
        </div>
      )}
      {panel && (
        <Panel
          key={panel}
          title={
            viewed
              ? viewed.name
              : panel === "Bag"
                ? "Shopping bag (" + count + ")"
                : panel === "Confirmation"
                  ? "Order confirmed"
                  : panel
          }
          onClose={close}
          wide={!!viewed}
          drawer={["Menu", "Bag", "Account", "Orders", "Checkout"].includes(
            panel,
          )}
        >
          {problem}
          {panel === "Menu" && (
            <div className="mobile-links">
              {[
                "Shop all",
                "New arrivals",
                "Best sellers",
                "For you",
                "Saved",
                ...categories,
              ].map((c) => (
                <button key={c} onClick={() => go(c)}>
                  {c}
                  <ChevronRight size={18} />
                </button>
              ))}
              <button onClick={account}>
                My account
                <UserRound size={20} />
              </button>
            </div>
          )}
          {viewed && (
            <ProductDetail
              p={viewed}
              profile={profile}
              add={add}
              favorite={favorite}
              open={view}
              related={rank(products, { views: [viewed.id] })
                .filter((r) => r.id !== viewed.id)
                .slice(0, 3)
                .map((r) => lookup(r.id))}
            />
          )}
          {panel === "Your recommendations" && (
            <div className="copy">
              <p>
                Forma compares each product’s category, colour and design
                features with items you’ve explored. Purchases, bag additions
                and saves carry more weight than a quick look.
              </p>
              <p>
                Recent views count more than older ones. When you’re new here,
                we start with a selection from our catalogue.
              </p>
              <button
                className="secondary full"
                onClick={() => {
                  edit({ ...profile, views: [] });
                  close();
                  alert("Browsing history cleared");
                }}
              >
                Clear browsing history
              </button>
            </div>
          )}
          {panel === "Bag" &&
            (!count ? (
              <Empty
                symbol={<ShoppingBag />}
                title="Your bag is empty"
                detail="Find something for your everyday."
                label="Explore the shop"
                action={() => go("Shop all")}
              />
            ) : (
              <>
                <div className="bag-list">
                  {cart.map((p) => (
                    <div key={p.id} className="bag-row">
                      <button onClick={() => view(p.id)}>
                        <img src={picture(p)} alt={p.name} />
                      </button>
                      <div>
                        <div className="between">
                          <h3>{p.name}</h3>
                          <b>{money(p.price * p.qty)}</b>
                        </div>
                        <p>
                          {p.color}
                          {p.stock < p.qty && (
                            <span className="danger">
                              {" "}
                              · Only {p.stock} left
                            </span>
                          )}
                        </p>
                        <div className="between">
                          <Stepper
                            qty={p.qty}
                            max={Math.min(10, p.stock)}
                            name={p.name}
                            onChange={(q) => change(p.id, q)}
                          />
                          <Icon
                            label={"Remove " + p.name}
                            onClick={() => change(p.id, 0)}
                          >
                            <Trash2 size={18} />
                          </Icon>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="bag-bottom">
                  <div className="between">
                    <span>Delivery</span>
                    <b>Free</b>
                  </div>
                  <div className="between total">
                    <span>Subtotal</span>
                    <b>{money(total)}</b>
                  </div>
                  <button
                    className="primary full"
                    disabled={busy || inBag}
                    onClick={checkout}
                  >
                    Checkout
                  </button>
                  <button className="text-link centered" onClick={close}>
                    Continue shopping
                  </button>
                </div>
              </>
            ))}
          {auth && (
            <form
              className="auth"
              onSubmit={(e) => {
                e.preventDefault();
                authenticate(
                  panel === "Sign in" ? "login" : "register",
                  Object.fromEntries(new FormData(e.target)),
                );
              }}
            >
              <p className="muted">
                {returnTo
                  ? "Sign in to complete your order. Your bag will be waiting."
                  : panel === "Sign in"
                    ? "Access your saved items, bag and orders."
                    : "Save your favourites and track every order."}
              </p>
              {panel === "Create account" && (
                <label>
                  Full name
                  <input
                    name="name"
                    required
                    minLength={2}
                    maxLength={60}
                    autoComplete="name"
                    placeholder="Your name"
                  />
                </label>
              )}
              <label>
                Email address
                <input
                  name="email"
                  required
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                />
              </label>
              <label>
                Password
                <input
                  name="password"
                  required
                  type="password"
                  minLength={8}
                  maxLength={128}
                  placeholder="At least 8 characters"
                  autoComplete={
                    panel === "Sign in" ? "current-password" : "new-password"
                  }
                />
              </label>
              <button className="primary full" disabled={busy}>
                {busy ? "Please wait…" : panel}
              </button>
              <button
                type="button"
                className="text-link centered"
                onClick={() =>
                  open(panel === "Sign in" ? "Create account" : "Sign in")
                }
              >
                {panel === "Sign in"
                  ? "Create an account"
                  : "Already registered? Sign in"}
              </button>
              {data.demoAdmin && (
                <button
                  type="button"
                  className="secondary full"
                  disabled={busy}
                  onClick={() => authenticate("demo")}
                >
                  Try the demo admin account
                </button>
              )}
            </form>
          )}
          {panel === "Account" && user && (
            <>
              <div className="identity">
                <UserRound />
                <div>
                  <h3>{user.name}</h3>
                  <p>{user.email}</p>
                </div>
              </div>
              <div className="mobile-links">
                <button onClick={() => open("Orders")}>
                  My orders ({orders.length})<PackageCheck size={20} />
                </button>
                <button onClick={() => go("Saved")}>
                  Saved items ({profile.saved.length})<Heart size={20} />
                </button>
                <button onClick={() => go("For you")}>
                  For you
                  <Spark size={20} />
                </button>
                {user.admin && (
                  <button onClick={() => go("Dashboard")}>
                    Admin dashboard
                    <ShieldCheck size={20} />
                  </button>
                )}
              </div>
              <button
                disabled={busy}
                className="text-link centered"
                onClick={() => authenticate("logout")}
              >
                Sign out
              </button>
            </>
          )}
          {panel === "Demo dashboard" && (
            <div className="copy">
              <p>
                Switch to the local store manager account to edit inventory and
                fulfil orders. You can sign back into your shopper account at
                any time.
              </p>
              <button
                className="primary full"
                disabled={busy}
                onClick={() => authenticate("demo")}
              >
                Open demo dashboard
              </button>
            </div>
          )}
          {panel === "Orders" &&
            (orders.length ? (
              orders.map((o) => <Order key={o.id} order={o} />)
            ) : (
              <Empty
                symbol={<PackageCheck />}
                title="No orders yet"
                detail="Your purchases and delivery updates will appear here."
                label="Start shopping"
                action={() => go("Shop all")}
              />
            ))}
          {panel === "Checkout" && (
            <>
              <div className="notice">
                <ShieldCheck />
                <div>
                  <h3>
                    {data.stripe ? "Stripe test checkout" : "Demo checkout"}
                  </h3>
                  <p>
                    {data.stripe
                      ? "Use a Stripe test card on the secure payment page."
                      : "This creates a sample order. No payment is taken and nothing will be shipped."}
                  </p>
                </div>
              </div>
              <div className="checkout-list">
                <h3>Order summary</h3>
                {cart.map((p) => (
                  <div className="line" key={p.id}>
                    <img src={picture(p)} alt="" />
                    <span>
                      {p.name} × {p.qty}
                    </span>
                    <b>{money(p.price * p.qty)}</b>
                  </div>
                ))}
              </div>
              <div className="bag-bottom">
                <div className="between">
                  <span>Delivery</span>
                  <b>Free</b>
                </div>
                <div className="between total">
                  <span>Total</span>
                  <b>{money(total)}</b>
                </div>
                <button
                  className="primary full"
                  disabled={busy || !count || inBag}
                  onClick={order}
                >
                  {busy
                    ? "Processing…"
                    : data.stripe
                      ? "Continue to Stripe"
                      : "Place demo order"}
                </button>
                <button
                  className="text-link centered"
                  onClick={() => open("Bag")}
                >
                  Back to bag
                </button>
              </div>
            </>
          )}
          {panel === "Confirmation" && confirmation && (
            <Empty
              symbol={<PackageCheck />}
              title={"Thank you, " + user.name.split(" ")[0] + "!"}
              detail={
                "Order " +
                shortId(confirmation.id) +
                " · " +
                money(confirmation.total) +
                (confirmation.payment === "demo"
                  ? " · No payment was taken."
                  : " · Stripe test payment confirmed.")
              }
              action={() => open("Orders")}
              label="View my orders"
            />
          )}
        </Panel>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
