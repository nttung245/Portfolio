import { useState, type ReactNode } from "react";

type Source = { store: string; title: string; body: ReactNode; gloss: string };
type Turn = {
  tab: string;
  question: string;
  questionGloss: string;
  steps: string[];
  answer: (cite: (index: number) => ReactNode) => ReactNode;
  answerGloss: string;
  bars?: { name: string; value: number }[];
  trust: string[];
  sources: Source[];
  empty?: string;
};

// An invented coffee roaster. No customer's data, name or screen appears here.
const turns: Turn[] = [
  {
    tab: "Ask for a number",
    question: "Doanh thu tháng 11 theo từng kênh bán là bao nhiêu?",
    questionGloss: "What was November’s revenue in each sales channel?",
    steps: ["Searched the documents for how revenue is defined", "Ran a query on the orders", "Worked the figures out", "Checked the answer against what it read"],
    answer: cite => <>Doanh thu tháng 11 đạt <strong>1,84 tỷ đồng</strong>{cite(0)}, trong đó cửa hàng chiếm 52%. Con số này chỉ tính đơn đã giao{cite(1)}.</>,
    answerGloss: "November’s revenue was 1.84 billion đồng, 52% of it from the shops. This counts delivered orders only.",
    bars: [{ name: "Cửa hàng", value: 957 }, { name: "Website", value: 589 }, { name: "Sàn TMĐT", value: 294 }],
    trust: ["Basis: high", "Checked again: unchanged"],
    sources: [
      {
        store: "Database",
        title: "orders",
        body: <pre><code>{"SELECT channel, sum(total)\nFROM orders\nWHERE status = 'delivered'\n  AND month = '2026-11'\nGROUP BY channel"}</code></pre>,
        gloss: "3 rows returned",
      },
      {
        store: "Document",
        title: "Quy ước số liệu.docx, mục 3",
        body: <p lang="vi">Doanh thu được ghi nhận khi đơn ở trạng thái đã giao. <mark>Đơn hủy và đơn hoàn không tính vào doanh thu.</mark></p>,
        gloss: "Cancelled and returned orders do not count as revenue.",
      },
    ],
  },
  {
    tab: "Ask without accents",
    question: "khach duoc doi tra trong bao nhieu ngay",
    questionGloss: "How many days do customers have to return something? (typed without accents)",
    steps: ["Matched the question with and without accents", "Searched the documents", "Checked the answer against what it read"],
    answer: cite => <>Khách được đổi trả trong <strong>7 ngày</strong> kể từ ngày nhận hàng, nếu bao bì còn nguyên{cite(0)}. Cà phê xay theo yêu cầu thì không đổi trả{cite(1)}.</>,
    answerGloss: "Customers have 7 days from delivery, if the bag is unopened. Coffee ground to order can’t be returned.",
    trust: ["Basis: high", "Checked again: unchanged"],
    sources: [
      {
        store: "Document",
        title: "Chính sách đổi trả.pdf, trang 2",
        body: <p lang="vi">Khách hàng được đổi hoặc trả sản phẩm <mark>trong vòng 7 ngày kể từ ngày nhận hàng, với điều kiện bao bì còn nguyên.</mark></p>,
        gloss: "Within 7 days of delivery, provided the packaging is intact.",
      },
      {
        store: "Document",
        title: "Chính sách đổi trả.pdf, trang 3",
        body: <p lang="vi"><mark>Không áp dụng đổi trả với cà phê xay theo yêu cầu</mark> và các sản phẩm đã qua sử dụng.</p>,
        gloss: "Returns do not cover coffee ground to order.",
      },
    ],
  },
  {
    tab: "Ask what it can’t know",
    question: "Tháng trước đối thủ bán được bao nhiêu?",
    questionGloss: "How much did our competitors sell last month?",
    steps: ["Looked for a table with competitors’ sales", "Searched the documents", "Stopped: nothing to base an answer on"],
    answer: () => <>Tôi không có dữ liệu về doanh số của đối thủ, nên không đưa ra con số nào. Các nguồn đang kết nối chỉ gồm đơn hàng, kho và tài liệu nội bộ.</>,
    answerGloss: "I have no data on competitors’ sales, so I won’t give a figure. The connected sources cover only orders, stock and internal documents.",
    trust: ["No basis for an answer"],
    sources: [],
    empty: "Nothing matched, so nothing is cited.",
  },
];

export function Ask() {
  const [selected, setSelected] = useState(0);
  const [source, setSource] = useState(0);
  const turn = turns[selected];
  const shown = turn.sources[source];
  const largest = Math.max(...(turn.bars ?? []).map(bar => bar.value));

  const cite = (index: number) => (
    <button type="button" className="cite" aria-label={`Show source ${index + 1}`} aria-pressed={source === index} onClick={() => setSource(index)}>{index + 1}</button>
  );

  return (
    <figure className="figure ask">
      <div className="choices" role="group" aria-label="Sample questions">
        {turns.map(({ tab }, index) => (
          <button type="button" key={tab} aria-pressed={selected === index} onClick={() => { setSelected(index); setSource(0); }}>{tab}</button>
        ))}
      </div>
      <div className="ask-screen" key={selected}>
        <div className="ask-turn" aria-live="polite">
          <div className="bubble">
            <p lang="vi">{turn.question}</p>
          </div>
          <p className="gloss bubble-gloss">{turn.questionGloss}</p>
          <details className="steps">
            <summary>Worked through {turn.steps.length} steps</summary>
            <ol>{turn.steps.map(step => <li key={step}>{step}</li>)}</ol>
          </details>
          <div className="answer">
            <p lang="vi">{turn.answer(cite)}</p>
            <p className="gloss">{turn.answerGloss}</p>
          </div>
          {turn.bars && (
            <div className="bars">
              <p>Doanh thu theo kênh, tháng 11 (triệu đồng)</p>
              <dl>{turn.bars.map(({ name, value }) => (
                <div key={name}>
                  <dt lang="vi">{name}</dt>
                  <dd><i style={{ width: `${value / largest * 100}%` }} /><span>{value}</span></dd>
                </div>
              ))}</dl>
            </div>
          )}
          <ul className="trust">{turn.trust.map(chip => <li key={chip}>{chip}</li>)}</ul>
        </div>
        <aside className="ask-sources" aria-label="Sources">
          <h5>Sources ({turn.sources.length})</h5>
          {turn.sources.length > 0 && (
            <div className="source-list">{turn.sources.map(({ store, title }, index) => (
              <button type="button" key={title} aria-pressed={source === index} onClick={() => setSource(index)}>
                <span>{index + 1}</span><span><small>{store}</small>{title}</span>
              </button>
            ))}</div>
          )}
          {shown ? (
            <div className="excerpt" key={source}>{shown.body}<p className="gloss">{shown.gloss}</p></div>
          ) : <p className="gloss">{turn.empty}</p>}
        </aside>
      </div>
      <figcaption>A small working copy of the question screen. The company and all of its data are made up.</figcaption>
    </figure>
  );
}
