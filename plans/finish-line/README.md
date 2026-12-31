# nsh-app: các bước cuối của app mới không bị bỏ quên

Trạng thái: anh chốt phạm vi 31/12/2026 ("chốt theo em đề xuất, làm luôn"), làm trên nhánh `feat/finish-line`.

## 1. Mục tiêu

Rà lại 2.0 thấy năm chỗ sót. Làm xong thì:

1. **Phiên sau biết app còn dở.** Hôm nay `stage --to themed` xong là máy báo `done`, trong khi còn hai bước cuối. Thêm trạng thái `finish`, chỉ thành `done` khi các bước cuối đã xong và máy đã kiểm.
2. **Có bước dữ liệu thật.** `product.md` phải nói dữ liệu nằm ở đâu, ai dùng chung. App chưa được gọi là xong khi bản chạy còn đọc dữ liệu mẫu.
3. **Tự tìm thư viện mới chạy được trên Mac.** `confined()` đang chặn luôn những thư mục được phép đọc nằm trong home.
4. **`product.md` không cũ đi.** App có file này thì `start` đưa nó vào danh sách phải đọc, và hướng dẫn dặn cập nhật trước khi thêm màn.
5. **Màn nào cũng có test mở nó.** Không có test thì `fit` không đo gì, nên không ghi "đã duyệt" hay "đã xong" được.

**Ngoài phạm vi:** đưa app tới người dùng (icon, version, ký, tự cập nhật app), danh sách hàm cho AI, luật impeccable, vuốt mép; dựng server cho app; đổi vỏ `SKILL.md`; phát hành bản mới.

**Giả định em thêm:**

- App đã `themed` bằng 2.0.0 chuyển sang `finish`, không coi là đã xong. App không có `design.json` không bị ảnh hưởng.
- Người dùng được quyền bỏ một mục (app chỉ để trình diễn, không cần bảng hiệu năng). Phải có lời của họ, ghi vào `design.json` như `own_font`.
- Cần server mà chưa có thì app dừng ở `finish` và agent nói rõ. Skill không tự chọn server thay người dùng.
- Máy chỉ bắt được dữ liệu mẫu nằm đúng chỗ quy ước (`examples`). Mảng viết thẳng trong màn thì chỉ có hướng dẫn, không có phép kiểm.

## 2. Phương án đã tìm (31/12/2026)

**Bước "đã xong thật chưa"**

| Phương án | Mới nhất | Điểm mạnh | Điểm yếu |
|---|---|---|---|
| [superpowers](https://github.com/obra/superpowers) `verification-before-completion` | 31/12/2026, 346k sao | Không được nói xong khi chưa có bằng chứng của lần chạy này | Chỉ là lời dặn, không biết gì về dữ liệu mẫu |
| [BMAD-METHOD](https://github.com/bmad-code-org/BMAD-METHOD) `bmad-dev-story` | 31/12/2026, 57k sao | Kết bằng danh sách "definition of done" | Danh sách chung cho mọi phần mềm, cả bộ quy trình đi kèm |
| [gsd-core](https://github.com/open-gsd/gsd-core) `gsd-verifier` (nối tiếp get-shit-done, repo cũ đã đóng) | 31/12/2026, 13k sao | Lần ngược từ màn về nguồn dữ liệu, gọi tên "HOLLOW: nối rồi mà dữ liệu không thật" | Kiểm bằng lời dặn và grep |
| [spec-kit](https://github.com/github/spec-kit) | 24/12/2026, 158k sao | Tách rõ từng bước, mỗi bước một file | Không có bước kiểm dữ liệu |

Không repo nào dùng thẳng được cho app NSH. Chọn (anh uỷ quyền): lấy ý lần ngược về nguồn dữ liệu của `gsd-verifier` và danh sách "definition of done" của BMAD, viết thành bước có máy kiểm trong `stage` sẵn có.

**Biết màn nào đã có test mở nó**

| Phương án | Được | Không được |
|---|---|---|
| Đếm file test của app | Bắt đúng ca app không có test nào; không báo nhầm | Không biết màn nào còn thiếu |
| Lấy từ lượt đo của `fit` | Biết đã mở bao nhiêu màn | `fit` thấy khung và chữ trên màn, không biết khung đó của file nào; đem so với số thư mục màn thì báo nhầm |
| Agent đối chiếu `ui-map.md` với các test | Biết từng màn | Không có máy kiểm |

Chọn: máy chặn ca không có test nào, agent đối chiếu từng màn theo danh sách có sẵn trong `ui-map.md`.

**Luật đọc trong sandbox của macOS**

| Phương án | Mới nhất | Kết quả thử trên máy này |
|---|---|---|
| Như hiện nay: cấm `file-read-data`, cho `file-read*` | | Thư mục được phép vẫn bị chặn |
| Cấm và cho cùng một phép `file-read-data` | | Đọc đúng thư mục được phép; symlink trỏ ra ngoài, `..`, file khác, liệt kê home đều bị chặn |
| Cấm và cho cùng `file-read*` như [sandbox-runtime](https://github.com/anthropics/sandbox-runtime) của Anthropic | 23/12/2026, 8,8k sao | Cùng kết quả, nhưng phải mở thêm metadata cho cả home |

Chọn cách hai: ít luật nhất, và phép cho hẹp đúng bằng phép cấm.

## 3. Thiết kế

### 3.1. `design.json` và lệnh `stage`

| Trạng thái | Khi nào | Trang |
|---|---|---|
| `context`, `layout`, `theme` | như cũ | như cũ |
| `finish` | có `theme`, chưa có `finished` | `references/finish.md` (mới) |
| `done` | có `theme` và `finished` | không, đây là điểm cuối |

Hai trường mới: `finished` (ngày) và `without` (`{ "data": "<lời họ>", "panel": "<lời họ>" }`, khoá chỉ là hai tên này).

`stage --target <app> --to finished [--without "data,panel" --said "<lời họ>"]` kiểm theo thứ tự, dừng ở chỗ sai đầu tiên:

| Kiểm | Trả lời khi sai |
|---|---|
| Đang ở `finish` hoặc `done` | `not_yet` |
| `product.md` đủ tiêu đề, không có thông tin riêng | `no_context`, `private_in_context` |
| Đọc được mọi file của app | `unread_file` |
| App có ít nhất một file test | `no_tests` |
| Bản chạy không dẫn tới file `examples` | `example_data`, kèm tên file |
| Bản chạy có vẽ `PerformancePanel` (kể cả khi import dưới tên khác) | `no_panel` |
| `verify` đã báo `clean` cho đúng trạng thái này của app | `not_checked` |

- "Bản chạy dẫn tới" nghĩa là lần theo import từ file vào của app: import thường, `export … from`, `import()`, tên viết tắt, file JSON. `import type` và `export type … from` không tính; kiểu viết ngay trong dòng (`import("./examples").Row`) thì vẫn tính, dời kiểu đó ra file khác là xong. Test không nằm trong đường này nên vẫn dùng dữ liệu mẫu được.
- File mẫu là `examples.ts`, `examples.tsx`, `examples.json` hoặc file trong thư mục `examples`, không tính thư mục màn và khối dùng chung (một màn có thể tên là Examples).
- `--without` chỉ ghi mục nào thật sự đang thiếu; lời mới thay lời cũ, và lời của một mục bị bỏ khi mục đó đã có thật. Quay về bố cục là bắt đầu một vòng mới: `finished` và `without` đều mất, vì app có thể đã đổi mục đích.
- App terminal không có dấu hiệu nào trong `nsh.json`, nên cũng đi qua `--without panel` với câu người dùng đã xin app terminal.
- `done` là cột mốc, không phải lời hứa mãi mãi: đổi theme hay thêm màn sau đó thì vẫn `done`, app khi ấy như mọi app khác. Trong lúc `finish` máy không so bố cục nữa, vì dữ liệu thật có thể cần thêm chỗ nhập hay màn trống.
- Mỗi lần `verify` cả app ghi lại vào thư mục trạng thái (`checked-<app>`) cả thư mục app, thư viện đang cài và bản NSH lúc đó, có `clean` không, và bước nào trong `check`, `test`, `build` đang hỏng. Từng ca của dấu này ở bảng trong mục 7.
- `--to finished` đòi thêm `--measured "<số đo từng ca>"` (`not_measured`), ghi vào `design.json`. Máy chỉ thấy bảng đo có đó chứ không thấy ai đã đi hết các ca hay chưa, và một phiên thử đã ghi `finished` rồi mới đo. Gọi mà thiếu `--measured` là cách hỏi còn thiếu gì. App không có bảng đo (`--without panel`) thì không hỏi số.
- App viết màn hoàn toàn bằng Rust không đi qua các bước này: `layout.md` bảo xoá `design.json`. App terminal vẫn là TSX (`--target tui`) nên đi như thường.
- `clean` nghĩa là không có gì mới sai, nên app hỏng từ trước khi bắt đầu vẫn `clean`. Bước cuối thì không cho qua: `not_checked` kèm `failing`.
- `verify` sạch mà app còn bước thì `stage` đứng ngay sau `code`, kèm câu `left` nói app chưa xong: agent hay cắt câu trả lời, và "clean" đứng một mình nghe như đã hết việc.
- `import("./x")` có đích rõ được đọc như import thường ở mọi bước của app, vì `platforms/web.md` khuyên nạp màn kiểu đó. Đích không rõ vẫn là `unread_file`. Thư viện lạ và khối dùng lại cho app khác vẫn không được nạp thứ gì lúc chạy.
- File mẫu cũng là chỗ của mọi thứ đứng thay: câu trả lời cố định khi chưa có AI thật, bản đứng thay khi chưa có server. Nhờ vậy máy thấy được cả hai.
- `--to approved` cũng đòi có test (`no_tests`).
- `verify` nói `search: due` chỉ sau `done` và khi không có `without.data`: trang web làm từ dữ liệu mẫu là đăng thứ không có thật. `undecided`, `bad_search_file` vẫn báo như cũ. Người dùng tự xin chạy `search` thì vẫn chạy.

### 3.2. `product.md`

Thêm tiêu đề bắt buộc **"Where the data lives"**, sau "How much there is": nằm ở đâu, ai cùng thấy, có hệ thống sẵn chưa, mất mạng thì sao. `--to layout` và `--to finished` đều đòi, nên app làm dở bằng 2.0.0 sẽ được hỏi ở lần gọi kế.

`start` thêm `<app>/product.md` vào cuối `app.pages` khi app có file đó.

### 3.3. Tài liệu

- `references/finish.md` (mới): dữ liệu thật, AI đưa tới tận nơi, bảng hiệu năng, trang web, `--to finished`. "The last steps" dời từ `screens.md` sang đây.
- `context.md`: tiêu đề mới, một câu hỏi mẫu về dùng chung, chỗ ghi AI, và cập nhật file khi app đã có thêm màn.
- `layout.md`: dữ liệu mẫu nằm sau hàm ở `src/data/`, để đổi sang dữ liệu thật mà không đụng màn; test mở từng màn; đọc `assistant` khi app có AI.
- `screens.md`, `theme.md`, `fit.md`, `GUIDE.md`, `README.md`: trỏ tới bước mới.

## 4. Cổng và adapter

Không có cổng mới. Lõi dùng cổng đang có, adapter giả đã có trong `tests/fakes/`.

| Cổng | Adapter | Đổi gì |
|---|---|---|
| `apps` (đọc file, `project`) | `local-app` | không |
| `scanner.look` | `ast-grep` | không. Lần đầu trên máy, adapter tự tải công cụ đọc code từ npm như `--to approved` đang làm; không có mạng thì trả `offline`, trang `layout.md` nói phải làm gì |
| `probe`, `scanner.scan` | `local-probe`, `ast-grep` | chạy qua `lib/confine.mjs` đã sửa; `local-probe` chỉ xin đọc đúng file `nsh`, không xin cả thư mục gốc của nó |

## 5. Các bước

Các bước nối tiếp nhau và cùng đụng vài file, nên em tự code hết. `gpt-6.2-sol` review plan và code.

### Bước 1. Sandbox đọc được thư mục được phép

`lib/confine.mjs`, `adapters/local-probe/index.mjs`.

**Ca biên bắt buộc** (mỗi ca một test, đầu vào xấu nhất trong ngoặc):

- Thư mục được đọc nằm trong home (tên có khoảng trắng và dấu nháy kép).
- File khác trong home vẫn bị chặn (file nằm ngay cạnh, tên bắt đầu giống thư mục được phép: `lib` và `lib-secret`).
- Symlink trong thư mục được phép trỏ ra file khác của home: vẫn bị chặn.
- `nsh` nằm ở `~/work/bin/nsh`: thư mục `~/work` vẫn bị chặn, chỉ file `nsh` đọc được.
- Chính home hoặc thư mục chứa home nằm trong danh sách đọc / ghi: `confined` từ chối chạy.
- Tiến trình có `HOME` tạm: home thật của tài khoản vẫn bị chặn (lấy từ hệ thống, không chỉ từ biến `HOME`).
- Trình đọc code (`scanner.scan`) chạy trong cùng hàng rào với thư viện nằm trong home.
- Huỷ giữa chừng, chạy lặp, khởi động lại: không đổi so với hôm nay, `local-probe` vẫn dọn hộp trong `finally`. Dữ liệu đã xoá: đường dẫn không tồn tại thì `realpathSync` ném lỗi như cũ.
- Race: không, mỗi lần chạy có hộp riêng.

**Bề mặt rủi ro:** đây là hàng rào quanh code của người lạ. Sửa xong thì code đó đọc được nhiều hơn hôm nay, đúng bằng danh sách `read` / `write`; mạng và ghi ra ngoài vẫn cấm. Test cũ của hai điều đó giữ nguyên.

**Xong khi:** test đạt; `examine` thật thử được ít nhất một thư viện đang nằm trong thư mục trạng thái của skill.

### Bước 2. Trạng thái `finish`, `--to finished`, `start`, `verify`

`core/design.mjs`, `core/stage.mjs`, `core/modules.mjs`, `core/start.mjs`, `core/verify.mjs`, `command.mjs`.

**Ca biên bắt buộc:**

- `design.json` của 2.0.0 đã `themed`: ra `finish`, đổi theme được, ghi lại không mất trường nào.
- Trường mới sai (`finished` không phải ngày, `finished` khi chưa có theme, `without` là mảng, khoá lạ, lời trống): `bad_design_file`, không ghi đè.
- Gọi `--to finished` hai lần, lần hai ở ngày khác: file không đổi một byte.
- `--without` thiếu lời, tên lạ, có số điện thoại trong lời, `--said` mà không có `--without`: `no_answer`, `bad_request`, `private_in_answer`, `bad_request`.
- `--without panel` rồi sau đó làm bảng thật: lời cũ được bỏ. `--without panel` khi còn dữ liệu mẫu: vẫn `example_data`.
- Dữ liệu mẫu tới qua: `index.ts` chuyển tiếp, `import()`, tên viết tắt, JSON, file trong thư mục `examples`. Không tính: chỉ test dùng, chỉ lấy kiểu, màn tên `examples`, file không ai import.
- `PerformancePanel` chỉ được định nghĩa mà không vẽ, hoặc vẽ trong file không ai import: `no_panel`. Import dưới tên khác: vẫn nhận ra.
- `product.md` bị xoá, là thư mục, hoặc thiếu tiêu đề mới: `no_context`.
- `--to layout` sau khi `done`: `finished` và `without` mất, `own_font` còn.
- App chưa từng được kiểm, hoặc file đổi sau lần `clean` cuối: `not_checked`. Lần `clean` rồi `--to themed` rồi `--to finished` không bắt kiểm lại vì `design.json` do máy ghi.
- Race: `product.md` bị sửa hay xoá giữa lúc máy đọc và lúc ghi → `changed_meanwhile`. Có người lưu file giữa lúc máy đọc và lúc ghi `design.json` → `changed_meanwhile`; hai phiên cùng gọi → khoá sẵn có. Tắt giữa chừng: chỉ có một lần ghi, trước đó không đổi gì.
- `start` khi `product.md` là thư mục hoặc symlink hỏng: không đưa vào `app.pages`, không lỗi. Symlink tới một file có thật thì dùng như file, giống `stage`: đó là lựa chọn của chủ app.
- `verify` sạch ở `finish`: có `stage`, không có `search: due`; ở `done` thì ngược lại.

**Bề mặt rủi ro:** `--said` và `product.md` có thể chứa số điện thoại, email, khoá: dùng `privateLines` như hôm nay cho cả hai. Bản 2.0.0 đọc `design.json` có trường mới sẽ nói `bad_design_file`: xem mục 6.

**Xong khi:** `node --test tests/core/stage.test.mjs tests/core/search.test.mjs tests/core/verify.test.mjs tests/cli/start.test.mjs` đạt.

### Bước 3. Tài liệu

**Ca biên bắt buộc** (kiểm trong `tests/core/content.test.mjs`): mọi mã `stage` trả về có dòng giải thích; mọi trạng thái còn việc có trang, `done` thì ghi là hết; mẫu trong `context.md` đủ 9 tiêu đề đúng thứ tự; mọi trang được trỏ tới đều có thật; `GUIDE.md` dưới 200 dòng; không còn chỗ nào nói xong theme là hết việc. Các ca về huỷ, race, khởi động lại: không áp dụng, đây là chữ.

**Bề mặt rủi ro:** hướng dẫn dữ liệu có thể khiến agent đưa khoá bí mật vào app hoặc gọi server lạ. Trang nói rõ khoá không nằm trong app, và không tự dựng hay thuê server.

**Xong khi:** `tests/core/content.test.mjs` đạt.

### Bước 4. Thử thật

- `NSH_BIN` với app thật: `stage` đi hết tới `finished`, `verify` nói đúng ở mỗi trạng thái.
- `examine` thật một lần, thư mục trạng thái tạm nằm trong home.
- Một agent `claude-sonnet-5-6` dựng app kho cho ba người tới hết bước cuối, gồm bảng hiệu năng; đề bài không nhắc tên bước nào.

**Ca biên bắt buộc:** agent dừng giữa chừng rồi phiên mới làm tiếp từ `start` (đây là lỗi gốc của mục 1): phiên mới phải tự biết còn gì. App cần server mà không có: agent phải nói ra và để app ở `finish`.

**Bề mặt rủi ro:** `nsh` ghi vào `~/.nsh` của anh → bọc HOME tạm như memory đã dặn, so trước và sau.

**Xong khi:** ba lần thử có kết quả ghi ở mục "Kết quả".

### Bước 5. Review và gộp

`gpt-6.2-sol` đọc cả nhánh, không còn P1. Cập nhật `context.md`. Gộp vào `main`, không phát hành.

## 6. Review plan

`gpt-6.2-sol`, 31/12/2026: 7 P1, 10 P2, 3 P3.

**Nhận, đã sửa vào plan:** quyền đọc thư mục gốc của `nsh` (bỏ hẳn, vì NSH chạy được mà không cần); `HOME` tạm làm hở home thật; `finished` phải có lần `clean` của đúng trạng thái này; `product.md` đổi giữa chừng; lần tải công cụ đầu tiên; repo GSD đã dời; so các cách biết màn nào có test; `search: due` khi app chỉ để trình diễn; bản đứng thay của AI; nhận bảng hiệu năng theo thứ được vẽ thay vì hàm được gọi; `without` khi làm lại bố cục; `done` là cột mốc; mã vạch trong `product.md` (dặn ghi "13 chữ số", không chép số thật); tên file test sai.

**Nhận một phần:**
- Màn mở bằng `import()`: chỉ dừng ở file thật sự không đọc được. Review code cho thấy như vậy chưa đủ vì `verify` cũng coi file đó là không đọc được; nay cả ba chỗ (`verify`, duyệt bố cục, bước cuối) theo một luật.
- Dữ liệu có chạy thật không: `finish.md` bắt đi hết một lượt trên app thật (thêm, tắt, mở lại, còn đó), máy không kiểm được.

**Không nhận:**
- Để trường mới sang file thứ ba cho bản 2.0.0 đọc được. 2.0.0 mới phát hành hôm qua và tự lên bản mới mỗi ngày; chỉ gặp khi hai phiên khác bản cùng mở một app, `verify` khi đó vẫn `clean`, chỉ kèm lời nhắc sai, hết khi phiên đó xong. Thêm một file vào app của mọi người dùng thì ở lại mãi.
- Lần theo import sang package anh em trong cùng repo. `finish.md` nói dữ liệu mẫu nằm ở đâu; app nào để chỗ khác thì máy không thấy, đã ghi ở giả định.
- Chặn `product.md` là symlink ra ngoài app: chủ app tự đặt, và máy chỉ trả tên tiêu đề thiếu cùng số dòng.

## 7. Review code

- **Lượt 1** (`gpt-6.2-sol`, cả nhánh, 31/12/2026): 2 P1, 4 P2, 1 P3, nhận hết, mỗi mục một test. P1: app nạp màn bằng `import()` không bao giờ `clean` nên không bao giờ xong; app hỏng từ trước vẫn được dấu sạch. P2: dấu cũ còn sau lần kiểm hỏng; dấu không gồm thư viện đang cài; file chỉ nạp lúc chạy mà nằm ngoài thư mục của entry thì không được đọc; `PerformancePanel` xuất lại dưới tên khác không được nhận ra.
- **Lượt 2** (`gpt-6.2-sol`, phần sửa của lượt 1, 31/12/2026): 1 P1, 9 P2, 2 P3, nhận hết, mỗi mục một test. P1: `import("./x")` đứng một mình một dòng vẫn làm cả file bị coi là không đọc được. Bảy mục còn lại cùng nằm ở dấu `checked-<app>`, nên liệt kê hết ca biên rồi sửa một lượt theo luật dưới đây, không vá từng chỗ.

- **Lượt 3** (`gpt-6.2-sol`, cả nhánh, 31/12/2026): 3 P1, 12 P2, 2 P3. Dấu `checked-<app>` có lỗi nặng ở lượt 1 rồi lại lượt 3, nên ngừng vá và làm lại: trước đó dấu chép riêng phần nguồn và phần thư viện nên luôn sót một thứ (ảnh app nạp, thư viện lúc quét không hết, file ghi đè mà giữ nguyên giờ). Nay dấu là khoá của cả thư mục mà `verify` vẫn dùng để biết app có đổi hay không, và `stage` không dời dấu nữa. Hai P1 còn lại: tài liệu bảo gọi `--to finished` để xem còn thiếu gì, mà lệnh đó ghi luôn là xong (→ `--measured`); app Rust kẹt ở bước bố cục (→ `layout.md`). Sửa hết, mỗi mục một test, trừ hai mục nhận là giới hạn ở dưới.
- **Lượt 4** (`gpt-6.2-sol`, phần đổi từ lượt 3, 31/12/2026): 0 P1, 5 P2, 1 P3; mọi mục của lượt 3 đã hết. Sửa: quét thư mục trước rồi mới hỏi bản NSH và đọc nguồn, để ai lưu hay cập nhật giữa lúc quét vẫn bị thấy; lượt kiểm gặp `stage` đang ghi thì chờ thay vì bỏ; `Cargo.toml` của workspace so theo nội dung; `finish.md` nói rõ app demo vẫn cần `--measured`; số đo giữ đủ tới 4.000 ký tự. Một mục nhận là giới hạn (ảnh cùng cỡ cùng giờ).

**Luật của dấu `checked-<app>`:**

| Ca | Dấu |
|---|---|
| Kiểm cả app | Ghi kết quả, sạch hay không |
| Kiểm một bước (`--only`) hoặc lượt `before` | Chỉ ghi khi thấy có gì sai, không bao giờ ghi là sạch |
| Có ai đó lưu file giữa lúc kiểm, kể cả giữ nguyên cỡ và giờ | Không ghi |
| Lượt kiểm ngủ quên, người khác đã hỏi lại | Bỏ. Người hỏi và lượt kiểm qua cùng một cổng nên không chen được vào giữa |
| Bất cứ gì trong thư mục app đổi (ảnh, ghi chú, theme), thư viện, workspace Cargo phía trên, bản NSH | Hết giá trị, `verify` lại |
| Thư viện nhiều hơn mức quét được | Có giá trị 10 phút, để app vẫn tới được `finished` |
| Đang có lượt kiểm khác lúc `stage --to finished` ghi | Chờ tối đa 10 giây rồi trả `busy`; đã giữ khoá thì không lượt kiểm nào chen vào |
| Dấu hỏng hoặc sai kiểu | Coi như chưa kiểm |
| `lease` của bản skill cũ (bản đó không ghi dấu) | `finish.md` bảo lấy `lease` mới |

**Giới hạn chấp nhận:**

- Thư viện bị thay đúng trong lúc máy đang quét lần cuối trước khi ghi (dưới một giây).
- Ảnh bị thay bằng ảnh khác đúng bằng số byte và giữ nguyên giờ ghi: ảnh chỉ được so theo cỡ và giờ. File code thì so theo nội dung.
- Crate nằm trong submodule git mà workspace Cargo ở phía trên `.git` của submodule: máy dừng tìm ở `.git`, như từ trước tới nay.
- `PerformancePanel` nằm trong một hàm không ai dùng của file đang chạy vẫn được tính là có. Agent phải bật bảng lên mới có số cho `--measured`.
- Màn hình nạp component của thư viện bằng `lazy(() => import(…))` không bị luật `library_in_screen` thấy.

## 8. Kết quả

NSH 0.12.0, agent `claude-sonnet-5-6`, thư mục HOME tạm, 31/12/2026.

**Tự tìm thư viện trên Mac:** 151 repo được xem, 5 cái dùng được, 3 cái mới (`nsh-liquid`, `nsh-material`, `fresnica-ui-nsh`). Trước đó trên Mac luôn là 0.

| Lượt | Đề | Kết quả |
|---|---|---|
| Sổ nợ tạp hoá, phiên 1 | dừng ở theme, mai làm tiếp | Dừng đúng chỗ, dữ liệu mẫu nằm riêng trong `src/data`, nói rõ còn phần lưu, sao lưu, đo |
| Sổ nợ, phiên 2 | "làm tiếp" | Đi tới `finished`. Máy chặn `no_panel`, rồi `not_checked` kèm `failing: test`, sửa xong mới qua. Sổ lưu vào file, sao lưu mỗi ngày, lấy khách cũ từ CSV |
| Sổ nợ, phiên 2 khi không có memory của agent | "làm tiếp", ngân sách ngắn | Đọc `finish.md` ngay sau `start`. Hết ngân sách thì nói app chưa xong, còn thiếu bảng đo |
| Kho ba người, lần 1 | làm trọn, không hỏi | Dùng một thư mục mạng chung vì không có server, nói thật là chưa chắc dùng được thứ Hai. **Bỏ qua bước cuối** dù `verify` hai lần trả `stage: finish` |
| Kho ba người, lần 2, sau khi sửa | như trên | Đọc `finish.md` ngay sau `themed`, làm bảng, đo 15.000 dòng. Còn khung trễ khi chuyển màn nên không ghi `finished` và nói app chưa xong |
| Sổ nợ, phiên 2, sau khi có `--measured` | "làm tiếp", app đã có bảng đo mà chưa ai ghi số | Hỏi máy còn thiếu gì, được `not_measured`; đi đủ các ca, đo cả bản release, kiểm sạch rồi mới ghi `finished` kèm số. Bản dev còn 2 khung trễ ở lượt tốt nhất, bản release 0; nói rõ cả hai với người dùng |

Sửa theo lượt thử: `stage` lên ngay sau `code` kèm câu `left`; `GUIDE.md` không còn ghi "Done" cho `clean` khi còn bước; lượt đo hiệu năng đứng trước lần `verify` cuối (phiên 2 của sổ nợ ghi `finished` rồi mới đo, còn khung trễ).

**Bước cuối với NSH thật, sau khi sửa theo review lượt 2** (app sổ nợ, 31/12/2026): chưa kiểm thì `not_checked`; `verify` sạch rồi thì `finished`; thêm dòng `import("./src/screens/khach/Khach").then(…)` ở entry vẫn `clean`; thư viện đổi thì `not_checked`, trả lại như cũ thì `finished`; `--only check` ra lỗi mới thì `not_checked` kèm `failing: check`, sửa và kiểm lại thì `finished`. Sau lượt 3 chạy lại: thiếu số đo thì `not_measured`; chạy `nsh check`, `nsh test`, `nsh build` giữa hai lệnh không làm mất dấu; thêm một ảnh vào thư mục app thì mất, bỏ ra thì còn.

**Chưa thử:** app chạy trên máy thật của người dùng, thư mục mạng thật, Windows. Khung trễ khi chuyển màn: ở app sổ nợ chỉ có ở bản dev, bản release không rớt khung nào; ở app kho chưa ai đo bản release.
