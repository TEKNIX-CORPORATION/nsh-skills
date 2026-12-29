# Bắt buộc lấy từ catalog, component tự viết thì vào catalog

Trạng thái: xong, 29/12/2026.

## 1. Mục tiêu

- **Bắt buộc lấy từ catalog.** App tự viết thứ mà catalog đã có thì `verify` không sạch. Chỉ hai lý do được viết riêng: người dùng chê cái có sẵn, hoặc họ muốn giao diện riêng (thường do một skill khác quyết định kiểu dáng).
- **Viết riêng thì thành của chung.** Component mới trong thư mục dùng chung của app tự được cất vào catalog của máy khi `verify` sạch. App sau hỏi catalog là thấy và lấy về.

**Ngoài phạm vi:** chia sẻ catalog giữa các máy hay nhiều người; gom component đã có từ trước của các app cũ; hiểu hai component giống nhau mà tên không liên quan gì (vẫn do `repeated_block` và agent).

**Giả định em thêm:**

- Một catalog cho mọi app của cùng người dùng trên cùng máy. Không gửi đi đâu.
- Bị chê rồi làm lại thì lần sau cái làm lại đứng trước thư viện. Làm cho một giao diện riêng thì chỉ đứng trước khi app sau cũng làm giao diện đó, để nút của trang giới thiệu không lọt vào app quản trị.
- Có công tắc `"components": false`: không cất, không đưa ra. Luật "thư viện có rồi thì dùng" vẫn giữ.
- Lời khai "người dùng chê" không kiểm được bằng máy, nên mỗi lần viết riêng đều được kể trong câu trả lời để agent nói lại với người dùng.

## 2. Phương án đã tìm (28/12/2026)

| Phương án | Mới nhất | Điểm mạnh | Điểm yếu |
|---|---|---|---|
| **Tự làm trên phần đã có:** luật mới trong `audit`, chỗ cất dùng lại `local-shelf`, lấy về bằng cách chép như `kit` | `kit`, `audit`, `local-shelf` đang chạy | Biết NSH, thư viện nào được dùng, lock của app; không thêm phần phụ thuộc; chạy khi mất mạng | Tự viết khoảng 500 dòng |
| [shadcn registry](https://ui.shadcn.com/docs/registry) + MCP | `shadcn` 4.24.1, 04/12 | Chuẩn phổ biến cho việc chép component vào app | Cần `components.json`, React / Tailwind, máy chủ registry; không biết `nsh.lock`; không chặn việc viết lại |
| [jsrepo](https://github.com/jsrepojs/jsrepo) với nguồn là thư mục | 25/11 | Không buộc khung nào, đọc được từ ổ đĩa | Phải khai registry bằng tay từng mục, thêm một gói npm chạy trên máy người dùng; không kiểm app, không chặn |
| [@shadcn/lint](https://github.com/shadcn-ui/lint) | 0.2.5, 02/11 | Báo lỗi kèm cách sửa cho agent | ESLint / Oxlint cho lớp Tailwind trên React, Svelte, Vue; không so component với một catalog |
| [Storybook MCP](https://storybook.js.org/docs/ai/mcp/overview) | addon 0.7.0, 10/07 | Agent hỏi được danh sách component | Cần Storybook và React; schema còn thử nghiệm |
| [drykit](https://github.com/NextBeFirst/drykit) | 26/04, 0 sao | Đúng ý "đừng viết Modal2" | Bản mẫu cho React, tám tháng không cập nhật |
| Biến catalog thành một gói NSH, app phụ thuộc theo đường dẫn | NSH 0.11.1 | NSH tự lo phiên bản | App chỉ dựng được trên máy này; máy khác và CI hỏng |

**Chốt phương án 1.** Lấy hai ý: chép vào app rồi là của app (shadcn), và báo lỗi kèm việc phải làm (@shadcn/lint). `kit` và `audit` đang có cũng được đem so: riêng chúng không đủ, vì `audit` không biết catalog có gì.

## 3. Thiết kế

### 3.1. Luật mới trong `audit`

**`catalog_has_it`**: một component viết trong app mà catalog có rồi.

1. Component là một khai báo tên viết hoa trong file `.tsx` của app, có vẽ ra thẻ trong chính khai báo đó.
2. So tên nguyên trước (kể cả tên đồng nghĩa trong `data/names.json`), không có thì so phần đuôi dài nhất: `BookingDatePicker` là một `DatePicker`. So theo từng từ (`Stable` không phải `Table`), và phần đuôi chỉ tính các loại ghi ở `kinds` trong `names.json`. Tên mơ hồ như `RevenueChart` hay `ColorPicker` không bị chặn; lời dặn vẫn bảo hỏi catalog trước.
3. "Catalog có" là đúng những gì `catalog --needs <tên>` đưa ra cho app này lúc đó, cùng một hàm, và chỉ tính thứ **dùng được ngay**: không tính thư viện mà app đang giữ bản khác (`installed_differs`), component cất từ NSH mới hơn bản app đang dùng, kit khi không có thư viện nền. `catalog` cũng so phần đuôi như `audit`: không có gì trùng tên nguyên thì đưa ra thứ cùng loại và ghi `plainer`.
4. Không báo khi khai báo đó được dựng trên một thứ cùng loại: nó vẽ một component cùng loại lấy từ thư viện hay từ file khác trong thư mục dùng chung, trực tiếp hoặc qua khai báo khác trong cùng file. Vài loại còn được dựng trên thứ khác hình mà cùng việc (`foundations` trong `names.json`): `ChatInput` trên `Textarea`, `MovieCard` trên `Item`.
5. Không báo với khối của kit trong file của kit, component có tên trong dòng `taken` của file (mục 3.3), và component mà bản trong catalog là của chính app này (kể cả khi thư viện cũng có). Khai báo viết thêm vào các file đó vẫn bị xét.
6. Ngoại lệ ghi ngay trên khai báo:
   - `nsh-app: allow catalog_has_it because <lý do>`: người dùng chê cái có sẵn. Phủ mọi thứ catalog có.
   - `nsh-app: allow catalog_has_it for <look> because <lý do>`: thuộc một giao diện riêng. Phủ mọi thứ trừ cái đã cất cho đúng `<look>` đó bởi app khác. Chê cả cái đó thì ghi thêm dòng trên.

**`not_reusable`**: component trong thư mục dùng chung mà không mang sang app khác được: cần file ngoài thư mục dùng chung hoặc nằm ngoài app qua symlink, cần ảnh hay file khác, đi qua `index` của thư mục dùng chung, nằm trong file của kit hoặc cần khối mà chỉ bản kit của app này có, chung file với component đã khai là ở lại app, cần thư viện không có trong `nsh.lock` hoặc lấy theo đường dẫn, kéo theo hơn 24 file. Nặng hơn 512 KB thì không cất và báo `too_large`. Ngoại lệ `allow not_reusable because …` chỉ tắt luật này và component đó không được cất.

**Chỉ tính phần của lượt việc này.** Mốc `before` ghi thêm: mọi component đang có (`file` + tên), component dùng chung kèm mã băm nội dung, và những nguồn catalog đang có (thư viện, component đã cất). Component có từ trước, hoặc nguồn vừa xuất hiện sau mốc, không thành lỗi mới. Nhiều mốc gộp lại thì lấy phần chung; `measure` tính cả phần này nên hai phiên khác mốc không dùng chung câu trả lời. File không đọc được thì `audit` đã không sạch, nên không có mốc sai.

### 3.2. Cất

- **Khoá không bao giờ hết hạn theo giờ:** còn chạy thì còn giữ, dù máy ngủ bao lâu, nên không phiên nào ghi đè hay dọn mất của phiên khác. Đổi lại, ở nơi không biết tiến trình bắt đầu lúc nào (Windows, máy không có `ps`), phiên chết đúng lúc đang cất mà số tiến trình bị dùng lại thì catalog báo `busy` tới khi tiến trình kia dừng; không mất gì, app vẫn sạch.
- **Mỗi lần cất là một bộ file mới, tên không dùng lại.** Bộ hỏng nằm sẵn đó không bao giờ được coi là bộ vừa cất.
- **Bản ghi hiện hành:** mỗi tên (cùng `look`) có đúng một bản ghi: của app nào, nội dung là bộ file nào, NSH nào, đã bỏ hay chưa. Mọi lần ghi giữ một khoá chung cho cả máy, đọc lại bản ghi rồi mới quyết. Thứ tự ghi: bộ file mới, bản ghi, rồi bỏ bộ file không ai trỏ tới. Có bản ghi không đọc được hoặc `format` lạ thì tên đó coi như không dùng được và không dọn gì.
- **Khi nào:** chỉ khi `verify` trả `clean`, tức đã qua `check`, `test`, `build`, `audit`.
- **Cất cái gì:** component dùng chung mới có hoặc đổi nội dung trong lượt này (chuyển từ màn sang thư mục dùng chung cũng là mới), và cái còn nợ từ lần trước. Không cất: khối của kit, cái lấy từ catalog, `export` lại từ thư viện, lớp vỏ trùng tên với cái có sẵn mà không có ngoại lệ.
- **Của ai:** `id` trong `nsh.json`, không có thì đường dẫn của app. Cùng `id` là cùng app, kể cả ở thư mục khác.

  | Bản ghi hiện hành | Component của lượt này | Làm |
  |---|---|---|
  | không có, hoặc bộ file hỏng | mới hoặc đổi | cất |
  | của app này | đổi | cất đè |
  | của app khác | mới, người dùng chê (`allow … because`) | thay, từ đó là của app này |
  | của app khác | còn lại | không cất, báo `other_there` |
  | đã bỏ | mới | cất |
  | đã bỏ | chỉ đổi | không cất |

- **Nội dung:** các file nó cần trong thư mục dùng chung. File của kit không cất, chỉ ghi file nào và khối nào được dùng. Thư viện ghi kèm phiên bản hoặc commit. Import được viết lại đúng tại chỗ ghi tên file, chữ khác trong file giữ nguyên.
- **Đúng cái đã kiểm:** bộ file được gói từ chính nội dung mà bộ đọc đã đọc, rồi so với ổ đĩa sau khi mọi bước xong; khác thì không cất và ghi nợ.
- **Nợ:** lượt `after` nào chưa sạch cũng ghi lại component mới của nó vào hồ sơ app, nên việc bỏ dở được phiên sau cất nốt. Tên sắp cất được ghi trước khi cất, cất xong mới xoá. Worker chết, đĩa đầy, khoá bận hay khoá đã quá hạn thì lần `clean` sau làm tiếp. Lần `clean` nào cũng bỏ nợ của component không còn. Bỏ chờ không dừng worker đang chạy, như hiện nay. `clean` vẫn là `clean`.
- **`tests_gone`:** mốc được cập nhật như hiện nay; component mới nằm trong phần nợ nên lượt `clean` ngay sau vẫn cất.
- **Câu trả lời:** `saved` (đã cất), `not_saved` (tên và mã khi không cất được), `written_instead` (viết riêng thay cho cái gì, vì sao) để agent nói lại với người dùng.

### 3.3. Hỏi, lấy, bỏ

- `catalog --needs "A,B" [--look x]` (kèm `same_look`: những gì giao diện đó đang có, dù tên khác): thứ tự: component đã cất cho `look` được hỏi, component đã cất không thuộc giao diện nào, kit, thư viện. Một ngân sách hai thư viện cho cả câu hỏi, tính cả thư viện mà component đã cất cần. Cái chỉ có ở giao diện khác thì nêu ở `other_looks`.
- `catalog --take "A,B" [--look x]`: chép vào thư mục riêng `<dùng chung>/<tên file chính>/`, file phụ trước, file chính sau cùng. Có sẵn thì không đụng: đủ file và có component đó là xong, thiếu thì thêm phần thiếu, khác hoặc là bản đã sửa mà mất file thì `name_taken`. Không ghi qua symlink dẫn ra khỏi thư mục dùng chung. Import tới kit được viết theo chỗ kit nằm trong app này; app chưa có kit thì `needs_kit`, kit đã mất khối cần dùng thì `kit_changed`. Có `--look` mà bản của giao diện đó không dùng được thì lấy bản thường, đúng như `--needs` đưa ra. Thư viện cũ hơn bản đã dùng lúc viết thì `older_library`; khác bản thì nêu ở `made_with`. File có component thì có dòng đầu `nsh-app: taken A from the catalog`; từ đó nó là của app.
- `catalog --forget "A" [--look x]`: người dùng không muốn cái đó nữa. Bản ghi thành "đã bỏ".
- `catalog` không có `--needs` liệt kê thêm component đã cất.

### 3.4. Chỗ cất

`~/.local/share/nsh-skills/components` (theo `XDG_DATA_HOME`; Windows `%APPDATA%\nsh-skills\components`), gồm bản ghi, khoá và bộ file. Tách khỏi thư mục trạng thái vì thư mục đó được hứa là xoá được. `NSH_SKILLS_STATE` có đặt thì nằm trong đó, để test không đụng máy thật.

## 4. Cổng và adapter

| Cổng (lõi) | Adapter bản đầu | Cắm thêm được | Chọn theo gì |
|---|---|---|---|
| `Shelf` (tên cũ `GuideShelf`): bộ file không bao giờ bị sửa. Thêm `read(id)` trả nội dung đã kiểm, `list()`, `drop(id)`; phần cho skill chính thức giữ nguyên | `local-shelf`, một chỗ cất thứ hai | Kho git, máy chủ chung của nhóm | Composition |
| `StateStore` và khoá cho bản ghi hiện hành | `state-files`, một thư mục thứ hai | như trên | Composition |
| `AppProject`: `inspect` thêm `id`, `name`; `project` thêm `outside` (file nằm ngoài app qua symlink) và `tokens`; `add` thêm `within` | `local-app` | như đang có | như đang có |
| `SourceScan.look`: mỗi phần có `line`, `lastLine`, mỗi import có vị trí tên file; trả kèm nội dung đã đọc | `ast-grep` | như đang có | như đang có |

Lõi mới `core/components.mjs`: luật ở mục 3.2 và 3.3, không I/O, không tên hãng. Luật sở hữu và dọn dẹp nằm ở lõi, adapter chỉ cất và đọc.

## 5. Các bước

Các bước nối nhau (bước sau dùng hàm của bước trước) nên em tự code; `gpt-6.2-sol` review.

### Bước 1. Chỗ cất và bản ghi

- **Làm:** `read`, `list`, `drop`; `id`, `name`, `outside`; `line` của các phần; `core/components.mjs`.
- **Ca biên bắt buộc:**
  - `test_who_may_keep_what`: cả sáu dòng của bảng ở 3.2.
  - `test_two_apps_at_once`: hai app cất cùng tên cùng lúc: một được, một nghe `other_there`; không lỗi.
  - `test_same_content_is_kept_once`: chạy lại không ghi gì; A→B→A ra A.
  - `test_damaged_or_foreign_records`: bộ file bị sửa một byte (app gốc cất lại được); bản ghi rỗng, `format` lạ: không dùng, không dọn bộ file nào.
  - `test_cut_short`: chết sau khi ghi bộ file, sau khi ghi bản ghi; lần sau xong và không còn rác.
  - `test_shelf_is_only_ours`: `drop` với thư mục lạ, symlink, mã là tiền tố của mã khác.
- **Race:** khoá bận quá hạn thì ghi nợ; người đang lấy mà bộ file vừa bị thay thì đọc lại bản ghi một lần.
- **Bề mặt rủi ro:** ghi ngoài app, chỉ trong thư mục của mình, quyền 0700. Dữ liệu cá nhân: component dùng chung nhận dữ liệu qua prop; catalog không rời máy.
- **Xong khi:** các test trên và test hợp đồng của `Shelf` đạt cho bản thật và bản giả.

### Bước 2. Luật và cất khi sạch

- **Làm:** hai luật, mốc, `verify` cất.
- **Ca biên bắt buộc:**
  - `test_what_counts_as_rewriting`: tên trùng, đồng nghĩa, đuôi, đuôi trong từ khác, hằng số viết hoa, `createContext`, kiểu; dựng trên thư viện trực tiếp, qua thư mục dùng chung, qua khai báo khác cùng file, qua `import *`; thẻ của khai báo khác trong cùng file không tính.
  - `test_catalog_and_audit_agree`: mọi tên `audit` báo đều được `catalog --needs` đưa ra; app đã đủ hai thư viện; app không có Rust; `installed_differs`; component cất từ NSH mới hơn.
  - `test_exceptions`: có `for`, không `for`, cả hai; lý do cụt; `for` ở luật khác; ghi trên khai báo khác.
  - `test_added_to_a_taken_or_kit_file`: viết thêm `DatePicker` vào file của kit và file lấy từ catalog.
  - `test_catalog_grows_during_the_work`: thư viện mới, và phiên khác cất cùng tên, sau mốc.
  - `test_notes_of_several_sessions`: A bắt đầu trước khi có `SeatPlan`, B sau; mất `lease`; chuyển từ màn sang thư mục dùng chung.
  - `test_not_reusable`: từng lý do, vòng import, symlink ra ngoài app.
  - `test_saved_only_when_clean`: `step_clean`, `new_problems`, `tests_gone` rồi `clean`, `changed_meanwhile`, hai phiên cùng chờ một câu trả lời.
  - `test_what_was_checked_is_what_is_kept`: file đổi trong lúc kiểm mà giữ nguyên kích thước và giờ.
  - `test_trouble_with_keeping`: đĩa đầy, không có quyền, khoá bận, chỗ cất ném lỗi; lần `clean` sau cất lại.
- **Race:** như trên; worker mất khoá trong lúc cất (`beat` trước khi ghi).
- **Bề mặt rủi ro:** code riêng của app lọt vào catalog: chỉ lấy file trong thư mục dùng chung và nằm trong app; `ui_knows_app` và `not_reusable` chặn phần còn lại.
- **Xong khi:** các test trên; app mẫu thật cho từng luật; `kit` tự qua hai luật mới trên cả hai nền.

### Bước 3. Hỏi, lấy, bỏ

- **Làm:** `catalog --needs / --look / --take / --forget`.
- **Ca biên bắt buộc:**
  - `test_order_of_offers`: cái làm lại vì bị chê đứng trước thư viện; cái theo giao diện riêng thì không, trừ khi hỏi đúng `--look`.
  - `test_one_budget_of_libraries`: component cần thư viện B trong khi nhu cầu khác cần C và app đã có A; thư viện cùng tên khác nguồn.
  - `test_take_never_writes_over`: chạy lại, đứt giữa chừng rồi chạy lại, đã sửa, trùng tên, thư mục dùng chung là symlink ra ngoài, hết quyền.
  - `test_kit_lies_elsewhere`: kit ở `ui/` bên này, `ui/kit/` bên kia; app chưa có kit.
  - `test_taken_is_the_apps_own`: lấy, sửa, sạch: không bị báo, không cất ngược.
  - `test_path_in_a_record_leads_out`: `..`, tuyệt đối, ổ đĩa khác.
  - `test_bad_requests`: `--take` cùng `--needs`, tên rỗng, tên lạ, `--look` sai kiểu.
- **Race:** hai phiên cùng lấy (`apps.add` không ghi đè, chạy lại là xong); bản ghi đổi giữa lúc hỏi và lúc lấy: lấy bản hiện hành.
- **Bề mặt rủi ro:** ghi vào app: chỉ qua `apps.add` đang có.
- **Xong khi:** các test trên và một test qua dòng lệnh thật với hai app.

### Bước 4. Lời dặn và chạy thật

- **Làm:** `SKILL.md`, `references/catalog.md`, `references/screens.md`, `README.md`; test nội dung đối chiếu mã và luật mới.
- **Ca biên bắt buộc:** không có ca chạy song song vì chỉ là tài liệu; test nội dung bắt mã chưa được giải thích.
- **Bề mặt rủi ro:** không.
- **Xong khi:** agent thật, home tạm: app 1 cần một component catalog không có; app 2 lấy lại đúng nó; một yêu cầu chê component có sẵn; một yêu cầu giao diện riêng. Không cài gì lên máy người dùng.

**Cuối:** review cả nhánh bằng `gpt-6.2-sol`, không còn P1 thì gộp.

## 6. Review plan

**28/12/2026, `gpt-6.2-sol`:** 18 mục (7 P1, 10 P2, 1 P3).

- **Đổi thiết kế theo mục 18:** một bản ghi hiện hành dưới khoá thay cho "bản có thời điểm lớn nhất". Hết luôn mục 1 (hai bên cùng nhận tên) và 2 (bản đã bỏ sống lại); bỏ phần giữ năm phiên bản.
- **Nhận:** 3 (`tests_gone` nuốt mất component mới), 4 (nợ ghi xuống đĩa), 5 (chỉ chặn bằng thứ dùng được ngay), 7 (so lại nội dung), 8 và 16 (mốc theo file và theo thư mục dùng chung), 10 (một ngân sách thư viện), 13 (miễn theo từng khai báo), 15 (symlink ra ngoài, file ảnh), 17 (cổng trả nội dung).
- **Nhận một phần:** 6: chép vào thư mục riêng nên không có file phụ nào phải ghép; không khoá theo phiên bản được đưa ra, vì lấy bản hiện hành luôn đúng. 9: nguồn xuất hiện sau mốc thì không chặn; không đưa phiên bản catalog vào câu trả lời dùng lại, vì câu trả lời cũ chỉ được nói một lần rồi kiểm lại. 11: `look` đọc từ chính ngoại lệ thay vì thêm trạng thái cho `lease`; ngoại lệ không gắn với phiên bản của cái bị chê, vì component cũ không bị xét lại. 12: bỏ loại không có tên trùng (`Chart`); giữ `ConfirmDialog` dựng trên `Dialog` là hợp lệ. 14: giữ `id` làm chủ vì cùng app hay nằm ở nhiều worktree; chỉ cất khi nội dung đổi trong chính lượt này nên hai bản sao không giành qua lại.

## 7. Review code

**29/12/2026, lượt 1, `gpt-6.2-sol`, cả nhánh:** 20 mục (4 P1, 15 P2, 1 P3). Mỗi mục nhận đều có test riêng.

- **P1, nhận cả bốn:** 1 (gói từ nội dung đọc lại chứ không phải nội dung đã kiểm), 2 (phiên ngủ quá hạn khoá ghi đè và dọn mất của phiên sau), 3 (`--take` ghi ra ngoài thư mục dùng chung qua symlink hoặc bản ghi hỏng), 4 (ngoại lệ `for <look>` chiếm được component của app khác cùng giao diện).
- **Nhận:** 5, 6, 7, 8, 9, 10, 12, 13, 14, 15, 17, 19, 20.
- **Nhận một phần:** 11: thư viện cũ hơn thì không cho lấy; khác commit thì chỉ nêu ở `made_with`, vì commit không cho biết bên nào mới hơn và catalog đổi commit thì mọi component đã cất sẽ thành không dùng được. 18: giữ mức 512 KB và báo lúc cất (đã chốt ở 3.1), sửa cách đếm từ số ký tự sang số byte.
- **Không nhận:** 16 (`const Legend = () => <View />, Dialog = createContext(null)` trong một câu bị tính cả hai): cách viết hiếm, báo nhầm thì tách thành hai câu là hết; sửa phải thêm vị trí từng khai báo vào bộ đọc.
- **Tìm thêm khi sửa:** component viết vào file của kit kéo theo cả file kit vào catalog; nay báo `not_reusable`.

**29/12/2026, lượt 2, `gpt-6.2-sol`, phần sửa của lượt 1:** 13 mục (3 P1, 10 P2). Mỗi mục nhận đều có test riêng.

- **Nhận:** 1 (P1: ngoại lệ `for <look>` thay được component mà app khác vừa cất cho đúng giao diện đó trong lúc làm), 2 (P1: phiên ngủ đúng lúc đang dọn xoá mất bộ file của phiên sau; sửa bằng khoá không hết hạn), 6, 7, 8, 12, 13.
- **Nhận một phần:** 4: test nay đóng `lease` trước khi phiên mới bắt đầu. Không ghi nợ cho `--only check` hay khi có file không đọc được, vì lúc đó chưa có gì được đọc để biết đâu là component mới.
- **Không nhận:**
  - 3 (báo P1: tiến trình khác đổi thư mục thành symlink đúng giữa lúc kiểm và lúc ghi): app là của người dùng, ai đổi được thư mục đó thì cũng ghi được vào nơi kia, nên không có ranh giới nào bị vượt; Node không có lệnh mở file theo thư mục đã giữ. Symlink có sẵn từ trước thì đã chặn.
  - 5 (kit của app mất khối thì nên lấy bản thường thay cho bản của giao diện): `kit_changed` nói rõ thiếu khối nào và lấy lại ở đâu; tự đưa bản khác giao diện là sai điều được hỏi.
  - 9 (bản ghi viết bởi commit trước trong cùng nhánh): chưa bản nào được phát hành.
  - 10 (chữ hiển thị đúng bằng `"nsh-app-kit:text"`): chuỗi do skill tự đặt, không app nào có.
  - 11 (kit bị sửa thành chỉ còn kiểu cùng tên): `check` trong `verify` báo ngay.
- **Tìm thêm khi chạy thật:** hỏi cho một giao diện mà khác tên thì không biết giao diện đó đã có gì; thêm `same_look`.

**29/12/2026, lượt 3, `gpt-6.2-sol`, phần sửa của lượt 2:** 8 mục (1 P1, 6 P2, 1 P3), nhận cả tám. Mỗi mục có test riêng.

- **1 (P1) và 3, cùng gốc:** bộ file mang tên theo nội dung nên cất lại đúng nội dung cũ thì trùng tên. Trên Windows, phiên bị treo quá hạn khoá tỉnh dậy xoá nhầm bộ phiên khác vừa cất; bộ hỏng thì báo đã cất mà vẫn hỏng. Sửa bằng tên mới cho mỗi lần cất.
- **2:** tiến trình đã chết mà cha nó chưa hỏi kết quả vẫn bị coi là đang giữ khoá; nay đọc cả trạng thái.
- **4:** `audit` xét component của một giao diện trên đúng những gì `--needs --look` đem ra chọn, không chỉ riêng phần của giao diện đó.
- **5:** `--forget` đúng lúc `--take` đang đọc làm hỏng cả lệnh; nay chuyển sang bản thường và lấy tiếp các tên còn lại.
- **6:** component đưa ra bằng `export default` được đọc theo cú pháp, chú thích bên trong không tính, đưa ra một object thì không phải component.
- **7:** `same_look` là danh sách để hỏi lại bằng tên, không phải để lấy thẳng.
- **8:** màu chỉ có ở chế độ sáng không che việc thiếu ở chế độ tối.
- **Thêm test theo nhận xét:** khoá không hết hạn được kiểm qua chính `composition`, và `lease` cũ đã đóng trước khi phiên mới bắt đầu.

**29/12/2026, lượt 4, `gpt-6.2-sol`, phần sửa của lượt 3:** 8 mục (1 P1, 6 P2, 1 P3), nhận cả tám. Mỗi mục có test riêng.

- **1 (P1) và 8, đổi thiết kế thay vì vá tiếp:** ba lượt liền đều ra lỗi ở khoá hết hạn theo giờ trên Windows. Bỏ hẳn việc hết hạn cho khoá của catalog, nên không còn phiên nào phải hỏi lại khoá giữa chừng. Cái giá là trường hợp `busy` hiếm gặp ghi ở mục 3.2.
- **2:** bộ file phải có đúng các file mà bản ghi kể, không chỉ đúng số lượng.
- **3:** bộ file bị dọn đúng lúc đang đọc thì tính là không có, `--take` thử lại rồi lấy tiếp các tên khác.
- **4:** `ps` luôn được tìm ở chỗ của hệ thống, dù bên gọi đặt `PATH` thế nào.
- **5:** `audit` chọn trên cả component của chính app rồi mới xét miễn, đúng như `catalog` chọn.
- **6 và 7:** `export default` đọc bằng cây cú pháp của bộ đọc thay cho biểu thức chính quy.
- **Thêm test theo nhận xét:** câu về `same_look` trong tài liệu.

**29/12/2026, lượt 5, `gpt-6.2-sol`, phần sửa của lượt 4:** 5 mục (1 P1, 3 P2, 1 P3), nhận bốn. Mỗi mục nhận đều có test riêng.

- **1 (P1) và 3:** hai phiên khác múi giờ, hoặc có `ps` riêng trong `PATH`, đọc giờ bắt đầu của cùng một tiến trình ra hai chuỗi khác nhau rồi tưởng phiên kia đã chết. Nay luôn đọc theo UTC và dùng `ps` của hệ thống trước.
- **Sửa thêm cùng lớp lỗi:** Linux đọc thẳng `/proc`, vì giờ mà `ps` tính ra bị xê dịch khi máy chỉnh đồng hồ; máy Linux không có `ps` nhờ vậy cũng nhận ra được.
- **4:** `export default` chỉ tính những hàm bọc được biết là trả lại component (`memo`, `forwardRef`, `observer`, `connect`, `with…`, `Object.assign`).
- **5:** chú thích nằm giữa `export` và `default` không che mất component.
- **Không nhận 2** (ổ không có hard link như exFAT có thể cho hai phiên cùng giữ khoá trong vài micro giây): chỉ xảy ra khi người dùng tự đặt catalog lên ổ như vậy, và hỏng nhiều nhất là một bản ghi. Từ chối khoá ở đó thì mất cả tính năng.

**29/12/2026, lượt 6, `gpt-6.2-sol`, phần sửa của lượt 5:** 4 mục (1 P1, 2 P2, 1 P3).

- **Nhận một phần 1 (P1), nhận 4:** trên Linux, chỉ một trong hai phiên đọc được mã khởi động máy thì hai bên lệch nhau. Bỏ mã đó: số nhịp trong `/proc/<pid>/stat` ai cũng đọc được, và đủ để nhận ra một tiến trình. Phần không nhận: phiên bản cũ của skill đang chạy ghi giờ theo kiểu khác, vì chưa có bản nào được phát hành.
- **Nhận 3:** hàm bọc được nhận theo cú pháp của chính lời gọi, không theo chữ đứng đầu.
- **Không nhận 2** (`export // chú thích` rồi `default X` ở dòng sau): cách viết gần như không ai dùng, và `verify` nói thật là không đọc được file đó (`unread_file`).

**29/12/2026, lượt 7 (cuối), `gpt-6.2-sol`, phần sửa của lượt 6:** 3 mục, không còn P1.

- **Nhận 1:** gọi tiếp kết quả của `Object.assign` không phải là bọc component.
- **Không nhận 2** (mất điện đúng lúc đang cất, rồi sau khi mở máy có tiến trình trùng cả số lẫn nhịp 10 ms): không đáng một trạng thái nữa. **Không nhận 3** (chú thích nằm giữa `Kit` và `.memo`): không ai viết vậy, và component đó chỉ không được cất.
