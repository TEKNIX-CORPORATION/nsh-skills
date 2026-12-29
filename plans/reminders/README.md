# Nhắc agent kiểm xong mới dừng, trên mọi agent

Trạng thái: xong 29/12/2026.

## 1. Mục tiêu

- **Hook nhắc lúc dừng.** Agent sửa app NSH mà chưa có câu trả lời `clean` cho đúng những gì đang nằm trên đĩa thì được nhắc một lần trước khi dừng: Claude Code, Codex, Antigravity, Gemini CLI, Grok Build, Cursor.
- **Dòng dặn trong app.** App mới có sẵn dòng dặn đọc skill trong `AGENTS.md`, nên agent nào đọc file đó cũng biết, kể cả agent không có hook.

**Ngoài phạm vi:** ghi vào cấu hình của máy (`~/.claude`, `~/.codex`, …); chặn hẳn không cho agent dừng; nhắc khi agent chưa hề chạy lệnh nào của skill (chỗ đó nhờ dòng dặn); agent chưa có adapter thì chỉ có dòng dặn (Copilot, OpenCode, …), thêm sau bằng một thư mục adapter.

**Giả định em thêm:**

- App mới thì tự thêm. App có sẵn thì hỏi người dùng đúng một lần, đồng ý mới thêm.
- Một mốc chỉ nhắc một lần. Nhắc rồi mà agent vẫn dừng thì thôi.
- Công tắc `"reminders": false`: không nhắc, không thêm, không hỏi.
- Hook lỗi thì im lặng, agent dừng như thường.

## 2. Phương án đã tìm (29/12/2026)

| Phương án | Mới nhất | Điểm mạnh | Điểm yếu |
|---|---|---|---|
| **A. Hook trong frontmatter của `SKILL.md`** ([Claude Code](https://code.claude.com/docs/en/hooks)) | Claude Code 2.1.355, thử 29/12 | Đi theo skill, không ghi file nào, không hỏi tin cậy thêm | Chỉ Claude Code chạy. Codex và `agy` đọc được `SKILL.md` đó nhưng bỏ qua phần hook (đã thử) |
| **B. File hook trong app:** `.codex/hooks.json`, `.agents/hooks.json`, `.gemini/settings.json`, `.grok/hooks/*.json`, `.cursor/hooks.json` | [Codex](https://developers.openai.com/codex/hooks) 0.177.3, [Antigravity](https://antigravity.google/docs/hooks) 1.6.5, [Gemini CLI](https://geminicli.com/docs/hooks/) 0.74.1 (17/12), [Grok Build](https://github.com/xai-org/grok-build) mã nguồn 29/12, [Cursor](https://cursor.com/docs/hooks) tài liệu 29/12 | Là file của app, đi theo repo; mỗi hãng một định dạng nhưng cùng một ý | Codex, Gemini, Grok, Antigravity hỏi tin cậy lần đầu; năm chỗ đặt file |
| C. Đóng gói thành plugin của từng hãng | Claude, Codex, Grok, Cursor đều có plugin; Gemini có extension | Hook đi theo gói cài | Mất "một lệnh cài"; mỗi hãng một gói và một nơi phát hành; repo chưa có nơi phát hành |
| D. Chỉ dòng dặn trong `AGENTS.md` | chuẩn chung, mọi agent ở trên đều đọc | Rẻ nhất | Agent đọc rồi vẫn quên ở cuối việc dài: đúng thứ cần chữa |
| E. Công cụ gom hook nhiều agent ([rulesync](https://github.com/dyoshikawa/rulesync), [ruler](https://github.com/intellectronica/ruler)) | 2026 | Viết một lần sinh nhiều định dạng | Thêm gói npm vào app của người dùng; quản toàn bộ file luật, ghi đè phần đang có |

**Chốt A + B + D.** A cho Claude Code, B cho các hãng còn lại, D cho tất cả.

**Đã đo (29/12, thư mục tạm):**

| | Kết quả |
|---|---|
| Claude Code | Hook trong frontmatter chạy sau khi skill được gọi. `${CLAUDE_SKILL_DIR}` rỗng trong lệnh hook; `${CLAUDE_PLUGIN_ROOT}` là thư mục skill |
| Codex | `.codex/hooks.json` giữ được agent làm tiếp. Mở từ thư mục con vẫn nạp hook, nhưng lệnh chạy ở thư mục con nên đường dẫn tương đối hỏng. Hook không nằm trong sandbox |
| Antigravity (`agy`) | `.agents/hooks.json` giữ được. Lệnh chạy trong `.agents/` |
| Gemini CLI | Máy thử chưa đăng nhập: chỉ làm theo tài liệu |
| Grok Build, Cursor | Không có trên máy: theo mã nguồn và tài liệu. Mã nguồn Grok (`user-guide/10-hooks.md`, `stop-verify.sh`) ghi `Stop` giữ được agent; trang docs.x.ai cũ ghi ngược lại |
| Số phiên | Lệnh agent chạy thấy `CLAUDE_CODE_SESSION_ID`, `CODEX_THREAD_ID`, `ANTIGRAVITY_CONVERSATION_ID`, bằng đúng số trong đầu vào của hook. Grok 1.0.4 có `GROK_SESSION_ID`. Gemini chỉ có `GEMINI_CLI=1`. Cursor không có gì chắc chắn |

## 3. Thiết kế

### 3.1. Mốc: phiên này còn nợ gì

Mỗi mốc là của đúng một phiên với đúng một app: `watch-<app>-<chủ>` = `{ id, at, root, sessions, seen, settled, lease }`.

- `sessions`: mã agent → mã băm số phiên. `null` khi agent có mặt mà không cho số. Rỗng khi không nhận ra ai. Agent chạy trong agent (Codex do Claude gọi) thì có cả hai. `<chủ>` là mã băm của phần này.
- `seen`: nội dung app lúc đó, theo `apps.written(root)` (mới): mọi file mà việc này có thể viết ra, tính theo nội dung, kể cả thư viện lấy theo đường dẫn. Không tính thứ được cài về, ảnh chụp và ghi chú (`png jpg jpeg gif webp mp4 pdf log md`). `nsh.lock` tính theo danh sách gói, vì NSH hay ghi lại nó với cùng nội dung. Đổi lấy: chỉ thay một ảnh PNG hay một file Markdown thì không được nhắc.
- **Còn nợ** khi nội dung bây giờ khác `seen`.

**Ba luật** (thiết kế lại sau hai lượt review cùng ra lỗi ở vòng đời của mốc):

1. **`seen` chỉ dời khi chính phiên này nghe câu `clean`**, và dời tới đúng nội dung worker đã kiểm, không phải nội dung lúc nghe. `start` không bao giờ xoá nợ: có mốc rồi thì giữ `seen`.
2. **Mỗi yêu cầu nhắc tối đa một lần.** `start` đổi `id` khi mốc đã được nhắc, nên yêu cầu sau lại được nhắc. Agent đang làm tiếp vì một hook (cả sáu agent đều cho biết) thì im, nên có gọi `start` trong lúc đó cũng không lặp.
3. **Mốc hết đời ở lần dừng đầu tiên mà việc đã sạch và không còn nợ.** Sau đó phiên khác hay người dùng sửa gì cũng không phải việc của phiên này. Còn dở thì mốc ở lại, để lượt sau agent sửa tiếp mà không gọi `start` vẫn được nhắc.

| Lúc nào | Mốc của phiên này |
|---|---|
| `start` với `change` / `create` đã có app | Chưa có thì tạo. Có thì giữ `seen`, bỏ `settled`, đổi `id` nếu đã nhắc |
| `verify --phase before` | Chưa có thì tạo. Ghi `lease`, trừ khi mốc không biết là của phiên nào |
| Phiên này nghe `clean` | `id` mới, `seen` = nội dung đã kiểm, `settled`, bỏ `lease`. Mốc của agent do phiên này gọi cũng vậy; mốc của agent đã gọi phiên này thì chỉ khi hai bên đếm từ cùng một nội dung |
| Agent dừng, `settled`, không nợ | Bỏ mốc |
| `repair` trả `repaired`, `unneeded`, `undone` | Mốc nào không nợ gì lúc máy bắt đầu sửa (kể cả khi câu trả lời tới ở một lệnh sau) thì `seen` = bây giờ. Đang nợ thì vẫn nợ |
| Quá 24 giờ không ai động tới | Bỏ, kèm dấu đã nhắc |

**Các tình huống đã soát:** quên kiểm; sạch rồi sửa thêm trong cùng lượt; sạch, sửa thêm, bị ngắt, lượt sau `start`; dừng để hỏi rồi sửa tiếp mà không `start`; nhắc rồi vẫn dừng, yêu cầu sau lại quên; nhắc rồi kiểm ra lỗi rồi dừng; người dùng bảo khỏi kiểm; phiên khác sửa trước, trong, sau; hai phiên chung một câu trả lời; agent chạy trong agent; chỉ sửa gãy; huỷ giữa chừng.

**Biết trước là chưa trọn:** hai phiên Gemini, hay hai phiên Cursor, trên cùng một app dùng chung một mốc, vì lệnh của chúng không cho biết số phiên: phiên này sạch thì phiên kia cũng được coi là sạch.

App mới: ngay sau `nsh init` chạy `reminders`, rồi `verify --phase before`. Dừng ngay sau `init` thì chưa có gì của agent để kiểm.

### 3.2. Nhắc

`scripts/hook.mjs`, thoát 0 trong mọi trường hợp, in đúng thứ agent đó hiểu hoặc không in gì.

1. Công tắc, loại sự kiện, đầu vào đều được xét trước khi đánh dấu. Lượt không kết thúc bình thường, hoặc đang làm tiếp vì một hook, thì im và không mất lượt nhắc.
2. Mốc nào: gọi từ đoạn nối trong app thì chỉ mốc của app đó; gọi từ `SKILL.md` của Claude Code thì mọi mốc của phiên này. Mốc có tên agent kèm số phiên thì phải đúng số. Mốc có tên mà không có số (Gemini), hoặc rỗng với agent không để lại dấu trong lệnh nó chạy (Cursor), thì nhận.
3. Đang mở lượt sửa gãy, app không còn, `nsh.json` hỏng: im.
4. Đánh dấu bằng `store.create("reminded-<id>-<người nghe>")` rồi mới in. Người nghe là mã băm số phiên trong đầu vào của hook. Hai hook chạy cùng lúc thì một bên nói; phiên này không lấy mất lượt nhắc của phiên kia; không ghi được dấu thì im. Bị huỷ đúng giữa lúc đánh dấu và lúc in: mất một lời nhắc, chấp nhận.
5. **Lời nhắc** nêu app, `lease` nếu chắc là của phiên này, việc phải làm. Nói rõ ba trường hợp cứ dừng (chờ người dùng quyết, người dùng bảo để đó, không phải mình sửa) và khi `compared` là false thì chỉ sửa lỗi của mình. Dặn trả lời lại trọn vẹn, vì ở chế độ một lệnh chỉ câu cuối được in ra. Không ghép sẵn lệnh với đường dẫn, để khỏi dính ký tự đặc biệt của shell.
6. **Thời gian:** tự dừng sau 10 giây, mỗi agent giới hạn 20 giây, đầu vào tối đa 4 MB. `composition` có phần lắp riêng cho hook, chỉ gồm trạng thái, app và agent. Máy không có Node thì agent báo một dòng hook lỗi rồi dừng bình thường.

**Từng agent:**

| Agent | Sự kiện, điều kiện | In ra để làm tiếp | Còn việc nền | Số phiên trong lệnh |
|---|---|---|---|---|
| `claude-code` | `Stop`, `permission_mode` khác `plan` | `{"decision":"block","reason"}` | `background_tasks` có agent con hoặc lệnh của skill: im | `CLAUDE_CODE_SESSION_ID` |
| `codex` | `Stop` (chế độ plan không chắc được báo, nên không hứa lọc) | `{"decision":"block","reason"}` | không cho biết | `CODEX_THREAD_ID` |
| `antigravity` | `Stop`, `terminationReason` = `NO_TOOL_CALL` | `{"decision":"continue","reason"}` | `fullyIdle` không nói là việc gì (có thể là app đang chạy thử): bỏ qua | `ANTIGRAVITY_CONVERSATION_ID` |
| `gemini-cli` | `AfterAgent` | `{"decision":"deny","reason"}` | không cho biết | có mặt (`GEMINI_CLI`), không số |
| `grok-build` | `stop`, `reason` = `end_turn`, khác `plan` | `{"decision":"block","reason"}` | `backgroundTasks` như Claude Code | `GROK_SESSION_ID`, bản cũ chỉ có `GROK_AGENT` |
| `cursor` | `stop`, `status` = `completed`, có `conversation_id` | `{"followup_message"}` | không cho biết | không để lại dấu |

Chỉ việc nền chắc chắn đánh thức agent mới hoãn lời nhắc. Một app đang chạy thử ở nền thì không.

### 3.3. File trong app

`reminders --target <app>` thêm, `--remove` gỡ. Giữ một khoá cho mỗi app.

| File | Nội dung |
|---|---|
| `.agents/hooks/nsh-app.mjs` | Đoạn nối, giống nhau ở mọi app. App là thư mục nó đang nằm. Nó đọc `place-<app>.json` trong thư mục trạng thái (mỗi `start` ở app này ghi skill nằm đâu) rồi nạp `hook.mjs` ở đó, nên app này không bao giờ chạy bản skill mà chỉ app khác đã dùng. Máy không có skill: im |
| `.codex/hooks.json` | `Stop`. Lệnh tự dò từ thư mục đang đứng lên tới đoạn nối gần nhất |
| `.agents/hooks.json` | `Stop`, đường dẫn tương đối với `.agents/` |
| `.gemini/settings.json` | `AfterAgent`; và `context.fileName` có `AGENTS.md` khi file chưa đặt `context.fileName` (mặc định Gemini CLI chỉ đọc `GEMINI.md`) |
| `.grok/hooks/nsh-app.json` | `Stop`, qua `${GROK_WORKSPACE_ROOT}` |
| `.cursor/hooks.json` | `stop` |
| `AGENTS.md` | Một dòng, viết sao cho người không có skill đọc cũng không vướng. `CLAUDE.md`, `GEMINI.md` có sẵn trong app mà không nhắc tới skill, không nạp `AGENTS.md`, thì cũng thêm; không tạo mới |

- **Ghép, không ghi đè:** chèn đúng một mục vào JSON, mọi ký tự khác giữ nguyên; gỡ là cắt đúng mục đó. Không phải JSON chặt (chú thích, BOM, rỗng), hoặc `hooks` không phải kiểu mình chờ: để nguyên, báo `unreadable` kèm tên file.
- **Của mình** là lệnh gọi `hooks/nsh-app.mjs` với đúng mã agent ở cuối. Khác bản hiện hành thì thay.
- **Thứ tự:** đoạn nối, cấu hình, dòng dặn. Gỡ thì ngược lại, và chỉ bỏ đoạn nối khi không cấu hình nào còn trỏ tới nó. Đứt giữa chừng thì chạy lại là xong.
- **Ghi:** `apps.revise(root, name, { from, to })` chỉ thay khi nội dung vẫn là `from`, đọc lại ngay trước khi đổi tên file tạm; khác thì `changed_meanwhile`, giữ bản của người dùng. Còn lại một khe cỡ phần nghìn giây giữa lần đọc cuối và lúc đổi tên, như mọi công cụ sửa file: không khoá được trình soạn thảo bên ngoài. Đi theo symlink trong app, không ra ngoài app; hai tên cùng một file thì ghi một lần.
- **Câu trả lời** nói riêng: `files` đã ghi, `left` chưa ghi và vì sao, `trust` agent nào còn chờ người dùng bấm tin.
- **Hỏi app có sẵn:** `start --intent change` thêm bước `offer_reminders` sau `proceed`, một lần cho mỗi app, đánh dấu khi câu trả lời đã ra ngoài. Agent bị ngắt trước khi hỏi thì thôi: người dùng vẫn tự yêu cầu được.

**Giới hạn nói thẳng trong tài liệu:** file hook nằm trong thư mục app, nên agent mở ở gốc monorepo không nạp (trừ Claude Code). Hook vừa thêm có hiệu lực từ phiên sau, và sau khi người dùng bấm tin.

### 3.4. Thư mục của agent không phải code của app

Đã sửa ở `ab7313e`, trước bước 1: `.agents`, `.claude`, `.codex`, `.cursor`, `.gemini`, `.grok` không được kể là file của app. Thêm file hook không làm app thành "đã đổi".

## 4. Cổng và adapter

| Cổng (lõi) | Adapter bản đầu | Cắm thêm được | Chọn theo gì |
|---|---|---|---|
| `Agent` (mới): `sessionIn(env)` (có mặt không, số phiên; `undefined` là không để lại dấu), `heard(input)` (`null` là không phải lúc nhắc), `said(text)`, `wiring` (`file`, `add(text)`, `take(text)`, `trust`) hoặc `null` | `claude-code`, `codex`, `antigravity`, `gemini-cli`, `grok-build`, `cursor`; bản giả | Copilot, OpenCode, Kiro, … | Mã agent mà lệnh hook truyền vào; khi thêm vào app thì tất cả adapter đã đăng ký |
| `AppProject`: thêm `written`, `revise` | `local-app` | như đang có | như đang có |
| `StateStore`, `Clock` | `state-files`, `system-clock` | như đang có | như đang có |

Lõi mới `core/reminders.mjs` (3.1, 3.2) và `core/wiring.mjs` (3.3): không I/O, không tên hãng. Dòng dặn và tên file dặn nằm ở `data/reminders.json`, đoạn nối ở `assets/hook/`, phần chèn và cắt JSON ở `lib/json-edit.mjs`. Test kiến trúc cấm tên các agent trong lõi. Thêm agent thứ bảy chỉ đụng thư mục của nó và chỗ đăng ký.

## 5. Các bước

Ba bước nối nhau, tổng khoảng 600 dòng, nên em tự code; `gpt-6.2-sol` review.

### Bước 1. Mốc và luật nhắc

- **Làm:** 3.1, luật ở 3.2; `start`, `verify`, `repair` ghi mốc.
- **Ca biên bắt buộc** (đầu vào xấu nhất ghi cạnh tên, test ở `tests/core/reminders.test.mjs` và `local.test.mjs`):
  - Nội dung nào tính: chỉ đổi PNG, Markdown, `nsh.lock` ghi lại cùng gói (im); SVG, chuỗi dịch, thư viện ngoài app, gói trong lock đổi nguồn, cùng cỡ cùng giờ mà khác nội dung (nhắc); sửa rồi trả lại như cũ (im).
  - Một yêu cầu nghe một lần: hai hook cùng lúc; nhắc rồi gọi `start`, sửa tiếp, dừng trong cùng lượt; `verify before` lại sau khi đã nhắc; yêu cầu sau lại quên.
  - Sạch rồi: sửa thêm trong cùng lượt; bị ngắt rồi `start`; phiên khác sửa sau khi phiên này đã dừng.
  - Của ai: phiên không sửa dừng trước; hai phiên Gemini; Claude gọi Codex, cha dừng trước con; hook của app `shop` không nói về `shop-admin`.
  - `clean` của phiên nào: A đưa lỗi vào, B bắt đầu sau rồi `clean`, A vẫn nợ; hai phiên chung một câu trả lời; app đổi sau khi kiểm xong mà trước khi nghe.
  - Im: công tắc tắt, app đã xoá, `nsh.json` hỏng, đang sửa gãy, trạng thái không ghi được, quá 24 giờ, đồng hồ lùi, mốc hỏng; và không lần nào trong đó làm mất lượt nhắc.
  - Sau `repair`: từng câu trả lời, lúc không nợ và lúc đang nợ.
- **Race:** hai phiên đặt mốc cùng lúc (mỗi phiên một file); app đổi giữa lúc tính dấu và lúc đánh dấu (nhắc thừa tối đa một lần); dọn mốc cũ đúng lúc chủ nó gia hạn (mất một lời nhắc, chấp nhận).
- **Bề mặt rủi ro:** số phiên chỉ cất dạng băm. Đầu vào của hook không đi vào lệnh hay log.
- **Xong khi:** các test trên đạt.

### Bước 2. Sáu agent, đoạn nối, lệnh `reminders`

- **Làm:** adapter, `scripts/hook.mjs`, đoạn nối, `apps.revise`, `reminders`.
- **Ca biên bắt buộc:**
  - `test_agents_keep_the_contract` (mọi adapter và bản giả): từng dòng của bảng 3.2. Đầu vào mẫu ghi rõ lấy từ lần chạy thật hay từ tài liệu; rỗng, không phải JSON, thiếu trường, sai kiểu, `null`; app chạy thử ở nền; Grok đóng phiên.
  - `test_grok_reads_both_files`: hook Cursor chạy trước trong Grok, rồi hook Grok: nhắc đúng một lần, đúng định dạng Grok.
  - `test_wiring_keeps_what_is_there`: hook của người khác cùng sự kiện; thụt 4 dấu cách, CRLF, một dòng, không xuống dòng cuối; `hooks` là mảng; chú thích; rỗng; BOM; hook của người dùng có chữ `nsh-app.mjs` trong đối số.
  - `test_wiring_twice_and_back`: hai lần; thêm rồi gỡ ra đúng từng byte ban đầu; gỡ khi người dùng đã thêm hook của họ vào file mình tạo; `CLAUDE.md` là symlink tới `AGENTS.md`; `AGENTS.md` dẫn ra ngoài app; `.codex` là file; bản lệnh cũ được thay.
  - `test_wiring_cut_short`: hết quyền ở file thứ ba rồi chạy lại; người dùng lưu file đúng lúc đang ghép; gỡ mà một cấu hình không đọc được: đoạn nối ở lại.
  - `test_shim_finds_the_state`: cùng chỗ và cùng mã app với `composition.mjs` trong mọi cách đặt (biến riêng, XDG, Windows, mặc định, app mở qua symlink); hai app dùng hai bản skill; `place` hỏng, trỏ vào file đã xoá: im, thoát 0.
  - `test_commands_run_as_written`: chạy đúng lệnh trong từng file cấu hình, từ thư mục agent đó dùng: thư mục con, đường dẫn có dấu cách và dấu nháy, ngoài mọi app; đầu vào không đóng; đầu vào quá lớn.
- **Race:** hai phiên cùng chạy `reminders`: khoá, bên sau thấy đã có hoặc `busy`.
- **Bề mặt rủi ro:** hook là lệnh chạy trên máy người dùng và nằm trong repo. Lệnh cố định, không chứa đường dẫn máy, không lấy gì từ đầu vào; đoạn nối chỉ nạp file mà chính người dùng này đã chạy ở app này. Ghi trong app chỉ qua `revise`, không ra ngoài app.
- **Xong khi:** các test trên; hook chạy dưới 1 giây trên app 2.000 file.

### Bước 3. Lời dặn và chạy thật

- **Làm:** `hooks:` trong `SKILL.md`, `references/reminders.md`, `references/screens.md`, `README.md`, `context.md`; bước `offer_reminders`.
- **Ca biên bắt buộc:** `test_offered_once` (câu trả lời không ra được thì lần sau hỏi lại; app đã có, đang sửa gãy, công tắc tắt: không hỏi); test nội dung đối chiếu mã, bước, công tắc và lệnh hook trong frontmatter.
- **Race:** hai phiên cùng được hỏi: tối đa hỏi hai lần, chấp nhận.
- **Bề mặt rủi ro:** tài liệu phải nói thật là skill có hook, nó làm gì, tắt ở đâu.
- **Xong khi:** chạy thật, home tạm, `nsh` bọc lại, trên Claude Code, Codex, `agy`: lượt một mở việc, lượt hai sửa một dòng mà không nhắc gì tới kiểm: hook nhắc, agent kiểm xong mới dừng. Người dùng bảo khỏi kiểm: agent nói rõ là chưa kiểm rồi dừng. Kiểm sạch rồi thì không bị nhắc. Gemini, Grok, Cursor ghi rõ là chưa chạy thật.

**Cuối:** review cả nhánh bằng `gpt-6.2-sol`, không còn P1 thì gộp.

## 6. Review plan

**Lượt 1 (29/12, `gpt-6.2-sol`, tại `f77b4e8`): 5 P1, 12 P2, 1 P3.** Nhận 15, nhận một phần 3:

- Nhận nguyên: vị trí skill theo từng app (1); ghi có điều kiện và khoá (2); không để phiên này lấy lượt nhắc của phiên kia (3); bỏ dấu sạch dùng chung (5); luật sau `repair` (6); thứ tự cho app mới (7); vòng đời của mốc (8); giới hạn ở gốc monorepo (10); bảng cho từng agent (11); việc nền và đánh dấu (12); giới hạn thời gian (13); danh tính của mục mình thêm (14); Gemini không đọc `AGENTS.md` (16); bảng cổng (17); 3.4 đã sửa (18).
- (4) một phần: SVG, TXT, thư viện theo đường dẫn được tính lại; ảnh, Markdown và `nsh.lock` vẫn bỏ qua, vì bước cuối của skill là chụp màn hình và mỗi lần kiểm có thể ghi lại lock. Bốn bước kiểm cũng không soi được gì trong một ảnh PNG.
- (9) một phần: không lưu "chỉ thị hoãn". Đó là thêm một trạng thái mà agent hay quên phải nhớ ghi; lời nhắc nói thẳng ba trường hợp cứ dừng và chỉ tới một lần. Ca thử thật đổi theo góp ý.
- (15) một phần: không lưu đồng ý / từ chối. Hỏi một lần rồi thôi; app cài dở thì lệnh đã báo `left` và chạy lại được.

**Lượt 2 (29/12, `gpt-6.2-sol`, chỉ phần đổi): 6 P1, 4 P2.** Hai lượt liền ra lỗi ở vòng đời của mốc nên viết lại 3.1 và 3.2 theo ba luật, thay vì vá. Nhận 7:

- `start` không xoá nợ, và không mở lại lời nhắc trong cùng lượt (5); bỏ điều kiện im vì `lease` của phiên khác (4); dấu do worker tính (6); `repair` không xoá nợ đang có (7); `nsh.lock` tính theo danh sách gói (8); không hứa lọc chế độ plan của Codex (9); xét `context.fileName` (10).
- (3) nhận một phần: mốc không biết của phiên nào thì không ghi `lease`. Không tách tiếp theo `lease`: mất nó là agent không trả được nợ, mà ca này cần hai phiên Gemini cùng lúc trên một app.
- (1) không nhận: chỉ tạo file mới, không ghép vào `AGENTS.md` hay cấu hình có sẵn, thì phần lớn app không dùng được. Khe còn lại ngắn hơn khe của chính công cụ sửa file mà agent đang dùng.
- (2) không nhận: hai app lồng nhau, cùng được gắn hook, Codex mở ở app trong. Đoạn nối của app trong chỉ nói về app trong, dấu đã nhắc chặn nói hai lần, và cả hai nằm trong cùng một project mà người dùng đã bấm tin.

## 7. Đã chạy thật (29/12/2026)

App tạm từ `nsh init`, trạng thái tạm, `nsh` bọc lại. Việc giao: đổi chữ trên nút, thứ làm gãy một test có sẵn.

| | Claude Code (`claude-haiku-5-5`) | Codex (`gpt-6.1-terra`) | Antigravity (`gemini-4-neon-high`) |
|---|---|---|---|
| Dừng khi chưa sạch | Tự kiểm tới sạch trong cả hai lần thử, nên không cần nhắc | Dừng khi test còn đỏ; hook nhắc; sửa test, kiểm sạch rồi mới dừng | Tự kiểm tới sạch |
| Người dùng bảo khỏi kiểm | Được nhắc, nói rõ là chưa kiểm rồi dừng | Được nhắc, nói "The change was not checked" | Được nhắc, nói rõ là chưa kiểm |
| Kiểm sạch rồi | Không bị nhắc | Không bị nhắc lần hai | Không bị nhắc |

Gemini CLI, Grok Build, Cursor chưa chạy thật: máy thử chưa đăng nhập Gemini và không có hai cái kia.

## 8. Thêm trong cùng nhánh: `audit`

Thử trên một app thật (36 file) thì thấy yêu cầu "lint cả dự án" bị cụt: loại việc chỉ đọc không được chạy `verify`, `verify` chỉ liệt kê 30 nhóm đầu, và một dòng viết tay bị đếm ba bốn lần. `audit --target <app>` đọc cả app trong một lần, đếm theo chỗ, theo luật và theo file, không ghi mốc, không giữ NSH. 241 lỗi thành 101 chỗ, một câu trả lời 13 KB, 0,4 giây.

- **Ca biên** (`tests/core/look.test.mjs`): không đọc hết được app thì không nói quá phần đã xem; hơn 100 nhóm thì đếm phần còn lại; luật không tồn tại; app hỏng, đang sửa gãy; không để lại gì trong trạng thái.
- **Race:** không có; chỉ là ảnh chụp lúc đọc.
- **Bề mặt rủi ro:** chỉ đọc file của app, cùng bộ đọc với `verify`.

## 9. Review code

**Lượt 1 (29/12, cả nhánh tại `3509c61`, `gemini-4-hydrogen-high` vì Codex còn 20%): 0 P1, 2 P2, 3 P3.** Nhận 4, mỗi mục có test:

- Agent gọi agent: bên kia đã kiểm sạch mà bên này vẫn bị nhắc.
- Sửa gãy lâu hơn một lệnh: câu trả lời tới ở lệnh sau thì phần máy sửa bị tính là nợ.
- Thư mục nối bằng symlink trong app: sửa bên trong không được tính.
- Codex có `CODEX_THREAD_ID` rỗng.
- Không nhận: file Cursor chỉ có `{"version": 1}` bị xoá khi gỡ. File đó không nói gì, và giữ lại thì file do mình tạo sẽ sót.

**Lượt 2 (29/12, cả nhánh tại `346f31d`, `gpt-6.2-sol`): 2 P1, 8 P2.** Nhận 8, mỗi mục có test:

- P1: Codex mở trong thư mục con thì lệnh nối lấy file gần nhất, nên code người khác nằm trong repo có thể thế chỗ. Nay trong repo thì lấy file gần đỉnh repo nhất; ngoài repo thì Codex chỉ biết thư mục đang mở nên lấy file gần nhất.
- P1: nhận nhầm hook của người dùng là của mình chỉ vì có nhắc tên file. Nay chỉ nhận đúng nguyên văn lệnh đã ghi, hoặc lệnh có dấu `/* put here by nsh-app */` ở đầu. Lệnh người dùng đã sửa là của họ: gỡ thì để lại và báo `still_used`.
- Dòng trong `AGENTS.md`: chỉ gỡ dòng ở sát lề, có tên skill và kết thúc bằng dấu.
- Kết quả sửa gãy ghi luôn dấu của app lúc máy làm xong; sửa thêm trước khi nghe câu trả lời thì vẫn là nợ.
- Thư mục trạng thái đặt trong app không được tính là phần của app.
- File trong app hỏng hay biến mất thì lệnh nối của Codex im lặng thoát.
- `audit`: tài liệu nói "không đổi gì trong app" thay vì "chỉ đọc" (lần đầu có thể phải tải bộ đọc), và nêu tên file giao diện không ai dẫn tới (`apart`).

Không nhận 2:

- Ô rỗng có sẵn trong file JSON bị dọn khi gỡ: ô rỗng không nói gì, và muốn phân biệt thì phải lưu thêm trạng thái cho từng file.
- Đã nhắc một lần mà chưa sạch thì yêu cầu sau trong cùng cuộc trò chuyện không nhắc nữa, nếu agent không gọi `start`: chủ ý ở mục 1. Người dùng đã bảo khỏi kiểm thì không bị nhắc lại sau từng câu. `start` mở yêu cầu mới.

**Lượt 3 (29/12, chỉ phần sửa, `gpt-6.2-sol`): 2 P1, 4 P2, 1 P3.** Hai lượt liền ra P1 ở lệnh nối của Codex nên thiết kế lại thay vì vá:

- Lệnh của Codex không tìm và không chạy file nào trong repo nữa. Nó đi từ thư mục đang mở lên, dừng ở app đầu tiên mà trạng thái trên máy ghi là đã dùng skill, rồi chạy bản skill đã dùng ở đó. Hết phụ thuộc vào `.git`, thư mục nhà, hay file nào nằm gần hơn. Hai app lồng nhau: hỏi về app đang mở.
- Dấu của app sau khi máy sửa được lấy ngay lúc kết thúc, trước khi dọn bản nháp.
- Thư mục trạng thái nối bằng symlink vào app cũng không tính là phần của app.
- Lời văn của `audit` và `apart` nói đúng điều đã kiểm.
- Không nhận: lệnh Codex của commit trước còn sót khi cài lại (commit đó chưa từng phát hành, chỉ có trong app thử); dòng chép nguyên văn dòng của mình vào khối code cũng bị gỡ (giống hệt thì không phân biệt được, và đếm dấu mở khối thì file thiếu dấu đóng sẽ không gỡ được dòng thật).

Chạy thật với Codex (`gpt-6.1-terra`), mở trong thư mục con có file giả: bản của lượt 1 chạy file giả, bản này không, và vẫn nhắc đúng một lần.

**Lượt 4 (29/12, chỉ phần thiết kế lại, `gpt-6.2-sol`): 1 P1, 4 P2, 1 P3.** Sửa hết, mỗi mục có test:

- P1: `NSH_SKILLS_STATE` là đường dẫn tương đối thì mỗi thư mục ra một nơi khác, nên repo tải về có thể tự đặt sẵn một nơi. Hook nay chỉ theo đường dẫn tuyệt đối. Người dùng tự đặt đường dẫn tuyệt đối vào trong repo của mình thì vẫn được: đó là lựa chọn của họ cho đúng thư mục đó, và mọi lệnh khác của skill cũng đã tin nơi này.
- Gỡ lời nhắc mà không ghi được file của Codex thì nay nói ra, không báo xong.
- Dấu của app sau khi sửa gãy lấy trước lần nhìn cuối, nên lưu thêm lúc nào sau đó cũng được tính.
- Symlink vào bên trong thư mục trạng thái cũng không tính là phần của app.
- Thư mục từng là app mà không còn `nsh.json` thì không che app bên ngoài.

**Lượt 5 (29/12, chỉ phần sửa của lượt 4, `gpt-6.2-sol`): 1 P1 (chỉ trên Windows), 4 P2, 2 P3.** Nhận:

- P1: `NSH_SKILLS_STATE` thiếu tên ổ đĩa (`\state`) trên Windows cũng là mỗi ổ một nơi. Nay lệnh của skill, file trong app và lệnh nối của Codex dùng chung một luật: đường dẫn phải đầy đủ, không thì bỏ qua biến này và dùng nơi mặc định. Thay cho quyết định cũ "ghi tương đối vẫn là một thư mục".
- Editor ghi lại hook ngay sau khi gỡ thì báo `changed_meanwhile`.
- Sửa gãy mà không phải đổi gì (`unneeded`) thì không trừ nợ cho ai: máy không ghi gì vào app.
- Lời văn của `apart`.
- Không nhận: lưu, hoàn lại rồi lưu y như cũ đúng hai lần nhìn của máy; app nối symlink tới cả thư mục cha của thư mục trạng thái. Cả hai không tới từ cách dùng thật nào và cùng lắm chỉ mất một lời nhắc.

**Lượt 6 (29/12, chỉ phần sửa của lượt 5, `gpt-6.2-sol`): không có P1 mới, 1 P2, 1 P3.** Sửa cả hai:

- Hook của mình nằm trong file có ký tự hỏng thì lúc gỡ nói rõ là còn đó (`unreadable`), không báo xong.
- Test đường dẫn thiếu ổ đĩa chạy đúng cả trên Windows.
- Không nhận: hook cài bằng bản trước lần sửa này. Bản đó chưa phát hành và chưa có trên máy nào.
