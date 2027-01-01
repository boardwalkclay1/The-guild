export const $ = (selector) => document.querySelector(selector);

// Builds DOM nodes. Strings are always inserted as text, never as HTML.
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

export async function api(path, method = "GET", body) {
  const response = await fetch(`/api/${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) location.href = "/pages/login";
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}

let toastTimer;
export function toast(message) {
  let box = $("#toast");
  if (!box) box = document.body.appendChild(el("div", { id: "toast", role: "status" }));
  box.textContent = message;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, 4000);
}

// Wraps an event handler so failures are shown instead of silently lost.
export const act = (fn) => async (event) => {
  event?.preventDefault();
  try {
    await fn(event);
  } catch (error) {
    toast(error.message);
  }
};

export async function logout() {
  await api("logout", "POST", {});
  location.href = "/";
}

export function tabs(nav, views) {
  const show = async (name) => {
    for (const button of nav.children) button.classList.toggle("on", button.textContent === name);
    try {
      await views[name]();
    } catch (error) {
      toast(error.message);
    }
  };
  nav.replaceChildren(...Object.keys(views).map((name) => el("button", { onclick: () => show(name) }, name)));
  return show;
}

export const meter = (value, max) => el("div", { className: "meter" },
  el("i", { style: `width:${max ? Math.min(100, (value / max) * 100) : 0}%` }));

export const SETUPS = {
  rise: "Going up to a target",
  drop: "Going down to a target",
  rise_reverse: "Up to a level, then reverse down",
  drop_reverse: "Down to a level, then reverse up",
  breakout: "Breakout above a level",
  breakdown: "Breakdown below a level",
  watch: "Just watching",
};
export const STATUSES = { watching: "Watching", triggered: "In play", hit: "Target hit", invalid: "Invalidated" };

const money = (n) => `$${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
const PLANS = {
  rise: (t) => `Looking for it to climb to ${money(t.target)}.`,
  drop: (t) => `Looking for it to fall to ${money(t.target)}.`,
  rise_reverse: (t) => `Looking for it to push up to ${money(t.target)}, then reverse down${t.then_target ? ` toward ${money(t.then_target)}` : ""}.`,
  drop_reverse: (t) => `Looking for it to drop to ${money(t.target)}, then reverse up${t.then_target ? ` toward ${money(t.then_target)}` : ""}.`,
  breakout: (t) => `Looking for a break above ${money(t.target)}.`,
  breakdown: (t) => `Looking for a break below ${money(t.target)}.`,
  watch: (t) => `Watching it${t.target ? ` around ${money(t.target)}` : ""}.`,
};

export const niceDate = (ymd) => new Date(`${ymd}T12:00:00`).toLocaleDateString(undefined,
  { weekday: "long", month: "short", day: "numeric", year: "numeric" });

export function tradeCard(trade, ...extra) {
  return el("article", { className: "card" },
    el("div", { className: "row" }, el("h2", {}, trade.ticker),
      el("span", { className: `badge ${trade.status}` }, STATUSES[trade.status])),
    el("div", { className: "muted" }, `For ${niceDate(trade.watch_date)}`),
    el("p", { className: "plan" }, PLANS[trade.setup](trade)),
    el("p", { className: "pre" }, trade.description),
    trade.has_photo ? el("img", { className: "chart", src: `/api/trades/${trade.id}/photo`, alt: `${trade.ticker} marked chart`, loading: "lazy" }) : null,
    ...extra,
  );
}
