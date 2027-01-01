# Skill tự lên bản mới trong phiên

Trạng thái: đã chốt 29/12/2026, đang làm.

## 1. Mục tiêu

- **Phát hành là xong.** Chủ repo nói "đóng gói": chạy test, thử với NSH thật, ký, gắn tag, push. Máy nào đã cài `nsh-app` thì lần dùng đầu tiên trong ngày tự chạy bản đó, ngay trong phiên đang mở, trên mọi agent.
- **Việc đang mở không đổi thước.** Bắt đầu bằng bản nào thì kiểm và sửa xong bằng bản đó.
- **NSH không vượt trước skill.** Minor mới của NSH đợi bản skill đã thử với nó, có hạn chờ.

**Ngoài phạm vi:** ghi vào thư mục skill hay cấu hình của agent (quyết định 28/12); tự cập nhật skill khác; tự động thử khi NSH ra bản mới.

**Giả định em thêm:**

- `--no-update` và `--intent read` không hỏi mạng về skill, nhưng vẫn chạy bản mới nhất đã có trên máy.
- Công tắc `"self_update": false`: thôi hỏi bản mới, đứng yên ở bản đang có, không quay về bản cài. Công tắc thắng cả `--force` và `--intent update`.
- Mỗi bản là một số semver. Sửa lỗi thì tăng patch, thêm tính năng thì tăng minor.

## 2. Phương án đã tìm (29/12/2026)

| Phương án | Mới nhất | Điểm mạnh | Điểm yếu |
|---|---|---|---|
| **A. Bản cài là vỏ mỏng, bản mới có chữ ký nằm trong thư mục trạng thái, vỏ giao việc cho nó** | Tự viết trên phần đã có (`Shelf`, giao việc theo phiên bản). Ý gần nhất: [Antu #113](https://github.com/zh-xx/Antu/issues/113), đóng 25/10 | Có tác dụng ngay trong phiên, mọi agent, không đụng cấu hình | Phải tự viết phần ký, tải, chọn bản; `description` và hook vẫn theo bản cài |
| B. [`skills`](https://github.com/vercel-labs/skills) `update` | v1.13.1, 29/12 | Có sẵn, ghi được commit | Người dùng phải tự gõ; ghi vào thư mục skill của agent; đổi file giữa phiên thì hướng dẫn cũ đi với script mới |
| C. [`gh skill`](https://cli.github.com/manual/gh_skill_update) | gh v2.108.0, 16/12, còn ghi là bản xem trước | Ghim theo tag, ghi mã cây thư mục | Như B, thêm việc phải có `gh` |
| D. Plugin của từng hãng: [Claude Code](https://code.claude.com/docs/en/plugins/loading.md), [Codex](https://developers.openai.com/codex/plugins/build.md); Cursor và Gemini CLI cũng có loại của mình | Claude Code 2.1.355, Codex 0.180.0 (23/12) | Hãng lo phần tải; Claude Code giữ bản cũ 14 ngày; Codex tự kéo marketplace mới [mỗi lần app-server khởi động](https://github.com/openai/codex/issues/38401); Gemini CLI có [`--auto-update`](https://geminicli.com/docs/extensions/reference/) lúc cài | Không cái nào đổi trong phiên đang mở: Claude Code cần `/reload-plugins`, Codex và Gemini cần mở lại; mỗi hãng một gói, mất "một lệnh cài" |
| E. [`tuf-js`](https://github.com/theupdateframework/tuf-js) hoặc [`sigstore`](https://github.com/sigstore/sigstore-js) cho phần tin cậy | 6.0.3, 19/11; 5.0.3, 15/12 | Chuẩn, xoay khoá, chống phát lại | Cả hai cần Node từ 22, skill hứa Node 18; TUF cần giữ thêm kho siêu dữ liệu có hạn dùng |

**Chốt A, chữ ký Ed25519 bằng `node:crypto` có sẵn từ Node 18.** B, C, D đều không có tác dụng trong phiên đang mở, mà đó là yêu cầu chính. D làm thêm sau được, không cản A.

**Vì sao ký mà không ghim id repo:** id repo chỉ chặn người lấy lại tên. Ai có token GitHub thì vẫn đẩy được bản mới tới mọi máy. Có chữ ký thì địa chỉ repo không còn là gốc tin cậy: đổi tên hay chuyển repo sang tổ chức khác đều không hỏng gì. Chữ ký không cứu được khi chính máy giữ khoá bị chiếm.

**Đã đo (29/12, thư mục tạm, NSH giả):**

| | Kết quả |
|---|---|
| Cả skill thành một file nén | 113 file, 320 KB |
| Kiểm chữ ký và mở gói | 2,6 ms; sửa một byte thì bị từ chối |
| `start` chạy bản cài / chạy qua vỏ, kiểm băm mọi file | 75 ms / 77 ms (trung vị 15 lượt) |
| Sửa một file của bản mới trên đĩa | Vỏ bỏ bản đó, chạy bản cài |
| Hỏi số bản mới nhất và tải file | `releases/latest` trả tên tag qua chuyển hướng, không tốn lượt API (API không đăng nhập chỉ có 60 lượt mỗi giờ cho cả một địa chỉ mạng) |
| `nsh upgrade` | Chỉ có `stable` / `nightly`, không chọn số, không hỏi trước được. `install.sh` nhận `NSH_VERSION` |

Chưa đo: agent có đọc file hướng dẫn mà `start` chỉ tới hay không. Đó là bước 1.

## 3. Thiết kế

### 3.1. Bốn luật

Agent trong sandbox có thể được quyền ghi thư mục trạng thái, còn hook và lệnh đã xin quyền thì chạy ngoài sandbox. Vì vậy:

1. **Thứ gì được chạy thì không nằm trong thư mục trạng thái.** Bản phát hành, bản NSH giữ lại, công cụ tải về và thư mục đứng để gọi `nsh upgrade` chuyển sang **thư mục chương trình**: `~/.local/share/nsh-skills` (Windows: `%APPDATA%\nsh-skills`), cạnh kho component đang có. Skill không bao giờ xin mở thư mục này cho sandbox: lệnh nào cần ghi vào đó mà bị chặn thì trả `denied`, và agent xin quyền chạy lại chính lệnh đó ngoài sandbox. `NSH_SKILLS_STATE` chỉ dời thư mục trạng thái, không dời thư mục này. Thư mục trạng thái chỉ còn dữ liệu, và đường dẫn chương trình đọc từ đó chỉ dùng khi nó đúng là một bản nằm trong thư mục chương trình.
2. **Hook chỉ chạy mã của bản cài.**
3. **Bản phát hành chỉ chạy khi có chữ ký đúng,** kiểm ở mỗi lần chạy, không chỉ lúc tải.
4. **Chỉ vỏ kiểm chữ ký, chọn bản, tải bản mới và in câu trả lời.** Bản phát hành nhận việc, trả kết quả, không biết gì về ba việc kia. Bản phát hành hỏng tới đâu thì vỏ vẫn lấy được bản sau.

Đổi lại, sửa vỏ hay phần nhắc thì phải cài lại skill. Vỏ vì thế phải nhỏ và được thử kỹ nhất.

Chỗ đã hở sẵn, sửa luôn ở bước 2:

- **`place-*.json` chỉ tới file nào thì hook trong app chạy file đó.** Từ nay nó chỉ là gợi ý: hook chạy file đó khi file đúng là `nsh-app/scripts/hook.mjs` mà một thư mục skill của agent dẫn tới (theo hết link). Thư mục skill là `.agents/skills`, `.claude/skills`, `.codex/skills`, `.cursor/skills`, `.gemini/skills`, `.gemini/antigravity/skills`, `.grok/skills` **trong nhà người dùng**. Bản skill nằm trong app hay trong repo thì không: sandbox của agent chỉ che thư mục của chính nó, nên trong Codex vẫn ghi được `.gemini/skills` của app. Cài skill vào riêng một project thì năm agent kia không được nhắc; `reminders` nói điều đó bằng `hooks_run: false`.
- **Đoạn nối kiểu cũ** đã nằm trong app thì vẫn hở tới khi được thay. `start` nhận ra nó và hỏi lại một lần. Skill chưa phát hành bao giờ, nên chỉ có app trên máy chủ repo.
- **Ghi qua link:** file nháp, file log và file hứng output trong thư mục trạng thái mở bằng cách không đi theo link; thư mục con là link thì coi như không ghi được.

**Không chặn được:** kẻ đã chạy được mã, hoặc đặt được biến môi trường, ngoài sandbox bằng tài khoản của người dùng. Người tự link thư mục skill tới một bản đang sửa thì agent sửa được bản đó, và cả skill lẫn hook đều chạy mã ấy.

### 3.2. Vỏ và bản phát hành

| Phần | Ở đâu | Đổi được bằng phát hành? |
|---|---|---|
| `SKILL.md` mỏng: khi nào dùng, chạy `start`, xin quyền khi bị sandbox chặn, làm gì khi lệnh không chạy | bản cài | không |
| `scripts/nsh-app.mjs`: vỏ | bản cài | không |
| `scripts/hook.mjs` và phần nhắc | bản cài | không |
| `scripts/command.mjs`: chương trình thật | bản đang chạy | có |
| `GUIDE.md` (phần còn lại của `SKILL.md` hôm nay, để ở gốc cho link `references/…` còn đúng), mọi trang, dữ liệu, kit | bản đang chạy | có |

**Gói** là một file JSON nén: bản kê, chữ ký của bản kê, **giấy uỷ quyền**, và các file. Bản kê: `{ version, shell, installed, files: { tên: băm } }`. Vỏ so từng file với bản kê đã ký, không tin danh sách băm nào khác nằm trên đĩa.

**Khoá.** Bản cài mang khoá công khai của **khoá gốc**, cất ngoài máy và chỉ dùng để ký giấy uỷ quyền: `{ serial, keys }`, tức là hiện khoá nào được ký bản phát hành. Vỏ dùng giấy có `serial` lớn nhất mà nó từng thấy, và nhớ nó ngay khi chữ ký của giấy đúng, kể cả khi gói mang giấy đó không dùng được.

- **Mất** khoá phát hành: giấy mới kê cả khoá cũ và khoá mới.
- **Lộ** khoá phát hành: giấy mới chỉ kê khoá mới. Máy nào đã nhận một gói mang giấy đó thì từ chối mọi bản ký bằng khoá lộ, kể cả bản đang trên kệ.
- Gói nào cũng mang giấy mới nhất, nên vỏ cũ mấy cũng nhận được bản mới.
- Mỗi giấy nằm ở một file riêng theo `serial`, nên phiên nào ghi trễ cũng không đẩy lùi được giấy mới hơn của phiên khác.
- Máy chưa thấy giấy mới thì vẫn tin khoá lộ. Giấy không có hạn dùng, vì quên ký lại một lần là mọi máy tụt về bản cài.

**Tên của một bản** là `1.0.1` khi có chữ ký, và `1.0.0+<băm nội dung>` khi là bản cài chạy trực tiếp. Bản cài từ `main` khác nội dung với bản cùng số đã phát hành thì cũng khác tên, nên mốc của bản này không bao giờ bị đem so bằng thước của bản kia.

**Một lệnh đi qua vỏ:**

1. Tách `--as <tên>` ở đầu ra khỏi lệnh.
2. Lệnh là `start`: bỏ qua `--as`, lên bản mới nếu tới lúc (3.4), rồi chọn số lớn nhất trên kệ mà chữ ký đúng, đủ file, `shell` là số vỏ này hiểu, và không nhỏ hơn số của bản cài. Lệnh khác: lấy bản của `--as` bằng `open`; không có thì chọn như `start`.
3. Kệ không có bản nào hợp thì chạy bản cài.
4. Gọi `run`. **Nạp hỏng thì xuống bản kế tiếp,** cuối cùng là bản cài. Đã nạp được mà `run` ném lỗi thì chỉ `start` được xuống bản kế tiếp, vì `start` gọi lặp không hại gì; lệnh khác có thể đã làm dở, nên trả `internal_error` và dừng.
5. In đúng một dòng JSON trước giây 115 (trừ khi bản đang chạy chiếm luôn CPU, lúc đó hạn của agent lo), in xong mới làm các việc trong `told`. Không bản nào trả lời được thì vỏ tự trả `internal_error`.

**Hợp đồng `run({ v: 1, words, home, until, skill, open }) → { answer, told, keep }`** giữ nguyên mãi, có test riêng, vì vỏ đã cài không sửa được từ xa:

- `home`: thư mục bản cài. `place-*.json` luôn ghi hook của `home`, nên gỡ skill là hook hết chạy.
- `until`: với `start` là 90 giây sau lúc gọi; lệnh khác là null.
- `open(tên)`: hàm chạy một bản khác, sau khi kiểm chữ ký; không có thì null. Bản nhỏ hơn bản cài vẫn mở được, vì việc bắt đầu bằng nó phải xong bằng nó.
- `keep`: tên các bản mà việc đang mở của **mọi** app trên máy còn cần, để vỏ không dọn.
- Trường `skill` trong câu trả lời do vỏ ghi, theo bản thật sự trả lời.

Tiến trình nền chạy `worker.mjs` của đúng bản đã sinh ra nó, không qua vỏ. Không có file con trỏ "bản hiện tại", nên không có gì để hai phiên ghi đè nhau. **Hook cũ đi với bản mới:** bản đổi cách tính nội dung app thì ghi mốc dưới tên khác (`watch2-…`). Hook cũ không đọc tên đó nên im. Bản ấy phải xoá mốc tên cũ của app khi ghi mốc mới, và nâng `installed`.

### 3.3. Câu trả lời nói gì

`skill: { state, code, version, from, guide, command, reinstall }` có trong mọi câu trả lời của `start`, và trong lệnh khác khi vỏ không lấy được đúng bản của `--as`. `SKILL.md` dặn một luật: thấy `skill` thì theo nó.

- `guide`: `GUIDE.md` của bản đang chạy. Đọc lại chỉ khi đường dẫn khác lần trước. Cùng cách với `guides.skills` đang dùng.
- `command`: nguyên phần đầu của mọi lệnh sau, `node <bản cài>/scripts/nsh-app.mjs --as <tên>`. Phiên khác lên bản mới giữa chừng thì phiên này vẫn dùng bản khớp với hướng dẫn nó đang cầm, tới lần `start` sau.
- `reinstall`: lệnh cài lại, khi bản cài nhỏ hơn số `installed` mà bản đang chạy khai. Nói một lần cho mỗi số. Agent chỉ chạy lệnh khi người dùng đồng ý.
- `state`: `current`, `updated` (kèm `from`, chỉ ở đúng lệnh vừa lên bản), `unavailable` (kèm `code`), `off`.

Việc được giao tiếp cho bản cũ (3.5) không kèm `skill`: hướng dẫn mới đọc được câu trả lời của bản cũ, vì mã trả lời chỉ thêm. Giao cho bản **mới hơn** thì có kèm. Kèm cả hai chiều thì agent làm hai việc song song sẽ phải đọc đi đọc lại hai hướng dẫn.

### 3.4. Lên bản mới

Vỏ làm, ở lệnh `start` với `change`, `create`, `update`, không có `--no-update`, công tắc không tắt. Mỗi ngày một lần; `--force` và `--intent update` bỏ qua giới hạn này. Tối đa 15 giây cho phần mạng và 5 giây cho chạy thử, có khoá ngắn `skill`; phiên không giành được khoá thì chạy bản đang có. Ngày đã hỏi, giấy uỷ quyền và khoá nằm ở thư mục chương trình; không ghi được chỗ đó (đang trong sandbox) thì không hỏi mạng, trả `denied`.

1. Hỏi tag mới nhất. Nhỏ hơn bản cài, hoặc đã có trên kệ và còn đúng, thì ghi "đã hỏi hôm nay". **Bằng bản cài mà kệ chưa có thì vẫn tải:** nhờ vậy cài từ `main` hay từ tag đều chạy đúng bản đã thử.
2. Tải gói theo đúng số vừa hỏi. Kiểm tên file, cỡ, chữ ký, số trong bản kê bằng số của tag, `shell` hiểu được.
3. Trải ra chỗ nháp, gọi `run` với lệnh `selftest` trong tiến trình con. Trả lời đúng thì mới đưa vào kệ.

Sau đó vỏ chọn bản như mọi lần. Phần NSH do bản vừa chọn làm, với `tried` của nó.

| Hỏng | Thử lại |
|---|---|
| `offline`, `timeout`, `incomplete` (có tag mà chưa đủ file), `failed` | sau 10 phút |
| `denied` | lần `start` sau, vì đó là chuyện của quyền chứ không của mạng |
| `unmatched`, `bad_signature`, `bad_archive`, `too_large`, `other_shell`, `does_not_run` | hôm sau |

Hỏng ở đâu cũng chạy tiếp bản đang có. Lượt hỏng không ghi đè "đã hỏi hôm nay" của lượt thành công. Phần chờ nâng NSH hôm nay tự tính 90 giây riêng, nay lấy phần còn lại của `until` và chừa 20 giây cho skill chính thức.

**Dọn kệ:** chỉ `start` dọn, ghi "đang dùng" trước, dọn sau. Hai bản lớn nhất **có chữ ký đúng** và các bản trong `keep` ở lại; bộ khác 7 ngày không dùng thì bỏ.

### 3.5. Việc đang mở

- `verify`: theo tên bản ghi trong lease, qua `open`. Không mở được thì trả `note_lost: other_version` như đang có.
- `repair`: tên bản ghi ngay trong yêu cầu đầu tiên, đi theo tới câu trả lời và phần đang sửa của app. `ask` tìm ra app rồi mới giao việc theo nó, nên gọi bằng `--turn` hay từ gốc repo đều đúng. Bản đó không còn thì bản hiện tại làm tiếp khi `FORMAT` giống nhau, khác thì trả `other_version` như đang có.
- Giao việc giữa hai bản là gọi hàm mà `open` trả về, và trả nguyên kết quả của nó.
- Mã trả lời chỉ thêm, không đổi nghĩa.

### 3.6. Luật giữ NSH

Mỗi bản khai một số: `"tried": "0.11.1"`, NSH mới nhất đã thử thật. **Đã thử** nghĩa là minor không lớn hơn minor của `tried`. Không khai dải riêng, vì dải khai tay có thể nhận một minor chưa ai thử.

Tiến trình nâng NSH quyết, dưới khoá `update` đang có, với dải trong `nsh.json` của app đã gọi nó, theo thứ tự:

1. **Máy chưa có NSH:** cài bản mới nhất nếu đã thử, không thì (hoặc không hỏi được) cài `tried` qua `NSH_VERSION`. Không bao giờ giữ.
2. NSH do trình quản lý khác giữ (`report_only`), kênh `nightly`, còn việc đang mở (`in_use`): như hôm nay.
3. Hỏi số mới nhất, lần nào cũng hỏi lại, cất `{ version, askedOn, since }`. Không hỏi được thì hoãn 10 phút, không nâng mò. Không lớn hơn bản đang cài: như hôm nay. Người dùng tự bảo cập nhật thì khỏi hỏi, nâng luôn.
4. **Lên** khi số đó đã thử, cùng minor với bản đang cài, `nsh.json` của app không nhận bản đang cài mà nhận số đó, hoặc máy này phải giữ từ 7 ngày trước. **Đếm từ minor lạ đầu tiên phải giữ** (`since`); bản vá hay minor ra thêm không tính lại. Bản trước của plan tính lại 7 ngày cho mỗi minor: NSH ra minor gần như hằng tuần nên như vậy có thể giữ mãi, trái với "giữ tối đa 7 ngày".
5. Không thì **giữ**: `update.state: "held"`, `status` vẫn `ok`, không ghi "đã nâng hôm nay", không tính là hỏng.

`start` sau trong ngày dùng số đã cất và tính lại điều 4: vẫn giữ thì trả `held` ngay, không mở tiến trình, không hỏi mạng; `tried` mới hay app khác cho lên thì mở tiến trình. Phiên đang chờ mà tiến trình của app khác ghi `held` thì cũng tự tính lại cho app của mình. Câu trả lời có `by` (ngày tự lên) và `first`: agent nói một câu, một lần cho mỗi minor.

NSH đang cài mới hơn bản đã thử thì để nguyên, không hạ. App đang chạy bằng bản NSH lui về (`use_fallback`) không đổi gì: luật này chỉ quyết bản chung của máy.

Homebrew hỏi cùng một chỗ với bản cài chính thức. GitHub có minor mới mà Homebrew mới có bản vá thì bản vá đó đến trễ tối đa 7 ngày.

### 3.7. Cổng và adapter

| Interface | Adapter bản đầu | Cắm thêm được | Chọn theo |
|---|---|---|---|
| `Releases` (mới): `newest()`, `fetch(version)` | `github-releases` | máy chủ khác, bản sao trong mạng công ty | `data/release.json` → `source` |
| `Toolchain` (thêm `newest()`, `install({ version })`, `keeps(path)`) | `official-install`, `homebrew`; `report-only` trả `unsupported` | trình quản lý gói khác | cách NSH được cài trên máy |
| `Shelf` (có sẵn; thêm phép thử trước khi nhận vào kệ) | `local-shelf` | | |
| `Editions` (mới): `load(file)`, `works(file)` | `node-editions` | | |

Mọi luật nằm ở lõi: tin khoá nào, tên file nào được nhận, so số, không lùi, khi nào hỏi, chọn bản, giữ bản nào, giữ NSH. Lõi không gọi `lib`, nên phép kiểm chữ ký Ed25519 và phép băm được đưa vào như một hàm (`lib/signed.mjs`). Hai adapter NSH và `github-releases` cùng đọc số mới nhất bằng `lib/latest-tag.mjs`, không gọi nhau. Vỏ là một chương trình riêng nên có chỗ ráp riêng, `shell-composition.mjs`: nó không được kéo theo mọi adapter của chương trình thật. Mọi phương thức mới đều có bản giả và nằm trong bộ test hợp đồng chung.

## 4. Các bước

Các bước nối tiếp nhau và nằm ở lõi nên em tự code; `gpt-6.2-sol` review trước khi gộp.

### Bước 1. Thử nhỏ: `SKILL.md` mỏng có được đọc tiếp không

Hai bản cài, một như hôm nay, một mỏng. Ba đề (sửa một chữ, thêm một màn, app mới), hai model (`claude-sonnet-5-6`, `claude-haiku-5-5`), mỗi ô hai lượt: 24 lượt, chạy bằng gói Claude Code, không dùng key trả tiền. NSH bọc HOME tạm.

- **Đạt:** với bản mỏng, agent đọc `skill.guide` trước lần sửa đầu và gọi lệnh đúng `skill.command` ở ít nhất 11/12 lượt, số lượt kết thúc bằng `clean` không ít hơn bản hôm nay.
- **Không đạt:** giữ `SKILL.md` đầy đủ, `start` chỉ bảo đọc `skill.guide` khi khác bản cài. Phần còn lại của plan không đổi.
- **Ca biên:** chạy lại `start` trong cùng phiên thì không đọc lại; ngữ cảnh bị nén thì đọc lại; sandbox chặn `start` thì `SKILL.md` mỏng vẫn đủ để xin quyền và để làm tay.
- **Bề mặt rủi ro:** không tải gì từ mạng, không dữ liệu cá nhân. App thử nằm ở thư mục tạm.
- **Kết quả 30/12/2026: đạt.** 24 lượt. Bản mỏng đọc `GUIDE.md` trước lần sửa đầu ở 12/12 lượt, mọi lệnh sau đó đều có `--as`, `start` lần hai không đọc lại. App mới kết thúc `clean` 4/4 (bản hôm nay 3/4); đề thêm màn với haiku kết thúc `new_problems` ở cả hai bản; các ô còn lại đều `clean`.

### Bước 2. Tách vỏ và chương trình thật

Chưa có mạng. Bản trên kệ do test đặt vào, ký bằng khoá thử.

| Ca biên | Test, đầu vào xấu nhất |
|---|---|
| Bản trên kệ thiếu, thừa hoặc bị sửa một file | bỏ qua, chạy bản thấp hơn kế tiếp rồi mới tới bản cài; sửa đúng một byte trong `references/` và sửa luôn danh sách băm trên đĩa cho khớp |
| Bản trên kệ sai chữ ký, ký bằng khoá lạ, hoặc bản kê của bản này đi với file của bản kia | không file nào của nó được chạy |
| `place-*.json` chỉ tới file trong thư mục trạng thái, `~/.cache/x/skills/nsh-app/scripts/hook.mjs`, `<app>/skills/nsh-app/scripts/hook.mjs`, hoặc một link dẫn tới đó | hook im, file đó không chạy; thử cả đoạn nối trong app lẫn lệnh nối của Codex; skill cài trong `<app>/.agents/skills`, ở gốc repo, và link từ `~/.claude/skills` vẫn nhắc được |
| `fallback.path`, `repair.path`, đường dẫn trong yêu cầu của `verify` trỏ ra ngoài thư mục chương trình | không chạy; `verify` trả `toolchain_changed` như khi NSH đổi, `start` dùng NSH đang cài |
| Trong thư mục trạng thái có link đặt sẵn: file nháp, file log, file hứng output, cả thư mục `state` | file ở đầu kia không đổi một byte |
| Sandbox ghi được thư mục trạng thái mà không ghi được thư mục chương trình | `verify` vẫn chạy bằng công cụ đã có; chưa có thì trả `denied`, không ném lỗi |
| Bản cũ có chữ ký thật được đặt lại vào kệ | không được chọn khi đã có bản cao hơn, và khi thấp hơn bản cài |
| So số | `1.10.0` lớn hơn `1.9.0`; hai bản cài khác số cùng chạy một bản |
| Bản cao nhất nạp vào là lỗi | bản kế tiếp trả lời, `skill` nói đúng bản đã trả lời, đúng một dòng JSON |
| `run` ném lỗi | `start`: bản kế tiếp trả lời; `repair --undo`: một câu `internal_error`, không chạy lại bằng bản khác; `told` của bản hỏng không được làm |
| `run` treo | câu trả lời ra trước giây 120 |
| Phiên khác lên bản giữa `start` và `verify --phase before` | `--as` giữ bản cũ, kể cả khi bản cũ là bản cài và kệ không có nó; bản đó mất thì bản mới nhất trả lời kèm `skill` |
| Việc mở bằng bản cài `1.0.0` lấy từ `main`, sau đó kệ có `1.0.0` đã ký | hai tên khác nhau; việc đó vẫn do bản cài trả lời |
| `start --as <số cũ>` | bỏ qua số cũ, chọn bản mới nhất |
| Việc mở bằng bản cũ, `start` lần hai trả bản mới | `verify --lease` vẫn do bản cũ trả lời |
| Tiến trình nền của bản cũ | không nhảy sang bản mới, và ghi `place` đúng bản cài |
| Sửa app dở dang qua hai bản | `repair` lượt hai do bản đã mở trả lời: gọi thường, gọi bằng `--turn`, gọi từ gốc repo; cả khi tiến trình mới mở mà app chưa ghi gì; để mở 8 ngày thì bản đó vẫn trên kệ |
| Gỡ skill khi app còn hook | hook im |
| Hook của bản cài cũ, mốc do bản mới ghi | mốc dưới tên khác thì hook không đọc, không xoá, không nhắc sai |
| Dọn kệ | bản duy nhất trên kệ sau 30 ngày để không vẫn còn, kể cả khi `self_update: false`; hai bộ giả tên `9.9.8`, `9.9.9` không đẩy được bản thật ra |
| Cài lại bản cài mới hơn giữa một lượt sửa | bản cũ còn trên kệ thì vẫn trả lời lượt đó |
| App của nhóm có đoạn nối kiểu cũ do máy khác commit | `start` hỏi lại một lần, đồng ý thì thay bằng đoạn nối mới |

- **Race:** bản đã chọn bị dọn trước khi nạp: ghi "đang dùng" trước, nạp hỏng thì xuống bản kế tiếp. Hai phiên khác bản cùng ghi một file trạng thái: trường chỉ thêm, bản cũ giữ nguyên trường nó không biết. Tắt đúng lúc đang giao việc: chưa ghi gì nên gọi lại là được.
- **Bề mặt rủi ro:** thư mục trạng thái là đầu vào không tin cậy. Đường dẫn trên kệ là link thì bỏ qua. Không dữ liệu cá nhân.
- **Xong khi:** `npm test` xanh; `content.test` đọc `SKILL.md` cùng `GUIDE.md` và bảng tham số ở `command.mjs`; `architecture.test` có thêm ba luật "chỉ vỏ chọn bản", "chỉ vỏ ghi ra stdout" và "hook không nạp gì từ thư mục trạng thái"; `start` chậm thêm không quá 10 ms (đo 30/12: 102 ms thành 108 ms, giữa của 31 lượt).

### Bước 3. Tải và lên bản

| Ca biên | Test, đầu vào xấu nhất |
|---|---|
| Hai phiên cùng lên một bản, một phiên hỏng mạng | kệ có một bộ; lượt hỏng không xoá "đã hỏi hôm nay" của lượt kia |
| Tắt máy giữa lúc tải, trải hoặc chạy thử | không có bộ dở trên kệ; lần sau làm lại từ đầu; nháp cũ được dọn |
| Tag mới hơn nhưng số trong bản kê là số cũ | `unmatched` |
| Bản bị rút, `latest` lùi về số thấp | đứng yên, không lùi |
| Release có tag mà chưa có file, hoặc thiếu chữ ký | `incomplete` |
| Gói nén phồng to, tên file có `..`, tên chỉ khác hoa thường, tên Windows cấm (`aux.mjs`, `a:b`) | từ chối trước khi ghi file nào |
| Chuyển hướng tới máy lạ, tới `http`, tới địa chỉ nội bộ | dừng, không gửi request đó |
| Mạng treo sau phần đầu | hết 15 giây thì đi tiếp; cả lệnh vẫn trả lời trước 120 giây khi NSH cũng đang nâng |
| Bản mới không chạy được trên Node của máy | không vào kệ, `does_not_run` |
| Đầy đĩa, thư mục trạng thái không ghi được | chạy bản đang có, `state_unwritable` kèm `state_folder` |
| Bản đang chạy hỏng nặng: `start` của nó luôn ném lỗi | hôm sau vỏ vẫn lấy được bản sửa |
| Đồng hồ lùi một ngày, trạng thái `skill` hỏng | hỏi lại, không kẹt |
| Mới cài, kệ trống, mới nhất bằng đúng số bản cài | vẫn tải về kệ; ngày hôm đó không tải lại |
| Bản cài mới hơn bản mới nhất đã công bố | chạy bản cài, không lỗi |
| `self_update: false` (kể cả với `--force`), `--no-update`, `read`, mọi lệnh khác `start` | không có request nào |
| Gọi `start` lặp trong ngày | một lần hỏi mạng |
| Giấy uỷ quyền mới, ký bằng khoá gốc | mất khoá: bản cũ và bản mới đều chạy; lộ khoá: bản số cao hơn ký bằng khoá lộ bị từ chối, cả bản đã trên kệ; giấy `serial` cũ đưa lại thì bỏ qua; giấy ký bằng khoá phát hành, hoặc bằng khoá gốc của bản cài trước, thì không tính; gói mang giấy mới mà không chạy được thì giấy vẫn có hiệu lực |
| Kệ có sẵn một bộ cùng số nhưng sai chữ ký | bỏ bộ đó, tải lại, không kẹt |
| Bản mới chạy thử thì treo | hết 5 giây thì dừng cả tiến trình con, `does_not_run` |

- **Race:** NSH đang được phiên khác nâng trong lúc skill lên bản: hai khoá riêng, bản vừa chọn vẫn xem khoá `update` trước khi làm phần NSH. Bản mới ra giữa lúc hỏi và lúc tải: tải theo số đã hỏi. Mất khoá `skill` giữa chừng (máy ngủ): đưa vào kệ vẫn an toàn vì bộ trên kệ không bao giờ bị sửa.
- **Bề mặt rủi ro:** đây là mã tải về rồi chạy ngoài sandbox. Danh sách máy cố định (`github.com`, `release-assets.githubusercontent.com`, `objects.githubusercontent.com`), chỉ `https`, kiểm ở từng lần chuyển hướng, chữ ký trước khi ghi ra đĩa. Request không mang gì về người dùng hay app.
- **Xong khi:** bộ test hợp đồng của `Releases` chạy trên adapter giả và `github-releases` với máy chủ giả; bảng mã ở 3.4 được `content.test` đối chiếu với code; mọi ca trên có test.

### Bước 4. Công cụ phát hành

`node tools/release.mjs <số>` làm theo thứ tự, sai ở đâu dừng ở đó:

1. Đang ở `main`, sạch, bằng `origin/main`. Số lớn hơn bản đã công bố gần nhất, hoặc là số đang làm dở (bảng dưới).
2. Ghi số vào `data/release.json` rồi dừng để commit: gói được đọc thẳng từ commit, nên file bị git bỏ qua hay đang sửa không lọt vào.
3. So với bản công bố trước: mã trả lời nào mất trong hướng dẫn mới thì dừng, trừ khi nêu tên (`--forget`). Phần chỉ đổi được bằng cài lại (vỏ, hook, những gì hai bên kéo theo, khoá gốc, nơi công bố) có đổi thì chủ repo phải chọn `--same-installation` hoặc `--new-installation`.
4. Trên một bản sao sạch của đúng commit đó: `npm test`, rồi `tools/try-with-nsh.mjs`: NSH thật trong HOME tạm. App mới với kit và hai thư viện nền phải `clean`; app của minor trước phải sửa được. Số vừa thử phải đúng là `tried` trong `data/release.json`; khác thì công cụ sửa file đó rồi dừng, để commit trước.
5. Đóng gói, ký. Trên máy chủ giả: **mọi** bản cài từ `installed` trở lên tự lên được gói này, và vỏ trong gói này tự lên được một bản giả kế tiếp. Bản đầu tiên chỉ có vế sau.
   Xong hết thì ghi lại commit, băm của gói và các bản cũ đã thử lên. Chạy lại chỉ bỏ qua bước 4 và 5 khi khớp cả ba; có tag sẵn không chứng minh gì.
6. Tag, push, kiểm tag đó trên GitHub đúng commit này, tạo release nháp, tải file lên, công bố. Repo bật [immutable releases](https://docs.github.com/en/code-security/concepts/supply-chain-security/immutable-releases).
7. Tải lại từ địa chỉ thật như một máy lạ, và chạy `start`.

| Ca biên | Cách xử lý |
|---|---|
| Hỏng sau khi push tag, trước khi công bố | chạy lại cùng số khi tag đúng commit này: chưa có nháp thì tạo, nháp thiếu hoặc khác file thì tải lại file (so băm), đã công bố đúng gói này thì chỉ làm bước 7. Tag ở commit khác thì dừng. Gói phải ra giống hệt mỗi lần đóng |
| Đã công bố mà bước 7 hỏng | không sửa bản đó; phát hành số kế tiếp với mã của bản trước |
| Mã trả lời của bản trước mất trong hướng dẫn mới | công cụ dừng |
| **Mất** hoặc **lộ** khoá phát hành | `tools/keys.mjs` làm giấy uỷ quyền mới bằng khoá gốc (3.2), rồi phát hành số kế tiếp |
| **Mất** khoá gốc | khoá phát hành vẫn ký được. Muốn đổi khoá thì phải cài lại skill |
| **Lộ** khoá gốc | không rút lại được ở vỏ đã cài. Phát hành một bản **cuối cùng ký theo khoá gốc cũ**, trong đó `data/release.json` đã mang khoá gốc mới và `installed` bằng chính số đó, để mọi máy được nhắc cài lại. Các bản sau ký theo khoá mới thì vỏ cũ từ chối. Công cụ chưa làm sẵn bước này; vỏ đã hiểu được nó |
| Chạy hai lần cùng lúc | trên cùng máy: tiến trình đang chạy giữ một cổng mạng nội bộ, lần sau thấy cổng bận thì dừng; tiến trình chết thì cổng tự trống. Trên hai máy: có hai nháp cho một tag thì dừng, không đoán |
| Đổi thứ chỉ hook dùng tới | hook có chỗ ráp riêng, `hook-composition.mjs`, nên phần kéo theo của nó nhỏ; không có nó thì sửa bất cứ đâu trong lõi cũng bị hỏi cài lại |

- **Bề mặt rủi ro:** khoá phát hành nằm trong Keychain của máy phát hành, khoá gốc cất ngoài máy. Không khoá nào vào repo, log hay tham số dòng lệnh.
- **Xong khi:** chạy trọn trên một repo thử riêng, gồm cả ca hỏng giữa bước 6.

### Bước 5. Luật giữ NSH

| Ca biên | Test, đầu vào xấu nhất |
|---|---|
| Đúng biên | `tried` là `0.11.1`: `0.12.0` thì giữ, `0.11.9` thì lên; `1.0.0` thì giữ |
| Đang giữ `0.12.0` thì ra `0.12.1` ở ngày thứ sáu | vẫn hết hạn ở ngày thứ bảy |
| Đang giữ `0.12.0` thì ra `0.13.0` | vẫn hết hạn ở ngày thứ bảy kể từ `0.12.0`, nhưng nói lại một lần vì là minor khác |
| Đang cài `0.12.0`, `tried` là `0.11.1`, ra `0.12.1` | lên, vì máy đã ở minor đó |
| Phiên của app B chờ, tiến trình của app A ghi `held` | app B tự tính lại; cần số mới thì nâng được ngay |
| Không hỏi được số mới nhất | không nâng, hỏi lại sau 10 phút |
| Đang giữ thì cùng ngày skill lên bản đã thử | cùng một lệnh `start` nâng luôn NSH |
| App thứ nhất bị giữ, app thứ hai cần số mới | app thứ hai nâng được ngay trong ngày |
| Gọi `start` mười lần trong một tuần đang giữ | nói một lần, mỗi ngày hỏi mạng một lần |
| `nsh.json` hỏng hoặc dải sai | không tính là "app cần số mới" |
| Đang cài `0.12.0` bằng tay, `tried` là `0.11.1`, mới nhất cũng `0.12.0` | `current`, không báo giữ |
| Scoop, mise, bản tự biên dịch, `nightly` | trả lời như hôm nay |
| App khác trên máy còn việc đang mở | vẫn `in_use` |
| `self_update: false` | quá 7 ngày thì lên |
| Đồng hồ lùi, trạng thái hỏng | tính là vừa thấy lần đầu, không kẹt quá 7 ngày kể từ đó |
| Máy chưa có NSH; mới nhất chưa thử, hoặc không hỏi được | cài `tried`, không trả `held`; `NSH_VERSION` tới được `install.sh` dù `run.mjs` xoá biến này ở lệnh khác |
| Homebrew chưa có số mà GitHub đã có | nâng không đổi gì, không báo là hỏng |

- **Race:** số mới ra giữa lúc hỏi và lúc `nsh upgrade` chạy: lệnh này không chọn được số, nên sau khi nâng xem số thật và nói đúng số đó. Chấp nhận: cửa sổ vài giây, và minor đó bảy ngày sau cũng lên. Hai phiên cùng tính lại sau khi skill lên bản: khoá `update` đang có lo việc này.
- **Bề mặt rủi ro:** chỉ đọc tên tag từ chuyển hướng, đúng dạng số mới dùng. Không dữ liệu cá nhân.
- **Xong khi:** test xanh, `held` trả `status: "ok"`; chạy `start` với NSH thật trong HOME tạm khi `tried` thấp hơn bản mới nhất.

### Bước 6. Bản đầu tiên

Tạo repo, phát hành `1.0.0`, cài lại trên máy này từ GitHub, phát hành `1.0.1` và nhìn một phiên Claude Code cùng một phiên Codex tự lên bản khi đang mở việc.

- **Ca biên:** phiên đang mở lease bằng bản cài không có chữ ký (`note_lost` một lần, nói rõ); Codex chưa được quyền ghi thư mục trạng thái; app đã có đoạn nối hook cũ (chạy lại `reminders` để thay).
- **Bề mặt rủi ro:** repo công khai, nên soát lại lịch sử commit, `context.md` và `plans/` trước khi đẩy.
- **Xong khi:** cả hai phiên trả lời `skill.version: "1.0.1"`, việc đang mở kết thúc bằng bản cũ, README có lệnh cài thật.

## 5. Đã chốt (29/12/2026)

1. **Luật giữ NSH ở 3.6.** Nó thay quyết định 28/12 "NSH lên minor mới thì lên luôn": giữ tối đa 7 ngày rồi lên như hôm nay. NSH ra minor gần như hằng tuần, nên giữ không hạn thì một tuần không phát hành là mọi máy đứng ở NSH cũ.
2. **Repo phát hành:** `TEKNIX-CORPORATION/nsh-skills`, công khai. Từ 31/12/2026 là repo tạo mới trong tổ chức, thay `louishihi/nsh-skills`; giữ nguyên commit, tag, bản phát hành và khoá ký. Không có chuyển hướng từ địa chỉ cũ, và vỏ đã cài chỉ hỏi bản mới, cũng như nhắc cài lại, ở địa chỉ nó mang theo. Vì vậy 2.2.1 là bản cuối ở cả hai nơi: `main`, tag và gói đã ký ở `louishihi/nsh-skills` giống hệt bên tổ chức, `installed` là 2.2.1. Máy cũ nhận 2.2.1, được nhắc cài lại một lần, và bản cài lại từ địa chỉ cũ đã trỏ về tổ chức. Bản sau 2.2.1 chỉ phát hành ở tổ chức.

## 6. Review plan

**Lượt 1, 29/12/2026,** `gemini-4-hydrogen-high` (quota Codex 5 giờ còn 12% và đang có lượt review khác chạy): 23 mục, 8 P1. Nhận 20, nhận một phần 3.

- **Ba P1 cùng một gốc** (mã không có chữ ký trong thư mục trạng thái được chạy ngoài sandbox: `place-*.json`, `editions`, hook lấy bản trên kệ) nên đổi thiết kế thành hai luật ở 3.1 thay vì vá từng chỗ.
- **Chữ ký ký lên bản kê,** không ký lên gói nén: bản đầu của plan chỉ kiểm được lúc tải.
- **Xoay khoá:** bản đầu của plan làm vỏ cũ từ chối mọi bản sau lần đổi khoá.
- **Luật giữ NSH** ghi `held` thành lỗi và chặn việc tính lại trong ngày; nay quyết trước khi gọi tiến trình nâng, cất số mới nhất riêng.
- Thêm từ review: `--as`, hạn chót chung cho cả lệnh, giữ hai bản mới nhất, `tried`, `GUIDE.md` ở gốc, bảng thử lại, làm tiếp từ release nháp.

**Lượt 2, cùng ngày,** cùng model, chỉ phần vừa đổi: 15 mục, 5 P1. Nhận 14, một mục nhận theo cách khác. P1 lại rơi vào chỗ nối giữa vỏ và bản phát hành, nên bớt chỗ nối thay vì vá:

- Phần tải chuyển hẳn vào vỏ. Bỏ cơ chế vỏ nhảy vào sau 3 ngày, bỏ việc `start` giao lại cho bản mới giữa chừng.
- Chỉ vỏ in câu trả lời; `run` trả `{ answer, told }`.
- Quyết định giữ NSH nằm trong tiến trình nâng, dưới khoá có sẵn; máy chưa có NSH được xét trước mọi điều khác.
- Đường dẫn hook đổi từ danh sách cấm sang danh sách được phép.
- `reinstall` theo số `installed` mà bản phát hành khai, không đoán bằng cách so file.
- **Khác reviewer:** `open` vẫn mở bản nhỏ hơn bản cài. Bản đó có chữ ký thật, và mục tiêu là việc bắt đầu bằng bản nào thì xong bằng bản đó.

**Lượt 3, cùng ngày,** cùng model, chỉ phần thiết kế lại: 1 mục, một câu ở 3.2 nói khác `open`. Đã sửa, không còn P1.

**Lượt 4, cùng ngày,** `gpt-6.2-sol`, đọc cả plan và code nó dựa vào: 10 P1, 10 P2. Nhận 15, nhận một phần 5.

- **Năm P1 cùng một gốc:** mã chạy ngoài sandbox nằm trong thư mục mà sandbox có thể được ghi. Chữ ký không cứu được việc đổi file sau khi kiểm, và chỗ hở này có sẵn từ trước với công cụ tải về và bản NSH giữ lại. Nên thêm luật 1 ở 3.1 thay vì vá từng chỗ.
- **Khoá:** hai khoá ngang nhau không rút lại được khoá lộ. Đổi thành khoá gốc và giấy uỷ quyền, phải có ngay từ vỏ đầu tiên.
- `run` ném lỗi thì không chạy lại bằng bản khác, trừ `start`; tên bản kèm băm khi là bản cài; `skill` do vỏ ghi; `keep`; đếm 7 ngày theo minor; bỏ dải `tested`; làm tiếp được ở mọi chỗ gãy khi phát hành.

**Lượt 5, 30/12/2026,** `gpt-6.2-sol`, chỉ phần vừa đổi: 7 P1, 9 P2. Nhận 9: `denied` dẫn tới đâu, `NSH_SKILLS_STATE` không dời thư mục chương trình, nhớ giấy uỷ quyền trước khi xét gói, `skill` khi bản mới hơn trả lời, `keep` tính mọi app, `toolchain_changed`, hỏi lại số ngay trước khi nâng, xoá mốc tên cũ, chạy lại bước 7. Bốn mục thiết kế đã có sẵn, chỉ viết rõ hơn. Không nhận:

- **Giấy uỷ quyền có hạn dùng:** lý do ở 3.2.
- **Kiểm lại chữ ký trước mỗi tiến trình nền:** tiến trình đó do chính bản vừa được kiểm mở ra vài mili giây trước.
- **Chạy bản phát hành trong tiến trình con để chặn cả vòng lặp chết:** thêm khoảng 40 ms mỗi lệnh cho ca mà bước chạy thử và hạn của agent đã lo.
- **Cất bản cài vào kệ trước khi bị thay:** chỉ xảy ra khi chưa kịp tải bản có chữ ký hoặc đã tắt tự cập nhật; khi đó `note_lost` nói rõ.

Nhận một phần ở lượt 4:

- **Ghim đúng số khi nâng NSH:** `nsh upgrade` không nhận số. Luật này để tránh minor chưa thử chứ không phải chốt an toàn, nên chỉ nhận vế "không hỏi được thì không nâng".
- **Sổ ghi bản cao nhất từng nhận:** kệ đã ra khỏi tầm ghi của sandbox nên không cần sổ riêng.
- **Bản chụp đã kiểm cho từng lần chạy:** cùng lý do.
- **Đoạn nối kiểu cũ:** hỏi lại một lần, không khoá app tới khi đổi. Chưa có máy nào ngoài máy chủ repo.
- **`skill` khi việc được giao cho bản cũ:** không kèm, lý do ở 3.3.

Nhận một phần ở lượt 1:

- **Đổi file giữa kiểm và nạp:** hook không còn dính. Với lệnh đã xin quyền thì ghi rõ là không chặn được; muốn chặn phải nạp mã từ bộ nhớ, Node 18 chưa có cách ổn định.
- **Homebrew hỏi số của chính nó:** bỏ, vì phải chạy `brew update` mỗi ngày. Giá phải trả ghi ở 3.6.
- **Bảng phương án:** thêm Cursor, Gemini và yêu cầu Node của `sigstore`; điều reviewer nói về Codex Desktop tự nâng marketplace lúc mở app thì chưa kiểm được nên không ghi.

**Lượt 6, 30/12/2026,** `gpt-6.2-sol`, đọc cả nhánh sau khi viết xong: 11 P1, 12 P2. Nhận 17, mỗi mục có test riêng.

- **Vỏ (không sửa được từ xa):** file cài đặt là ống dẫn thì mọi lệnh treo; bản cài có một file không đọc được thì không bản mới nào vào được nữa; phiên ghi trễ khôi phục khoá đã thu hồi.
- **Hook:** không chạy bản skill nằm trong app hay repo.
- **Công cụ phát hành:** gói đọc từ commit thay vì từ thư mục; có tag sẵn không còn được bỏ qua phần kiểm; tag phải đúng commit ở chính repo sẽ công bố; khoá gốc không ghi vào repo; khoá một tiến trình và file `release.json` ghi nguyên khối.
- **NSH:** máy chưa có NSH luôn cài bản đã thử; người bảo cập nhật thì không nhận kết quả hỏng của lượt tự động.
- **Bản cài bị thay giữa lúc kiểm:** tiến trình nền tự nhận ra và không trả kết quả dưới tên bản cũ. Sửa app dở dang mà bản cũ đã mất thì nói `note_lost`.

Không nhận:

- **Biến môi trường `XDG_DATA_HOME` dời thư mục chương trình:** ai đặt được biến môi trường cho lệnh ngoài sandbox thì đã chạy được mã bằng `NODE_OPTIONS` (3.1, "Không chặn được").
- **Link nằm phía trên thư mục trạng thái:** chỉ xảy ra khi người dùng tự đặt `NSH_SKILLS_STATE` vào trong project, và chỉ ghi được file JSON mang tên cố định của skill.
- **Đổi khoá gốc thì vỏ cũ không được báo:** cách làm đã ghi ở bảng ca biên bước 4, chỉ cần tới công cụ.
- **Dọn kệ đúng lúc bản cũ vừa được mở:** cửa sổ vài micro giây, chỉ với bản đã 7 ngày không ai dùng và không việc nào cần; lệnh đó hỏng một lần rồi chạy lại được.
- **`--as` mở bản nhỏ hơn bản cài cho việc mới:** đã chốt ở lượt 2, bản đó có chữ ký thật và lần `start` sau dùng bản mới.
- **NSH rút lại một bản rồi ra bản khác thì đếm lại 7 ngày:** hiếm, và chỉ chờ thêm một tuần.

**Lượt 7, cùng ngày,** `gpt-6.2-sol`, chỉ phần vừa sửa: 8 P1, 11 P2, 1 P3. (Lượt đầu bị bộ lọc nội dung của Codex cắt giữa chừng; hỏi lại bằng câu hỏi về tính đúng thì chạy trọn.)

- **Gỡ hẳn "hỏi lại trong ngày"** vừa thêm ở lượt 6: nó sinh ra 5 trong số các lỗi trên, cho một ca chỉ xảy ra khi app cần bản NSH vừa ra vài giờ trước. Hôm sau NSH tự lên; cần ngay thì người dùng nói "cập nhật NSH".
- **Tên của bản cài** tính theo từng file: link, ống dẫn, file không đọc được đều có phần riêng, nên hai bản khác nhau không bao giờ trùng tên.
- **Công cụ phát hành:** kiểm trên bản sao sạch của đúng commit; nhớ cả danh sách bản cũ đã thử lên; đọc đúng tag chứ không nhầm nhánh cùng tên; giữ cổng mạng thay cho file khoá; chạy được từ worktree.
- **`note_lost` của lần sửa app** chỉ nói khi bản mới thật sự làm thay.
- Không nhận: nâng số phiên bản của đoạn nối hook, và đọc giấy uỷ quyền ở chỗ cũ. Cả hai giả định bản đang làm dở đã được cài ở đâu đó; bản duy nhất từng cài là bản trước nhánh này.

**Lượt 8, cùng ngày,** `gpt-6.2-sol`, chỉ phần vừa sửa: 5 P1, 7 P2.

- **Tên của bản cài** viết lại, vì hai lượt liền đều có P1 ở đó: đọc đúng nội dung mà Node sẽ nạp, link dẫn đi đâu cũng đọc tới đó, mở file bằng một lần duy nhất nên không có khoảng hở giữa lúc xem và lúc đọc.
- **Công cụ phát hành:** kiểm xong mà main đã đổi, hoặc có bản khác vừa ra, thì dừng trước khi gắn tag; hook git của máy và biến `GIT_*` không chạm được vào bản sao đem kiểm; file viết dở nằm cạnh file thật và được `.gitignore` bỏ qua.
- **Cập nhật NSH hằng ngày:** lượt thứ hai cùng lúc không hỏi lại khi lượt đầu vừa hỏng.
- Không nhận: nói lại `note_lost` ở câu trả lời sau (đã nói ở câu `running` của chính lần đó); dò repo chọn bằng `GIT_DIR` khi tạo khoá gốc (chủ dự án chạy đúng một lần, vào chỗ đã định).

**Lượt 9, cùng ngày,** `gpt-6.2-sol`, chỉ phần vừa sửa: 9 P1, 3 P2, bốn P1 lại ở tên của bản cài. Đổi luật thay vì vá tiếp:

- **Tên của bản cài:** chỉ bản gồm toàn file thường mới có tên theo nội dung. Có link, ống dẫn hay file không đọc được thì mỗi lần chạy là một tên khác (`odd-…`), nên kết quả cũ không bao giờ được coi là của bản sau, và không có gì bên ngoài thư mục bị mở ra. Bản đó vẫn làm việc và vẫn lên bản mới; đổi lại, `verify` nhiều lệnh nối nhau thì báo `other_version`. `npx skills` luôn chép ra file thường.
- **Công cụ phát hành:** nhớ cả mã băm của gói cũ đã thử lên; xem lại danh sách bản đang phát hành cả trước khi gắn tag lẫn ngay trước khi công bố; hai công cụ (phát hành, khoá) giữ chung một chỗ; file viết dở mỗi lần một tên.

**Lượt 10, cùng ngày,** `gpt-6.2-sol`, chỉ phần vừa sửa: 4 P1, 3 P2; cả bốn P1 đều cần bản cài đã bị sửa tay.

- Đã sửa: bản mới về mà không cần đọc các file của bản cài; file ẩn cũng được tính vào tên; công cụ phát hành đọc danh sách bản một lần cho mỗi lượt xem.
- Không nhận: `clean` sau khi mất ghi chú (câu trả lời kèm `note_lost`, `GUIDE.md` bảo nói lại với người dùng, và là luật chung từ trước chứ không riêng bản `odd-`); `verify` quá 100 giây trên bản `odd-` phải chạy lại (có mạng là bản có chữ ký thay ngay ở lệnh đầu); cấu hình git truyền theo lệnh lọt vào `npm test` (công cụ dừng và nêu tên test, không có gì ra ngoài).

**Lượt 11, cùng ngày,** `gpt-6.2-sol`, chỉ phần vừa sửa: 1 P1, 1 P2.

- Bỏ ngoại lệ cho file `._*` khi tính tên bản cài.
- **Gỡ phần nhớ riêng kết quả cập nhật NSH của ngày** (thêm ở lượt 9, sinh lỗi ở cả hai lượt sau): `GUIDE.md` nói `current` là không phải làm gì, nên mã đi kèm không đổi việc của ai. Mục này của lượt 8 coi như không nhận.

**Lượt 12, cùng ngày,** `gpt-6.2-sol`, chỉ phần vừa sửa: 1 P1, không nhận: một luật soát lỗi tự viết đọc dữ liệu từ `.DS_Store`. Tính cả file đó vào tên bản cài thì mở thư mục bằng Finder giữa chừng sẽ làm mất ghi chú của người dùng thật.

**Diễn tập, 30/12/2026,** trên repo riêng với khoá riêng: `1.0.0` gãy ở bước tải file rồi làm tiếp từ release nháp, không kiểm lại; `1.0.1` ra sau đó. Lộ một lỗi chỉ có với GitHub thật (tải file từ stdin bị từ chối). Cài bằng lệnh trong README vào một HOME tạm, bản `1.0.0` lên `1.0.1` ngay ở lệnh đầu tiên.
