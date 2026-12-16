import { useState, useRef, useEffect } from "react";
import {
  X,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Heart,
  Plus,
  Minus,
  ShoppingBag,
  Search,
  UserRound,
  Menu,
  Check,
  SlidersHorizontal,
  ArrowUpRight,
  PackageCheck,
  ShieldCheck,
  Truck,
  AudioLines,
  Headphones,
  Info,
  Trash2,
  LockKeyhole,
  RefreshCw,
} from "lucide-react";
export {
  X,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Heart,
  Plus,
  Minus,
  ShoppingBag,
  Search,
  UserRound,
  Menu,
  Check,
  SlidersHorizontal,
  ArrowUpRight,
  PackageCheck,
  ShieldCheck,
  Truck,
  AudioLines,
  Headphones,
  Info,
  Trash2,
  LockKeyhole,
  RefreshCw,
};
export const categories = ["Audio", "Tech", "Home", "Carry", "Accessories"];
export const money = (n) => "₹" + n.toLocaleString("en-IN");
export const picture = (p) => "/" + p.id + ".webp";
export const shortId = (id) => "#" + id.slice(0, 8).toUpperCase();
export function Spark({ size = 23 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M11.5 3C12.8 11.6 14.4 13.8 22.3 15.5Q22.9 15.8 22.3 16.1C14.4 17.7 12.8 20 11.5 27Q11.2 27.7 10.9 27C9.5 20 8.2 17.7.8 16.1Q0 15.8.8 15.5C8.2 13.8 9.5 11.6 10.9 3Q11.2 2.2 11.5 3M22 0C22.7 4.3 23.5 5.3 27.6 6.1Q28.2 6.4 27.6 6.6C23.4 7.4 22.7 8.3 22 12.3Q21.8 12.9 21.5 12.3C20.7 8.3 20 7.4 16.1 6.6Q15.5 6.4 16.1 6.1C20 5.3 20.7 4.3 21.5 0Z" />
    </svg>
  );
}
export function Logo({ home }) {
  return (
    <button className="logo" onClick={home} aria-label="Forma home">
      <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
        <path d="M9 2H36L31 11H4ZM4 14H28L23 23H0ZM4 26H16L11 35H0Z" />
      </svg>
      Forma
    </button>
  );
}
export function Icon({ label, children, className = "", ...props }) {
  return (
    <button
      aria-label={label}
      title={label}
      className={"icon " + className}
      {...props}
    >
      {children}
    </button>
  );
}
export function Panel({
  children,
  title,
  onClose,
  wide = false,
  drawer = false,
}) {
  const ref = useRef(null);
  useEffect(() => {
    const node = ref.current;
    const before = document.activeElement;
    node.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
      node.close();
      before?.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={drawer ? "drawer" : wide ? "wide" : ""}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) {
          const r = ref.current.getBoundingClientRect();
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            onClose();
        }
      }}
    >
      <div className="dialog-content">
        <div className={"panel-top " + (wide ? "floating" : "")}>
          <h2>{wide ? null : title}</h2>
          <Icon className="close" label="Close" onClick={onClose}>
            <X size={21} />
          </Icon>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Stepper({ qty, onChange, max, name }) {
  return (
    <div className="stepper">
      <Icon
        label={"Decrease " + name}
        disabled={qty <= 1}
        onClick={() => onChange(qty - 1)}
      >
        <Minus size={14} />
      </Icon>
      <span>{qty}</span>
      <Icon
        label={"Increase " + name}
        disabled={qty >= max}
        onClick={() => onChange(qty + 1)}
      >
        <Plus size={14} />
      </Icon>
    </div>
  );
}
export function Empty({ symbol, title, detail, action, label }) {
  return (
    <div className="empty">
      {symbol}
      <h3>{title}</h3>
      <p>{detail}</p>
      {action && (
        <button className="primary" onClick={action}>
          {label}
        </button>
      )}
    </div>
  );
}
export function Hero({ open, shop }) {
  const [slide, set] = useState(0);
  const start = useRef(0);
  const slides = [
    {
      label: "The audio edit",
      title: ["Find your", "frequency."],
      cta: "Shop now",
      img: "/hero.webp",
      alt: "Halo headphones in brushed silver",
      act: () => open(5),
    },
    {
      label: "Home collection",
      title: ["A softer", "kind of light."],
      cta: "Shop home",
      img: "/3.webp",
      alt: "Persimmon Dome table lamp",
      act: () => shop("Home"),
    },
    {
      label: "On the move",
      title: ["Ready to", "wander."],
      cta: "Shop carry",
      img: "/4.webp",
      alt: "Sand canvas Daypack",
      act: () => shop("Carry"),
    },
  ];
  const active = slides[slide],
    step = (delta) => set((slide + 3 + delta) % 3);
  return (
    <section
      className={"hero slide" + slide}
      aria-roledescription="carousel"
      aria-label="Featured collections"
      onTouchStart={(e) => (start.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        let dx = e.changedTouches[0].clientX - start.current;
        if (Math.abs(dx) > 60) step(dx > 0 ? -1 : 1);
      }}
    >
      <button
        key={active.img}
        className="hero-photo"
        onClick={active.act}
        aria-label={active.alt}
      >
        <img src={active.img} alt={active.alt} fetchPriority="high" />
      </button>
      <div className="hero-copy" key={slide} aria-live="polite">
        <div className="kicker">
          <span />
          {active.label}
        </div>
        <h1>
          {active.title[0]}
          <br />
          {active.title[1]}
        </h1>
        <button onClick={active.act} className="primary">
          {active.cta}
        </button>
      </div>
      <div className="dots">
        {slides.map((s, i) => (
          <button
            key={s.label}
            aria-label={"Show " + s.label}
            aria-pressed={i === slide}
            onClick={() => set(i)}
          >
            <span />
          </button>
        ))}
      </div>
      <div className="slider-nav">
        <Icon label="Previous slide" onClick={() => step(-1)}>
          <ChevronLeft />
        </Icon>
        <Icon label="Next slide" onClick={() => step(1)}>
          <ChevronRight />
        </Icon>
      </div>
    </section>
  );
}
export function Products({
  items,
  saved,
  favorite,
  open,
  add,
  reasons,
  lookup,
}) {
  return (
    <div className="grid">
      {items.map((p) => (
        <article key={p.id} className="card">
          <button className="product-main" onClick={() => open(p.id)}>
            <div className="tile">
              <img
                src={picture(p)}
                alt={p.name + " in " + p.color}
                loading="lazy"
              />
              {(!p.stock || p.badge) && (
                <span className="badge">{p.stock ? p.badge : "Sold out"}</span>
              )}
            </div>
            <div className="card-name">
              <h3>{p.name}</h3>
              <b>{money(p.price)}</b>
            </div>
            <div className="meta">
              {p.category}
              <span>·</span>
              {p.color}
            </div>
          </button>
          <Icon
            label={(saved.includes(p.id) ? "Unsave " : "Save ") + p.name}
            aria-pressed={saved.includes(p.id)}
            className={"heart " + (saved.includes(p.id) ? "liked" : "")}
            onClick={() => favorite(p.id)}
          >
            <Heart size={19} />
          </Icon>
          {p.stock > 0 && (
            <Icon
              label={"Add " + p.name + " to bag"}
              className="quick"
              onClick={() => add(p.id, 1)}
            >
              <Plus size={19} />
            </Icon>
          )}
          {reasons && (
            <small className="reason">
              <Spark size={15} />
              {reasons[p.id]
                ? "Similar to " + lookup(reasons[p.id]).name
                : "From the Forma edit"}
            </small>
          )}
        </article>
      ))}
    </div>
  );
}
export function ProductDetail({ p, profile, add, favorite, open, related }) {
  const [qty, setQty] = useState(1);
  const limit = Math.max(0, Math.min(10, p.stock) - (profile.cart[p.id] || 0));
  const liked = profile.saved.includes(p.id);
  return (
    <div className="detail">
      <div className="detail-img">
        <img src={picture(p)} alt={p.name} />
      </div>
      <div className="detail-body">
        <div className="eyebrow">
          {p.category} &nbsp; / &nbsp; {p.color}
        </div>
        <h2>{p.name}</h2>
        <strong>{money(p.price)}</strong>
        <p>{p.description}</p>
        <div className="row">
          <Stepper max={limit} qty={qty} name={p.name} onChange={setQty} />
          <span className="muted">
            {p.stock ? (limit ? "In stock" : "Bag limit reached") : "Sold out"}
          </span>
        </div>
        <div className="row">
          <button
            className="primary full"
            disabled={!limit}
            onClick={() => add(p.id, qty)}
          >
            <ShoppingBag size={18} />
            Add to bag
          </button>
          <Icon
            className={"outline " + (liked ? "liked" : "")}
            label={liked ? "Remove from saved" : "Save product"}
            aria-pressed={liked}
            onClick={() => favorite(p.id)}
          >
            <Heart size={22} />
          </Icon>
        </div>
        <div className="service">
          <Truck size={18} /> Free delivery across India
        </div>
        <div className="service">
          <RefreshCw size={16} /> 14-day returns
        </div>
        <div className="related">
          <h4>Pairs well with</h4>
          <div className="row">
            {related.map((item) => (
              <button
                key={item.id}
                onClick={() => open(item.id)}
                title={item.name}
              >
                <img src={picture(item)} alt={item.name} />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
export function Order({ order, advance, busy }) {
  const next = { Placed: "Packed", Packed: "Shipped", Shipped: "Delivered" }[
    order.status
  ];
  return (
    <article className="order">
      <div className="between">
        <b>{shortId(order.id)}</b>
        <span className="status">{order.status}</span>
      </div>
      <p>
        {advance && order.customer + " · "}
        {new Date(order.time).toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
          year: "numeric",
        })}{" "}
        ·{" "}
        {order.payment === "demo"
          ? "Demo order"
          : order.payment === "paid"
            ? "Paid via Stripe"
            : order.payment === "pending"
              ? "Payment pending"
              : "Cancelled"}
      </p>
      {order.items.map((i) => (
        <div key={i.id} className="line">
          <img src={picture(i)} alt="" />
          <span>
            {i.name} × {i.qty}
          </span>
          <b>{money(i.price * i.qty)}</b>
        </div>
      ))}
      <div className="between">
        <strong>Total</strong>
        <b>{money(order.total)}</b>
      </div>
      {advance && next && (
        <button
          className="secondary full"
          disabled={busy}
          onClick={() => advance(order.id, next)}
        >
          Mark as {next.toLowerCase()}
        </button>
      )}
      {!advance && order.redirect && order.payment === "pending" && (
        <a className="secondary full" href={order.redirect}>
          Resume payment
        </a>
      )}
    </article>
  );
}
