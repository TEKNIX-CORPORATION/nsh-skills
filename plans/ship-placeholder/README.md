# Chỗ sẵn cho việc đưa app tới người dùng

31/12/2026, nhánh `feat/ship-placeholder`. Đây là mục 3 đã để lại ở `plans/finish-line`.

## 1. Mục tiêu

App dựng bằng `nsh-app` có sẵn một chỗ cho icon, số phiên bản, ký và tự cập nhật. Số phiên bản là thật. Ba thứ còn lại là chỗ trống có tên, và cả app lẫn agent đều nói thật là chưa có.

**Ngoài phạm vi:** chọn updater; ký, tải lên, tải về hay cài thật; tạo khoá, chứng chỉ, tài khoản; phần tự cập nhật của chính skill (`plans/self-update`); viết riêng một bộ khối cho app có màn bằng Rust. App đó đọc cùng con số bằng `app_info()`, `ship.md` nói chỗ đặt và luật y như vậy, và đường của app không có màn TSX (`no_screens` ở `layout.md`) cũng dẫn tới `ship.md`. App TSX cho terminal dùng chung khối của kit (đã thử: kit vẽ được ở `--target tui`).

**Giả định em tự thêm:**

- Agent luôn nói đúng một câu về cập nhật, theo tình trạng thật của app: chưa có (kèm vế "ai cài bản tải trực tiếp thì bản sau phải cài tay", mục 7 của đề), chỉ ở trên web (mở lại trang là có bản mới), hoặc app đã có updater của riêng nó.
- App đang có updater thật thì giữ nguyên, không thay bằng chỗ trống.
- App có sẵn từ trước, và app đã `finished` bằng bản skill cũ, không bị bắt thêm gì; chỉ đọc `ship.md` khi người dùng nói tới icon, bộ cài, store, ký, cập nhật, phiên bản.

## 2. Phương án đã tìm (31/12/2026)

Đề đã chốt là chọn updater để đợt sau. Bảng này chỉ để chỗ trống khớp với thứ sẽ cắm vào.

| Phương án | Mới nhất | Hợp với chỗ trống thế nào |
|---|---|---|
| [`nsh/updater`](https://nsh.dev/docs/app-updates) của NSH | NSH 0.12.0, 31/12/2026 | macOS, Windows, Linux: kiểm, tải, tự thay app rồi mở lại. APK trực tiếp: tải và kiểm được, nhưng người dùng phải cho phép cài và bấm trong trình cài của Android, và có thể huỷ. iOS, bản Play: chỉ đưa link tới store. Bật bằng `"updater"` trong `nsh.json` |
| [OTA](https://nsh.dev/docs/ota-updates) của NSH | như trên | Chỉ thay phần TSX, có cả iOS và Android; cần khoá gốc |
| [Sparkle](https://github.com/sparkle-project/Sparkle) | 2.11.2, 30/12/2026 | Chỉ macOS, phải nhúng framework |
| [Velopack](https://github.com/velopack/velopack) | 1.2.161, 29/09/2026 | Ba desktop, có bộ cài riêng, chồng lên `nsh package` |

**Em chọn (trong khuôn đề):** không cắm cái nào. Chỗ trống viết riêng, khoảng 20 dòng, đặt cổng ở mức việc cần làm để `nsh/updater` cắm vào sau mà không màn nào đổi. **Không lấy `nsh/updater` chưa cấu hình làm chỗ trống:** `checkForUpdate()` trả `null` cho cả "đã mới nhất" lẫn "chưa cấu hình", nên app sẽ nói sai là đã mới nhất. Ký, icon, đóng gói: NSH đã làm (`nsh package`, `nsh publish`), skill chỉ dẫn tới.

**Đã thử trên NSH 0.12.0 (HOME tạm):**

- `"icon": "icon.png"` khi chưa có file: `check`, `test`, `build` vẫn chạy, `nsh package` hỏng với `read ./icon.png: No such file`. Nên khoá `icon` chỉ được ghi cùng lúc với file.
- `appInfo()` trả `version` và `build` của `nsh.json`, cả trong `nsh test`; `nsh.json` không ghi thì là `null`, còn bản đóng gói thì thành `1.0.0`.
- `nsh init` ghi `version: "1.0.0"`, `build: 1`, và `id` kiểu `com.example.…` mà `nsh package` cảnh báo.

## 3. Cổng và adapter

| Cổng (trong app) | Bản đầu | Cắm thêm được | Chọn ở đâu |
|---|---|---|---|
| `Updates` trong `src/ui/updates.ts`: `isSetUp`, `check()` | `updates`, luôn trả `not_set_up` | `nsh/updater`, OTA, cái khác: mỗi cái một file riêng | một dòng trong `updates.ts`; màn chỉ biết `Updates` |
| Số phiên bản | `appInfo()` của NSH, đọc `nsh.json` | không cần | không cần |

`check()` trả một trong bốn mã: `not_set_up`, `up_to_date`, `available` (kèm `version`), `failed`. `isSetUp` có để màn biết ngay mà không phải hỏi mạng lúc mở Settings. Luật hợp đồng: `isSetUp` là `false` khi và chỉ khi `check()` trả `not_set_up`.

**Số phiên bản có đúng một nguồn: `nsh.json`.** `nsh package --app-version` và `--build` ghi đè nó, nên `ship.md` cấm dùng hai cờ này; CI cần số khác thì sửa `nsh.json` trước khi đóng gói. Lúc thêm hàng phiên bản mà `nsh.json` chưa có `version` thì ghi số thật vào đó, nếu không bản dev hiện `–` còn bản đóng gói lại hiện `1.0.0`. Dấu `–` chỉ là lưới đỡ.

## 4. Các bước

Em tự code cả ba bước: chúng nối nhau và mỗi khối nhỏ hơn 15 phút.

### Bước 1. Kit: `updates.ts` và `VersionRow`

`updates.ts` giữ cổng và bản "chưa có". `version.tsx` có `VersionRow({ updates?, action?, testID? })`: một `SettingsRow` ghi `1.4.0 (42)`, và chỉ vẽ `action` khi `isSetUp`. Thêm `version` vào `words.ts`, hai file vào `data/kit.json`, `VersionRow` vào bảng ở `references/screens.md`.

| Ca biên | Test, đầu vào xấu nhất |
|---|---|
| Số viết cứng trong code | hai fixture mang hai số khác nhau, `3.7.41 (52)` và `5.0.3-beta.2 (118)`, so với chữ viết hẳn ra trong test; `1.0.0` thì viết cứng vẫn xanh. Số của `tsx-base` nằm ở `sync.mjs`, vì file đó sinh lại `nsh.json` |
| `nsh.json` không ghi số | hiện `–`, không hiện `null (null)` hay `1.0.0` |
| Chỗ trống gọi mạng hoặc ghi gì đó | NSH thật: gọi `check()` hai lần, cả hai trả đúng `not_set_up`, đếm request bằng 0, `app.storage()` không đổi. `npm test`: phần chạy của `updates.ts` phải đúng là một hằng viết sẵn, không import, không gọi, không gán gì ra ngoài; cài từng lỗi (`fetch`, `Storage`, `nsh:fs`, `nsh/updater`, `localStorage["x"] = …`, trả `up_to_date`, `isSetUp: true`) phải đỏ |
| Chưa có cập nhật mà vẫn có nút, hoặc nói "đã mới nhất" | đưa sẵn một nút vào `action` với `updates` của kit: không hiện, chữ trong hàng chỉ là nhãn và số. Với bản giả `isSetUp: true` thì nút hiện: để biết test không xanh vì chẳng có nút nào |
| Gọi lặp, huỷ, thử lại, tắt giữa chừng | gọi hai lần cùng lúc trả như nhau; không có việc nào chạy dở nên không có gì để huỷ hay làm tiếp |
| App có bản kit cũ, đã sửa chữ | với file thật của kit: thêm hai file mới, không ghi đè, `lacks` nêu `version` ở `words.ts` và `VersionRow`, `updates` ở `index.ts`. `ship.md` dẫn tới `catalog.md` về `lacks`, và nói lấy khối ở `place` mà lệnh `kit` trả về, không mặc định `src/ui` |
| Hai thư viện nền | test chạy trên cả `nsh-ui` và `tyray-nsh-ui`. Số của `tsx-base` được ghi lại mỗi lần `sync.mjs` chạy, kể cả khi không có `TSX_BASE_DIR`, để không dùng nhầm bản sinh từ trước |
| App đã có `updates.ts` của riêng nó cạnh kit cũ | lệnh `kit` khi đó đặt một kit mới ở `src/ui/kit`; test ghi lại hành vi này. `ship.md` nói: không chuyển app sang kit mới, chỉ chép hai khối vào kit app đang dùng, dưới tên file còn trống |
| Hàng chỉ chạy đúng với bản giả | mọi test về "chưa có" bỏ trống prop `updates`, để đi qua đúng giá trị mặc định của kit |
| Khối có file mà không lấy được | `names` trong `kit.json` chỉ thêm `VersionRow` (danh mục là danh sách khối giao diện, không phải mọi thứ được xuất); `index.ts` xuất `VersionRow`, `updates` và kiểu; hai app thử lấy cả ba qua `./src/ui` |
| Chỉ thiếu `build` | hiện số phiên bản, không có ngoặc |

**Race:** không, `updates` là hằng, hàng chỉ đọc. **Bề mặt rủi ro:** mạng không (không có request); dữ liệu cá nhân không; quyền: không ghi `"updater"` vào `nsh.json`, vì khoá đó làm `nsh package` ra thêm file cập nhật và xin thêm quyền cài app ở bản APK.

### Bước 2. `product.md` hỏi ai cài, ở đâu, qua kênh nào

Thêm mục `How people get it` vào `HEADINGS` (`core/stage.mjs`) và `references/context.md`, sau "Where and on what". Mỗi đường tới tay người dùng một dòng, ghi đủ ba điều đi cùng nhau: ai cài, trên nền tảng nào, qua kênh nào. `Not decided yet` dùng được cho một phần của dòng hoặc cả mục.

| Ca biên | Test, đầu vào xấu nhất |
|---|---|
| Chưa quyết | `Not decided yet` là đủ để qua, ở cả `--to layout` và `--to finished` |
| `product.md` viết trước bản này, app chưa xong | `--to finished` trả `no_context`, `missing` nêu mục đó; file từ 2.0.0 thiếu cả "Where the data lives" thì nêu cả hai; `approved` và `themed` không bị chặn |
| App đã `finished` bằng 2.1.0 | gọi lại `--to finished` không đòi mục mới, nhưng vẫn đòi những mục cũ và vẫn chặn thông tin riêng; `start` vẫn nói `done`. Nhận ra bằng trạng thái đã xong trong `design.json`, không bằng số bản skill (file đó không ghi). Làm lại bố cục (`--to layout`) thì hỏi đủ |
| `--without` | vẫn chỉ nhận `data` và `panel` |
| Phiên bắt đầu bằng 2.1.0 | nó chạy tiếp bằng `--as 2.1.0`, không gặp mục mới; không cần làm gì |
| Hỏi quá nhiều, hoặc không hỏi mà ghi luôn "chưa quyết" | cách người dùng nhận app được thêm vào những điều đáng hỏi, vẫn trong ba câu; điều đã biết thì giữ (nhân viên lấy từ Play), `Not decided yet` chỉ cho phần chưa biết; không đoán kênh |
| Email tài khoản, mã app ở store | `private_in_context` chỉ là phép so mẫu: nó bắt email và khoá có dạng quen (có test), không bắt được `qa@example.com`, mã store hay Team ID, nên `context.md` dặn chỉ ghi loại kênh, không ghi tài khoản, mã hay khoá |
| Test cũ đếm cứng 9 mục | đổi thành so đúng thứ tự mẫu trong `context.md` với `HEADINGS` |
| Huỷ, race, tắt giữa chừng | không đổi: `stage` ghi một file bằng một lần đổi tên, đã có test |

**Bề mặt rủi ro:** dữ liệu cá nhân: như trên. Mạng, quyền: không.

### Bước 3. `references/ship.md` và chỗ dẫn tới

Một trang: có gì và còn thiếu gì; kênh nào cần gì; phiên bản; cập nhật và bốn mã; chỗ để icon (`icon.png` cạnh `nsh.json`); từng nền tảng cần gì để ký; nói gì với người dùng. `GUIDE.md` và `finish.md` chỉ thêm chỗ dẫn tới. Trong `finish.md` nó có mặt hai chỗ: một dòng ở phần mở đầu, trước mọi lệnh `--to finished` (kể cả đường `--without`), và một mục riêng trước bước đo hiệu năng. `layout.md` dẫn tới nó ở hàng `no_screens`.

**Chỗ của hàng phiên bản:** trong Settings, ở cả bản dev lẫn bản phát hành, ngay trên `PerformanceRow` (hàng đó luôn cuối cùng); không có hàng đó, như app terminal, thì nó là hàng cuối của Settings. App không có trang Settings thì thêm một phần "Settings" vào menu đang có, không bao giờ ở trang chỉ có khi phát triển, và không làm riêng một màn cho nó.

| Ca biên | Test, đầu vào xấu nhất |
|---|---|
| Mã trong tài liệu lệch với code | bảng mã ở `ship.md` bằng đúng union trong `updates.ts`, cả hai chiều |
| Bỏ qua bước này khi không làm bảng đo, hoặc nhảy thẳng tới `--without panel` | link nằm trong phần mở đầu của `finish.md`, trước tiêu đề đầu tiên và trước mọi `--to finished`; test vị trí; ca thử agent đi đường `--without` |
| App toàn Rust không đi qua `finish.md` | hàng `no_screens` ở `layout.md` và `GUIDE.md` dẫn tới `ship.md`; test |
| Bảng mã lọt vào phép so mã trả lời khi phát hành | mã không đứng đầu hàng; test: `answersIn` đọc riêng `ship.md` không thấy bốn mã này |
| Chỗ trống chặn `finished` | app thử không icon, không ký, chưa có cập nhật vẫn `finished` |
| Agent nói app sẵn sàng phát hành | `ship.md` cấm rõ; ca thử agent thật đọc câu trả lời |
| Câu nói với người dùng sai với app | `ship.md` cho ba câu theo tình trạng: chưa có, chỉ trên web, đã có updater; vế cài tay chỉ nói về bản tải trực tiếp; test đủ ba |
| Cùng nền tảng, khác kênh thì ký khác | bảng theo nền tảng **và** kênh: Play AAB khác APK trực tiếp (khoá ký phải giữ nguyên mãi), Mac App Store khác tải trực tiếp; mỗi ô ghi cần, nên có, hay không cần; test đủ các hàng. Thêm một lưu ý: khoá tải lên Play khác khoá ký app; APK trực tiếp chỉ cập nhật được bản cài từ Play khi ký cùng khoá ký app |
| App viết bằng Rust | `ship.md` chỉ `app_info()`, cùng chỗ, cùng luật |
| App đang có updater thật | `ship.md` nói để yên |
| Khoá, chứng chỉ, tài khoản giả lọt vào tài liệu | test: không có chuỗi giống khoá, email, Team ID trong `ship.md` |
| Icon chưa có | `ship.md` dặn chưa ghi khoá `icon`; app thử để lại `nsh.json` không có khoá đó, đóng gói web và đóng gói bản Mac không ký đều được |
| App đã khai `icon`, có đường dẫn trỏ vào file không có (cả dạng riêng từng nền tảng) | giữ nguyên cái dùng được, nêu cái hỏng là việc phải làm trước khi phát hành; không chặn `finished`. Ca thử agent có sẵn một đường dẫn hỏng và một đường dẫn đúng |
| `GUIDE.md` dài quá | dưới 200 dòng, test sẵn có |
| Lặp, race, tắt giữa chừng | không: chỉ là tài liệu |

**Bề mặt rủi ro:** agent tự ký, tự đăng ký tài khoản, tự tải lên: `ship.md` cấm, và nói khoá không bao giờ nằm trong thư mục app. Mạng, dữ liệu cá nhân: không.

## 5. Xong khi

- `npm test` đạt hết; test kit đạt trên cả hai thư viện với NSH thật.
- App thử nhỏ với NSH 0.12.0 trong HOME tạm: `verify` sạch, Settings hiện đúng số trong `nsh.json`, đổi số thì đổi theo, bản đóng gói chưa ký mang cùng số đó, không có nút cập nhật, `finished`. Một phiên agent thật làm từ app đã có theme, câu trả lời có câu về cập nhật và không nói sẵn sàng phát hành.
- `~/.nsh`, `~/.local/share/nsh-skills`, `~/.local/state/nsh-skills` không đổi trong lúc thử.
- `gpt-6.2-sol` không còn P1; mỗi mục được nhận có một test riêng.
- Không phát hành.

## 6. Review plan

**Lượt 1, 31/12/2026,** `gpt-6.2-sol`, cả plan: 1 P1, 12 P2, 4 P3. Nhận 15, nhận một phần 2.

- **P1:** bảng "Phương án đã tìm" gộp APK với desktop như thể app tự thay được mình. Đã tách.
- **Đổi cách làm:** app đã `finished` bằng 2.1.0 không bị đòi mục mới; câu báo người dùng luôn được nói; số phiên bản có một nguồn và cấm hai cờ ghi đè; bảng ký theo nền tảng và kênh; mục trong `finish.md` nằm ngoài bước đo.
- **Test chặt hơn:** hằng viết sẵn thay vì "không import", bỏ trống prop, hai fixture hai số, so đúng thứ tự mục, mã không lọt vào `answersIn`.
- **Nhận một phần:** app Rust chỉ có phần tài liệu, vì kit chỉ có TSX và đề nói chỗ trống phải nhỏ; app terminal viết TSX thì dùng chung khối. Câu báo vẫn bỏ khi app chỉ ở trên web, vì ở đó không ai cài gì.

**Lượt 2, 31/12/2026,** `gpt-6.2-sol`, phần đổi sau lượt 1: 0 P1, 9 P2, 5 P3. Nhận 13, nhận một phần 1; không cần lượt nữa.

- **Đường bị sót:** app toàn Rust và đường `--without` không gặp `ship.md`; nay link nằm trước mọi lệnh kết thúc và ở hàng `no_screens`.
- **Luật còn hở:** chỗ của hàng phiên bản khi không có bảng đo hay không có Settings; ba câu báo theo tình trạng thật; ghi `version` thật vào `nsh.json`; kênh phát hành nằm trong ba câu hỏi; hai khoá của Play.
- **Kit:** danh mục chỉ thêm `VersionRow`; ca app đã có `updates.ts` riêng; số của app thử được ghi lại mỗi lần.
- **Nhận một phần:** đường dẫn icon hỏng là luật trong tài liệu, nên kiểm bằng ca thử agent chứ không có test máy.

## 7. Review code và kết quả thử

**31/12/2026,** `gpt-6.2-sol`, cả nhánh: 0 P1, 6 P2, 8 P3. Anh dặn không cần kỹ phần chỗ trống cập nhật, nên sửa các mục nhận rồi dừng, không mở lượt nữa.

- **Đã sửa, có test:** cách đưa hai khối vào kit cũ khi app đã có `updates.ts` riêng; mục trong `product.md` chỉ có chú thích ẩn hay khung rỗng không còn được tính là câu trả lời; app toàn Rust đọc `ship.md` trước khi xoá `design.json`; câu báo cho app chỉ lên store; MSIX khác bộ cài EXE; APK và tài khoản nhà phát triển đã xác minh; điều kiện để APK và bản Play cập nhật được cho nhau; icon Android nhiều lớp; chỗ của hàng phiên bản khi app không có menu; nút xuất hiện theo `isSetUp`.
- **Không làm:** gộp nhãn và số thành một câu cho trình đọc màn hình, vì hàng này đọc như mọi hàng Settings khác của kit; chặn nút quá dài của app tự truyền vào, vì đó là nút của app đó.
- **App thử với NSH 0.12.0, HOME tạm:** Settings hiện `4.12.9 (77)` và đổi theo `nsh.json`; bản đóng gói web và Mac không ký mang cùng số; không có icon, không ký, chưa có cập nhật vẫn `finished`; `verify` sạch, `fit` đo chín cỡ không lỗi. Agent thật (`claude-sonnet-5-6`, 0,56 USD) làm nốt app có kit bản 2.1.0: thêm hàng phiên bản, nói chưa có cập nhật, nói app chưa sẵn sàng phát hành, chỉ ra file icon bị thiếu.
