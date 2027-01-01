import { $, el, api, act, logout, tabs, meter, tradeCard } from "./common.js";

const view = $("#view");
let me;

async function refreshRank() {
  me = await api("me");
  $("#masterLink").hidden = !me.master;
  if (me.master) {
    $("#rankCard").replaceChildren(el("h2", {}, "Guild Master preview"), el("p", {}, "Scores are not recorded."));
    return;
  }
  const next = me.ranks.find(([min]) => min > me.xp);
  $("#rankCard").replaceChildren(
    el("h2", {}, `${me.name}, ${me.rank}`),
    meter(me.xp, me.cap),
    el("p", {}, `${me.xp} / ${me.cap} XP`,
      next ? ` · ${next[0] - me.xp} XP to ${next[1]}` : " · Highest rank earned"),
  );
}

async function quizHall() {
  const quizzes = await api("quizzes");
  view.replaceChildren(el("div", { className: "grid" }, quizzes.map((quiz) => {
    const earned = quiz.total ? Math.round((quiz.xp * quiz.correct) / quiz.total) : 0;
    return el("article", { className: "card" },
      el("h3", {}, quiz.title),
      el("div", { className: "muted" }, `${quiz.subtitle} · ${quiz.questions.length} questions · ${quiz.xp} XP`),
      meter(earned, quiz.xp),
      el("div", {}, quiz.total ? `Best ${quiz.correct}/${quiz.total} (${earned} XP)` : "Not yet attempted"),
      el("button", { className: "primary", onclick: () => takeQuiz(quiz) }, quiz.total ? "Retake trial" : "Begin trial"),
    );
  })), quizzes.length ? "" : el("div", { className: "card" }, "No trials yet. Check back soon."));
}

function takeQuiz(quiz) {
  const answers = [];
  let index = 0;

  const draw = () => {
    const question = quiz.questions[index];
    const last = index === quiz.questions.length - 1;
    view.replaceChildren(el("section", { className: "card" },
      el("h2", {}, quiz.title),
      meter(index, quiz.questions.length),
      el("p", { className: "muted" }, `Question ${index + 1} of ${quiz.questions.length}`),
      el("p", { className: "plan" }, question.q),
      question.options.map((option, i) => el("button", {
        className: `option${answers[index] === i ? " on" : ""}`,
        onclick: () => { answers[index] = i; draw(); },
      }, option)),
      el("div", { className: "row", style: "margin-top:16px" },
        el("button", { onclick: () => { if (index) { index--; draw(); } else quizHall(); } }, index ? "Back" : "Leave trial"),
        el("button", {
          className: "primary",
          disabled: answers[index] === undefined,
          onclick: act(async (event) => {
            if (!last) { index++; draw(); return; }
            event.target.disabled = true;
            try {
              showResult(quiz, answers, await api(`quizzes/${quiz.id}/submit`, "POST", { answers }));
              await refreshRank();
            } finally {
              event.target.disabled = false;
            }
          }),
        }, last ? "Submit" : "Next"),
      ),
    ));
  };
  draw();
}

function showResult(quiz, answers, result) {
  view.replaceChildren(el("section", { className: "card" },
    el("h2", {}, `${result.correct} of ${result.total} correct`),
    result.xp === undefined ? null : el("p", { className: "plan" },
      result.gained > 0 ? `+${result.gained} XP. You stand at ${result.xp} XP, ${result.rank}.` : `No new XP. You stand at ${result.xp} XP.`),
    result.review.map((r, i) => el("fieldset", {},
      el("p", {}, quiz.questions[i].q),
      el("p", { className: r.correct ? "right" : "wrong" }, `${r.correct ? "✔" : "✘"} You chose: ${quiz.questions[i].options[answers[i]]}`),
      r.correct ? null : el("p", { className: "right" }, `Correct: ${quiz.questions[i].options[r.answer]}`),
      el("p", { className: "muted" }, r.why),
    )),
    el("div", { className: "row", style: "margin-top:16px" },
      el("button", { onclick: () => takeQuiz(quiz) }, "Try again"),
      el("button", { className: "primary", onclick: act(quizHall) }, "Back to Quiz Hall")),
  ));
  window.scrollTo(0, 0);
}

async function nightWatch() {
  const trades = await api("trades");
  view.replaceChildren(...(trades.length ? trades.map((t) => tradeCard(t))
    : [el("div", { className: "card" }, "The Guild Master has not posted a watch yet.")]));
}

$("#logout").addEventListener("click", act(logout));
const show = tabs($("#tabs"), { "Quiz Hall": quizHall, "Night Watch": nightWatch });
await refreshRank();
await show(location.hash === "#watch" ? "Night Watch" : "Quiz Hall");
