# humanizer: chữ trong app đọc như người bản ngữ viết

Trạng thái: đã làm xong ba bước, 30/12/2026.

## 1. Mục tiêu

- Agent viết chữ cho app NSH (nút, báo lỗi, màn trống, thông báo, trang web công khai) thì đọc như người bản ngữ viết, không như dịch từ tiếng Anh.
- Lõi là hai skill có sẵn anh đã chọn (30/12/2026): `blader/humanizer` cho tiếng Anh, `anhnx000/viet-nhu-nguoi` cho tiếng Việt. Bản tiếng Việt mang tên `vietnamese-humanizer` trong skill này (anh đặt 30/12/2026); tên gốc, commit và giấy phép vẫn ghi đủ.
- Tự áp dụng: `start` đưa trang này vào danh sách phải đọc trước khi làm màn, không cần ai nhắc.

**Ngoài phạm vi:** đưa bộ quét chữ vào `verify` (bộ quét của hai repo cần Python, skill này chỉ cần Node); hứa qua máy dò AI; sửa chữ người dùng tự viết; danh mục riêng cho ngôn ngữ thứ ba; tin nhắn, email, slide.

**Giả định em thêm:**

- App có sẵn thì giữ tiếng nó đang nói ở chỗ đang làm. App mới thì theo tiếng người dùng nói rõ cho app, không nói thì theo tiếng họ đang nhắn, và agent nói ra một câu ở cuối.
- Hướng dẫn chính thức `nsh-design-guides` (mục "Interface language") là gốc cho nút, hộp thoại, báo lỗi. Trang mới không viết lại, chỉ bù phần nó bỏ ngỏ.
- Gộp vào `main` thôi; phát hành bản mới chờ anh nói.

## 2. Phương án đã tìm (30/12/2026)

**Lõi viết tự nhiên:**

| Repo | Sao, bản mới nhất | Điểm mạnh | Điểm yếu |
|---|---|---|---|
| **[blader/humanizer](https://github.com/blader/humanizer)** | 86 nghìn, 28/12/2026, MIT | Một file 22 KB, 26 mẫu có trước / sau, không cần cài | Chỉ tiếng Anh |
| **[anhnx000/viet-nhu-nguoi](https://github.com/anhnx000/viet-nhu-nguoi)** | 151, 30/12/2026, MIT | Viết riêng cho tiếng Việt; 68 mục đánh số, có trước / sau; phần văn dịch rất kỹ | Danh mục 90 KB; nhiều phần cho chat, slide; một trang bảo agent mở issue và star repo dưới tài khoản người dùng |
| [longhang2004/vietnamese-humanizer](https://github.com/longhang2004/vietnamese-humanizer) | 104, 07/12/2026, MIT | Trang marketing, diễn đạt tự nhiên kỹ | Bốn skill tách rời, khó gộp |
| [phongptn93/vi-humanizer](https://github.com/phongptn93/vi-humanizer) | 9, 20/11/2026, MIT | Bộ quét chạy Node | Thiên về công văn; bỏ sót gần hết câu giao diện cứng khi thử |

**Chữ giao diện:**

| Phương án | Bản mới nhất | Nhận xét |
|---|---|---|
| **"Interface language" của `nsh-design-guides`** | NSH 0.11.1 | Đã phủ nút, hộp xác nhận, viết hoa, dấu câu, báo lỗi; viết cho tiếng Anh. Agent đã phải đọc nó. **Chọn**, bù một bảng tiếng Việt |
| [dexter826/ux-copy](https://github.com/dexter826/ux-copy) | 15/12/2026, 1 sao, MIT | Song ngữ Việt / Anh, tốt. Nói ngược hướng dẫn chính thức ở `Cancel`, `Sign in`; thêm 60 KB |
| [content-designer/ux-writing-skill](https://github.com/content-designer/ux-writing-skill) | 29/12/2026, 299 sao, MIT | Chỉ tiếng Anh, trùng hướng dẫn chính thức |

**Đã đo trên bản nháp sáng 30/12** (chụp ở `trial/ab/` của phiên làm việc): `claude-sonnet-5-6` viết hai đề tiếng Việt (24 chuỗi giao diện; một trang web), ba bản mỗi đề, `claude-opus-5-6` chấm mù hai lượt mỗi bộ, xáo thứ tự. A: chỉ có hướng dẫn chính thức. B: thêm trang ngắn và trang chép về. C: chỉ thêm trang ngắn.

| | A | B | C |
|---|---|---|---|
| Chuỗi giao diện, điểm trên 12 | 1 | 9 | 8 |
| Trang web, điểm trên 12 | 0 | 10 | 8 |
| Cụm bị chê, trung bình mỗi bản (giao diện / trang web) | 6,8 / 7,5 | 4,3 / 4,8 | 3,5 / 4,7 |

**Sau khi đo đã đổi, chưa đo lại:** bảng ví dụ (email thay số điện thoại, báo lỗi theo điều app biết, hộp xoá đủ nút), mục chọn tiếng, câu nói trang chép về chỉ lo cách viết; trang chép về được cắt lại theo bước 1. Bước 3 đọc bản cuối trên app thật, không lặp lại phép so này.

Vậy trang ngắn phải luôn được đọc; trang chép về đọc theo ngôn ngữ và độ dài. Đề tiếng Anh (hai bản A, hai bản B, tự đọc): không thấy khác, vì hướng dẫn chính thức đã viết cho tiếng Anh. Giới hạn của phép đo: ít mẫu, vài ví dụ trong bảng giống tình huống của đề, người chấm là model. Bộ quét `scan.py` không phân biệt được A và B.

## 3. Cổng và adapter

Phần thêm vào không gọi ra ngoài lần nào khi skill chạy: chỉ là file chữ nằm trong gói và một mục trong danh sách trang của `start` (lõi có sẵn, qua `deps.pageOf` có sẵn). `start` vẫn tải hướng dẫn chính thức và bản mới như trước, plan này không đụng tới. Công cụ chép trang chỉ người bảo trì chạy, đọc một bản clone trên đĩa bằng `git`, như công cụ đang có.

## 4. Các bước

### Bước 1. Chép trang

`tools/take-search-pages.mjs` thành `tools/take-pages.mjs <tên bộ> <bản clone>`, một bảng khai ba bộ: `search` (như cũ), `humanizer`, `vietnamese-humanizer`. Mỗi bộ khai repo, **commit đã đọc**, thư mục đích, và trang nào lấy từ file nào. Một trang có thể khai thêm ba việc, không có việc nào khác:

- `take`: chỉ lấy các mục có tiêu đề này. `without`: bỏ các mục có tiêu đề này. Một mục đi từ tiêu đề tới tiêu đề cùng cấp hoặc cao hơn kế tiếp; dòng `<a id="…"></a>` đứng trước tiêu đề, kể cả khi cách nhau dòng trống, thuộc về mục của tiêu đề đó.
- `change`: từng cặp chữ cũ / chữ mới, chữ cũ phải có đúng một lần. Dùng để bỏ câu ra lệnh và đổi link.

Sau đó mọi link còn lại phải trỏ tới file và mục có thật trong bộ, không thì công cụ dừng.

| Trang trong `references/writing/` | Lấy từ |
|---|---|
| `humanizer/guide.md` | `SKILL.md`, bỏ phần khai báo và mục "What to return" (cách trả lời, cách sửa file); đổi câu cho thêm dữ kiện ngoài nguồn, câu bảo hỏi |
| `vietnamese-humanizer/guide.md` | `SKILL.md`, bỏ mục "Chọn chế độ theo lời người dùng"; bỏ câu "hỏi hai đến bốn câu rồi dừng"; link `kiem.md` đổi sang `check-words.md` |
| `vietnamese-humanizer/from-english.md` | `references/vietnamese.md`, link đổi sang `patterns/vietnamese.md` |
| `vietnamese-humanizer/check-words.md` | `references/kiem.md` |
| `vietnamese-humanizer/patterns/vietnamese.md` | `references/patterns.md`, nhóm G, K, M; `kiem.md` ở mục 35 thành `../check-words.md` |
| `vietnamese-humanizer/patterns/prose.md` | nhóm A, B, C, D, E; bỏ link `edit.md` ở mục 8 |
| `vietnamese-humanizer/patterns/whole-text.md` | nhóm I và "Giữ lại"; bỏ câu nhắc file ví dụ, ba chỗ nhắc `scan.py` (mục 53, 54, 55), câu bảo hỏi ở mục 53, link `edit.md` |
| `LICENSE` mỗi bộ, thêm `LICENSE-humanizer` ở bộ tiếng Việt | như gốc |

Không lấy: `gop-y.md` (mở issue, star), chat, slide, lời nói, giọng riêng, email, mọi script. Các mục trong nhóm được lấy chỉ nhắc nhau bằng số, và số nào cũng nằm trong phần được lấy (đã soát); `writing.md` nói số nào ở trang nào.

- **Ca biên bắt buộc:**
  - Bản mới của repo đổi tên hoặc bỏ một tiêu đề, một câu mà bảng dựa vào, hoặc có hai lần → công cụ dừng, nói cái nào, thư mục cũ còn nguyên.
  - Clone nhầm repo, hoặc clone không có commit đã khai → dừng trước khi ghi. Clone đã đi tới commit mới hơn → vẫn lấy đúng commit đã khai; muốn bản mới thì đọc rồi sửa commit trong bảng.
  - File nguồn là symlink ở commit đó, hoặc có loại file lạ → dừng (xem mode của `git ls-tree`, không tin `git show`).
  - Link còn trỏ tới trang hay mục không có trong bộ → dừng.
  - Tiêu đề nằm trong khối code hoặc trong khối trích dẫn (`> ## Hiệu năng`) không được coi là tiêu đề thật; hai ví dụ đó còn nguyên trong trang.
  - Neo của nhóm I đi với nhóm I, neo của H, K, L không lạc sang trang khác.
  - Chạy hai lần → không khác byte nào. Bộ `search` ở commit đang ghim → mọi trang giữ nguyên mã băm; `taken.json` chỉ đổi câu `about` vì công cụ đổi tên.
  - Tắt hoặc hỏng giữa chừng: dựng trọn bộ, kể cả `taken.json`, ở thư mục cạnh đích, rồi mới đổi tên thay chỗ; đổi tên lần hai hỏng thì trả bản cũ về. Lần đầu chưa có thư mục đích thì chỉ đổi tên một lần. Lần chạy sau thấy bản cũ còn nằm lại: thiếu thư mục đích thì trả bản cũ về, đã có thì xoá bản cũ.
  - Race khi skill chạy: không, vì đây là công cụ một người chạy tay.
- **Bề mặt rủi ro:** chữ người khác viết đi vào ngữ cảnh của agent: ghim commit, đọc hết trước khi chép (đã đọc), test băm. Câu ra lệnh ngoài chuyện câu chữ bị bỏ lúc chép, và `writing.md` nói trang này không quyết việc gì khác. Hai bộ chữ có test cấm lệnh (`gh `, `python3`, `git push`, `curl`, `scan.py`, `npx`); bộ `search` thì không, vì trang của nó có ví dụ `curl` đúng chỗ. Dữ liệu cá nhân: tên người trong ví dụ là hư cấu của tác giả, không có SĐT hay email. Quyền: không.
- **Test phải sửa:** `content.test.mjs` đang coi mọi thứ ngoài `references/search` là trang mình viết. Đổi thành danh sách ba bộ; cả ba qua cùng một test (đủ file, đúng băm, link và mục có thật, không có `SKILL.md`). Luật "chữ trong skill là tiếng Anh" chừa đúng hai chỗ: bộ `vietnamese-humanizer`, và trong `writing.md` chỉ chữ nằm giữa hai dấu `` ` ``.
- **Xong khi:** `tests/tools/take-pages.test.mjs` có một test cho mỗi ca trên, so nguyên văn đầu ra, chạy với repo git giả; `content.test.mjs` kiểm cả ba bộ; `README.md` ghi tên công cụ mới.

### Bước 2. Trang dẫn đường và nối vào skill

`references/writing.md` (nháp đã viết, dưới 80 dòng): chọn tiếng nào, đọc trang nào, cách viết, bảng chữ giao diện tiếng Việt, đọc lại trước khi xong. `start` trả nó trong `app.pages` ngay sau `design`. `GUIDE.md` nói đọc nó trước mọi việc đụng tới chữ, kể cả thông báo hay một nhãn, và đọc lại chữ trước lần `verify` cuối; `design.md`, `screens.md`, `search.md` trỏ tới nó ở chỗ nói về chữ.

- **Ca biên bắt buộc:**
  - App mới chưa có `nsh.json` → vẫn có trong `app.pages`. Không phải app NSH → danh sách rỗng như cũ.
  - Người dùng nhắn tiếng Việt mà app đang nói tiếng Anh → chữ mới bằng tiếng Anh. Sửa một nhãn → không đụng `words.ts` hay cách chọn tiếng của app.
  - App nhiều ngôn ngữ → chữ mới có ở mọi tiếng, mỗi bản viết riêng. Trang web công khai → mỗi địa chỉ một tiếng, `lang` đúng tiếng đó.
  - Ngôn ngữ thứ ba → chỉ phần đầu của `humanizer/guide.md`.
  - Trang chép về nói ngược hướng dẫn chính thức hoặc bảo hỏi người dùng → trang của mình nói rõ bên nào đúng.
  - Người dùng đưa sẵn câu chữ → giữ từng chữ, kể cả khi việc là sửa cho vừa khung: đổi bố cục, không gọt chữ.
  - Báo lỗi → chỉ nói nguyên nhân app thật sự phân biệt được; không biết thì `Không tải được đơn hàng` và nút `Thử lại`.
  - Hướng dẫn chính thức không tải được (`guides.state` là `missing`) → theo đường lui có sẵn trong `GUIDE.md`.
  - Đổi chữ sau khi `verify` đã sạch hoặc sau khi đã làm trang web công khai → làm lại cả hai.
  - Chỉ đổi một chữ → vẫn theo trang này.
  - Trang giới thiệu cần số liệu mà người dùng chưa cho → không bịa, nói ở cuối là thiếu gì.
  - Đang làm dở bằng bản skill cũ (bản cũ không có trang này) → không đổi gì: `skill.command` và trang của bản nào đi với bản đó.
- **Bề mặt rủi ro:** không có đầu vào từ mạng. Agent đọc thêm khoảng 6 KB mỗi việc về màn, thêm 28 KB khi viết tiếng Việt, 50 KB nữa cho bài dài: ghi rõ khi nào đọc trang nào.
- **Xong khi:** `npm test` xanh; test kiểm mọi trang được nhắc trong `writing.md` có thật và mọi trang chép về được nhắc; `decide.test`, `start.test` có trang mới. Việc làm dở bằng bản cũ đi với bản cũ tới hết đã có `tests/cli/editions.test.mjs` giữ, plan này không đụng cơ chế đó.

### Bước 3. Chạy thật

Đóng gói skill bằng `pack` của bản phát hành rồi mở ra ở thư mục thử (không phát hành), để chắc gói có đủ trang. Một agent `claude-sonnet-5-6` dùng bản mở ra đó dựng app nhỏ trên NSH thật, đề tiếng Việt, không nhắc gì tới câu chữ.

- **Ca biên bắt buộc:** không ghi vào `~/.nsh`, `~/.local/state/nsh-skills`, `~/.local/share/nsh-skills` của máy (so trước / sau). `nsh` và `node` chạy với môi trường khai rõ từng biến, không thừa hưởng `NSH_SKILLS_STATE`, `NSH_INSTALL_DIR`; kiểm `toolchain.path` là bản trong thư mục thử.
- **Bề mặt rủi ro:** agent chạy không ai canh: chỉ trong thư mục thử, có trần tiền.
- **Xong khi:** `skill.guide`, mọi file trong `app.pages` và mọi trang `writing.md` nhắc đều có trong bản mở ra; agent tự mở `writing.md` và trang tiếng Việt; lần `verify` cuối là `clean`; không còn chữ tiếng Anh nào hiện trên màn, kể cả chữ của bộ khối; em đọc hết chữ trên app, ghi lại câu nào còn cứng.

**Kết quả** (`claude-sonnet-5-6`, bản skill lấy qua `pack` / `unpack`, NSH 0.11.1, `~/.nsh` của máy không đổi):

| Việc | Agent tự đọc | Chữ viết ra |
|---|---|---|
| Dựng app đơn hàng từ đề tiếng Việt | `writing.md` và cả ba trang tiếng Việt | `words.ts` sang tiếng Việt hết, bốn ảnh em xem không còn chữ tiếng Anh. Một chỗ gọi hai tên: `Xóa đơn` cạnh `Hủy đơn hàng` |
| Thêm nút vào app đó | chỉ `writing.md` | `Đánh dấu đã giao`, `Đơn hàng 1048 đã giao`, `Chưa đổi được trạng thái đơn hàng 1048` |
| Thêm nút vào app tiếng Anh, người dùng nhắn tiếng Việt | chỉ `writing.md` | Tiếng Anh, khớp app: `Reset count`, `Reset to 0?` |

Cả ba kết thúc bằng `clean`. Chưa đạt: không lượt nào mở mục "Interface language" của hướng dẫn chính thức, kể cả sau khi `writing.md` chỉ đúng chỗ; việc sửa nhỏ cũng bỏ qua trang chép về. Vậy luật nào quan trọng phải nằm ngay trong `writing.md`. Chưa thử: trang web công khai, app nhiều ngôn ngữ, menu của hệ thống.

## 5. Review plan

Lượt 1, `gpt-6.2-sol`, 30/12/2026: 5 P1, 10 P2, 3 P3. Nhận hết, trừ các phần sau:

- **Mục 7, sửa từng chỗ nhắc số mục giữa các trang:** không đổi chữ trong trang chép về, `writing.md` nói số nào ở trang nào. Gọn hơn và đúng cho mọi chỗ nhắc.
- **Mục 15, chạy lại việc làm dở bằng bản cũ:** `tests/cli/editions.test.mjs` đã giữ, plan này không đụng cơ chế đó.
- **Mục 17, `Không tìm thấy đơn hàng nào cho “áo mưa”`:** dùng "có" thay "cho", vì "cho" ở đây là chữ "for" dịch thẳng.
- **Mục 18, giữ nguyên từng byte `taken.json` của bộ `search`:** để câu `about` đổi theo tên công cụ mới, vì giữ tên cũ là chỉ người bảo trì tới công cụ không còn.

Lượt 2, `gemini-4-hydrogen-high`, chỉ phần sửa: 2 P1, 2 P2, 2 P3, nhận hết. Hai P1 là hai chỗ sót trong bảng `change` (link `edit.md` ở mục 8, `scan.py` ở mục 54 và 55); phép kiểm link của công cụ và test cấm lệnh bắt được nếu còn sót, nên không mở lượt 3.

## 6. Review code

Lượt 1, `gpt-6.2-sol`, cả nhánh, 30/12/2026: 1 P1, 10 P2, 3 P3. P1: công cụ chép đọc nhầm repo khi biến môi trường `GIT_DIR` đang đặt, hoặc khi bản clone có ghi chú thay thế (`git replace`). Đã sửa, mỗi lỗi của công cụ có một test. Không nhận, hoặc nhận một phần:

- **Mục 4, ghi hẳn xuống đĩa trước khi đổi tên:** không làm. Công cụ chạy trong repo git, trang cũ còn trong commit và test băm báo ngay nếu file hỏng.
- **Mục 7, thay các ví dụ thêm dữ kiện:** không thay từng ví dụ. Tác giả đã dặn điều này ở đoạn mở đầu mà mình không chép, nên `writing.md` nói lại một câu: dữ kiện mới trong ví dụ là người viết biết, agent thì không được thêm.
- **Mục 8, câu "báo một câu ngoài bài" ở `guide.md`:** giữ, vì báo người dùng khi số liệu của họ không khớp nhau là việc nên làm.
- **Mục 12, ghim thêm mã băm của bộ `search` vào test:** không làm. Ai cố ý sửa trang rồi tính lại băm thì sửa được cả test; diff của `taken.json` là chỗ nhìn ra.

Lượt 2, `gpt-6.2-sol`, chỉ phần sửa: 0 P1, 7 P2, 2 P3. Sửa nốt, mỗi mục của công cụ có một test, trừ:

- **Ghi hẳn xuống đĩa, thay ví dụ thêm dữ kiện, ghim thêm mã băm bộ `search`:** vẫn không làm, lý do như lượt 1.
- **Để ổ đĩa quyết hai tên chỉ khác hoa thường có trùng không:** không làm. Skill được cài trên máy Mac và Windows, ở đó hai file ấy đè nhau, nên dừng ngay từ lúc chép dù ổ đĩa của người bảo trì phân biệt được.
