// Shared navigation for the Mac and phone. Each card keeps its own answers and in-progress edits.
export function questionFlow(questions, step, { make, button, render, submit }) {
  const { index, answers, edits } = step;
  const q = questions[index];
  const hasAnswer = (question) => Object.hasOwn(answers, question.question);
  const go = (at) => { step.index = at; render(); };
  const nav = make('nav', 'question-nav');
  nav.setAttribute('aria-label', 'Question steps');
  const tab = (label, at, name) => {
    const b = button(label, '', () => go(at));
    if (name) b.setAttribute('aria-label', name);
    if (at === index) b.setAttribute('aria-current', 'step');
    return b;
  };
  nav.append(...questions.map((question, i) => tab(String(i + 1), i, `Question ${i + 1}${question.header ? `: ${question.header}` : ''}`)), tab('Review', questions.length));
  const back = index ? button('Back', 'no', () => go(index - 1)) : null;
  const label = q ? `Question ${index + 1} of ${questions.length}` : 'Review answers';
  if (!q) {
    const review = make('div', 'question-review');
    questions.forEach((question, i) => {
      const row = button('', 'review-answer', () => go(i));
      row.append(make('b', '', question.question), make('span', '', hasAnswer(question) ? answers[question.question] : 'Unanswered'));
      review.append(row);
    });
    const send = button('Submit answers', 'yes', () => submit(answers));
    send.disabled = !questions.every(hasAnswer);
    return { label, nav, back, review, send };
  }
  const edit = edits[index] ??= { picked: [], draft: null, custom: false };
  const next = (value, kind = 'option') => {
    answers[q.question] = value;
    edit.custom = kind === 'other';
    if (!edit.custom) edit.draft = null;
    if (kind !== 'multi') edit.picked = [];
    const after = questions.findIndex((question, i) => i > index && !hasAnswer(question));
    const first = after < 0 ? questions.findIndex((question) => !hasAnswer(question)) : after;
    go(first < 0 ? questions.length : first);
  };
  return { q, label, nav, back, edit, next, value: answers[q.question] };
}

export const newQuestionStep = () => ({ index: 0, answers: Object.create(null), edits: [] });
