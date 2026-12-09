/* 正規表現演習（Python 版）
   Python はブラウザの中の Pyodide で動かす。インストールは要らない。 */
(function () {
  "use strict";

  const STEPS = window.STEPS;
  const PARTS = window.PARTS;
  const N = STEPS.length;
  const DATA_URL = "data/report.txt";

  // 版の番号と更新履歴（新しいものを上に足す）
  const APP_VERSION = "0.1.0";
  const CHANGELOG = [
    { v: "0.1.0", date: "2026-12-09", items: ["β版を公開。4部29段階の演習、Google Colab 用のノートブック（ベースコード・完成品）、進み具合の保存（ブラウザ・ファイル）"] },
  ];
  const STORE = "rx-lesson-v1-code-";

  // 学生にも見せる道具（Colab 用の書き出しにも使う）
  const HELPERS = `import re

def resub(text, before, after):
    """text の中で before（パターン）に当たる所を、すべて after に置き換える。
    ^ と $ は各行の頭と末に当たる（re.MULTILINE）。"""
    return re.compile(before, flags=re.MULTILINE).sub(after, text)

def resub_repeatedly(text, before, after):
    """変化がなくなるまで resub を繰り返す（200回で止める）。"""
    pattern = re.compile(before, flags=re.MULTILINE)
    for _ in range(200):
        new_text = pattern.sub(after, text)
        if new_text == text:
            return new_text
        text = new_text
    raise RuntimeError("繰り返しが200回を超えました。パターンが毎回当たり続けていないか確かめてください。")
`;

  const RUNNER = `
import json
def _run(code, inp):
    ns = {"text": inp, "resub": resub, "resub_repeatedly": resub_repeatedly, "re": re}
    exec(code, ns)
    out = ns.get("text")
    before = ns.get("before")
    spans, count = [], None
    if isinstance(before, str):
        try:
            ms = list(re.finditer(before, inp, re.MULTILINE))
            count = len(ms)
            spans = [[m.start(), m.end()] for m in ms[:3000]]
        except re.error:
            pass
    if not isinstance(out, str):
        raise ValueError("最後に text に文字列が入っていません。text = resub(...) の形になっているか確かめてください。")
    return json.dumps({"text": out, "spans": spans, "count": count})
`;

  // ───── 状態 ─────
  let py = null;
  let raw = "";
  const ref = [];       // ref[i]：お手本のコードを順に当てた、段階 i のあとのテキスト
  const refSpans = [];  // お手本の段階 i で当たった所（入力は ref[i-1]）
  const userOut = [];   // userOut[i]：学生のコードの結果（失敗したら null）
  const pages = [{ type: "intro" }].concat(STEPS.map((s, i) => ({ type: "step", i })), [{ type: "final" }]);
  let cur = 0;
  let view = "hits";

  const $ = (id) => document.getElementById(id);
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // 入力前の形（お手本と同じ形で、before と after が空）
  function blankCode(i) {
    const subs = parseSubs(STEPS[i].code);
    return subs ? buildCode(subs.map((sb) => ({ fn: sb.fn, before: "", after: "" }))) : "";
  }
  // まだ何も書いていない段階か（before が全部空）
  function isBlank(code) {
    if (!code || !code.trim()) return true;
    const subs = parseSubs(code);
    return !!subs && subs.every((sb) => sb.before === "");
  }
  function loadCode(i) {
    try { const v = localStorage.getItem(STORE + i); if (v !== null) return v; } catch (e) { /* 保存できない環境 */ }
    return blankCode(i);
  }
  function saveCode(i, v) {
    try { if (isBlank(v)) localStorage.removeItem(STORE + i); else localStorage.setItem(STORE + i, v); } catch (e) { /* 無視 */ }
  }
  const done = []; // done[i]：段階 i がお手本と同じ結果になったか
  function inputOf(i) {
    if (i === 0) return { text: raw, mine: true };
    if (typeof userOut[i - 1] === "string") return { text: userOut[i - 1], mine: true };
    return { text: ref[i - 1], mine: false };
  }

  function runPy(code, inp) {
    const f = py.globals.get("_run");
    try {
      return JSON.parse(f(code, inp));
    } finally {
      f.destroy();
    }
  }
  function errText(e) {
    const msg = String(e && e.message ? e.message : e);
    const lines = msg.trim().split("\n");
    const last = lines[lines.length - 1];
    const lineInfo = msg.match(/File "<string>", line (\d+)/g);
    const where = lineInfo ? `（コードの ${lineInfo[lineInfo.length - 1].match(/\d+/)[0]} 行目）` : "";
    return last + where;
  }

  // 学生のコードを、段階 from から最後まで順に当て直す
  // 未入力の段階は null にして、次の段階にはお手本の結果を渡す
  function recomputeFrom(from) {
    for (let i = from; i < N; i++) {
      const inp = inputOf(i).text;
      const code = loadCode(i);
      if (isBlank(code)) { userOut[i] = null; done[i] = false; continue; }
      try {
        userOut[i] = runPy(code, inp).text;
        done[i] = userOut[i] === runPy(STEPS[i].code, inp).text;
      } catch (e) { userOut[i] = null; done[i] = false; }
    }
    updateJumpMarks();
  }
  function updateJumpMarks() {
    const sel = $("jump");
    if (!sel) return;
    STEPS.forEach((s, i) => {
      const o = sel.querySelector(`option[value="${i + 1}"]`);
      if (o) o.textContent = `${done[i] ? "✓ " : "　 "}${i + 1}. ${s.title}`;
    });
  }

  // ───── 進み具合の保存：ブラウザ ─────
  function storageOK() {
    try { localStorage.setItem("rx-lesson-test", "1"); localStorage.removeItem("rx-lesson-test"); return true; } catch (e) { return false; }
  }
  function note(msg) {
    const el = $("save-note");
    el.textContent = msg;
    clearTimeout(note.t);
    note.t = setTimeout(() => (el.textContent = ""), 6000);
  }
  function saveBrowser() {
    if (!storageOK()) { alert("このブラウザでは保存できない設定になっています（プライベートモードなど）。「ファイルに保存」を使ってください。"); return; }
    if ($("code") && pages[cur].type === "step") saveCode(pages[cur].i, currentCode());
    let n = 0;
    for (let i = 0; i < N; i++) if (!isBlank(loadCode(i))) n++;
    try { localStorage.setItem("rx-lesson-v1-saved", new Date().toISOString()); } catch (e) { /* 無視 */ }
    note(`このブラウザに保存しました（入力した段階：${n}／${N}、お手本と同じ：${done.filter(Boolean).length}）`);
  }

  // ───── 進み具合の保存と読み込み（ファイル） ─────
  function saveProgress() {
    const codes = {};
    for (let i = 0; i < N; i++) { const c = loadCode(i); if (!isBlank(c)) codes[i + 1] = c; }
    const d = new Date();
    const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
    const data = { app: "regex_lesson", version: 1, appVersion: APP_VERSION, saved: d.toISOString(), done: done.filter(Boolean).length, codes };
    download(`regex_progress_${ymd}.json`, JSON.stringify(data, null, 1), "application/json");
    note(`ファイル regex_progress_${ymd}.json をダウンロードしました。なくさないように保管してください`);
  }
  function loadProgress(file) {
    const r = new FileReader();
    r.onload = () => {
      let data;
      try { data = JSON.parse(r.result); } catch (e) { alert("ファイルを読めませんでした。「ファイルに保存」で作ったファイルを選んでください。"); return; }
      if (!data || data.app !== "regex_lesson" || typeof data.codes !== "object") { alert("この演習の進み具合のファイルではありません。"); return; }
      const verNote = data.appVersion && data.appVersion !== APP_VERSION
        ? `\n\nこのファイルは前の版（v${data.appVersion}）で保存したものです（いまは v${APP_VERSION}）。段階の内容が変わっていると、一部の入力が合わないことがあります。` : "";
      if (!confirm(`${data.saved ? data.saved.slice(0, 10) + " に" : ""}保存した進み具合を読み込みます。いまこのブラウザにある入力は置き換わります。よろしいですか？${verNote}`)) return;
      for (let i = 0; i < N; i++) {
        const c = data.codes[i + 1];
        try { if (typeof c === "string" && !isBlank(c)) localStorage.setItem(STORE + i, c); else localStorage.removeItem(STORE + i); } catch (e) { /* 無視 */ }
      }
      if (py) recomputeFrom(0);
      const next = done.findIndex((x) => !x);
      alert(`読み込みました。${next < 0 ? "すべての段階が終わっています。" : `段階 ${next + 1} から続けられます。`}`);
      location.hash = next < 0 ? "#final" : "#step-" + (next + 1);
      render();
    };
    r.readAsText(file);
  }

  // ───── 表示の部品 ─────
  function visible(s) {
    return esc(s).replace(/\t/g, '<span class="tabch">→</span>\t');
  }
  // 入力に当たった所の印を付け、行ごとに分けて返す
  function linesWithMarks(text, spans) {
    const out = [];
    let line = "", pos = 0, inHit = false;
    const pushChunk = (chunk, hit) => {
      const parts = chunk.split("\n");
      parts.forEach((p, k) => {
        if (k > 0) {
          line += hit ? '<span class="nlch">↵</span></mark>' : '<span class="nlch">↵</span>';
          out.push(line); line = hit ? "<mark>" : "";
        }
        line += visible(p);
      });
    };
    for (const [s, e] of spans) {
      if (s < pos) continue;
      pushChunk(text.slice(pos, s), false);
      if (e === s) { line += '<mark class="zero">▏</mark>'; pos = s; continue; }
      line += "<mark>"; inHit = true;
      pushChunk(text.slice(s, e), true);
      line += "</mark>"; inHit = false;
      pos = e;
    }
    pushChunk(text.slice(pos), false);
    out.push(line);
    return out;
  }
  function renderLines(htmlLines, opts = {}) {
    const only = opts.onlyMarked;
    let html = "", gap = false;
    htmlLines.forEach((h, k) => {
      if (only && !h.includes("<mark")) { gap = true; return; }
      if (gap) { html += '<div class="gap">…</div>'; gap = false; }
      html += `<div class="ln"><span class="no">${k + 1}</span><span class="tx">${h || " "}</span></div>`;
    });
    return `<div class="lines">${html || '<div class="gap">（表示する行がありません）</div>'}</div>`;
  }
  // 行単位の差分（LCS）
  function diffLines(a, b) {
    const n = a.length, m = b.length;
    const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const ops = [];
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) { ops.push(["=", a[i], i, j]); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push(["-", a[i], i, null]); i++; }
      else { ops.push(["+", b[j], null, j]); j++; }
    }
    while (i < n) { ops.push(["-", a[i], i, null]); i++; }
    while (j < m) { ops.push(["+", b[j], null, j]); j++; }
    return ops;
  }
  function renderDiff(a, b, limit = 400) {
    const ops = diffLines(a.split("\n"), b.split("\n"));
    const keep = new Array(ops.length).fill(false);
    ops.forEach((o, k) => { if (o[0] !== "=") for (let d = -1; d <= 1; d++) if (ops[k + d]) keep[k + d] = true; });
    let html = "", shown = 0, gap = false, changes = 0;
    ops.forEach((o, k) => {
      if (o[0] !== "=") changes++;
      if (!keep[k]) { gap = true; return; }
      if (shown >= limit) return;
      if (gap && shown) html += '<div class="gap">…</div>';
      gap = false; shown++;
      const cls = o[0] === "+" ? "add" : o[0] === "-" ? "del" : "";
      const no = o[0] === "+" ? "+" + (o[3] + 1) : o[0] === "-" ? "−" + (o[2] + 1) : o[3] + 1;
      html += `<div class="ln ${cls}"><span class="no">${no}</span><span class="tx">${visible(o[1]) || " "}</span></div>`;
    });
    if (!changes) return '<div class="lines"><div class="gap">変わった行はありません。</div></div>';
    return `<div class="lines">${html}</div>`;
  }
  function renderParts(s) {
    if (!s) return "";
    const rows = s.split("\n").filter(Boolean).map((l) => {
      const k = l.lastIndexOf(" :: ");
      const tok = l.slice(0, k), mean = l.slice(k + 4);
      return `<div class="row"><span class="tok">${esc(tok)}</span><span class="mean">${esc(mean)}</span></div>`;
    }).join("");
    return `<h3>パターンを読む（左から順に）</h3><div class="parts">${rows}</div>`;
  }
  function firstExample(i) {
    const a = (i === 0 ? raw : ref[i - 1]).split("\n");
    const b = ref[i].split("\n");
    const ops = diffLines(a, b);
    const k = ops.findIndex((o) => o[0] !== "=");
    if (k < 0) return "";
    const dels = [], adds = [];
    for (let t = k; t < ops.length && ops[t][0] !== "=" && dels.length + adds.length < 8; t++) {
      if (ops[t][0] === "-") dels.push(ops[t][2]); else adds.push(ops[t][1]);
    }
    const marked = linesWithMarks(i === 0 ? raw : ref[i - 1], refSpans[i] || []);
    const before = dels.length ? dels.map((d) => marked[d]).join("\n") : "（行は増えるだけ）";
    const after = adds.length ? adds.map(visible).join("\n") : "（行がなくなる）";
    return `<h3>例：お手本で最初に変わる所</h3>
      <div class="example"><span class="lbl">前</span>${before}</div>
      <div class="example" style="margin-top:4px"><span class="lbl">後</span>${after}</div>`;
  }

  // ───── ページ ─────
  function renderIntro() {
    $("main").classList.add("single");
    $("work").innerHTML = "";
    $("explain").innerHTML = `
      <p class="partlabel">はじめに</p>
      <h2>正規表現で、OCR のテキストを表にする</h2>
      <p>このページは、Programming Historian のレッスン <a href="https://programminghistorian.org/en/lessons/understanding-regular-expressions" target="_blank" rel="noopener">Understanding Regular Expressions</a>（Doug Knox, 2013）を、日本語で、Python で動くように<strong>翻案</strong>したものです。元のレッスンは LibreOffice の検索・置換で進めますが、ここでは同じ考え方を Python の正規表現（<code>re</code>）で実行します。手順は組み直し、元のレッスンにない段階も足しています。</p>

      <h3>使う史料</h3>
      <p>アメリカ連邦政府の公衆衛生の週報『Public Health Reports』1908年2月21日号に載った、州と都市ごとの病気の死者数・患者数の報告です。Internet Archive にある OCR のテキストを使います（<a href="https://archive.org/details/jstor-4560629" target="_blank" rel="noopener">jstor-4560629</a>。版面の画像も見られます）。</p>
      <p>原本は、次のような文章で書かれています。</p>
      <div class="example">Arizona. — Quarter ended June 30, 1907. Estimated population, 122,931. Total number of deaths 292, including diphtheria 1, enteric fever 4, scarlet fever 11, smallpox 2, and 49 from tuberculosis.</div>

      <h3>できあがる表</h3>
      <table class="result"><tr><th>場所</th><th>期間</th><th>種類</th><th>病名</th><th>数</th></tr>
      <tr><td>Arizona.</td><td>Quarter ended June 30, 1907.</td><td>Deaths</td><td>diphtheria</td><td class="num">1</td></tr>
      <tr><td>Arizona.</td><td>Quarter ended June 30, 1907.</td><td>Deaths</td><td>enteric fever</td><td class="num">4</td></tr>
      <tr><td colspan="5" class="small">…（全部で約350行）</td></tr></table>
      <div class="flow"><span class="box">OCR のテキスト</span><span class="to">→</span><span class="box">第1部 1記録＝1行</span><span class="to">→</span><span class="box">第2部 場所と期間の列</span><span class="to">→</span><span class="box">第3部 病名と数をそろえる</span><span class="to">→</span><span class="box">第4部 1病名＝1行の表</span></div>

      <h3>進め方</h3>
      <ul>
        <li>左の解説と「やりたいこと」を読み、右の入力欄に <code>before</code>（探すパターン）と <code>after</code>（置き換える文字）を書いて「▶ 実行」を押します。</li>
        <li>「当たったところ」「変わったところ」で、何が起きたかを確かめます。結果は「お手本と同じ結果か」で判定され、同じなら上の一覧に ✓ が付きます。</li>
        <li>分からないときは、左の「答え：お手本のパターンと読み方」を開くか、「答え（お手本）を入れる」を押します。答えを見たあとで、一部を変えて試すのも勉強になります。</li>
        <li>各段階の入力は、ひとつ前の段階の<strong>あなたの結果</strong>です。前の段階がまだ空のときやエラーのときは、お手本の結果を使います。</li>
      </ul>

      <h3>途中でやめるとき・続きから始めるとき</h3>
      <p>保存のしかたは2つあります。PC が変わるかもしれないときは、<strong>両方</strong>しておくと安心です。</p>
      <ul>
        <li><strong>ブラウザに保存</strong>（同じ PC・同じブラウザで続けるとき）：上のバーの「ブラウザに保存」を押します。入力するたびにも自動で保存されています。次にこのページを開けば、続きから始められます。ブラウザの履歴やキャッシュを消すと、保存した内容も消えます。</li>
        <li><strong>ファイルに保存</strong>（別の PC で続けるとき）：「ファイルに保存」を押すと、ファイル（regex_progress_日付.json）がダウンロードされます。メールや USB メモリ、クラウドなどで持ち運べます。続きを始めるときは、そのページで「ファイルから再開」を押して、このファイルを選びます。</li>
      </ul>

      <h3>Python を入れなくてよい理由</h3>
      <p>このページは、ブラウザの中で Python を動かす仕組み（Pyodide）を使っています。インストールもアカウントも要りません。最初に開いたときだけ、Python の読み込みに数十秒かかります。</p>

      <h3>このページで使う道具</h3>
      <p>どの段階でも、次の2つの関数を使います。中身を覚える必要はありません。</p>
      <pre class="block">${esc(HELPERS)}</pre>
      <details class="explain-helpers">
        <summary>この2つの関数は何をしているのか（開くと解説が出ます）</summary>
        <h4><code>import re</code></h4>
        <p>Python で正規表現を使うための道具（モジュール）<code>re</code> を読み込みます。Python に最初から入っているので、インストールは要りません。</p>
        <h4><code>def resub(text, before, after):</code></h4>
        <p><code>def</code> は「関数を作る」という意味です。関数は、決まった作業に名前を付けて、何度でも呼び出せるようにしたものです。ここでは <code>resub</code> という名前で、受け取るものは3つです。</p>
        <ul>
          <li><code>text</code>：置き換えの対象になるテキスト</li>
          <li><code>before</code>：探すパターン（正規表現）</li>
          <li><code>after</code>：置き換える文字</li>
        </ul>
        <p>中の1行 <code>return re.compile(before, flags=re.MULTILINE).sub(after, text)</code> は、左から順に読みます。</p>
        <ol>
          <li><code>re.compile(before, …)</code>：パターンを、Python が使える形に組み立てる</li>
          <li><code>flags=re.MULTILINE</code>：<code>^</code> と <code>$</code> を、テキスト全体の頭と末ではなく<strong>各行の</strong>頭と末に当てる設定</li>
          <li><code>.sub(after, text)</code>：<code>text</code> の中でパターンに当たる所を、<strong>すべて</strong> <code>after</code> に置き換える（LibreOffice の「すべて置換」にあたる）</li>
          <li><code>return</code>：置き換えたあとのテキストを、呼び出した所へ返す</li>
        </ol>
        <p>そのため、各段階のコードは <code>text = resub(text, before, after)</code> と書きます。右の <code>resub(…)</code> が置き換えたテキストを返し、それを左の <code>text</code> に入れ直しています。</p>
        <h4><code>def resub_repeatedly(text, before, after):</code></h4>
        <p>置き換えを、<strong>テキストが変わらなくなるまで</strong>繰り返す関数です。1回の置き換えでは終わらない作業（場所を何行も下に写す、病名を1つずつ行に分ける）に使います。</p>
        <ol>
          <li><code>pattern = re.compile(…)</code>：パターンを組み立てて、<code>pattern</code> という名前を付けておく（毎回組み立て直さないため）</li>
          <li><code>for _ in range(200):</code>：中の作業を最大200回繰り返す</li>
          <li><code>new_text = pattern.sub(after, text)</code>：1回置き換えた結果を <code>new_text</code> に入れる</li>
          <li><code>if new_text == text:</code>：置き換える前と後が同じなら、もう当たる所がないので、<code>return</code> で結果を返して終わる</li>
          <li><code>text = new_text</code>：変わっていたら、それを次の回の入力にする</li>
          <li><code>raise RuntimeError(…)</code>：200回やっても変わり続けるときは、パターンの誤りで終わらなくなっていると考えて、エラーで止める</li>
        </ol>
        <p class="small">LibreOffice で「すべて置換」を、件数が0になるまで何度も押すのと同じことを、自動でしています。</p>
      </details>
      <p class="small">Python の正規表現は <code>$1</code> ではなく <code>\\1</code> で取り出した部分を書き戻します。パターンは <code>r'…'</code>（raw 文字列）で書くと、<code>\\</code> をそのまま書けます。大文字小文字を区別しないときは <code>re.compile(before, flags=re.MULTILINE | re.IGNORECASE)</code> のように指定できます。</p>

      <h3>Google Colab でも動かせます</h3>
      <p>このページだけで演習はできますが、Google Colab で同じことをしたい人のために、ノートブックを用意しています。史料のテキストは、ノートブックがインターネットから読み込みます。</p>
      ${colabButtons("base", "ベースコード：道具と史料の読み込み、置換のひな形だけ。演習を自分で進める人向け")}
      ${colabButtons("model", "完成品：お手本の29段階がすべて入ったもの。答え合わせや、全体の流れを見たい人向け")}
      <p class="small">使い方：①「ノートブック（.ipynb）をダウンロード」を押す　②<a href="https://colab.research.google.com/" target="_blank" rel="noopener">Google Colab</a> を開き、「ファイル」→「ノートブックをアップロード」でそのファイルを選ぶ　③上のセルから順に Shift＋Enter で実行する。<br>「コードをコピー」を押した場合は、<a href="https://colab.research.google.com/#create=true" target="_blank" rel="noopener">新しいノートブック</a>のセルに貼り付けて実行します。</p>

      <h3>出典とライセンス</h3>
      <p class="small">元のレッスン：Doug Knox, "Understanding Regular Expressions," <i>Programming Historian</i> 2 (2013), <a href="https://doi.org/10.46430/phen0033" target="_blank" rel="noopener">https://doi.org/10.46430/phen0033</a>（CC BY 4.0）。このページは元のレッスンを翻案したもので、同じく <a href="https://creativecommons.org/licenses/by/4.0/deed.ja" target="_blank" rel="noopener">CC BY 4.0</a> で公開します。翻案：小風綾乃。<br>史料：<i>Public Health Reports</i>, February 21, 1908, pp. 204–208. JSTOR Early Journal Content（Internet Archive: jstor-4560629）。</p>
      <h3 id="changelog">バージョンと更新履歴</h3>
      <p>いまの版：<strong>β版 v${APP_VERSION}</strong>。β版なので、授業で使いながら内容を直していきます。分かりにくい所や動かない所があれば教えてください。</p>
      <ul class="changelog">${CHANGELOG.map((c) => `<li><strong>v${esc(c.v)}</strong>（${esc(c.date)}）：${c.items.map(esc).join("／")}</li>`).join("")}</ul>
      <p><button id="reset-all" type="button">入力をすべて消して、最初からやり直す</button></p>
      <p><button class="primary" type="button" onclick="location.hash='#step-1'">第1部から始める ›</button></p>`;
    wireColabButtons($("explain"));
    $("reset-all").onclick = () => {
      if (!confirm("すべての段階の入力を消します。必要なら先に「ファイルに保存」を押してください。消してよろしいですか？")) return;
      for (let i = 0; i < N; i++) saveCode(i, "");
      if (py) recomputeFrom(0);
    };
  }

  function renderStep(i) {
    const s = STEPS[i];
    const part = PARTS.find((p) => p.id === s.part);
    const firstOfPart = i === 0 || STEPS[i - 1].part !== s.part;
    $("main").classList.remove("single");
    $("explain").innerHTML = `
      <p class="partlabel">${esc(part.title)}　・　段階 ${i + 1} / ${N}</p>
      <h2>${esc(s.title)}</h2>
      ${firstOfPart ? `<p class="lead">${esc(part.lead)}</p>` : ""}
      ${s.body}
      ${s.goal ? `<div class="goal"><p class="want"><span class="goallbl">やりたいこと</span>${esc(s.goal)}</p>
        <div class="gex"><code>${esc(s.ex[0])}</code><span class="garrow">⇒</span><code>${esc(s.ex[1])}</code></div>
        <p class="small">例の中の → はタブ、⏎ は改行、␣ は空白です。</p></div>` : ""}
      <div id="example">${py ? firstExample(i) : ""}</div>
      <details class="answer"><summary>答え：お手本のパターンと読み方（考えてから開こう）</summary>
        <p class="anscode">before：<code>${esc(parseSubs(s.code) ? parseSubs(s.code).map((sb) => sb.before).join("　／　") : "")}</code><br>after：<code>${esc(parseSubs(s.code) ? parseSubs(s.code).map((sb) => sb.after || "（空）").join("　／　") : "")}</code></p>
        ${renderParts(s.parts)}
        ${s.tip ? `<div class="tip">${s.tip}</div>` : ""}
      </details>`;
    $("work").innerHTML = `
      <h3>置換の指定（書き換えてみよう）</h3>
      <div id="fields"></div>
      <p id="fnnote" class="small"></p>
      <details id="codebox" class="codebox"><summary>Python ではこう書きます</summary><pre id="codeview" class="block"></pre></details>
      <label class="small rawtoggle"><input type="checkbox" id="rawmode"> コードを直接書く</label>
      <textarea id="code" class="editor" spellcheck="false" aria-label="Python のコード" hidden></textarea>
      <div class="actions">
        <button id="run" class="primary" type="button" ${py ? "" : "disabled"}>▶ 実行</button>
        <button id="reset" type="button">答え（お手本）を入れる</button>
        <button id="clear" type="button">入力を消す</button>
        <button id="copy" type="button">コードをコピー</button>
        <span class="small">Ctrl＋Enter（Mac は ⌘＋Enter）でも実行できます</span>
      </div>
      <div id="status" class="status"><span class="info">${py ? "「▶ 実行」を押してください。" : "Python の準備ができるまでお待ちください。"}</span></div>
      <div id="inputnote" class="inputnote"></div>
      <div class="tabs" role="tablist">
        <button type="button" role="tab" data-v="hits">当たったところ</button>
        <button type="button" role="tab" data-v="diff">変わったところ</button>
        <button type="button" role="tab" data-v="out">結果の全体</button>
        <button type="button" id="next2" class="primary next2">${i === N - 1 ? "表を確かめる ›" : "次の段階へ ›"}</button>
      </div>
      <div id="view" class="view"></div>`;
    const ed = $("code");
    const setupFields = (code) => {
      const subs = parseSubs(code);
      if (!subs) return false;
      const multi = subs.length > 1;
      $("fields").innerHTML = subs.map((sb, n) => `
        <div class="subrow">${multi ? `<div class="sublbl">置換 ${n + 1}</div>` : ""}
          <label class="fld"><span>置き換える前（before）：探すパターン</span>
            <input type="text" class="pat" data-n="${n}" data-k="before" spellcheck="false" autocomplete="off"></label>
          <label class="fld"><span>置き換えた後（after）</span>
            <input type="text" class="pat" data-n="${n}" data-k="after" spellcheck="false" autocomplete="off" placeholder="（空にすると、当たった所を消します）"></label>
        </div>`).join("");
      $("fields").querySelectorAll("input").forEach((el) => {
        el.value = subs[+el.dataset.n][el.dataset.k];
        el.addEventListener("input", () => { const c = currentCode(); $("codeview").textContent = c; saveCode(i, c); });
        el.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); doRun(i); } });
      });
      $("fields").dataset.fns = JSON.stringify(subs.map((sb) => sb.fn));
      $("fnnote").textContent = subs.some((sb) => sb.fn === "resub_repeatedly")
        ? "この段階は、当たる所がなくなるまで置換を繰り返します（resub_repeatedly）。"
        : "当たる所を、すべて置き換えます（resub）。";
      $("codeview").textContent = buildCode(subs);
      return true;
    };
    const setRaw = (on, code) => {
      $("rawmode").checked = on;
      ed.hidden = !on;
      $("fields").hidden = on; $("fnnote").hidden = on; $("codebox").hidden = on;
      if (on) { ed.value = code; ed.style.height = Math.max(6, code.split("\n").length + 2) * 1.55 + "em"; }
    };
    const start = loadCode(i);
    if (setupFields(start)) setRaw(false, start); else setRaw(true, start);
    $("rawmode").onchange = () => {
      if ($("rawmode").checked) setRaw(true, currentCode());
      else if (setupFields(ed.value)) setRaw(false, ed.value);
      else { alert("このコードは入力欄の形に戻せません。「入力を消す」か「答え（お手本）を入れる」を押すと、入力欄の形に戻ります。"); $("rawmode").checked = true; }
    };
    ed.addEventListener("input", () => saveCode(i, ed.value));
    ed.addEventListener("keydown", (e) => {
      if (e.key === "Tab") { e.preventDefault(); const a = ed.selectionStart; ed.setRangeText("    ", a, ed.selectionEnd, "end"); saveCode(i, ed.value); }
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); doRun(i); }
    });
    $("run").onclick = () => doRun(i);
    $("reset").onclick = () => { saveCode(i, s.code); setupFields(s.code); setRaw(false, s.code); if (py) doRun(i); };
    $("clear").onclick = () => {
      const b = blankCode(i);
      saveCode(i, b); setupFields(b); setRaw(false, b);
      if (py) { userOut[i] = null; done[i] = false; recomputeFrom(i + 1); }
      lastRun = null; $("status").innerHTML = '<span class="info">入力を消しました。</span>'; showInput(i);
    };
    $("copy").onclick = () => copyText(currentCode(), $("copy"));
    $("next2").onclick = () => (location.hash = hashOf(i + 2));
    document.querySelectorAll(".tabs button[role=tab]").forEach((b) => {
      b.setAttribute("aria-selected", String(b.dataset.v === view));
      b.onclick = () => { view = b.dataset.v; document.querySelectorAll(".tabs button[role=tab]").forEach((x) => x.setAttribute("aria-selected", String(x === b))); showView(i); };
    });
    lastRun = null;
    showInput(i);
  }

  // お手本の形のコードを、入力欄の値に分ける（形が違えば null）
  function parseSubs(code) {
    const lines = code.trim().split("\n").map((l) => l.trim()).filter(Boolean);
    const str = String.raw`r(['"])(.*?)\1`;
    const A = [new RegExp("^before = " + str + "$"), new RegExp("^after = " + str + "$"), /^text = (resub|resub_repeatedly)\(text, before, after\)$/];
    if (lines.length === 3) {
      const b = lines[0].match(A[0]), a = lines[1].match(A[1]), t = lines[2].match(A[2]);
      if (b && a && t) return [{ before: b[2], after: a[2], fn: t[1] }];
    }
    const B = new RegExp(String.raw`^text = (resub|resub_repeatedly)\(text, r(['"])(.*?)\2, r(['"])(.*?)\4\)$`);
    const subs = [];
    for (const l of lines) { const m = l.match(B); if (!m) return null; subs.push({ before: m[3], after: m[5], fn: m[1] }); }
    return subs.length ? subs : null;
  }
  function pyStr(s) { return "r" + (s.includes("'") && !s.includes('"') ? '"' : "'") + s + (s.includes("'") && !s.includes('"') ? '"' : "'"); }
  function buildCode(subs) {
    if (subs.length === 1) {
      const sb = subs[0];
      return `before = ${pyStr(sb.before)}\nafter = ${pyStr(sb.after)}\ntext = ${sb.fn}(text, before, after)`;
    }
    return subs.map((sb) => `text = ${sb.fn}(text, ${pyStr(sb.before)}, ${pyStr(sb.after)})`).join("\n");
  }
  function currentCode() {
    const ed = $("code");
    if (!ed) return "";
    if (!ed.hidden) return ed.value;
    const fns = JSON.parse($("fields").dataset.fns || "[]");
    const subs = fns.map((fn) => ({ fn, before: "", after: "" }));
    $("fields").querySelectorAll("input").forEach((el) => { subs[+el.dataset.n][el.dataset.k] = el.value; });
    return buildCode(subs);
  }

  let lastRun = null; // {i, inp, res, model}
  function showInput(i) {
    if (!py) { $("view").innerHTML = ""; return; }
    const inp = inputOf(i);
    $("inputnote").textContent = i === 0 ? "入力：OCR のテキストそのもの" :
      inp.mine ? "入力：ひとつ前の段階の、あなたの結果" : "入力：ひとつ前の段階でエラーが出たため、お手本の結果を使っています";
    if (!lastRun) $("view").innerHTML = renderLines(linesWithMarks(inp.text, []));
  }
  function doRun(i) {
    if (!py) return;
    const code = currentCode();
    saveCode(i, code);
    const inp = inputOf(i).text;
    if (isBlank(code)) {
      userOut[i] = null; done[i] = false; recomputeFrom(i + 1);
      $("status").innerHTML = '<span class="ng">before（探すパターン）を入力してください。</span>';
      lastRun = null; showInput(i);
      return;
    }
    let res, model;
    try {
      model = runPy(STEPS[i].code, inp);
      res = runPy(code, inp);
    } catch (e) {
      userOut[i] = null;
      recomputeFrom(i + 1);
      $("status").innerHTML = `<span class="ng">エラー</span>　<span class="err">${esc(errText(e))}</span>`;
      lastRun = null;
      showInput(i);
      return;
    }
    userOut[i] = res.text;
    done[i] = res.text === model.text;
    recomputeFrom(i + 1);
    lastRun = { i, inp, res, model };
    const same = res.text === model.text;
    let diffNote = "";
    if (!same) {
      const a = res.text.split("\n"), b = model.text.split("\n");
      const ops = diffLines(a, b);
      const d = ops.filter((o) => o[0] !== "=").length;
      diffNote = `（お手本と違う行の出入りが ${d} 行あります）`;
    }
    const cnt = res.count === null ? "" : `当たった数：<strong>${res.count}</strong>　`;
    $("status").innerHTML = cnt + (same ? '<span class="ok">✓ お手本と同じ結果です</span>' :
      `<span class="ng">お手本と違う結果です</span> <span class="info">${diffNote} 違っていても、ねらいどおりなら問題ありません。</span>`);
    showView(i);
  }
  function showView(i) {
    if (!lastRun || lastRun.i !== i) { showInput(i); return; }
    const { inp, res } = lastRun;
    let html;
    if (view === "hits") {
      html = res.count === null ? '<div class="lines"><div class="gap">この段階のコードには before がないので、「変わったところ」で確かめてください。</div></div>'
        : renderLines(linesWithMarks(inp, res.spans), { onlyMarked: res.count > 0 && inp.split("\n").length > 60 });
    } else if (view === "diff") html = renderDiff(inp, res.text);
    else html = renderLines(res.text.split("\n").map(visible));
    $("view").innerHTML = html;
    const m = $("view").querySelector("mark, .ln.add, .ln.del");
    if (m) $("view").scrollTop = Math.max(0, m.closest(".ln").offsetTop - 40);
  }

  function finalText() {
    const last = userOut[N - 1];
    return typeof last === "string" ? { text: last, mine: true } : { text: ref[N - 1], mine: false };
  }
  function renderFinal() {
    $("main").classList.add("single");
    $("work").innerHTML = "";
    if (!py) { $("explain").innerHTML = "<h2>表を確かめる</h2><p>Python の準備ができるまでお待ちください。</p>"; return; }
    const { text, mine } = finalText();
    const rows = text.split("\n").filter((l) => l.trim() !== "");
    const body = rows.slice(0, 1000).map((r) => {
      const c = r.split("\t");
      return "<tr>" + c.map((v, k) => `<td${k === c.length - 1 && /^[\d,]+$/.test(v) ? ' class="num"' : ""}>${esc(v)}</td>`).join("") + "</tr>";
    }).join("");
    const bad = rows.filter((r) => r.split("\t").length !== 5).length;
    $("explain").innerHTML = `
      <p class="partlabel">まとめ</p>
      <h2>表を確かめる</h2>
      <p>${mine ? "あなたのコードで作った表です。" : "最後の段階がエラーだったため、お手本の結果を表示しています。"}全部で <strong>${rows.length}</strong> 行${bad ? `（5列になっていない行が <strong>${bad}</strong> 行あります）` : ""}。</p>
      <div class="actions">
        <button id="dl" class="primary" type="button">TSV をダウンロード</button>
      </div>
      <p class="small">TSV はタブ区切りのテキストです。Excel や Google スプレッドシートで開けます。</p>
      <h3>コードを持ち帰る（Google Colab 用）</h3>
      ${colabButtons("mine", "あなたのコード：このページで書き換えた29段階をそのまま入れたもの")}
      ${colabButtons("model", "完成品：お手本の29段階")}

      <h3>表を見て考えよう</h3>
      <ul>
        <li><strong>大文字と小文字</strong>：<code>Diphtheria</code> と <code>diphtheria</code> が両方あります。同じ病気として数えるには、どうすればよいでしょうか（ヒント：Python の <code>.lower()</code>）。</li>
        <li><strong>原本の誤植</strong>：<code>Diptheria</code>（h が抜けている）があります。これは OCR の誤りではなく、原本の誤植です。データにするとき直すべきでしょうか。直すなら、直したことをどこに記録しますか。</li>
        <li><strong>OCR の読み違い</strong>：<code>Morristovm.</code>（Morristown）、<code>Jefersonville.</code>（Jeffersonville）など、場所の名前にも揺れがあります。版面の画像と照らして確かめましょう。</li>
        <li><strong>表に入れなかったもの</strong>：人口（Estimated population）と死者の総数は、今回の表に入れていません。州と都市も区別していません。列を足すとしたら、どの段階をどう変えればよいでしょうか。</li>
      </ul>

      <h3>できた表（${rows.length > 1000 ? "最初の1000行" : "全部"}）</h3>
      <div class="view" style="border-top:1px solid var(--border)"><table class="result"><thead><tr><th>場所</th><th>期間</th><th>種類</th><th>病名</th><th>数</th></tr></thead><tbody>${body}</tbody></table></div>`;
    $("dl").onclick = () => {
      const blob = new Blob(["場所\t期間\t種類\t病名\t数\n" + rows.join("\n") + "\n"], { type: "text/tab-separated-values;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "public_health_reports_1908.tsv";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    wireColabButtons($("explain"));
  }

  // ───── Colab 用の書き出し ─────
  // 公開版の史料テキスト（Colab からはここを読む。手元のデモの URL は Colab から見えない）
  const PUBLIC_DATA_URL = "https://ayanosk.github.io/dh_for_classes/regex_lesson/data/report.txt";

  // kind: "base"（ベースコード）/ "model"（完成品）/ "mine"（あなたのコード）
  function colabCells(kind) {
    const cells = [];
    const md = (s) => cells.push({ type: "markdown", src: s });
    const code = (s) => cells.push({ type: "code", src: s });
    const title = { base: "ベースコード", model: "完成品（お手本）", mine: "あなたのコード" }[kind];
    md(`# 正規表現演習（Python 版）：${title}\n\nβ版 v${APP_VERSION}　https://ayanosk.github.io/dh_for_classes/regex_lesson/\n\n元のレッスン：Doug Knox, "Understanding Regular Expressions," *Programming Historian* 2 (2013), https://doi.org/10.46430/phen0033 （CC BY 4.0）を翻案。\n\n上のセルから順に、Shift＋Enter で実行してください。`);
    md("## 準備1：道具の関数を作る");
    code(HELPERS.trim());
    md("## 準備2：史料のテキストを読み込む");
    code(`import urllib.request\n\ntext = urllib.request.urlopen("${PUBLIC_DATA_URL}").read().decode("utf-8")\nprint(text[:1000])`);
    if (kind === "base") {
      md("## 置換をする\n\n演習のページの段階1から順に、`before`（探すパターン）と `after`（置き換える文字）を書き換えて実行します。\n段階ごとにこのセルをコピーして増やしていくと、あとで見返しやすくなります。\n繰り返しの段階では `resub` を `resub_repeatedly` に変えます。");
      code(`# 段階1：引用符を消す\nbefore = r'"'\nafter = r''\ntext = resub(text, before, after)\nprint(text[:1500])`);
      code(`# 段階2：\nbefore = r''\nafter = r''\ntext = resub(text, before, after)\nprint(text[:1500])`);
    } else {
      STEPS.forEach((st, i) => {
        md(`## 段階 ${i + 1}：${st.title}`);
        if (kind !== "mine") code(st.code);
        else if (isBlank(loadCode(i))) code(`# （この段階はまだ入力していません。お手本は次のとおりです）\n${st.code.split("\n").map((l) => "# " + l).join("\n")}`);
        else code(loadCode(i));
      });
    }
    md("## できた表を見る・保存する\n\n表の形になっていれば、下のセルで表として表示し、TSV ファイルに保存します（左の「ファイル」から ダウンロードできます）。");
    code(`import io\nimport pandas as pd\n\ntable = pd.read_csv(io.StringIO(text), sep="\\t", header=None, names=["場所", "期間", "種類", "病名", "数"])\ntable.to_csv("public_health_reports_1908.tsv", sep="\\t", index=False)\ntable`);
    return cells;
  }
  function cellsToText(cells) {
    return cells.map((c) => (c.type === "code" ? c.src : c.src.split("\n").map((l) => "# " + l).join("\n"))).join("\n\n") + "\n";
  }
  function cellsToNotebook(cells) {
    const lines = (s) => s.split("\n").map((l, k, a) => (k < a.length - 1 ? l + "\n" : l));
    return JSON.stringify({
      nbformat: 4, nbformat_minor: 5,
      metadata: { kernelspec: { name: "python3", display_name: "Python 3" }, language_info: { name: "python" } },
      cells: cells.map((c, k) => c.type === "code"
        ? { cell_type: "code", id: "c" + k, metadata: {}, execution_count: null, outputs: [], source: lines(c.src) }
        : { cell_type: "markdown", id: "c" + k, metadata: {}, source: lines(c.src) }),
    }, null, 1);
  }
  function download(name, content, type) {
    const blob = new Blob([content], { type });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const FILES = { base: "regex_base", model: "regex_complete", mine: "regex_mine" };
  function colabButtons(kind, label) {
    return `<div class="dlrow"><span class="dllabel">${label}</span>
      <button type="button" data-colab="${kind}" data-act="ipynb">ノートブック（.ipynb）をダウンロード</button>
      <button type="button" data-colab="${kind}" data-act="copy">コードをコピー</button></div>`;
  }
  function wireColabButtons(root) {
    root.querySelectorAll("button[data-colab]").forEach((b) => {
      b.onclick = () => {
        const cells = colabCells(b.dataset.colab);
        if (b.dataset.act === "copy") copyText(cellsToText(cells), b);
        else download(FILES[b.dataset.colab] + ".ipynb", cellsToNotebook(cells), "application/x-ipynb+json");
      };
    });
  }

  function copyText(t, btn) {
    const done = () => { const o = btn.textContent; btn.textContent = "コピーしました"; setTimeout(() => (btn.textContent = o), 1500); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(done, () => fallback());
    else fallback();
    function fallback() {
      const ta = document.createElement("textarea"); ta.value = t; document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); done(); } catch (e) { alert("コピーできませんでした。"); }
      ta.remove();
    }
  }

  // ───── 移動 ─────
  function pageFromHash() {
    const h = location.hash;
    if (h === "#final") return pages.length - 1;
    const m = h.match(/^#step-(\d+)$/);
    if (m) { const k = +m[1]; if (k >= 1 && k <= N) return k; }
    return 0;
  }
  function hashOf(k) { return k === 0 ? "#intro" : k === pages.length - 1 ? "#final" : "#step-" + k; }
  function buildJump() {
    const sel = $("jump");
    let html = '<option value="0">はじめに</option>';
    PARTS.forEach((p) => {
      html += `<optgroup label="${esc(p.title)}">`;
      STEPS.forEach((s, i) => { if (s.part === p.id) html += `<option value="${i + 1}">${i + 1}. ${esc(s.title)}</option>`; });
      html += "</optgroup>";
    });
    html += `<option value="${pages.length - 1}">表を確かめる</option>`;
    sel.innerHTML = html;
    sel.onchange = () => (location.hash = hashOf(+sel.value));
    updateJumpMarks();
  }
  function render() {
    cur = pageFromHash();
    $("jump").value = String(cur);
    $("prev").disabled = cur === 0;
    $("next").disabled = cur === pages.length - 1;
    const p = pages[cur];
    if (p.type === "intro") renderIntro();
    else if (p.type === "final") renderFinal();
    else renderStep(p.i);
    window.scrollTo(0, 0);
  }
  $("prev").onclick = () => (location.hash = hashOf(Math.max(0, cur - 1)));
  $("next").onclick = () => (location.hash = hashOf(Math.min(pages.length - 1, cur + 1)));
  window.addEventListener("hashchange", render);

  // ───── 起動 ─────
  async function boot() {
    $("app-version").textContent = `β版 v${APP_VERSION}`;
    $("app-version").onclick = () => {
      if (location.hash !== "#intro" && location.hash !== "") location.hash = "#intro";
      setTimeout(() => { const el = document.getElementById("changelog"); if (el) el.scrollIntoView(); }, 50);
    };
    $("save-browser").onclick = saveBrowser;
    $("save-progress").onclick = saveProgress;
    $("load-progress").onclick = () => $("load-file").click();
    $("load-file").onchange = (e) => { const f = e.target.files[0]; if (f) loadProgress(f); e.target.value = ""; };
    buildJump();
    render();
    const status = $("py-status");
    try {
      const [pyodide, txt] = await Promise.all([
        loadPyodide(),
        fetch(DATA_URL).then((r) => { if (!r.ok) throw new Error("史料のテキストを読み込めませんでした"); return r.text(); }),
      ]);
      py = pyodide;
      raw = txt.replace(/\r\n/g, "\n");
      py.runPython(HELPERS + RUNNER);
      let t = raw;
      for (let i = 0; i < N; i++) {
        const r = runPy(STEPS[i].code, t);
        refSpans[i] = r.spans;
        ref[i] = r.text;
        t = r.text;
      }
      recomputeFrom(0);
      status.textContent = "Python の準備ができました";
      status.className = "py-status ready";
      render();
    } catch (e) {
      status.textContent = "Python を読み込めませんでした（ネットワークを確かめて、再読み込みしてください）";
      status.className = "py-status error";
      console.error(e);
    }
  }
  boot();
})();
