# 並行タスク（NOW DOING 複数起動） Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 集中画面で最大3タスクを並べ、タブ／スワイプで切り替えながら1つのタイマーで進められるようにする。

**Architecture:** `run` を `{ ids: [...], id: 表示中, seg, pomo }` に拡張する。`run.id` は「表示中タスク」として残すので、`curTask()` ベースの既存処理（converge.js 含む）はそのまま動く。作業時間の按分は純粋関数 `Parallel.split` に切り出して node テストする。表示は今の1タスク画面を表示中タスクで描き、タイマー下にタブ行を差し込む。

**Tech Stack:** vanilla JS（IIFE / window グローバル）、node でのスクリプトテスト（tests/*.test.js 形式）。

**Spec:** `docs/superpowers/specs/2026-12-12-parallel-doing-design.md`

## Global Constraints
- タイマーは1つ。ゲーム・休憩・一時停止は全タスク共通。
- 作業時間 = 経過時間 ÷ 並んでいるタスク数。タスクが減ったら、その時点から分母を減らす。
- 1タスクのときは今と完全に同じ見た目（タブを出さない）。
- 上限3タスク。
- `git add -A` / `git add .` 禁止。ファイルを個別に add。
- sw.js の CACHE を `bukkowasu-v51` に上げ、FILES に `js/parallel.js` を追加。
- Chrome 確認時は localStorage をバックアップ・復元。マイク等の権限は許可しない。

## Review Focus
- 並行中に GAME（WAKE UP）へ行って戻る → 全タスクが並んだまま戻る（1つに減らない）。→ Task 3 の確認手順
- 並行中に「できた → 壊す」で1つ壊す → 壊した後に残りのタスクで集中画面へ戻る。最後の1つなら今まで通り一覧に残る。→ Task 4
- ポモドーロ 25分到達（work→break）で、按分された作業時間が全タスクに書かれる。→ Task 1 のテスト + Task 3
- 並行中のタスクが別経路（一覧の長押し破壊など）で終わっている → 次の描画で ids から除かれる。→ Task 3 `pruneRun`
- 5秒未満の按分片は記録しない既存ルールで、合計が少し欠けることがある → 許容（split は合計を保存し、logTime 側の 5秒ルールで落ちる分は仕様通り）。

---

### Task 1: 按分の純粋関数 `js/parallel.js`

**Files:**
- Create: `js/parallel.js`
- Create: `tests/parallel.test.js`
- Modify: `index.html:114`（converge.js の前に `<script src="js/parallel.js"></script>`）
- Modify: `sw.js:2-3`（CACHE `bukkowasu-v51`、FILES に `'js/parallel.js'`）

**Interfaces:**
- Produces: `window.Parallel.split(seg: number, now: number, ids: string[]) -> Array<{ id: string, at: number, end: number }>`
  - 経過 `now - seg` を `ids.length` で等分し、ids の順に **連続した区間** として返す（1件目 at=seg、最後の end=now）。タイムライン上で重ならない。
  - 端数は最後の要素に寄せ、合計が必ず `now - seg` になる。
  - `ids` が空、または `now <= seg` なら `[]`。
- Produces: `window.Parallel.MAX = 3`

- [ ] **Step 1: テストを書く** `tests/parallel.test.js`（arcade テストと同じく `new Function(fs.readFileSync(...))()` で読み込み、`ok(cond, msg)` で数える）
  - `split(1000, 4000, ['a'])` → `[{id:'a', at:1000, end:4000}]`
  - `split(0, 3000, ['a','b','c'])` → 各 1000ms、a=[0,1000] b=[1000,2000] c=[2000,3000]
  - `split(0, 1000, ['a','b','c'])` → 合計 1000、最後の end === 1000、各区間の end === 次の at
  - `split(0, 1000, [])` → `[]`、`split(5000, 5000, ['a'])` → `[]`
  - `Parallel.MAX === 3`
  - 失敗数 > 0 なら `process.exit(1)`、最後に `console.log(\`${n - fail}/${n} ok\`)`
- [ ] **Step 2: 失敗を確認** `node tests/parallel.test.js` → ファイルが無いので ENOENT で失敗
- [ ] **Step 3: `js/parallel.js` を実装**（`window.Parallel = { split, MAX: 3 }`。`Math.floor` で1件分を出し、最後に残りを寄せる）
- [ ] **Step 4: 通ることを確認** `node tests/parallel.test.js && node tests/arcade-judge.test.js && node tests/arcade-rounds.test.js` → 全部 ok
- [ ] **Step 5: Commit** `git add js/parallel.js tests/parallel.test.js index.html sw.js` → `Add Parallel.split for dividing work time across parallel tasks`

### Task 2: run を複数タスク対応にし、時間を按分して記録

**Files:**
- Modify: `js/app.js:750-768`（run 定義・openDoing・pauseRun）

**Interfaces:**
- Consumes: `Parallel.split`, `Parallel.MAX`
- Produces（app.js 内、Task 3/4 が使う）:
  - `run = { ids: string[], id: string, seg, pomo }` — `id` は表示中タスク、`ids` は並んでいる全タスク（表示順）。`openDoing` は `ids: [t.id]` で作る。
  - `runIds(): string[]` — `run ? run.ids : []`
  - `addParallel(t): boolean` — `pauseRun(); run.ids.push(t.id); t.startedAt ||= now; run.id = t.id; resumeRun(); save()`。上限・重複なら false。
  - `dropParallel(id): void` — `pauseRun()`（その時点までを旧分母で確定）→ ids から除く → 表示中だったら隣（直前、無ければ先頭）を `run.id` に → `resumeRun()` を **pomo が work かつ止まっていない時だけ**。ids が空になったら呼ばない（呼び出し側で run=null）。
  - `showTask(id): void` — `CV.leave(curTask()); run.id = id; renderDoing(); CV.enter(curTask())`。時間計測には触れない（行き来しても分母は同じ）。
- `pauseRun()` の変更: `Parallel.split(run.seg, now, run.ids)` の各片について、そのタスクの `work += end - at`、`logTime('work', at, end, { taskId, text })`。

- [ ] **Step 1:** 上の4関数と run 形式・pauseRun を実装。`wakeReturn`(1223行) の `if (!run || run.id !== t.id)` は `if (!run || !run.ids.includes(t.id))` に変え、新規作成時は `ids: [t.id]`。`startThinking`(741)・`CV launch`(1279) の `run.id === X` 判定は `run.ids.includes(X)` にして、該当時は `showTask(X)` してから `show('doing')`。
- [ ] **Step 2: 確認** `node --check js/app.js` → エラーなし。Chrome（Task 5 の手順）で1タスクだけ起動し、今まで通り動いて 25分経過相当（`run.pomo.end = Date.now()+1000` を JS で設定）で作業ログが1件書かれる。
- [ ] **Step 3: Commit** `git add js/app.js` → `Track multiple tasks in one run and split work time evenly`

### Task 3: タブ行・並行追加シート・スワイプ切替

**Files:**
- Modify: `js/converge.js:133-137`（render のテンプレート、タイマー行の直後に `${ctx.tabs ? ctx.tabs() : ''}` を差し込む）
- Modify: `js/app.js`（`ctx` に `tabs` を渡す（1265行）、クリック分岐、`pruneRun`、スワイプ）
- Modify: `css/style.css`（タブ行とスライド演出、ファイル末尾の NOW DOING 付近）

**Interfaces:**
- Consumes: Task 2 の `runIds / addParallel / dropParallel / showTask`
- Produces:
  - `tabsHtml(): string` — `runIds().length < 2` なら `''`。それ以外は `<div class="ptabs">` に各タスクの `<button class="ptab[ on]" data-act="ptab" data-id>`（名前は CSS で省略表示）＋ `<button class="ptab-x" data-act="ptab-x" data-id aria-label="並行から外す">×</button>`、末尾に上限未満なら `<button class="ptab-add" data-act="par-add">＋</button>`。
  - 1タスク時にも並行を始められるよう、`.fhead .ficons` に `＋`（`data-act="par-add"`, title「並行で追加」）を出す。2タスク以上ではタブ行の `＋` を使うのでここには出さない。
  - `parAddSheet()` — `roundTasks()` から `status === 'open'` かつ `runIds()` に無いものを `.opt-list` で並べ、`data-act="par-pick" data-id`。候補が無ければ「今日のタスクがほかにない」とだけ出す。
  - クリック分岐: `ptab` → `showTask(id)`、`ptab-x` → `dropParallel(id)`、残り1つならタブが消えて通常表示、`renderDoing()`。`par-add` → `parAddSheet()`、`par-pick` → `closeSheet(); addParallel(task(id)); renderDoing()`。
  - `pruneRun()` — `renderDoing()` の先頭で、`status !== 'open'` になったタスクを `dropParallel` で除く。全部消えたら今の `finishFromDoing` 相当で一覧へ。
  - スワイプ: `#doing` で touchstart/touchend、横移動 ≥ 60px かつ縦移動の 1.5倍超で前後のタスクへ `showTask`。`.focus` に `slide-l` / `slide-r` クラスを付けて 0.22s の横スライド演出（`prefers-reduced-motion` では無し）。入力欄（textarea/input）内で始まったタッチは無視。
- [ ] **Step 1:** 上記を実装。
- [ ] **Step 2: 確認** `node --check js/app.js js/converge.js`。Chrome（Task 5）で2タスク並べ、タブのタップ・×・＋・上限3でタブの ＋ が消えることを確認。
- [ ] **Step 3: Commit** `git add js/app.js js/converge.js css/style.css` → `Add tabs, parallel-add sheet and swipe switching on NOW DOING`

### Task 4: 「できた → 壊す」と「← 一覧へ」の並行対応

**Files:**
- Modify: `js/app.js:826-836`（finishFromDoing）、`js/app.js:1106`（doing-back）

**Interfaces:**
- Consumes: Task 2/3 の関数
- 変更:
  - `finishFromDoing()`: 残りがあるとき（`runIds().length > 1`）は `dropParallel(id)` して run を残し、一覧で壊す演出の後 `1400ms` で `show('doing'); renderDoing()`（その間タイマーは動き続ける）。残り0なら今と同じ（run=null）。
  - `doing-back`: 今と同じく全停止（`pauseRun` は全員に按分済み）。

- [ ] **Step 1:** 実装。
- [ ] **Step 2: 確認**（Task 5 の手順で）2タスク中1つを「できた」→ 壊れた後に残り1つの通常画面へ戻る。ダッシュボードのタスク別時間で、2タスクの作業時間の合計 ≒ 経過時間。
- [ ] **Step 3: Commit** `git add js/app.js` → `Return to remaining parallel tasks after finishing one`

### Task 5: 通し確認（Chrome、ローカル）

- [ ] `python3 -m http.server 8765` を起動し、新しいタブで `http://localhost:8765/index.html`。localStorage を sessionStorage にバックアップ、`speechSynthesis.speak` をスタブ。
- [ ] 3タスク追加 → 1つ起動 → ＋で2つ追加 → iPhone 幅（390px）と iPad 幅（1024px）でスクリーンショット。タブ名が省略されて1行に収まる。
- [ ] GAME → 戻る で3タスクのまま。ポモドーロ end を近づけて work→break 遷移、ログが3件ずつ按分で書かれる。
- [ ] × で1つ外す、できたで1つ壊す、← 一覧へ。各時点のログ合計が経過時間と一致（5秒未満片を除く）。
- [ ] localStorage を復元しタスク0件・ログ0件を確認、タブを閉じ、サーバー停止。
