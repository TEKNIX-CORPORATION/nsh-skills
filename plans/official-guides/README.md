# Skill chính thức đi kèm, đúng bản NSH đang cài

Trạng thái: xong, 28/12/2026.

## 1. Mục tiêu

- Người dùng cài **một lệnh, một skill**: `npx skills add TEKNIX-CORPORATION/nsh-skills -g`.
- Mỗi lần nạp, `start` làm theo thứ tự: đưa NSH lên bản mới nhất (đã có, mỗi ngày một lần), lấy skill chính thức `nsh` và `nsh-design-guides` **đúng bản NSH mà app sẽ dùng**, rồi mới trả bước làm việc. Agent đọc hai skill đó ngay trong phiên đang mở.

**Ngoài phạm vi:** ghi vào thư mục skill của agent (`.claude/skills`, `.agents/skills`); `nsh-app` tự cập nhật chính nó; chép nội dung skill chính thức vào repo này.

**Giả định em thêm:**

- "Skill mới nhất" là bản của NSH đang cài. Nhánh `main` tả cả API chưa phát hành, còn NSH thì được nâng lên bản phát hành mới nhất trước đó, nên bản khớp cũng là bản phát hành mới nhất. Đo 28/12/2026: `references/tooling.md` trên `main` đã khác `v0.11.1`, hai ngày sau khi phát hành.
- Có công tắc `{"guides": false}` cho người tự cài và tự giữ skill chính thức.
- `--no-update` vẫn lấy skill chính thức: nó khớp bản đang có, không đụng tới NSH.

## 2. Phương án đã tìm (28/12/2026)

| Phương án | Mới nhất | Điểm mạnh | Điểm yếu |
|---|---|---|---|
| **Tải thư mục `skills/` ở đúng tag của bản NSH đang cài, để trong thư mục trạng thái, `start` chỉ đường dẫn** | [longbridge/nsh](https://github.com/longbridge/nsh) v0.11.1, 26/12 | Khớp bản NSH, kể cả app đang lui về bản cũ; dùng được ngay trong phiên; mọi agent; không đụng cấu hình của người dùng; 12 file, 0,45 MB | Phải tự viết phần tải và cất |
| `start` gọi [`skills`](https://github.com/vercel-labs/skills) `add` / `update` | v1.12.2, 22/12 | Có sẵn, ghim được theo tag | Cả máy chỉ một bản, nên app đang lui về NSH cũ đọc nhầm bản mới; mỗi lần nâng NSH phải chạy một gói npm bên ngoài và ghi vào thư mục skill của agent; không có khái niệm skill này cần skill kia |
| `dependencies` của [plugin Claude Code](https://code.claude.com/docs/en/plugin-dependencies) | tài liệu đọc 28/12 | Nền tảng tự cài và tự nâng | Chỉ Claude Code; NSH không phát hành dạng plugin; mặc định chặn dependency từ marketplace khác |
| Đọc [nsh.dev/llms.txt](https://nsh.dev/llms.txt) mỗi lần | đọc 28/12 | Không phải cất gì | Luôn là tài liệu bản mới nhất, không có bản cũ; tải lại mỗi phiên |

**Chốt phương án 1**, phương án 4 làm đường lùi khi không tải được. Gộp hai lệnh bằng `&&` bị loại: bản đã cài đứng yên trong khi NSH được nâng hằng tuần.

Bản cài NSH không kèm skill (đã xem thư mục cài 0.11.1). Tải cả gói mã của repo: 32 MB, 4,3 giây, sát trần 40 MB của adapter, nên lấy từng file theo danh mục git.

**Đã đo:** `nsh --version` in `9b9260c`, tag `v0.11.1` là commit `9b9260cd…`; tag `nightly` là đúng commit trong `nsh-release.json` của nó; bảy tag từ v0.7.0 đều có `skills/` với 11 đến 12 file thường, không symlink, không file chạy được.

## 3. Thiết kế

`core/guides.mjs`, gọi từ `start` sau khi đã biết app dùng bản NSH nào, trước khi mở lượt tìm thư viện.

**Một luật cho cả câu trả lời:** `guides` luôn là của đúng bản NSH ghi ở `toolchain` trong cùng câu trả lời đó. App đang lui về bản cũ thì cả hai là bản cũ. Với `read` thì đó là bản mà các bước kiểm của app đang chạy, kể cả khi đã sang ngày mới và tới lúc thử sửa lại (trước đây `read` trả đường dẫn của bản mới, sửa cùng lúc).

1. Công tắc tắt → `off`.
2. Đã có trên đĩa cho đúng bản dựng này và còn nguyên từng file → `ready`, không gọi mạng. Đây là đường của gần như mọi lần.
3. Ý định `read`, bước đầu tiên là `nothing_to_do` / `which_app` / `report_missing_toolchain`, hoặc NSH đang được nâng (ở nền hay bởi phiên khác) → `missing` / `not_fetched`, không tải.
4. Lần trước lỗi với đúng bản dựng này (nhớ riêng từng bản) và chưa tới giờ thử lại → `missing` kèm lý do cũ, không gọi mạng. Mất mạng: 10 phút; hết lượt gọi: 60 phút; lý do không tự hết (`moved`, `unmatched`, `incomplete`, `gone`, `too_large`): 24 giờ. Người dùng ép (`--force`, hoặc nhờ cập nhật NSH) thì luôn thử lại, kể cả khi lượt đó chỉ đang nghe kết quả của lần nâng trước.
5. Tải, mọi lượt gọi chung **một** hạn 20 giây, tính cả chuyển hướng. Quá giây thứ 90 của `start` thì không gọi mạng nữa, để còn chỗ cho lần nhìn lại và câu trả lời; còn dưới 3 giây thì `not_fetched`.
   - repo phải đúng **mã số** ghi trong `data/guides.json`: repo khác chiếm tên thì `moved`. Chủ cũ chuyển repo đi mà mã số giữ nguyên thì vẫn là repo đó, cùng luật với `data/trusted.json`;
   - mã commit trong bản dựng phải dài từ 7 ký tự hex, và commit của tag phải bắt đầu bằng nó, không thì `unmatched`;
   - phải có `nsh/SKILL.md`, không thì `incomplete`. Các skill khác trong thư mục thì có gì nêu nấy: NSH đổi tên hay bỏ bớt một skill không được làm mất luôn skill API;
   - mỗi file khớp cỡ và mã băm git trong danh mục.
6. Cất: ghi vào thư mục nháp rồi đổi tên một lần thành `<bản dựng>@<mã ngẫu nhiên>`. Bộ đang có không bao giờ bị dời, sửa hay thay; bộ hỏng thì bỏ qua, và bộ mới nằm cạnh nó.
7. Vừa gọi mạng xong thì nhìn lại: máy đang có bản NSH nào, app có vừa bị sửa hay bị phiên khác cho lui về bản cũ không. Đã đổi thì quyết định lại, và lượt này không tải nữa.
8. Dọn: bộ nào 30 ngày không ai được chỉ tới thì bỏ. `read` cũng tính là có dùng (chỉ đổi ngày của bộ đó), nhưng không dọn. Không cần biết app nào đang lui về đâu: app còn được làm thì bộ của nó còn được dùng. Chỉ bỏ thư mục mang đúng kiểu tên của mình; chỗ cất là symlink thì không đọc, không ghi, không dọn gì.

Trả về: `guides: { state, code, version, skills: [{ name, file }] }`. Đường dẫn chứa tên bản dựng, nên `file` khác lần trước thì đọc lại. Thiếu skill chính thức **không** làm `start` thành `degraded` và không chặn việc: agent dùng skill `nsh` đã cài nếu có, không thì đọc nsh.dev. Hỏng ở bất cứ đâu trong phần này, kể cả thiếu `data/guides.json`, thì cũng chỉ là `missing`.

`repair` trả `fallback` thì app đổi sang NSH cũ giữa chừng: `repair.md` dặn gọi lại `start` để lấy đúng bộ của bản cũ.

## 4. Cổng và adapter

| Interface | Lõi hỏi gì | Adapter bản đầu | Cắm thêm được | Chọn theo |
|---|---|---|---|---|
| `RepoIndex` (có sẵn, thêm `tagged`, `folder`) | Tag này là commit nào; các file thường của một thư mục ở commit đó. Hứa: file nào trả ra cũng đúng cỡ và mã băm mà danh mục của commit khai, thiếu một file là lỗi cả lượt | `github` | nơi chứa mã khác | composition |
| `GuideShelf` (mới) | Đã có bộ của bản dựng này chưa; cất, ghi lần dùng cuối, bỏ bộ lâu không dùng. Hứa: `look` chỉ trả bộ mà mọi file còn đúng từng byte như lúc cất, không thiếu, không thừa; `put` không để lại nửa bộ và không đụng bộ nào đang có | `local-shelf` | | composition |

- Tên repo, mã số, tên thư mục, cách viết tag là dữ liệu trong `data/guides.json`. Lõi không biết tên hãng.
- Mọi luật (đúng repo, đúng commit, đủ file, khi nào tải, khi nào thử lại, giữ bản nào) ở lõi.
- Cả hai có bản giả. Những điều hứa ở trên được bộ test hợp đồng hỏi cả bản giả lẫn bản thật.

## 5. Các bước

Nối tiếp nhau và đều là lõi, nên một người viết, không giao đi.

### Bước 1. `RepoIndex` và `GuideShelf`

- **Ca biên bắt buộc** (đầu vào xấu nhất cạnh tên test):
  - `test_folder_refuses_odd_names`: `../x`, tên có `\`, `:`; hai tên chỉ khác hoa thường; tên kết thúc bằng dấu chấm.
  - `test_folder_leaves_links_out`: symlink và submodule nằm trong thư mục.
  - `test_folder_checks_every_file`: một file trong mười hai bị đổi một byte; danh mục báo `truncated`; 201 file; tổng cỡ quá trần; file thật dài hơn cỡ đã khai.
  - `test_folder_ends_in_time`: máy chủ nhận xong mà không trả lời; chuyển hướng lần nào cũng chậm; một file lỗi thì các lượt còn lại bị huỷ, tiến trình thoát ngay.
  - `test_tag_is_no_branch`: nhánh trùng tên với tag; tag có chú thích (trỏ qua một lớp nữa); tag không có; tên tag lạ.
  - `test_shelf_put_is_whole`: chết giữa lúc ghi rồi gọi lại; nháp của lượt đã chết; đường dẫn có dấu cách.
  - `test_shelf_notices_damage`: sửa một byte, xoá một file, thêm file lạ, thay file hay cả thư mục bằng symlink tới bản giống hệt; danh mục là FIFO (đọc vào là treo).
  - `test_shelf_two_at_once`: tám tiến trình thật cùng cất một bản, cả khi bản cũ đang hỏng: đường dẫn nào đã trả cũng còn dùng được.
  - `test_shelf_is_only_ours`: chỗ cất là symlink tới thư mục của người khác; thư mục lạ, thư mục trùng kiểu tên mà là symlink nằm bên trong.
  - `test_shelf_cannot_write`: thư mục trạng thái chỉ đọc.
- **Bề mặt rủi ro:** nội dung tải từ mạng. Chỉ gọi các host GitHub đã có trong danh sách của adapter, soát lại ở mỗi lần chuyển hướng; tên file không bao giờ thành đường dẫn ra ngoài; không đặt quyền chạy cho file nào. Dữ liệu cá nhân: không gửi gì ngoài tên repo và tag.
- **Xong khi:** `node --test tests/adapters/guides.test.mjs tests/adapters/contracts.test.mjs` xanh.

### Bước 2. Lõi và `start`

- **Ca biên bắt buộc:**
  - `test_ready_asks_nobody`: lần hai không có lượt gọi mạng nào, kể cả ngày hôm sau.
  - `test_new_build_new_guides`: NSH vừa được nâng trong chính lần `start` này; cùng số version, khác bản dựng.
  - `test_wrong_source_is_refused`: repo cùng tên khác mã số; tag trỏ sang commit khác; bản dựng chỉ có mã một ký tự, hoặc mã không phải hex; thiếu `nsh/SKILL.md`; thiếu riêng skill thiết kế thì vẫn dùng được phần còn lại.
  - `test_failure_waits_then_retries`: mất mạng rồi gọi lại sau 9 phút và 11 phút; hết lượt gọi thì 59 và 61 phút; ép thì thử ngay; lỗi của bản cũ không chặn bản mới; A lỗi, B lỗi, quay lại A; đồng hồ lùi.
  - `test_read_fetches_nothing`: `read` khi chưa có; `read` khi đã có thì vẫn chỉ đường dẫn.
  - `test_fallback_app_gets_old_guides`: app đang lui về bản cũ, với `change` và với `read`; hồ sơ bản cũ đã mất.
  - `test_update_running_leaves_it`: NSH đang được nâng ở nền, hoặc bởi phiên khác trong khi lượt này báo `current`.
  - `test_toolchain_changes_midway`: NSH bị thay đúng lúc đang tải; app bị phiên khác cho lui về bản cũ đúng lúc đó.
  - `test_start_keeps_its_time`: nâng mất 80 giây, tải tới hết hạn, rồi lần nhìn lại mất 8 giây; còn 2,5 giây thì không bắt đầu.
  - `test_two_sessions`: tám phiên cùng lúc, phiên nào cũng có câu trả lời.
  - `test_retention`: 29 ngày không dùng rồi 31 ngày; bộ cất đã 31 ngày nhưng hai ngày trước còn dùng; `read` không bỏ gì.
  - `test_state_unwritable`: không ghi được thì vẫn trả bước làm việc.
  - `test_trouble_never_stops_work`: adapter ném lỗi lạ; thiếu `data/guides.json`, chạy qua lệnh thật.
- **Race:** nội dung của một bản dựng không đổi, nên không cần khoá: ai cất trước thì được, người sau dùng bản đó. NSH bị phiên khác nâng giữa lúc chọn và lúc tải thì mục 3.7. Phiên khác đang đọc bản cũ thì mục 3.8 giữ bản đó.
- **Test chạy lệnh thật** không được gọi mạng: cài đặt tạm tắt cả hai phần; ca nào cần mạng thì thay `fetch` bằng bản trả lời viết sẵn.
- **Bề mặt rủi ro:** đây là chữ mà agent làm theo. Nguồn là chính nơi phát hành NSH mà máy đã chạy, khoá theo mã số repo và commit của bản đang cài. Chữ từ mạng không bao giờ nằm trong JSON trả về, chỉ có tên đã soát và đường dẫn.
- **Xong khi:** `node --test tests/core/guides.test.mjs` và cả bộ test xanh; cố ý phá từng luật ở mục 3 thì test đỏ.

### Bước 3. `SKILL.md`, README, chạy thật

- `SKILL.md`: đọc gì, khi nào đọc lại (`file` khác lần trước), bộ này thắng skill cùng tên đã cài, khác nhau về lệnh phải chạy thì `SKILL.md` thắng, thiếu thì đọc ở đâu.
- README: một lệnh cài; thư mục trạng thái và mạng có thêm gì; công tắc tắt.
- **Ca biên bắt buộc:** mỗi `state` có lời giải thích (`test_every_guides_state_is_explained`); thư mục nhà sạch, chưa từng có skill chính thức; mất mạng thật; agent trả lời được câu hỏi API bằng bộ vừa tải khi chưa cài skill chính thức.
- **Bề mặt rủi ro:** không có thêm ngoài bước 1 và 2: bước này chỉ là chữ và lượt chạy thử trong thư mục nhà tạm.
- **Xong khi:** cài bằng một lệnh vào thư mục nhà tạm, `start` thật trả `ready` đúng 0.11.1, lần hai dưới 1 giây; `gpt-6.2-sol` review không còn P1.

## 6. Review plan

**Lượt 1, 28/12/2026, `gpt-6.2-sol`:** 17 mục (5 P1, 11 P2, 1 P3).

- **Nhận:** 1 (NSH đổi lúc đang tải), 4 (`repair` trả `fallback`), 5 (đọc lại theo đường dẫn, không theo version), 7 (mã commit quá ngắn), 9 (`read` của app đang lui bản), 10 (hạn chung), 11 (bộ đã trả đường dẫn không bị dọn sớm), 12 (thay bộ hỏng), 13 (ép là thử lại, ghi rõ), 14 (điều mỗi cổng hứa), 15 (sửa câu chữ: mã số là danh tính, không phải tên chủ), 16 (thiếu file dữ liệu), 17 (test không gọi mạng).
- **Nhận một phần:**
  - 3 (thiếu skill thiết kế mà vẫn `ready`): không bắt buộc đủ hai, vì NSH đổi tên một skill thì mất luôn skill API. Thay vào đó `skills` nêu đúng những gì có, và `SKILL.md` chỉ chỗ đọc khi thiếu.
  - 2 (symlink ở chỗ ghi): tên nháp ngẫu nhiên, chỉ tạo mới, và chỗ đích là symlink thì chỉ bỏ symlink. Không từ chối khi cả thư mục trạng thái là symlink: đó là cách người dùng dời nó sang ổ khác, và ai ghi được vào đó thì đã có quyền của chính người dùng.
- **Bỏ:**
  - 6 (nightly của hôm trước): tag `nightly` dời mỗi ngày, còn NSH nightly cũng được nâng mỗi ngày, nên chỉ lệch khi việc nâng đang lỗi. Tìm theo mã commit thì phải chứng minh thêm commit đó thuộc repo chứ không thuộc một fork. Lệch thì `unmatched`, agent đọc nsh.dev.
  - 8 (file chạy của bản đã cất bị thay): thư mục đó của riêng skill, tên theo bản dựng và đã được hỏi version lúc cất. Phần chọn bản lui của app cũng tin như vậy.

## 7. Review code

**Lượt 1, 28/12/2026, `gpt-6.2-sol`, cả nhánh:** 15 mục (1 P1, 11 P2, 3 P3). Năm mục (1, 3, 7, 8, 12) cùng một gốc là chỗ cất thay và dọn thư mục tại chỗ, nên thiết kế lại cho ít trạng thái hơn thay vì vá: mục 3.6 và 3.8 ở trên là bản mới.

- **Nhận:** 1 (dọn nhầm thư mục khi chỗ cất là symlink), 2 (hạn chung chưa tính lần nhìn lại), 3 (FIFO làm treo, symlink ở thư mục `skills`), 4 (`read` sang ngày mới trả bản khác với bản đang kiểm), 5 (app bị cho lui về bản cũ giữa lúc tải), 7 và 8 (dời hoặc dọn mất bộ mà phiên khác vừa được chỉ tới), 9 (lượt nâng đã xong mà có lượt khác đang chạy), 10 (hồ sơ bản cũ hỏng), 11 (nhớ lỗi riêng từng bản), 12 (giữ nhầm bản), 13 (`channel` của bản lui), 14 (lời dặn ở `repair.md`), 15 (thư mục trùng tên khác hoa thường).
- **Bỏ:** 6 (repo đổi chủ đúng giữa hai lượt gọi): phải chiếm được tên tổ chức phát hành NSH trong chưa tới một giây, đúng lúc một máy vừa nâng NSH và cần tải; ai làm được vậy thì phát hành luôn NSH giả, là thứ máy đang chạy. Địa chỉ theo mã số của GitHub không có trong tài liệu.

**Lượt 2, 28/12/2026, `gpt-6.2-sol`, cả nhánh sau khi sửa:** 6 mục (0 P1, 5 P2, 1 P3), nhận cả 6, mỗi mục có test: `nsh.json` đổi lúc đang tải; hồ sơ app đổi giữa hai lần đọc làm `read` lỗi; bộ cũ mà người chỉ đọc vừa được chỉ tới có thể bị dọn; dọn nhầm thư mục lạ bắt đầu bằng `.new-`; lời dặn tắt một công tắc làm mất công tắc kia; file tên `__proto__`. Không còn P1 nên dừng ở lượt này.
