import { $, el, api, act, toast, logout, tabs, meter, tradeCard, SETUPS, STATUSES } from "./common.js";

const view = $("#view");

const field = (label, control) => el("label", {}, label, control);
const select = (options, value, props = {}) => {
  const node = el("select", props, Object.entries(options).map(([v, text]) => el("option", { value: v }, text)));
  node.value = value;
  return node;
};

/* ---------- Trades ---------- */

function nextTradingDay() {
  const date = new Date();
  do date.setDate(date.getDate() + 1); while (date.getDay() === 0 || date.getDay() === 6);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Shrinks phone photos and screenshots so they fit in the database.
async function shrinkPhoto(file) {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error("That file is not a readable image."); });
  let width = Math.min(1600, bitmap.width);
  for (;;) {
    const canvas = el("canvas", { width, height: Math.round((bitmap.height * width) / bitmap.width) });
    const context = canvas.getContext("2d");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/jpeg", 0.85);
    if (data.length < 1_100_000) return data;
    width = Math.round(width * 0.8);
  }
}

function tradeForm(trade) {
  let photo = null;
  const ticker = el("input", { required: true, maxLength: 12, value: trade?.ticker ?? "", placeholder: "SPY" });
  const setup = select(SETUPS, trade?.setup ?? "drop");
  const price = (value) => el("input", { type: "number", step: "0.01", min: "0.01", inputMode: "decimal", value: value ?? "" });
  const target = price(trade?.target);
  const thenTarget = price(trade?.then_target);
  const thenField = field("Then reverses toward (optional)", thenTarget);
  const date = el("input", { type: "date", required: true, value: trade?.watch_date ?? nextTradingDay() });
  const description = el("textarea", {
    required: true, maxLength: 3000, value: trade?.description ?? "",
    placeholder: "What exactly are we looking for? Entry trigger, levels, what cancels the idea.",
  });
  const status = select(STATUSES, trade?.status ?? "watching");
  const showPhoto = el("input", { type: "checkbox", checked: !!trade?.show_photo });
  const preview = el("img", { className: "chart", alt: "Chart preview", hidden: !trade?.has_photo });
  if (trade?.has_photo) preview.src = `/api/trades/${trade.id}/photo`;
  const file = el("input", {
    type: "file", accept: "image/*",
    onchange: act(async () => {
      photo = file.files[0] ? await shrinkPhoto(file.files[0]) : null;
      if (photo) Object.assign(preview, { src: photo, hidden: false });
    }),
  });
  const photoArea = el("div", {}, field("Chart photo with your marks", file), preview);
  const sync = () => {
    thenField.hidden = !setup.value.endsWith("_reverse");
    target.required = setup.value !== "watch";
    photoArea.hidden = !showPhoto.checked;
  };
  setup.addEventListener("change", sync);
  showPhoto.addEventListener("change", sync);
  sync();

  const submit = el("button", { className: "primary", type: "submit" }, trade ? "Save changes" : "Post to the Guild");
  return el("form", {
    className: "card",
    onsubmit: act(async () => {
      if (showPhoto.checked && !photo && !trade?.has_photo) throw new Error("Choose a photo or switch the photo off.");
      const body = {
        ticker: ticker.value, setup: setup.value, target: target.value, then_target: thenTarget.value,
        watch_date: date.value, description: description.value, status: status.value,
        show_photo: showPhoto.checked, photo: showPhoto.checked ? photo : null,
      };
      submit.disabled = true;
      try {
        await api(trade ? `admin/trades/${trade.id}` : "admin/trades", trade ? "PUT" : "POST", body);
      } finally {
        submit.disabled = false;
      }
      toast(trade ? "Trade updated." : "Posted to the Guild.");
      await trades();
    }),
  },
    el("h2", {}, trade ? `Edit ${trade.ticker}` : "Post a trade I'm watching"),
    field("Ticker", ticker), field("What I expect", setup), field("Target price", target), thenField,
    field("For trading day", date), field("Description", description),
    trade ? field("Status", status) : null,
    el("label", { className: "switch" }, showPhoto, "Show a chart photo"),
    photoArea,
    el("div", { className: "row", style: "margin-top:16px" }, submit,
      trade ? el("button", { type: "button", onclick: act(trades) }, "Cancel") : null),
  );
}

async function trades(editing) {
  const list = await api("trades");
  view.replaceChildren(tradeForm(editing), ...list.map((t) => tradeCard(t,
    el("div", { className: "row", style: "margin-top:12px" },
      el("button", { onclick: act(async () => { await trades(t); window.scrollTo(0, 0); }) }, "Edit / update status"),
      el("button", {
        className: "danger",
        onclick: act(async () => {
          if (!confirm(`Delete the ${t.ticker} post?`)) return;
          await api(`admin/trades/${t.id}`, "DELETE");
          await trades();
        }),
      }, "Delete"),
      t.has_photo && !t.show_photo ? el("span", { className: "muted" }, "Photo hidden from students") : null),
  )));
}

/* ---------- Students ---------- */

async function students() {
  const list = await api("admin/students");
  const active = list.filter((s) => s.status === "active");
  const pending = list.filter((s) => s.status === "pending").length;
  const average = active.length ? Math.round(active.reduce((sum, s) => sum + s.xp, 0) / active.length) : 0;
  const search = el("input", { type: "search", placeholder: "Search students" });
  const body = el("tbody");

  const update = (student, change, message) => act(async () => {
    await api(`admin/students/${student.id}`, "PUT", change);
    toast(message);
    await students();
  });

  const draw = () => {
    const needle = search.value.toLowerCase();
    const shown = list.filter((s) => `${s.name} ${s.username}`.toLowerCase().includes(needle))
      .sort((a, b) => (b.status === "pending") - (a.status === "pending") || b.xp - a.xp);
    body.replaceChildren(...shown.map((s) => el("tr", {},
      el("td", {}, el("strong", {}, s.name), el("div", { className: "muted" }, s.username),
        el("span", { className: `badge ${s.status}` }, s.status)),
      el("td", {}, `${s.xp} XP · ${s.rank}`, meter(s.xp, 200),
        el("details", {}, el("summary", {}, `${s.trials.length} trials taken`),
          s.trials.map((t) => el("div", { className: "muted" },
            `${t.title}: ${t.correct}/${t.total}, ${t.earned} XP, ${t.attempts} attempt(s)`)))),
      el("td", {}, s.last_seen ? new Date(s.last_seen).toLocaleString() : "Never",
        el("div", { className: "muted" }, `Joined ${new Date(s.created_at).toLocaleDateString()}`)),
      el("td", {}, el("div", { className: "row" },
        s.status === "active"
          ? el("button", { onclick: update(s, { status: "suspended" }, "Suspended.") }, "Suspend")
          : el("button", { className: "primary", onclick: update(s, { status: "active" }, "Approved.") }, "Approve"),
        el("button", {
          onclick: act(async () => {
            const password = prompt(`New password for ${s.name} (8+ characters)`);
            if (password) await update(s, { password }, "Password reset.")();
          }),
        }, "Reset password"),
        el("button", {
          className: "danger",
          onclick: act(async () => {
            if (!confirm(`Permanently remove ${s.name} and their XP?`)) return;
            await api(`admin/students/${s.id}`, "DELETE");
            await students();
          }),
        }, "Remove"),
      )),
    )));
  };
  search.addEventListener("input", draw);
  draw();

  const name = el("input", { required: true, maxLength: 60 });
  const username = el("input", { required: true, maxLength: 100, autocomplete: "off" });
  const password = el("input", { required: true, minLength: 8, autocomplete: "new-password" });

  view.replaceChildren(
    el("section", { className: "card" },
      el("h2", {}, "Your Students"),
      el("p", {}, `${active.length} active · ${pending} awaiting approval · ${average} average XP`),
      el("p", { className: "muted" }, "Approve a new student once you have confirmed their payment."),
      search,
      el("div", { className: "scroll" }, el("table", {},
        el("thead", {}, el("tr", {}, ["Student", "XP & Rank", "Last seen", "Actions"].map((h) => el("th", {}, h)))),
        body)),
    ),
    el("form", {
      className: "card",
      onsubmit: act(async () => {
        await api("admin/students", "POST", { name: name.value, username: username.value, password: password.value });
        toast("Student added.");
        await students();
      }),
    },
      el("h2", {}, "Add a student"),
      field("Name", name), field("Username or email", username), field("Temporary password", password),
      el("button", { className: "primary", type: "submit", style: "margin-top:14px" }, "Add student"),
    ),
  );
}

/* ---------- Quizzes ---------- */

let questionGroup = 0;

function questionEditor(question = { q: "", options: ["", "", "", ""], answer: 0, why: "" }) {
  const group = `answer-${++questionGroup}`;
  const prompt_ = el("input", { required: true, maxLength: 500, value: question.q });
  const why = el("input", { maxLength: 500, value: question.why });
  const options = Array.from({ length: Math.max(4, question.options.length) }, (_, i) => ({
    radio: el("input", { type: "radio", name: group, checked: i === question.answer, "aria-label": `Option ${i + 1} is correct` }),
    text: el("input", { maxLength: 300, value: question.options[i] ?? "", placeholder: `Option ${i + 1}` }),
  }));
  const node = el("fieldset", {},
    field("Question", prompt_),
    el("p", { className: "muted" }, "Fill at least two options and mark the correct one."),
    options.map((o) => el("div", { className: "row", style: "flex-wrap:nowrap" }, o.radio, o.text)),
    field("Explanation shown after submitting (optional)", why),
    el("button", { type: "button", className: "danger", style: "margin-top:10px", onclick: () => node.remove() }, "Remove question"),
  );
  node.read = () => {
    const filled = options.filter((o) => o.text.value.trim());
    return { q: prompt_.value, why: why.value, options: filled.map((o) => o.text.value), answer: filled.findIndex((o) => o.radio.checked) };
  };
  return node;
}

function quizForm(quiz) {
  const title = el("input", { required: true, maxLength: 100, value: quiz?.title ?? "", placeholder: "Trial of the ..." });
  const subtitle = el("input", { maxLength: 100, value: quiz?.subtitle ?? "" });
  const xp = el("input", { type: "number", required: true, min: 0, max: 200, value: quiz?.xp ?? 25 });
  const published = el("input", { type: "checkbox", checked: quiz ? !!quiz.published : true });
  const questions = el("div", {}, (quiz?.questions ?? [undefined]).map((q) => questionEditor(q)));

  return el("form", {
    className: "card",
    onsubmit: act(async () => {
      const body = {
        title: title.value, subtitle: subtitle.value, xp: Number(xp.value), published: published.checked,
        questions: [...questions.children].map((node) => node.read()),
      };
      await api(quiz ? `admin/quizzes/${quiz.id}` : "admin/quizzes", quiz ? "PUT" : "POST", body);
      toast("Quiz saved.");
      await quizzes();
    }),
  },
    el("h2", {}, quiz ? "Edit quiz" : "New quiz"),
    field("Trial name", title), field("Topic", subtitle), field("XP reward", xp),
    el("label", { className: "switch" }, published, "Visible to students"),
    questions,
    el("div", { className: "row", style: "margin-top:16px" },
      el("button", { type: "button", onclick: () => questions.append(questionEditor()) }, "Add question"),
      el("button", { type: "submit", className: "primary" }, "Save quiz"),
      el("button", { type: "button", onclick: act(quizzes) }, "Cancel")),
  );
}

async function quizzes() {
  const list = await api("admin/quizzes");
  view.replaceChildren(
    el("section", { className: "card" },
      el("h2", {}, "Quizzes"),
      el("p", { className: "muted" }, "Student XP is capped at 200, however many quizzes you add."),
      el("button", { className: "primary", onclick: () => view.replaceChildren(quizForm()) }, "New quiz")),
    ...list.map((quiz) => el("section", { className: "card" },
      el("h3", {}, quiz.title),
      el("p", { className: "muted" }, `${quiz.subtitle} · ${quiz.questions.length} questions · ${quiz.xp} XP · ${quiz.published ? "Visible" : "Hidden"}`),
      el("div", { className: "row" },
        el("button", { onclick: () => { view.replaceChildren(quizForm(quiz)); window.scrollTo(0, 0); } }, "Edit"),
        el("button", {
          className: "danger",
          onclick: act(async () => {
            if (!confirm(`Delete "${quiz.title}"? Students lose the XP it gave them. To keep XP, hide it instead.`)) return;
            await api(`admin/quizzes/${quiz.id}`, "DELETE");
            await quizzes();
          }),
        }, "Delete")),
    )),
  );
}

$("#logout").addEventListener("click", act(logout));
await tabs($("#tabs"), { "Post Trades": () => trades(), Students: students, Quizzes: quizzes })("Post Trades");
