# Mọi loại màn hình: gập, vỏ sò, đồng hồ, kiosk, tủ lạnh

Trạng thái: xong 30/12/2026, chưa phát hành.

## 1. Mục tiêu

- App làm ra từ `nsh-app` không vỡ trên điện thoại gập, điện thoại vỏ sò, đồng hồ, kiosk, tủ lạnh, màn đứng và màn lớn (anh yêu cầu 30/12/2026).
- Phần đo được thì bước `fit` đo như các cỡ đang có; phần không đo được thì hướng dẫn nói rõ phải nhìn gì.
- Bố cục quyết theo chỗ trống đang có, không theo tên máy: máy ra sau này cũng đúng mà không phải thêm luật.

**Ngoài phạm vi:** Apple Watch (NSH 0.11.1 không có đích watchOS); TV và màn xe hơi ngoài một đoạn ghi giới hạn; chạy trên máy thật hay simulator; chế độ khoá kiosk của hệ điều hành; tự vẽ ảnh chụp hình tròn.

**Giả định em thêm:**

- Gập, vỏ sò, màn đứng 1080x1920 đo cho **mọi** app của nền tảng đó, vì người dùng nào cũng có thể mở app trên máy ấy.
- Cỡ đồng hồ chỉ đo khi app khai là app đồng hồ. Một app quản trị không thể xếp vừa 192 điểm, ép đo thì app nào cũng đỏ và agent mất công vô ích.
- App đồng hồ là app riêng (`nsh.json` riêng), dùng chung khối với app điện thoại: hai app khác hẳn nhau về nội dung, và một `nsh.json` chỉ cho một manifest Android.

## 2. Phương án đã tìm (30/12/2026)

**Đo ở đâu:**

| Phương án | Mới nhất | Điểm mạnh | Điểm yếu |
|---|---|---|---|
| **A. Thêm cỡ và nếp gập vào `fit` đang có** (`open(…, { width, height, reservedRegions })` của [`nsh/test`](https://nsh.dev/docs/testing-and-trace.md)) | NSH 0.11.1, thử 30/12 | Chạy ẩn vài mili giây mỗi màn; đúng bộ layout của NSH; có sẵn so trước / sau | Chỉ thấy khung, không thấy hình tròn hay chữ nằm dưới nếp gập |
| B. Simulator / emulator thật: iPhone Duo trong Device Hub của [Xcode 27.1](https://developer.apple.com/videos/play/tech-talks/111461/), emulator gập và [Wear OS](https://developer.android.com/docs/quality-guidelines/wear-app-quality) | 2026 | Giống thật nhất | Vài phút mỗi cỡ, vài GB mỗi máy; không có trên máy người dùng skill; mở app trên máy họ |
| C. Công cụ xem web nhiều cỡ: [responsivetest](https://github.com/bglobal/responsivetest), Sizzy, Viewport Resizer | cũ, hoặc là extension | Có sẵn danh sách máy | Cho trang web, xem bằng mắt; không có đồng hồ hay kiosk |
| D. [Viewport Segments](https://developer.chrome.com/blog/viewport-segments-api-shipped) của trình duyệt | Chrome 138, 06/2025 | Biết nếp gập trên web | NSH chưa đưa ra ở web; Safari và Firefox chưa có |

**Chốt A.** B ghi trong trang nền tảng cho ai có máy. D chờ NSH.

**Cỡ lấy từ đâu:**

| Màn | Điểm | Nguồn | Chắc tới đâu |
|---|---|---|---|
| iPhone Duo, màn trong mở nửa | 951x669, nếp gập ở x 460 rộng 31 | [NSH](https://nsh.dev/docs/testing-and-trace.md), [cỡ App Store Connect chia 3](https://iphoneduosupport.com/specs/) | Hai nguồn khớp nhau |
| iPhone Duo, màn ngoài | 466x678 | như trên | Một nguồn, từ số của Apple |
| Android gập, màn trong | 673x841 | [máy tham chiếu của Compose](https://developer.android.com/reference/kotlin/androidx/compose/ui/tooling/preview/Devices) | Chính thức; máy thật xê dịch |
| Màn ngoài máy vỏ sò | 360x374 | 720x748 px của Z Flip5 ở 320 dpi; [mẫu widget của Samsung](https://developer.samsung.com/galaxy-z/flex_window.html) tối thiểu 352x339 | **Suy ra**, ghi "about" trong bảng |
| Đồng hồ Wear OS | 192 và 227, tròn; chữ lớn nhất 124 % | [Google](https://developer.android.com/training/wearables/compose/previews) | Chính thức; máy cỡ lớn tới 240 |
| Kiosk, tủ lạnh, màn dựng đứng | 1080x1920 | Full HD dựng đứng; [Family Hub 21,5"](https://developer.tizen.org/?p=8865) | Màn phổ biến; tuỳ mức phóng của máy |

**Đã thử trên NSH thật 30/12:** headless mở được 192x192, 360x374, 673x841, 951x669 kèm nếp gập, 1080x1920, trên `android`, `ios`, `web`, `linux`. Key tự đặt trong `nsh.json` bị cảnh báo `unknown key`, nên không khai bằng key riêng. `android.application` nhận `<meta-data android:name="com.google.android.wearable.standalone" …>`, là cách một app Wear OS tự nói về mình, và `nsh check` không kêu gì.

## 3. Cổng và adapter

| Interface (lõi) | Adapter bản đầu | Cắm thêm được | Chọn theo |
|---|---|---|---|
| Cỡ màn từng loại máy: `data/platforms.json` | dữ liệu | loại máy mới = một mục và một trang | dữ liệu |
| `AppProject` (có sẵn): thêm `kinds`, app là app của loại máy đặc biệt nào | `local-app`, đọc thẻ Wear OS trong manifest | loại khác có dấu hiệu khác | composition |
| `Fit.measure` (có sẵn): mỗi cỡ thêm `regions`, vùng máy giữ lại; mỗi màn ở cỡ đó thêm `controls`, khung của những thứ bấm được | `local-fit`, đưa vào `reservedRegions`, đọc `accessibility` và `layout` | đo trên máy thật | composition |

`kinds` nằm trong `design` của **cả hai** kết quả, `inspect()` (cho `start` chọn trang) và `project()` (cho `fit` chọn cỡ), cùng một hàm đọc.

Lõi chỉ biết chữ `watch` là một loại máy trong dữ liệu, không biết thẻ Android nào nói điều đó.

## 4. Các bước

### Bước 1. Thử nhỏ: xong (mục 2).

### Bước 2. Dữ liệu, lõi, adapter (em làm)

- `data/platforms.json`: thêm các cỡ ở mục 2. Loại `watch` là một họ riêng, `"names": ["android"], "kind": "watch"`.
- `familiesOf`: họ có `kind` chỉ tính khi app khai loại đó, và khi ấy **thay** họ thường cùng tên hệ thống: app đồng hồ không đo ở cỡ điện thoại.
- `sizesFor` chuyển `regions`; harness đưa nó vào `open`.
- Luật mới `on_fold`: thứ bấm hay gõ được nằm trên nếp gập mà không bên nào còn đủ 44 điểm. Nút rộng, dòng danh sách chạy ngang qua thì không báo: bấm được ở hai bên. Thứ trong vùng cuộn ngang cũng không báo.
- Lỗi của app đồng hồ mang khoá `watch …`, không phải `android …`, để lỗi cũ ở cỡ điện thoại không che lỗi mới ở cỡ đồng hồ.

**Ca biên bắt buộc:**

- *Test của app tự đưa nếp gập:* `open(…, { reservedRegions })` hay `setReservedRegions` viết cho màn 951 mà bị chạy ở màn 393 thì app né một nếp gập nằm ngoài cửa sổ và bị báo nhầm. Ở lượt đo, nếp gập chỉ đến từ cỡ đang đo, `setReservedRegions` của test không có tác dụng; lượt chạy lại ở cỡ do chính test đặt (`setViewport`) thì test nói sao để vậy. Test chỉ đổi nếp gập mà không đổi cỡ thì không đo thêm: test đó tự kiểm.
- *Thẻ đồng hồ viết khác đi:* nháy đơn, xuống dòng, thêm khoảng trắng, `value="false"` (vẫn là app đồng hồ, chỉ cần điện thoại đi kèm). Thẻ khác có tên gần giống, `android.application` không phải mảng hay chứa thứ không phải chuỗi: không phải đồng hồ, không gãy.
- *App đồng hồ có thêm `ios` hay `web`:* chỉ `android` bị thay, họ khác giữ nguyên.
- *App không khai nền tảng, chỉ biết qua `platform: "android"` trong test:* ra điện thoại, không ra đồng hồ.
- *Bản NSH cũ chưa biết `reservedRegions`:* chỉ gửi khoá này khi cỡ có nếp gập hoặc test có đưa, để các cỡ khác vẫn đo được. Cỡ không đo được vì vậy, hay vì lý do khác mà không ra màn nào, nằm trong `left`, không biến mất.
- *Kết quả của NSH thiếu danh sách test (`tests: null`):* những màn đã đo vẫn được giữ.
- *Nút trên nếp gập:* đè hẳn; đè một phần còn đủ 44 ở một bên; nằm trong vùng cuộn ngang; nằm dưới mép cửa sổ; nút ẩn; ô nhập chữ; hai nút trùng tên.
- *App nhiều file test:* thêm cỡ thì chạm trần số lượt sớm hơn; cỡ bị bỏ vẫn nằm trong `left`, và cỡ hay bắt lỗi đứng trước.
- *Lỗi có sẵn từ trước khi skill lên bản mới:* cỡ mới làm app cũ lộ lỗi cũ. Cỡ mới có hiệu lực từ lần `before` kế tiếp: việc đang mở xong bằng bản skill đã bắt đầu nó, `before` mới đo bằng bản mới nên lỗi cũ là `earlier`.
- *App chạy nhiều desktop:* màn đứng chỉ đo ở hệ đầu tiên, như mọi cỡ sau ba cỡ đầu.
- *Huỷ, thử lại, đồng thời, tắt giữa chừng, idempotency:* không đổi, dùng nguyên đường chạy của `fit` đã có test.

**Bề mặt rủi ro:** đọc thêm một mảng chuỗi trong `nsh.json` bằng biểu thức chính quy: không lồng lặp, chuỗi dài không làm chậm. Không mạng, không dữ liệu cá nhân, không ghi thêm chỗ nào.

**Xong khi:** `node --test tests/core/fit.test.mjs tests/adapters/harness.test.mjs tests/adapters/local.test.mjs tests/cli/start.test.mjs` xanh, mỗi ca biên một test.

### Bước 3. Hướng dẫn (em làm, sau bước 2 vì bảng trong trang phải khớp dữ liệu)

- `design.md`: mục "Every kind of screen": quyết theo chỗ trống, chiều cao thấp, màn đổi cỡ khi đang dùng mà không mất gì, màn rất lớn; bảng loại máy → đo ở cỡ nào → đọc trang nào.
- `platforms/ios.md`, `platforms/android.md`: đoạn "One that folds". `platforms/watch.md` mới. `references/devices.md` mới cho kiosk, tủ lạnh, màn treo và những gì NSH không tới được.
- `GUIDE.md`: người dùng nhắc tới loại máy nào thì đọc trang đó.
- Phần phải nói rõ: thẻ đồng hồ viết thẳng trong `nsh.json` vì `fit` không đọc manifest của thư viện, và `uses-feature` là chuyện riêng của cửa hàng; test chung giữa hai app nằm trong một file hỗ trợ được import, file test là của từng app (link ra ngoài app thì `fit` không thấy); Android gập phải tự xem bằng emulator vì NSH không cho biết nếp gập; màn 1080x1920 phóng 200 % chỉ còn 540x960, các cỡ điện thoại đã phủ.

**Ca biên bắt buộc:** *trang nói quá điều đã thử:* đồng hồ, kiosk, gập đều ghi "chưa thử trên máy thật"; *số trong trang lệch dữ liệu:* test so từng dòng bảng; *agent phải đọc quá nhiều:* `devices.md` chỉ đọc khi người dùng nhắc loại máy đó, `start` không tự đưa; *người dùng xin Apple Watch:* nói thẳng là NSH không làm được, không dựng thứ khác thay. Huỷ, race, idempotency: không áp dụng, chỉ là chữ.

**Bề mặt rủi ro:** kiosk là máy dùng chung: hướng dẫn phải bắt xoá thứ người trước đã nhập khi hết phiên. Ngoài ra không.

**Xong khi:** `node --test tests/core/content.test.mjs` xanh, gồm test mới cho hai trang mới.

### Bước 4. Chạy thật (em làm)

Một app mẫu với hai `nsh.json`: một khai `ios` và `android`, một khai đồng hồ. Lỗi cài sẵn cho từng loại màn: nút đè nếp gập ở 951x669, thanh dưới tràn trên màn 374 điểm, hàng nút tràn ở 192, bố cục từ 1024 tràn ở màn đứng. Chạy bằng `nsh` thật với HOME tạm, bỏ `CARGO_HOME` và `NSH_FIT_TOOLS` khỏi môi trường.

**Ca biên bắt buộc:** mỗi cỡ định đo có mặt trong `seen.sizes`; mỗi lỗi được nêu đúng một lần ở đúng cỡ; bản đã sửa thì sạch; thời gian đo của app mẫu không quá gấp rưỡi so với trước. **Bề mặt rủi ro:** chỉ ghi vào thư mục tạm; so `~/.nsh` trước và sau.

**Xong khi:** `tests/fit/real.test.mjs` xanh với `nsh` thật.

## 5. Xong khi

- Bốn bước xong, `npm test` xanh, review chéo `gpt-6.2-sol` không còn P1.

## Review plan (`gpt-6.2-sol`, 30/12/2026: 2 P1, 11 P2, 1 P3)

| Mục | Quyết |
|---|---|
| P1 nút nằm trên nếp gập không ai bắt | Nhận: luật `on_fold`. Đã thử trên NSH thật: `count`, `layout("role:button >> nth=0")` cho khung từng nút, khoảng 0,1 ms một nút |
| P1 `kinds` phải có ở cả `inspect` và `project` | Nhận |
| P2 Android gập | Nhận: hướng dẫn xem tay, ghi rõ app không biết nếp gập |
| P2 thẻ đồng hồ từ thư viện | Nhận bằng hướng dẫn; `fit` chỉ đọc `nsh.json` |
| P2 test đổi nếp gập mà không đổi cỡ | Bỏ lời hứa chạy lại; ghi rõ là không đo |
| P2 NSH cũ, cỡ không đo được | Nhận: vào `left` |
| P2 màn đứng ở hệ desktop thứ hai | Giữ: cùng luật ba cỡ đầu đang có |
| P2 lên bản giữa `before` và `after` | Sửa lời: cỡ mới có hiệu lực từ `before` kế tiếp |
| P2 khoá lỗi trùng giữa điện thoại và đồng hồ | Nhận: khoá `watch` |
| P2 test chung qua link | Nhận bằng hướng dẫn |
| P2 `tests: null` làm mất kết quả | Nhận: lỗi có sẵn, sửa luôn |
| P2 một app mẫu cho mọi máy | Nhận: hai `nsh.json` |
| P2 màn phóng 200 % | Nhận bằng hướng dẫn |
| P3 HOME tạm | Nhận: bỏ hai biến môi trường |

Lề an toàn của iPhone Duo chưa ai công bố: dùng số của iPad, không ghi thành lời trong hướng dẫn.

## Review code (`gpt-6.2-sol`, 30/12/2026: 0 P1, 5 P2, 2 P3, nhận hết)

- Nút mới bấm được mà hình không đổi: khoá chống trùng của mỗi màn gồm cả khung của nút.
- Cửa sổ do test đặt đúng 951x669 mà không có nếp gập không được tính là đã đo màn gập.
- Lượt chạy lại ở cỡ của test chỉ có nếp gập của chính test.
- Vùng cuộn dọc có thứ quá rộng bên trong vẫn được xét; NSH không cho biết hướng cuộn nên suy ra từ nội dung vượt bề nào.
- Thẻ đồng hồ chỉ tính khi nằm ngay trong `application`, không nằm trong ghi chú hay trong `service`.
- Nút lấp đầy khung bọc nó thì nêu tên nút.
- Hai nền tảng trùng một cỡ thì tên cỡ ghi kèm nền tảng.

## Đo được

NSH 0.11.1 thật, HOME tạm: `tests/fit/real.test.mjs` 3/3, mỗi lỗi cài sẵn nêu đúng một lần ở đúng cỡ. App có cả `ios` và `android` đo ở 19 cỡ thay vì 14, khoảng 0,9 giây với hai test. Chưa ai xem trên máy gập, đồng hồ hay kiosk thật.
