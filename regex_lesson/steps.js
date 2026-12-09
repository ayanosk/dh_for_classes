// 段階の定義。code は Python。text に前の段階の結果が入った状態で実行される。
// parts は「部品 :: 意味」を1行ずつ書く（パターンを読む図になる）。
window.PARTS = [
  {
    id: "p1",
    title: "第1部　1つの記録を1行にする",
    lead: "OCR のテキストは、ページの柱や改行で記録がばらばらになっています。まず「1つの記録＝1行」にそろえます。",
  },
  {
    id: "p2",
    title: "第2部　場所と期間の列を作る",
    lead: "1行の中を、タブで「場所」「期間」の列に分けます。タブは表計算ソフトで列の区切りになる文字です。",
  },
  {
    id: "p3",
    title: "第3部　病名と数の書き方をそろえる",
    lead: "「diphtheria 1」「49 from tuberculosis」「One death from …」など、ばらばらな書き方を「病名 数」の形にそろえます。",
  },
  {
    id: "p4",
    title: "第4部　表にする",
    lead: "最後に「1つの病名＝1行」に分けて、表計算ソフトで開ける表（TSV）にします。",
  },
];

window.STEPS = [
  // ───────── 第1部 ─────────
  {
    part: "p1",
    title: "引用符を消す",
    body: String.raw`<p>OCR が、原本にない <code>"</code>（二重引用符）を紛れ込ませています（例：<code>Month of December," 1907.</code>）。まずは、文字そのものを探して消す、いちばん単純な置換です。</p>
<p><code>before</code> に探すパターン、<code>after</code> に置き換える文字を書きます。<code>after</code> を空にすると「消す」になります。</p>`,
    goal: `原本にない「"」（OCR の紛れ込み）を見つけて、消したい。`,
    ex: [`Month of December," 1907.`, `Month of December, 1907.`],
    parts: String.raw`" :: 引用符そのもの。特別な意味のない普通の文字なので、そのまま書けば当たる`,
    code: String.raw`before = r'"'
after = r''
text = resub(text, before, after)`,
  },
  {
    part: "p1",
    title: "行末の空白を消す",
    body: String.raw`<p>OCR のテキストは、どの行も最後に空白が1つ残っています。画面では見えませんが、あとのパターンの邪魔になるので先に消します。</p>
<p>このアプリの <code>resub</code> は、<code>^</code> と <code>$</code> が<strong>各行の</strong>頭と末に当たるように設定してあります（Python の <code>re.MULTILINE</code>）。</p>`,
    goal: `各行の最後に残っている、見えない空白を消したい。`,
    ex: [`Estimated population,␣`, `Estimated population,`],
    parts: String.raw` + :: 空白が1つ以上。2つ以上並んでいても、まとめて取る
$ :: 行末。行の途中の空白は残したいので、行末の空白だけに絞る`,
    code: String.raw`before = r' +$'
after = r''
text = resub(text, before, after)`,
  },
  {
    part: "p1",
    title: "ページの柱を消す",
    body: String.raw`<p>各ページの上にある「日付と頁番号」の行（柱）は本文ではありません。OCR の揺れで <code>205 February 21, 1908</code>、<code>.February 21 , 1908 206</code>、<code>• February 21, 1908 208</code> と形が違いますが、<code>February 21</code> はどれにも入っています。</p>
<p>その前後を <code>.*</code>（何でも0文字以上）で受ければ、形の違いを気にせずに行全体に当たります。最後の <code>\n</code>（改行）まで含めて消すと、行そのものがなくなります。</p>`,
    goal: `「February 21」を含む行（ページの柱）を、行ごと消したい。`,
    ex: [`205 February 21, 1908⏎`, `（行ごと消える）`],
    parts: String.raw`^ :: 行頭から当てる。行の一部ではなく、行全体を対象にするため
.* :: 何でも0文字以上。「205 」「.」「• 」など、前の部分の揺れを吸収する
February 21 :: どの柱にも共通する手がかり
.* :: 何でも0文字以上。うしろの「, 1908 206」などの揺れを吸収する
\n :: 行末の改行。これも含めて消さないと、空行が残る`,
    code: String.raw`before = r'^.*February 21.*\n'
after = r''
text = resub(text, before, after)`,
  },
  {
    part: "p1",
    title: "本文でない行を消す",
    body: String.raw`<p>本文でない行がほかにもあります。</p>
<ul><li>表題（2行）：<code>STATISTICAL REPORTS …</code> と <code>… UNTABULATED.</code></li>
<li><code>Received out of regular order.</code>：「順番どおりに届かなかった報告」という注記</li>
<li><code>For month of December, 1907, see Public Health Reports, …</code>：「別の号を見よ」という参照</li></ul>
<p>選択の <code>|</code> でまとめて書きます。最後の <code>\n+</code> で、うしろに続く空行もいっしょに消します。</p>`,
    goal: `表題・注記・参照の行を見つけて、行ごと消したい。`,
    ex: [`Received out of regular order.⏎⏎`, `（行ごと消える）`],
    parts: String.raw`^.* :: 行頭から何でも。行全体を対象にするため
(A|B|C|D) :: 4種類の手がかりの、どれか1つがあればよい
.* :: 手がかりのうしろは何でも
\n+ :: 改行と、そのうしろに続く空行も、まとめて消す`,
    code: String.raw`before = r'^.*(STATISTICAL REPORTS|UNTABULATED|Received out of regular order|see Public Health Reports).*\n+'
after = r''
text = resub(text, before, after)`,
  },
  {
    part: "p1",
    title: "行末のハイフンで単語をつなぐ",
    body: String.raw`<p>活字の版面では、行に収まらない語をハイフンで2行に分けています（<code>tuber-</code> ＋ <code>culosis</code>）。数も同じです（<code>114,-</code> ＋ <code>835</code>）。「ハイフン＋改行」を消して、1語に戻します。</p>
<p>確かめる習慣：<em>本当に</em>ハイフンでつながる語（Twenty-four など）が行末に来ていたら、この置換で壊れます。この文書では起きていませんが、結果を見て確かめるのが大事です。</p>`,
    goal: `行末で2つに分かれた語を、1語に戻したい。`,
    ex: [`tuber-⏎culosis`, `tuberculosis`],
    parts: String.raw`- :: 行末に残ったハイフン
\n :: その直後の改行。ハイフンと改行が並ぶ所だけが、語の分かれ目`,
    code: String.raw`before = r'-\n'
after = r''
text = resub(text, before, after)`,
  },
  {
    part: "p1",
    title: "ページをまたいだ段落をつなぐ",
    body: String.raw`<p>柱を消した跡には、改行が3つ以上続いています。そこには2種類あります。</p>
<ul><li>段落の<strong>途中で</strong>ページが変わった所：次の行が小文字（<code>tuberculosis.</code>）や <code>Cases</code> で始まる</li>
<li>記録と記録の<strong>あいだ</strong>：次の行が大文字の地名（<code>Illinois</code>）や <code>Month</code> で始まる</li></ul>
<p>前者だけを空白でつなぎます。<code>(?= )</code> は前後読み（肯定先読み）で、「直後が〜である」ことを確かめるだけで、その文字は置き換えません。</p>`,
    goal: `ページの変わり目で切れた段落だけを、空白でつなぎたい（記録と記録の区切りは、つながない）。`,
    ex: [`and 18 from⏎⏎⏎⏎⏎tuberculosis.`, `and 18 from tuberculosis.`],
    parts: String.raw`\n{3,} :: 改行が3つ以上。柱を消した跡に残る
(?=[a-z]|Cases) :: 直後が小文字か Cases のときだけ（＝段落の続き）。確かめるだけで、その文字は消さない`,
    code: String.raw`before = r'\n{3,}(?=[a-z]|Cases)'
after = r' '
text = resub(text, before, after)`,
  },
  {
    part: "p1",
    title: "段落の中の改行を空白にする",
    body: String.raw`<p>段落の中の改行は1つ、段落の区切りは2つ（空行）です。「改行でない文字＋改行＋改行でない文字」のときだけ、真ん中の改行を空白にします。</p>
<p>両側の文字は <code>( )</code> で取り出して（キャプチャ）、置換文字列の <code>\1</code> <code>\2</code> で書き戻します。書き戻さないと、改行の前後の文字が消えてしまいます。</p>`,
    goal: `段落の中の改行を空白にして、1つの段落を1行にしたい（段落の区切りの空行は残す）。`,
    ex: [`Estimated population,⏎122,931.`, `Estimated population, 122,931.`],
    parts: String.raw`([^\n]) :: 改行の前の1文字。消さずに \1 で書き戻す
\n :: 改行1つ。ここだけを空白にしたい
([^\n]) :: 改行のうしろの1文字。\2 で書き戻す。改行が2つ続く所（段落の区切り）は、ここが改行なので当たらない`,
    code: String.raw`before = r'([^\n])\n([^\n])'
after = r'\1 \2'
text = resub(text, before, after)`,
    tip: String.raw`別解：前後読みを使うと、書き戻しが要りません。<code>before = r'(?&lt;=[^\n])\n(?=[^\n])'</code>、<code>after = r' '</code>`,
  },
  {
    part: "p1",
    title: "空行を消す",
    body: String.raw`<p>残った空行（改行の連続）を、改行1つにまとめます。これで「1つの記録＝1行」になります。結果の全体を見て、確かめてください。</p>`,
    goal: `段落の区切りの空行を消して、1つの記録を1行にしたい。`,
    ex: [`… tuberculosis.⏎⏎Quarter ended …`, `… tuberculosis.⏎Quarter ended …`],
    parts: String.raw`\n+ :: 改行が1つ以上。続いている改行を、改行1つにまとめる`,
    code: String.raw`before = r'\n+'
after = r'\n'
text = resub(text, before, after)`,
  },
  {
    part: "p1",
    title: "気づいて直す：Morbidity の行",
    body: String.raw`<p>前の段階の結果をよく見ると、Indiana の記録のあとに <code>Morbidity :</code> で始まる行があります。これは Indiana の患者数（罹患）の続きですが、原本で段落が分かれていたため、別の行になりました。</p>
<p>決まった規則では拾えない例外は、<strong>結果を見て見つけ、個別に直す</strong>しかありません。「直後が Morbidity である改行」を空白にして、前の行につなぎます。</p>`,
    goal: `「Morbidity :」で始まる行を、前の Indiana の行につなぎたい。`,
    ex: [`… 315 from tuberculosis.⏎Morbidity : …`, `… 315 from tuberculosis. Morbidity : …`],
    parts: String.raw`\n :: つなぎたい所の改行
(?=Morbidity) :: 直後が Morbidity の改行だけに絞る。Morbidity は消さずに残す`,
    code: String.raw`before = r'\n(?=Morbidity)'
after = r' '
text = resub(text, before, after)`,
  },

  // ───────── 第2部 ─────────
  {
    part: "p2",
    title: "ダッシュをタブにする",
    body: String.raw`<p><code>Arizona. — Quarter ended June 30, 1907.</code> のように、場所と期間は長いダッシュ（—）で区切られています。これをタブ（<code>\t</code>）に置き換えます。</p>
<p>—はキーボードにない文字なので、テキストからコピーして使います。前後の空白は、あってもなくても当たるように <code> ?</code> を付けます（<code>Butte.— Month</code> のように空白がない所があります）。</p>`,
    goal: `場所と期間のあいだのダッシュを、列の区切り（タブ）にしたい。`,
    ex: [`Arizona. — Quarter ended …`, `Arizona.→Quarter ended …`],
    parts: String.raw` ? :: ダッシュの前の空白。ない所もあるので、0個か1個
— :: 長いダッシュ。場所と期間の区切り
 ? :: ダッシュのうしろの空白。同じく0個か1個`,
    code: String.raw`before = r' ?— ?'
after = r'\t'
text = resub(text, before, after)`,
  },
  {
    part: "p2",
    title: "例外を直す：New Jersey の期間",
    body: String.raw`<p>New Jersey の記録だけ、期間が文の中に書かれています（<code>Keports to the State board of health for the month ended January 15, 1908, show …</code>。Keports は Reports の OCR の読み違い）。</p>
<p>次の段階のパターンに合うように、<code>Month ended January 15, 1908.</code> の形に書き換えます。期間の部分は <code>( )</code> で取り出して <code>\1</code> で書き戻します。</p>`,
    goal: `New Jersey の文の中にある期間を、ほかの記録と同じ「Month ended …」の形にしたい。`,
    ex: [`Keports … for the month ended January 15, 1908, show`, `Month ended January 15, 1908. Reports show`],
    parts: String.raw`Keports … the month :: 書き換えたい文の前半。そのまま書く
(ended [A-Z][a-z]+ \d+, 19\d\d) :: 残したい期間の部分。\1 で書き戻す
, show :: 書き換えたい文の後半`,
    code: String.raw`before = r'Keports to the State board of health for the month (ended [A-Z][a-z]+ \d+, 19\d\d), show'
after = r'Month \1. Reports show'
text = resub(text, before, after)`,
  },
  {
    part: "p2",
    title: "期間に印を付ける",
    body: String.raw`<p>期間は <code>Month of December, 1907.</code>、<code>Quarter ended June 30, 1907.</code>、<code>Twenty-four days ended February 7, 1908.</code> など、形がいくつもあります。共通点は「語＋<code>of</code> か <code>ended</code>＋大文字で始まる月＋…＋<code>19xx.</code>」です。</p>
<p>見つけた期間を <code>&lt;t&gt;</code> と <code>&lt;/t&gt;</code> で挟みます。これは自分で決めた目印で、HTML ではありません。あとで場所をそろえるときの手がかりにして、最後に外します。<code>(?: )</code> はキャプチャなしの括弧で、選択をまとめるだけで番号を付けません。</p>`,
    goal: `いろいろな形の期間を見つけて、<t> と </t> の目印で挟みたい。`,
    ex: [`Quarter ended June 30, 1907.`, `<t>Quarter ended June 30, 1907.</t>`],
    parts: String.raw`[-A-Za-z ]+ :: 期間の頭の語（Month、Quarter、Twenty-four days など）
 (?:of|ended) :: of か ended。どの期間にも、どちらかが必ず入る
 [A-Z][a-z, 0-9]+ :: 大文字で始まる月と、日付
 19\d\d\. :: 年とピリオド。期間の終わりの手がかり
( … ) :: 全体を囲んで、見つけた期間を \1 で書き戻し、前後に目印を付ける`,
    code: String.raw`before = r'([-A-Za-z ]+ (?:of|ended) [A-Z][a-z, 0-9]+ 19\d\d\.)'
after = r'<t>\1</t>'
text = resub(text, before, after)`,
  },
  {
    part: "p2",
    title: "州と都市を1列にまとめる",
    body: String.raw`<p><code>Connecticut. — Stamford. — Month of …</code> のように州と都市の両方がある行は、場所が2列になっています。<code>[^\t\n]+</code>（タブでも改行でもない文字の並び）が、ちょうど1つの列に当たります。2つの列を <code> / </code> でつないで1列にします。</p>
<p>正規表現の限界：<code>Arizona.</code> は州、<code>Oakland.</code> は都市ですが、文字の形からは区別できません。区別するには、州の名前の一覧という<strong>知識</strong>が要ります。</p>`,
    goal: `「州→都市→期間」と場所が2列ある行を、「州 / 都市」の1列にまとめたい。`,
    ex: [`Connecticut.→Stamford.→<t>…`, `Connecticut. / Stamford.→<t>…`],
    parts: String.raw`^([^\t\n]+) :: 1列目＝州。\1 で書き戻す
\t :: 列の区切り（ここを「 / 」に変えたい）
([^\t\n]+) :: 2列目＝都市。\2 で書き戻す
\t<t> :: そのうしろが期間であること。場所が2列ある行だけに絞る`,
    code: String.raw`before = r'^([^\t\n]+)\t([^\t\n]+)\t<t>'
after = r'\1 / \2\t<t>'
text = resub(text, before, after)`,
  },
  {
    part: "p2",
    title: "場所のない行に空の列を足す",
    body: String.raw`<p><code>Quarter ended September 30, 1907.</code> のように、前の記録と同じ場所の続きには、場所が書かれていません。行頭に空の列（タブ）を足して、期間の列の位置をほかの行とそろえます。</p>`,
    goal: `場所が書かれていない行の頭に空の列を足して、期間の位置をそろえたい。`,
    ex: [`<t>Quarter ended September 30, 1907.</t> …`, `→<t>Quarter ended September 30, 1907.</t> …`],
    parts: String.raw`^<t> :: 行頭がいきなり期間の目印。場所が書かれていない行だけに当たる`,
    code: String.raw`before = r'^<t>'
after = r'\t<t>'
text = resub(text, before, after)`,
  },
  {
    part: "p2",
    title: "場所を下の行に写す（くり返し）",
    body: String.raw`<p>空の場所の列に、すぐ上の行の場所を写します。1回の置換では1行下にしか写らないので、<strong>変化がなくなるまで繰り返す</strong> <code>resub_repeatedly</code> を使います。</p>
<div class="fig fill"><div><span class="cell hit">Arizona.</span><span class="cell">Quarter ended June 30</span></div><div><span class="cell empty">（空）</span><span class="cell">Quarter ended September 30</span></div><div><span class="cell empty">（空）</span><span class="cell">Quarter ended December 31</span></div><div class="arrow">↓ 1回目で2行目に、2回目で3行目に写る</div><div><span class="cell hit">Arizona.</span><span class="cell">Quarter ended June 30</span></div><div><span class="cell hit">Arizona.</span><span class="cell">Quarter ended September 30</span></div><div><span class="cell hit">Arizona.</span><span class="cell">Quarter ended December 31</span></div></div>`,
    goal: `空の場所の列に、すぐ上の行の場所を写したい。`,
    ex: [`Arizona.→<t>…⏎→<t>…`, `Arizona.→<t>…⏎Arizona.→<t>…`],
    parts: String.raw`^([^\t\n]+) :: 上の行の場所。写したいもの（\1）
(\t.*\n) :: 上の行の残りと改行。そのまま残す（\2）
\t<t> :: 次の行が空の場所で始まる。ここに \1 を入れる`,
    code: String.raw`before = r'^([^\t\n]+)(\t.*\n)\t<t>'
after = r'\1\2\1\t<t>'
text = resub_repeatedly(text, before, after)`,
  },

  // ───────── 第3部 ─────────
  {
    part: "p3",
    title: "英語で書かれた数を数字にする",
    body: String.raw`<p><code>One death from enteric fever</code>、<code>Two deaths from diphtheria</code> のように、文頭の数が英語で書かれています。数字に直します。置換を2行続けて書いてもかまいません。</p>
<p><code>\b</code> は語の境目です。<code>None</code> の中の one には当たりません。</p>`,
    goal: `英語で書かれた数（One、Two）を、数字にしたい。`,
    ex: [`One death from enteric fever`, `1 death from enteric fever`],
    parts: String.raw`\b :: 語の境目。ほかの語の一部（None など）には当てない
One :: 置き換えたい語（置換2では Two）
\b :: 語の境目`,
    code: String.raw`text = resub(text, r'\bOne\b', r'1')
text = resub(text, r'\bTwo\b', r'2')`,
  },
  {
    part: "p3",
    title: "and をカンマにそろえる",
    body: String.raw`<p>並びの最後は <code>smallpox 2, and 49 from …</code> や <code>Diphtheria 3 and measles 4</code> のように and でつながっています。区切りをカンマにそろえます。<code>,?</code> で、and の前のカンマがあってもなくても当たります。</p>`,
    goal: `並びの区切りを、すべてカンマにそろえたい。`,
    ex: [`smallpox 2, and 49 from tuberculosis`, `smallpox 2, 49 from tuberculosis`],
    parts: String.raw`,? :: and の前のカンマ。ある所とない所がある
 and  :: 区切りに使われている and（前後の空白も含める）`,
    code: String.raw`before = r',? and '
after = r', '
text = resub(text, before, after)`,
  },
  {
    part: "p3",
    title: "deaths from を from にそろえる",
    body: String.raw`<p><code>1 death from</code>、<code>2 deaths from</code> を <code>1 from</code>、<code>2 from</code> にします。<code>s?</code> で単数と複数の両方に当たります。数は <code>(\d)</code> で取り出して書き戻します。</p>`,
    goal: `「1 death from」「2 deaths from」を、「1 from」「2 from」にそろえたい。`,
    ex: [`1 death from enteric fever`, `1 from enteric fever`],
    parts: String.raw`(\d) :: 数。残したいので \1 で書き戻す
 deaths? :: death か deaths。取り除きたい部分
 from :: そのまま残す語`,
    code: String.raw`before = r'(\d) deaths? from'
after = r'\1 from'
text = resub(text, before, after)`,
  },
  {
    part: "p3",
    title: "not のない reported を消す",
    body: String.raw`<p><code>2 from tuberculosis reported.</code> の reported は、このままだと病名の一部と見なされてしまいます。一方、<code>Total number of deaths not reported.</code> の reported は、あとで目印に使うので残します。</p>
<p><code>(?&lt;!not)</code> は否定戻り読みで、「直前が not でない」ことを確かめます。</p>`,
    goal: `病名のうしろの reported を消したい（not reported の reported は、あとで使うので残す）。`,
    ex: [`2 from tuberculosis reported.`, `2 from tuberculosis.`],
    parts: String.raw`(?<!not) :: 直前が not でない所だけに絞る。確かめるだけ
 reported :: 消したい語`,
    code: String.raw`before = r'(?<!not) reported'
after = r''
text = resub(text, before, after)`,
  },
  {
    part: "p3",
    title: "「数 from 病名」を「病名 数」にする",
    body: String.raw`<p>死者の内訳には <code>diphtheria 1</code>（病名 数）と <code>49 from tuberculosis</code>（数 from 病名）の2つの書き方があります。後者の順番を入れ替えて、前者にそろえます。</p>
<p>数は3桁区切りがあるので <code>\d+(?:,\d{3})*</code> と書きます（1,218 に当たり、うしろの区切りのカンマは取らない）。病名は1語か2語です（enteric fever）。</p>`,
    goal: `「49 from tuberculosis」を「tuberculosis 49」の順にしたい（「diphtheria 1」と同じ形にそろえる）。`,
    ex: [`49 from tuberculosis`, `tuberculosis 49`],
    parts: String.raw`(\d+(?:,\d{3})*) :: 数（\1）。1,218 のような3桁区切りも1つの数として取り、うしろの区切りのカンマは取らない
 from  :: 取り除く語
([a-z]+(?: [a-z]+)?) :: 病名（\2）。enteric fever のような2語まで`,
    code: String.raw`before = r'(\d+(?:,\d{3})*) from ([a-z]+(?: [a-z]+)?)'
after = r'\2 \1'
text = resub(text, before, after)`,
  },
  {
    part: "p3",
    title: "Indiana の書き方をそろえる",
    body: String.raw`<p>Indiana の患者数だけ <code>Diphtheria, 340 cases in 44 counties ;</code>（病名, 数 cases in 数 counties）という書き方です。郡の数は表に入れないので消し、「病名 数,」の形にします。</p>`,
    goal: `Indiana の「Diphtheria, 340 cases in 44 counties ;」を、「Diphtheria 340,」の形にしたい。`,
    ex: [`Diphtheria, 340 cases in 44 counties ;`, `Diphtheria 340,`],
    parts: String.raw`([A-Za-z][a-z ]+) :: 病名（\1）
, :: 取り除くカンマ
(\d+(?:,\d{3})*) :: 患者数（\2）
 cases in \d+ counties ?[;.] :: 取り除く部分（郡の数と区切り）`,
    code: String.raw`before = r'([A-Za-z][a-z ]+), (\d+(?:,\d{3})*) cases in \d+ counties ?[;.]'
after = r'\1 \2,'
text = resub(text, before, after)`,
  },
  {
    part: "p3",
    title: "死者の内訳に印を付ける",
    body: String.raw`<p>死者の内訳は <code>including</code> のあとに続きます。死者の総数が分からない記録は <code>Total number of deaths not reported. diphtheria 2, …</code> と続きます。どちらの位置にも、タブで挟んだ <code>Deaths</code> を入れて列にします。</p>`,
    goal: `死者の内訳が始まる所に、列の区切りと「Deaths」の印を入れたい。`,
    ex: [`… deaths 292, including diphtheria 1, …`, `… deaths 292, →Deaths→diphtheria 1, …`],
    parts: String.raw`including  :: ふつうの記録で、内訳の始まり
| :: または
not reported\. (?=[a-z]) :: 総数が不明な記録で、内訳の始まり（直後が小文字の病名）`,
    code: String.raw`before = r'(including |not reported\. (?=[a-z]))'
after = r'\tDeaths\t'
text = resub(text, before, after)`,
  },
  {
    part: "p3",
    title: "患者数に印を付ける",
    body: String.raw`<p>患者数は <code>Cases:</code> のあとに続きます。OCR では <code>Cases :</code> と空白が入ることがあり、Indiana は <code>Morbidity :</code> です。どれもタブで挟んだ <code>Cases</code> にします。</p>`,
    goal: `患者数が始まる所に、列の区切りと「Cases」の印を入れたい。`,
    ex: [`Cases : Diphtheria 3`, `→Cases→Diphtheria 3`],
    parts: String.raw`(Cases|Morbidity) :: 患者数の始まりを示す語
 ?:  :: コロンと、そのうしろの空白。コロンの前の空白は、ある所とない所がある`,
    code: String.raw`before = r'(Cases|Morbidity) ?: '
after = r'\tCases\t'
text = resub(text, before, after)`,
  },
  {
    part: "p3",
    title: "内訳の前の文を消す",
    body: String.raw`<p>期間と内訳のあいだにある <code>Estimated population, 122,931. Total number of deaths 292,</code> などを消します（人口と死者の総数は、今回は表に入れません）。</p>`,
    goal: `期間と内訳のあいだにある文（人口・死者の総数）を消したい。`,
    ex: [`…1907.</t> Estimated population, 122,931. Total number of deaths 292, →Deaths→`, `…1907.</t>→Deaths→`],
    parts: String.raw`(</t>) :: 期間の終わりの目印。残すので \1 で書き戻す
[^\t\n]* :: そこから次の列までの文。ここを消したい
\t(Deaths|Cases)\t :: 最初の印。残すので \2 で書き戻す`,
    code: String.raw`before = r'(</t>)[^\t\n]*\t(Deaths|Cases)\t'
after = r'\1\t\2\t'
text = resub(text, before, after)`,
  },
  {
    part: "p3",
    title: "内訳のない行を消す",
    body: String.raw`<p><code>Total number of deaths, 9.</code> だけで内訳のない記録（Bozeman）は、表に入れるものがないので行ごと消します。<code>(?! )</code> は否定先読みで、「この行のどこにも Deaths・Cases の印がない」ことを確かめます。</p>`,
    goal: `Deaths も Cases もない行（内訳のない記録）を、行ごと消したい。`,
    ex: [`Bozeman.→<t>…</t> Estimated population, 4,000. Total number of deaths, 9.⏎`, `（行ごと消える）`],
    parts: String.raw`^ :: 行頭
(?!.*\t(Deaths|Cases)\t) :: 行のどこにも印がないときだけ。確かめるだけ
.*\n :: 行全体と改行`,
    code: String.raw`before = r'^(?!.*\t(Deaths|Cases)\t).*\n'
after = r''
text = resub(text, before, after)`,
  },

  // ───────── 第4部 ─────────
  {
    part: "p4",
    title: "Cases を別の行に分ける",
    body: String.raw`<p>1行に Deaths と Cases の両方がある記録を2行に分けます。場所と期間（<code>\1</code>）は、両方の行の頭に写します。</p>
<div class="fig"><div><span class="cell g1">場所 期間</span><span class="cell g2">Deaths …</span><span class="cell g3">Cases …</span></div><div class="arrow">↓</div><div><span class="cell g1">場所 期間</span><span class="cell g2">Deaths …</span></div><div><span class="cell g1">場所 期間</span><span class="cell g3">Cases …</span></div></div>`,
    goal: `1行に Deaths と Cases の両方がある記録を、2行に分けたい。`,
    ex: [`場所→期間→Deaths→… →Cases→…`, `場所→期間→Deaths→…⏎場所→期間→Cases→…`],
    parts: String.raw`^([^\t\n]*\t[^\t\n]*\t) :: 場所と期間の2列。両方の行の頭に写す（\1）
(Deaths\t.*?) :: Deaths の部分（\2）。1行目に残す
 ?\t(Cases\t.*)$ :: Cases の部分（\3）。改行して2行目に送る`,
    code: String.raw`before = r'^([^\t\n]*\t[^\t\n]*\t)(Deaths\t.*?) ?\t(Cases\t.*)$'
after = r'\1\2\n\1\3'
text = resub(text, before, after)`,
  },
  {
    part: "p4",
    title: "病名ごとに行を分ける（くり返し）",
    body: String.raw`<p>先頭の「病名 数」を1つだけ取り出して1行にし、残りを次の行へ送ります。これを変化がなくなるまで繰り返すと、1つの病名が1行になります。</p>
<div class="fig"><div><span class="cell g1">場所 期間 Deaths</span><span class="cell g2">diphtheria 1,</span><span class="cell">enteric fever 4, scarlet fever 11 …</span></div><div class="arrow">↓ 1回目</div><div><span class="cell g1">場所 期間 Deaths</span><span class="cell g2">diphtheria → 1</span></div><div><span class="cell g1">場所 期間 Deaths</span><span class="cell">enteric fever 4, scarlet fever 11 …</span></div><div class="arrow">↓ 2回目、3回目…</div></div>`,
    goal: `「病名 数」を先頭から1つずつ取り出して、1行に1つにしたい。`,
    ex: [`場所→期間→Deaths→diphtheria 1, enteric fever 4, …`, `場所→期間→Deaths→diphtheria→1⏎場所→期間→Deaths→enteric fever 4, …`],
    parts: String.raw`^([^\t\n]*\t[^\t\n]*\t(?:Deaths|Cases)\t) :: 場所・期間・種類。毎回、行の頭に写す（\1）
([A-Za-z][a-z]*(?: [a-z]+)?) :: 先頭の病名（\2）
 (\d+(?:,\d{3})*) :: その数（\3）
[,.;]* (.+)$ :: 区切りと、残りの全部（\4）。改行して次の行へ送る`,
    code: String.raw`before = r'^([^\t\n]*\t[^\t\n]*\t(?:Deaths|Cases)\t)([A-Za-z][a-z]*(?: [a-z]+)?) (\d+(?:,\d{3})*)[,.;]* (.+)$'
after = r'\1\2\t\3\n\1\4'
text = resub_repeatedly(text, before, after)`,
  },
  {
    part: "p4",
    title: "最後の病名を整える",
    body: String.raw`<p>繰り返しのあとも、各記録の最後の病名だけは「病名 数.」の形で残ります（うしろに残りがないので、前の段階のパターンに当たらない）。病名と数のあいだをタブにし、うしろのピリオドを消します。</p>`,
    goal: `各記録の最後に残った「病名 数.」を、「病名→数」の2列にしたい。`,
    ex: [`場所→期間→Deaths→tuberculosis 49.`, `場所→期間→Deaths→tuberculosis→49`],
    parts: String.raw`^(…(?:Deaths|Cases)\t) :: 場所・期間・種類（\1）
([A-Za-z][a-z]*(?: [a-z]+)?) :: 病名（\2）
 (\d+(?:,\d{3})*) :: 数（\3）。病名とのあいだの空白をタブに変える
[,.;]*$ :: 行末に区切りの記号があれば、消す`,
    code: String.raw`before = r'^([^\t\n]*\t[^\t\n]*\t(?:Deaths|Cases)\t)([A-Za-z][a-z]*(?: [a-z]+)?) (\d+(?:,\d{3})*)[,.;]*$'
after = r'\1\2\t\3'
text = resub(text, before, after)`,
  },
  {
    part: "p4",
    title: "目印を外す",
    body: String.raw`<p>期間の目印 <code>&lt;t&gt;</code> <code>&lt;/t&gt;</code> を外して完成です。<code>/?</code> で、スラッシュがあってもなくても当たります。「表を確かめる」に進んで、できた表を見てみましょう。</p>`,
    goal: `期間の目印 <t> と </t> を外したい。`,
    ex: [`<t>Quarter ended June 30, 1907.</t>`, `Quarter ended June 30, 1907.`],
    parts: String.raw`< :: 目印の始まり
/? :: スラッシュが0個か1個。<t> と </t> の両方に当てる
t> :: 目印の残り`,
    code: String.raw`before = r'</?t>'
after = r''
text = resub(text, before, after)`,
  },
];
