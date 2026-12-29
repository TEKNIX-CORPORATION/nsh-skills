# PerformancePanel: hướng dẫn agent làm bảng giả lập hiệu năng trong app

Trạng thái: đã gộp vào `main`, 29/12/2026.

## 1. Mục tiêu

- `nsh-app` hướng dẫn agent làm `PerformancePanel` ngay trong app đang dựng, là **bước cuối cùng** của app mới (anh chốt 29/12/2026).
- Panel nổi trên app, bật / tắt bằng một dòng trong màn Cài đặt của app.
- Panel giả lập **chỉ trong app đó**: máy yếu (CPU bị giới hạn thật) và mạng yếu (chậm, rất chậm, mất mạng). GPU không giả lập được, chỉ đọc số.
- Mỗi trường hợp có số đo riêng, mức nên đạt riêng, và nằm cạnh số lúc bình thường để so.
- Agent tự chạy qua các trường hợp một lượt rồi báo lại bằng lời người dùng.

**Ngoài phạm vi:** không viết sẵn component trong repo này, không thêm lệnh hay luật `audit` mới, không gắn vào app nào của anh. Không giả lập cho cả máy. Không giả lập mất gói.

**Giả định em thêm:**

- Panel chỉ có ở bản dev (`appInfo().development`). Người dùng cuối không thấy.
- App có sẵn chỉ được thêm panel khi người dùng nhờ. Họ chỉ hỏi app chạy ra sao thì đo và trả lời, không sửa app.
- App terminal và app viết giao diện bằng Rust thì bỏ qua, nói một câu.

## 2. Phương án đã tìm (29/12/2026)

**Mạng yếu:**

| Phương án | Mới nhất | Điểm mạnh | Điểm yếu |
|---|---|---|---|
| **A. Bọc `fetch` ngay trong app** | NSH 0.11.1, thử 29/12 | Chỉ app đó; đổi mức ngay trên panel; bắt cả thư viện dùng `fetch`; chạy trên mọi nền tảng | Không bắt ảnh từ xa, video, WebSocket, `fetch` của Rust |
| B. [Toxiproxy](https://github.com/Shopify/toxiproxy) | v2.13.0, 14/10/2026 | Chậm ở mức TCP, có cắt ngang, bắt cả WebSocket | Phải chạy thêm một tiến trình và đổi địa chỉ máy chủ của app; HTTPS lệch tên |
| C. Network Link Conditioner của Apple | theo Xcode | Giống thật nhất | Cả máy; phải bật tay |
| D. Bọc riêng client mạng của app, không thay `fetch` toàn cục | | Gọn, không đụng gì ngoài app | Sót request do thư viện gửi; mỗi app một kiểu |
| E. [Flutter Chaos Toolkit](https://pub.dev/packages/flutter_chaos_toolkit), [Buoy](https://github.com/Buoy-gg/buoy) | 0.1.1, 10/04/2026; v3.0.1, 28/05/2026 | Đúng ý: panel nổi trong app, các mức mạng; gói mạng của Buoy cũng làm chậm ở phía JS như cách A | Cho Flutter / React Native; CPU của Chaos Toolkit mới là chỗ trống |

**Chốt A**, và chỉ ra B / C cho phần A không bắt được. Số của từng mức lấy từ [mã nguồn Chrome DevTools](https://github.com/ChromeDevTools/devtools-frontend/blob/main/front_end/core/sdk/NetworkManager.ts), vì Chrome cũng tính độ trễ theo từng request như cách này: Slow 4G 562,5 ms, 180.000 byte/s xuống, 84.375 byte/s lên; Slow 3G 2000 ms, 50.000 byte/s. Các request chạy cùng lúc chia nhau một đường truyền.

**Máy yếu:**

| Phương án | Điểm mạnh | Điểm yếu |
|---|---|---|
| **A. `setpriority` với `PRIO_DARWIN_BG` gọi từ Rust của app** (macOS) | Hệ điều hành đẩy cả tiến trình sang nhân chậm, xếp sau mọi việc khác; đổi được lúc đang chạy; không cần quyền | Cần Rust trong app; chỉ macOS; không phải mức trần theo phần trăm hay số nhân, nên panel phải tự đo tốc độ |
| **B. `taskpolicy -b -p <pid>` từ ngoài** (macOS) | App không có Rust vẫn dùng được | Không nằm trên panel |
| C. Gọi `taskpolicy` bằng `process.run` của NSH | Không cần Rust | **Không chạy:** `ERR_ACCESS_DENIED`, kể cả app không khai `capabilities`. Khai quyền thì mọi quyền khác của app thành phải kê khai, và quyền đó đi cả vào bản phát hành |
| D. Cho JS ngủ thêm | Dễ | Không phải giới hạn thật, anh đã loại |
| E. Linux `sched_setaffinity`, Windows `SetProcessAffinityMask` hoặc job object có trần CPU | Đúng "2, 4, 6 nhân"; job object là mức trần thật | Không có máy để thử |

**Chốt A khi app đã có Rust, B khi chưa có.** Không thêm Rust vào app TSX chỉ vì panel: từ đó ai build app cũng phải có Rust. E ghi tên hàm và nói rõ chưa thử.

**Số đo:** bảng có sẵn của NSH (`--fps`, `setFpsEnabled`) chỉ hiện số, không giả lập và không so được hai trường hợp; nhưng `perfStats()` cho đọc khung trễ và bộ nhớ trong code, nên panel không tự đo khung hình. Thêm những thứ NSH không cho: tốc độ chạy code so với bình thường (chứng minh đã giới hạn thật), code của app bận bao lâu, request chậm nhất, đang chờ, hỏng.

**Đã thử trên NSH thật, chạy ẩn, mạng thật với máy chủ trong máy:**

- Thay `globalThis.fetch` được; gọi cài hai lần không bọc chồng.
- Slow 4G: JSON nhỏ 606 ms, file 360 KB 2,7 giây. Huỷ lúc đang chờ thì request không tới máy chủ. Huỷ giữa lúc tải dừng ngay.
- Hệ thống giao dữ liệu thành cục lớn, nên phải chia nhỏ khi nhả; nếu không thì mất mạng giữa lúc tải không cắt được.
- Lỗi mạng thật là `TypeError` bắt đầu bằng `Network request failed:`; lỗi giả lập phải đúng dạng đó.
- `nsh run --release` cho `development: false`: panel không có ở bản đó. Số tuyệt đối thì đo bằng `nsh run --release --fps`.
- File test của app dùng mạng giả. `nsh test <entry> --target macos --headless` nhận từng bước từ stdin thì chạy ẩn với mạng thật: agent dùng cách này để đi qua các trường hợp (12 giây cho ba trường hợp).

## 3. Cổng và adapter

Của app mà agent sẽ dựng theo hướng dẫn:

| Interface | Adapter bản đầu | Cắm thêm được | Chọn theo |
|---|---|---|---|
| `slow(on) → boolean` (prop của panel; thiếu thì panel không có nút đó) | hàm Rust trong `ext/` của app, macOS | Linux, Windows trong cùng hàm Rust | nền tảng lúc biên dịch; trả `false` thì panel nói không làm được |
| Đường ra mạng: `fetch` | bọc `fetch` toàn cục | client riêng của app; phía Rust nhận cùng mức qua một hàm | app gọi mạng bằng gì |
| Số đo: `perfStats()` của NSH + bộ đếm của lớp bọc mạng | NSH | | |

Panel là khối dùng chung, không biết gì về app: nhận `slow` và chữ hiển thị qua prop. Nhờ vậy catalog cất được và app sau lấy lại.

## 4. Các bước

### Bước 1. Thử nhỏ: xong (mục 2 và 5).

### Bước 2. Viết hướng dẫn (em làm)

- `references/performance.md`: khi nào làm, đặt file ở đâu, đoạn code khó (mạng, CPU) đã chạy thật, luật của panel, bảng trường hợp / số đo / mức nên đạt / làm gì khi không đạt, test, cách agent tự chạy qua các trường hợp, phần không giả lập được.
- `SKILL.md`: một dòng ở "The work" và một ý ở "At the end". `screens.md`: bước 7. Bảng khối dùng chung thêm tên `PerformancePanel`.
- `README.md`, `context.md`.

**Ca biên bắt buộc (của panel mà hướng dẫn phải nói tới):**

- *Tắt giữa chừng:* app tắt khi đang giới hạn → mở lại là bình thường; mức giả lập không bao giờ được lưu, chỉ lưu panel bật hay tắt.
- *Tắt panel khi đang giả lập:* mọi thứ về bình thường, không có giới hạn nào còn mà không thấy.
- *Gọi lặp / tải lại nóng khi dev:* bọc `fetch` hai lần không chồng; lúc cài thì trả CPU về bình thường, vì tiến trình còn giữ giới hạn của lần trước.
- *Bấm liên tục:* trạng thái cuối cùng thắng.
- *Đổi mức giữa chừng:* có hiệu lực ngay ở mọi pha: đang chờ gửi, đang chờ máy chủ trả lời, đang tải, luồng `event-stream` đang mở.
- *Huỷ:* huỷ lúc chờ thì không gửi gì.
- *Lệnh ghi:* mỗi lệnh gửi đúng một lần hoặc không gửi. Lớp bọc không tự gửi lại, và không cắt một lệnh ghi đã rời app: app sẽ tưởng hỏng rồi gửi lại lên máy chủ thật.
- *Thiếu phần:* app không Rust, app không gọi mạng, nền tảng không giới hạn được: panel bỏ phần đó, không để nút không có tác dụng.
- *Không có màn Cài đặt:* bản dev có một chỗ chỉ chứa dòng này.
- *Test:* mức bình thường gọi thẳng `fetch` gốc, test cũ của app không đổi.
- *Số đo không lẫn:* request tính cho trường hợp lúc nó được gửi; app tự huỷ thì không tính là hỏng; chưa có số thì để trống chứ không ghi 0.
- *Đọc mức bên trong `resource`:* mức nằm trong biến thường, không phải `signal`, nếu không thì mỗi lần đổi mức app tải lại hết.
- *Race:* luồng JS đổi mức trong lúc nhiều request đang chờ: đổi mức thì đánh thức mọi request đang chờ, mỗi request đọc lại mức hiện tại. `setpriority` gọi từ JS, tác động cả tiến trình, không giữ khoá nào.
- *Chạy tiếp, dữ liệu đổi chủ:* không áp dụng, không có việc nền hay dữ liệu lưu.

**Bề mặt rủi ro:** giới hạn sót trong bản phát hành → một điều kiện `appInfo().development` đứng trước cả cài, vẽ và dòng Cài đặt, có test. Panel hiện địa chỉ request thì lộ tham số và khoá → chỉ hiện số, không hiện địa chỉ. Quyền: không thêm `capabilities`. SSRF, dữ liệu cá nhân: không, panel không gọi mạng và không ghi gì ngoài bật / tắt.

**Xong khi:** `node --test tests/core/content.test.mjs` xanh, gồm test mới: trang có mặt và được `SKILL.md` + `screens.md` trỏ tới; mọi trường hợp trong bảng có số đo và mức; `tests/core/panel.test.mjs` cắt chính đoạn code mạng trong trang ra chạy với đồng hồ giả, mỗi ca biên ở trên một test, và phá đoạn code từng kiểu thì test phải đỏ. Đoạn code cũng chạy đúng trên NSH thật.

### Bước 3. Agent thật làm theo (em chạy)

`claude-sonnet-5-6` nhận một app mẫu nhiều màn có Rust, chỉ được nhờ "hoàn thiện app". Đạt khi: agent tự làm panel ở bước cuối; bật được từ Cài đặt; máy yếu làm số `late` tăng thật; Slow 4G làm request chậm thật; tắt panel thì về bình thường; `verify` sạch; báo cáo có số từng trường hợp.

**Ca biên:** agent bỏ bước cuối, agent thêm Rust vào app TSX, agent để panel trong bản phát hành. **Bề mặt rủi ro:** chạy trong scratchpad, NSH bọc riêng, không mở cửa sổ.

### Bước 4. Review cả nhánh bằng `gpt-6.2-sol`, đủ bộ test, gộp, cài lại lên máy anh.

**Ca biên, rủi ro:** như các lần cài trước: không phiên nào đang chạy skill, so `diff -rq` sau khi cài.

## 5. Đo thật (29/12/2026, MacBook Pro M4 Pro, NSH 0.11.1, chạy ẩn)

**Giới hạn CPU từ trong app có Rust**, vẽ lại 400 dòng 4 lần mỗi giây, bật và tắt hai lượt, hai lượt ra cùng số:

| | Bình thường | Máy yếu | Tắt lại |
|---|---|---|---|
| Một đoạn code cố định | 0,24 ms | 0,69 ms (35%) | 0,24 ms |
| App phản hồi trễ nhất | 10 ms | 193–198 ms | 10 ms |

Bật tắt liên tục 40 lần: trạng thái cuối đúng. Máy đang tải nặng (load 20–50) mà số lúc bình thường không đổi.

**Mạng** (máy chủ trong máy, mạng thật, đo lại trên code cuối): ba lần tải 360 KB cùng lúc ở Slow 4G mất 6,5 giây mỗi lần; gửi 84 KB mất 1,6 giây; mất mạng giữa lúc tải cắt ngay; 50 request nhỏ ở mức bình thường mất 191 ms, tắt hẳn mất 186 ms; `resource` không tải lại khi đổi mức; máy chủ đếm mỗi lệnh ghi đúng một lần.

**Panel nổi:** không chặn bấm ở chỗ nó không che; ở cửa sổ 390 thì che nút của app, nên phải gấp lại được và mặc định gấp khi hẹp hơn 1024.

## 6. Review plan

**Lượt 1 (29/12, `gpt-6.2-sol`): 9 P1, 8 P2, 1 P3.** Nhận 13, một phần 5. Đổi đáng kể:

- `PRIO_DARWIN_BG` không phải mức trần CPU: hướng dẫn nói đúng nó làm gì, và panel có số `speed` để chứng minh.
- Đổi mức có hiệu lực ở mọi pha của request; luồng `event-stream` mở bằng POST cũng bị cắt khi mất mạng; lệnh ghi đã gửi thì không.
- Đường truyền dùng chung, tính cả chiều gửi, số đúng như Chrome.
- Điều kiện bản dev nằm trong chính ba hàm của khối, đứng trước cả việc đọc lựa chọn đã lưu.
- Panel là một việc riêng với `lease` riêng; test phải mở panel để `fit` đo được; hỏi về hiệu năng không phải là cho phép sửa app.
- Khi tự đi qua các trường hợp thì dùng máy chủ thử hoặc tài khoản thử.

Một phần:

- Mục 1, coi như chưa có giả lập CPU cho tới khi có mức trần thật: không. Đo ra app chậm còn 35% và về lại đúng số cũ, đó là thứ anh cần xem. Chỉ đổi cách gọi.
- Mục 2, chặn cả ở phía Rust: không. Rust của app TSX không biết mình là bản dev hay không (`app_info()` trả `None`); hàm chỉ có app gọi được.
- Mục 4, xếp hàng các lần bật tắt: không cần, hàm chạy xong ngay trong một lượt JS.
- Mục 10, tách panel thành phần vẽ và phần điều khiển ở gốc app: không. `ThemePicker` của kit cũng tự giữ lựa chọn của nó; tách ra thì app nào cũng phải nối lại và dễ quên điều kiện bản dev.
- Mục 13, bỏ tên khối khỏi bảng kit: đã vậy. Phần còn lại nhận.

## 7. Review code

**Lượt 1 (29/12, `agy` với `gemini-4-hydrogen-high`, cả nhánh): 15 mục.** Nhận 12, một phần 1, không nhận 2. Phần nhận:

- `waiting` trước đó về 0 ngay khi có phần đầu câu trả lời. Viết lại để mỗi request có đúng một chỗ kết thúc: xong tới hết phần thân, hỏng, hoặc app tự bỏ.
- Thân của một `Request` không đo được nếu không đọc nó, nên chỉ tính độ trễ, và không đụng vào nó.
- Địa chỉ tương đối cũng bị giữ lại; chỉ `asset:`, `data:`, `blob:` đi thẳng.
- Trang nói rõ `startPerformance`, `PerformanceRow`, `PerformancePanel` mỗi cái làm gì, và ba lúc phải trả mọi thứ về bình thường.
- Panel không cao hơn cửa sổ, cuộn bên trong; app không có Rust thì không có `slow`.
- Test thêm ca xấu nhất của từng pha: huỷ lúc máy chủ đang nghĩ và lúc đang tải, câu trả lời đứt giữa chừng, câu trả lời không ai đọc, thân là luồng không có điểm cuối, timer tới trễ.

Một phần: panel không có `onCancel` nên phím Escape vẫn thuộc về app (đúng theo tài liệu NSH), chỉ nhận phần chiều cao. Không nhận: đổi giữa hai mức chậm thì bỏ nốt thời gian chờ (vô hại); `type` và `clone()` của câu trả lời dựng lại khác bản gốc (nhỏ, không app nào trong catalog dùng).


**Lượt 2 (29/12, `gpt-6.2-sol`, cả nhánh): 0 P1, 9 P2, 1 P3.** Nhận 9, một phần 1:

- Thư viện giữ `fetch` từ lúc app khởi động vẫn đi theo panel sau khi tải lại nóng: chỉ có một lớp bọc, trỏ tới code mới nhất.
- Mất mạng hoặc huỷ có hiệu lực ngay cả khi app đang không đọc; phần đã nhận sẵn bị bỏ.
- Luồng `event-stream` mở bằng POST mà mất mạng trước khi có câu trả lời thì cũng bị cắt.
- Phần thân đọc được vào bộ nhớ của app (`byob`), như phần thân gốc của NSH.
- `method`, `body`, `headers` lấy từ object của một class vẫn giữ nguyên.
- `dropped` của NSH tính trên 120 khung cuối, dù cũ tới đâu: đo ra vẫn 1,8% sau ba giây đứng yên. Tắt rồi bật lại bộ đo thì số cũ mất ngay, số mới có sau 1 giây.
- Tiến trình để giới hạn từ terminal phải là của đúng lượt chạy đó, không lấy theo tên.
- Tự chạy trên nền tảng của app, không cố định macOS; chờ tối đa nửa phút vì luồng luôn mở không bao giờ về 0.
- Test cần Node 22.13: một phần, ghi vào README, không viết bộ bỏ kiểu riêng cho Node cũ.

40 cách phá đoạn code, test bắt được cả 40. Không còn P1 nên không mở thêm lượt.

## 8. Agent thật làm theo (29/12/2026)

`claude-sonnet-5-6`, đề: một app Mac nhỏ cho quầy bưu kiện, lấy danh sách từ máy chủ thử. Đề **không nhắc** tới panel hay hiệu năng.

- Agent đọc trang này ngay sau khi app `clean`, mở một việc riêng với `lease` mới, hỏi catalog, rồi mới viết. Bật được từ dòng cuối của Cài đặt; bản phát hành không có. `verify` sạch, panel được cất vào catalog.
- Số đo trên mạng thật: Bình thường 28 ms, Slow 4G 654 ms, Slow 3G 2135 ms, Mất mạng 1 lỗi.
- **Panel tìm ra một lỗi thật của app:** đổi tab lúc mất mạng thì mất danh sách. Agent tự sửa và thêm test.

Bốn chỗ hụt, đã sửa trong trang:

| Agent làm | Trang nay nói |
|---|---|
| Viết số liệu thành một câu dài, khó so | Mỗi số một dòng, cạnh số lúc bình thường; mỗi trường hợp chỉ hiện số cần xem |
| Lượt Bình thường thứ hai ghi đè lượt đầu | Danh sách theo thứ tự đo, không theo tên |
| Không có prop `slow` vì app không có Rust, nên app sau có Rust không dùng lại được | Prop luôn có |
| Bỏ qua máy yếu và bộ nhớ | Đi đủ mọi dòng của bảng; có sẵn lệnh giới hạn từ terminal cho app không có Rust (đo: tốc độ còn 28–36%, thả ra về 100%) |

**Lượt hai, cùng app, chỉ làm lại bước panel theo trang đã sửa:** cả bốn chỗ trên đều hết. Agent đi đủ mọi trường hợp:

| Trường hợp | Đo được |
|---|---|
| Thường | request 17 ms, trễ nhất 3–42 ms, khung trễ 0–2% |
| 4G chậm / 3G chậm | request 619 ms / 2,1 giây; bảng cũ vẫn còn |
| Mất mạng | 1 lỗi, có thông báo, bảng cũ vẫn còn, có mạng lại thì tải được |
| Máy yếu | tốc độ 33%, trễ nhất 97 ms, khung trễ 1% |
| Máy yếu và 3G chậm | trễ nhất 95 ms, request 2,3 giây |
| Đổi màn 60 lần | bộ nhớ 55 → 67 MB rồi gần như đứng yên |

Lượt này lộ thêm ba điều, đã ghi vào trang và thử lại: NSH dừng một lượt chạy từng bước sau 30 giây, nên việc đi qua các trường hợp là một file test tạm có thời hạn riêng (7 trường hợp, 72 giây); giới hạn app khi nó in ra dòng báo chứ không canh theo giây; `Tabs` vỡ khi xuống dòng.
