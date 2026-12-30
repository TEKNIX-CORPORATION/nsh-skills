# Chuyển động ở mọi màn, và không trễ khung nào

Trạng thái: đang làm, 30/12/2026. Đã qua một lượt review plan (mục 6) và mười một lượt review code (mục 7, 9 đến 16, 18, 19); lượt cuối không còn P1. Luật `arrives_still` chỉ nhắc, không làm `verify` trượt (anh chốt 30/12/2026, mục 17). Bộ đọc trace theo một luật duy nhất: test nào theo dõi được trọn vẹn mới sinh kết luận, hai ống lệch nhau thì cả file không tính (mục 15).

## 1. Mục tiêu

- **Không trễ khung:** app làm ra từ skill không trễ khung nào ở tần số thật của màn (anh chốt 30/12/2026). Màn 120 Hz là 8,3 ms, 60 Hz là 16,7 ms, máy tự hạ tần số thì theo mức đã hạ.
- **Màn nào cũng có animation**, ưu tiên thêm ảnh và video (anh chốt 30/12/2026).
- Máy bắt được phần nào thì máy bắt; phần còn lại nằm trong bảng agent phải điền trước khi viết code.

**Ngoài phạm vi:** luật chống giao diện kiểu AI và các bộ giao diện dựng sẵn (chờ anh chốt); sinh ảnh hay video bằng model; đo khung trên điện thoại thật; đo khung trong `verify` (chạy ẩn không vẽ khung nào).

**Giả định em thêm:**

- "Màn có animation" nghĩa là **nội dung mới hiện ra thì có chuyển động**. Vòng xoay, nhịp mờ của khung chờ, hiệu ứng rê và nhấn chưa tính. Các thay đổi khác (chọn tab, kéo, xoá) theo bảng "Motion inventory (required)" của NSH.
- Gõ chữ, cuộn và đổi cỡ cửa sổ không bị bắt phải có chuyển động: đó là việc làm liên tục, thêm chuyển động là chậm tay người dùng.
- Ảnh và video là ưu tiên, không phải lỗi: màn số liệu hay form ghi "none" kèm lý do là đủ.
- App có sẵn không bị bắt dọn: chỗ đứng yên từ trước khi làm được ghi là có từ trước, như các luật khác.

## 2. Phương án đã tìm (30/12/2026)

**Bắt nội dung hiện ra mà không có gì chuyển động:**

| Phương án | Mới nhất | Điểm mạnh | Điểm yếu |
|---|---|---|---|
| **A. Chạy test của app thêm một lượt với `nsh test --trace`** | NSH 0.11.1, thử 30/12 | Thấy chuyển động thật: thời lượng, vòng lặp, chuyển màn, dialog; không cần biết màn nằm ở file nào | Chữ của trace là chữ debug, có thể đổi khi NSH lên bản |
| B. `audit` đọc code, từ file của màn đi theo import | có sẵn | Nhanh | Review tìm ra 6 lỗ: một file nhiều màn, file xuất lại, symlink, khối có chuyển động mà màn không dùng, style thay cho class, chuyển động chỉ khi nhấn |
| C. `app.workCounts()` trong test | NSH 0.11.1 | API công khai | Không đếm animation |
| D. So `layoutTree()` hai thời điểm | có sẵn | API công khai | Độ mờ và `transform` không nằm trong đó |

**Chốt A.** Rủi ro chữ đổi được chặn bằng một app thăm dò nhỏ chạy cùng lượt: nó có một lần hiện ra có chuyển động và một lần không; đọc nó không ra đúng như vậy thì ghi "chưa xem được chuyển động", không báo lỗi nào.

Đã thử: trace giống nhau từng byte giữa các lượt; 8 file chạy cùng lúc mất 0,9 giây; `--trace` không đi chung với `--reporter json`, nên phải là lượt riêng.

**Đo trễ khung:**

| Phương án | Mới nhất | Điểm mạnh | Điểm yếu |
|---|---|---|---|
| **A. Khoảng cách giữa các khung của `requestAnimationFrame`**, tính mili giây trễ mỗi giây như [Apple](https://developer.apple.com/documentation/xcode/understanding-hitches-in-your-app) | thử 30/12 | Theo tần số thật; thấy cả việc 20 ms mỗi giây một lần | Chỉ thấy phần code của app |
| B. `dropped` của `perfStats()` | NSH 0.11.1 | Có sẵn | Bằng 0 cả khi app tụt còn 60 khung trên màn 120 Hz |
| C. `fps` so với `refreshRate` | NSH 0.11.1 | Có sẵn | App đứng yên thì `fps` thấp |
| D. [JankStats](https://developer.android.com/topic/performance/jankstats), [FrameTimeline](https://perfetto.dev/docs/data-sources/frametimeline), Instruments | 2026 | Số của hệ thống | Mỗi hệ một công cụ, nằm ngoài app |

**Chốt A, B đứng cạnh cho phần vẽ native.** Số đo trên M4 Pro, 120 Hz, mỗi lượt 2,5 giây, vòng đo chạy suốt:

| Ca | Khung trễ mỗi lượt | ms trễ mỗi giây |
|---|---|---|
| App rảnh, 4 lượt | 0, 1, 1, 1 | 0, 5, 5, 5 |
| Animation native, 4 lượt | 5, 8, 0, 0 | 31, 30, 0, 0 |
| Một việc 9 ms | 0 | 0 |
| Mỗi giây một việc 20 ms | 3 | 20 |
| 12 ms code mỗi khung | 149 | 500 |
| 1.500 chữ đổi mỗi khung | gần hết | 593 |

- Một khung bằng trung vị khoảng cách lúc app rảnh, đo khi vòng đo đang chạy: 8,33 ms, khớp 120 Hz máy báo.
- Máy tự gây trễ lẻ tẻ, có khi hai lượt liền. Vì vậy **làm cùng một việc ba lượt, lấy lượt tốt nhất, và lượt đó phải là 0 khung trễ**. Lỗi của app thì lượt nào cũng có.

## 3. Cổng và adapter

| Interface (lõi) | Adapter | Đổi gì trong hợp đồng | Chọn theo |
|---|---|---|---|
| `Fit.measure` (có sẵn) | `local-fit` | Nhận `motion: true`, trả thêm `motion: { test, whole, cases: { name, whole, steps: { step, nth, arrivals: { texts, shown, moving }[] }[] }[] }[] \| null`. `null` là không đọc được gì; `whole: false` là file hay test chưa tới cuối. Lõi không biết chữ "trace" | composition |

Lõi giữ luật (thế nào là "nội dung mới", bước nào không tính); adapter giữ cách đọc chữ của NSH.

## 4. Các bước

### Bước 1. Thử nhỏ: xong (mục 2).

### Bước 2. Luật `arrives_still` trong `fit`

- Adapter chạy app thăm dò trước, rồi mỗi file test một lượt `nsh test <bản chép> --trace --jobs 1`, tối đa 8 lượt cùng lúc, ở cỡ thường của hệ đầu tiên trừ khi test tự đặt cỡ, `reducedMotion: false`.
- **Lượt con chết cùng worker** (`lib/follow.mjs`): mỗi lượt là một nhóm tiến trình riêng, trong nhóm có một shell chờ ở ống mà chỉ worker giữ đầu kia. Worker mất, dù bị `kill -9`, thì ống đóng và cả nhóm bị giết ngay. Vì vậy khoá của `verify` không cần biết các lượt này.
- **Đọc theo dòng chảy:** kết quả đọc tới đâu bỏ tới đó, không có file tạm, không giữ cả trace trong bộ nhớ; quá 256 MB thì dừng lượt.
- Máy không khoá được quyền ghi (Windows, Linux) thì không có lượt này, ghi `not_seen`: hàng chục lượt nhỏ sẽ đè `last-failed.json` của người dùng.
- Trace không nói đang ở test nào, app nào. Harness của bản chép tự ghi các dòng mốc xen vào giữa: tên test, app số mấy, bước số mấy bắt đầu và kết thúc, bước đó thuộc test hay thuộc phần dọn dẹp (`afterEach`, `beforeAll`). Với mỗi bước, adapter đưa ra: chữ nào mới hiện, bao nhiêu chữ đang có, bao nhiêu chữ mới có chuyển động.
- **Hai ống riêng.** `nsh test` in khung ra stdout; dòng mốc của harness, log của app và dòng `perf commit: … N mount items …` ra stderr. Bộ đọc không tin thứ tự giữa hai ống: ống nào tới trước cũng ra cùng kết quả.
- **Khung nằm giữa hai mốc nào** thì theo `perf commit`: dòng đó được in đúng lúc app vẽ, trên cùng ống với các mốc, nên trước một mốc có bấy nhiêu dòng thì có bấy nhiêu khung. NSH giữ lại khung của app mà không ai gọi tới; vì vậy ở mỗi mốc harness hỏi `workCounts()` của mọi app đang mở, câu hỏi đó làm NSH in hết ra. Số mục của các khung phải khớp số mục mà các dòng đã nói, sai là cả file không tính.
- **Khung của app nào** thì không đoán. Mỗi mốc kèm số lần vẽ của từng app ngay trước khi ghi mốc (`drew`), và ngay sau đó nếu số ấy đã đổi (`since`). Khung giữa hai mốc chỉ được nhận khi đúng một app có thể đã vẽ và chỉ một bước đang chạy. Hai app cùng vẽ, hay hai bước chồng nhau, thì cả test đó tính là chưa xem trọn và không bước nào của nó được kể; test sau còn dùng app đã mất khung cũng vậy.
- **Mốc bắt đầu bước được ghi trước mỗi lần gọi.** Câu hỏi trả lời ngay (`layout`, `texts`) hay lời gọi ném lỗi ngay thì mốc đó rút lại thành chỗ đếm (`asked`): không phải bước, nhưng vẫn ngăn khung trước nó với khung sau nó.
- **Đọc chặt:** giữa một khung có dòng nào không phải một mục trọn từ đầu tới cuối (`{ … }` hay `( … )`), khung có nhiều hay ít mục hơn nó nói, khung thừa, khung thiếu, mốc hỏng, NSH báo test quá giờ, code của test cũ còn chạy: không biết lệch từ đâu nên cả file không tính.
- **Bước chỉ chốt khi app đó sang bước khác hoặc đóng.** Chuyển động bắt đầu trễ sau khi test xong vẫn tính cho bước cuối; chữ mới hiện sau khi test xong thì không, vì lúc có lúc không.
- **Nhãn bước:** harness kể trọn selector, bộ đọc đếm và so theo cả selector; tên để đọc thì cắt còn 60 dấu kèm mã của phần đầy đủ.
- "Có chuyển động": animation với thời lượng trên 0 hay lò xo, không phải vòng lặp, và phải gắn vào chính chữ mới hay khung quanh nó; `LayoutAnimation`; màn mới của `NavStack`; dialog có hiệu ứng mở, hay đóng và để lộ nội dung bên dưới trong cùng cửa sổ (dialog khác mở ra đúng lúc đó thì tự nó phải có chuyển động); video đã phát trong cùng khối vừa hiện ra. Đã chuyển động thì vẫn tính, dù animation hay video được gỡ khi xong; animation gắn vào khối mà chưa chạy đã bị gỡ thì không tính. Animation bị dừng (`StopAnimation`, hay giá trị bị đặt lại bằng `Set`) thì không còn tính cho những gì hiện ra sau đó. Dialog đã gỡ khỏi cây thì những gì tới sau đó phải tự có chuyển động.
- Lõi: nội dung mới là từ 3 chữ mới trở lên và ít nhất một phần ba số chữ đang có. Bước gõ, cuộn, đổi cỡ, đổi môi trường không tính.
- **So trước / sau theo chữ, không theo thứ tự.** Một chỗ đứng yên được nhớ bằng bước (file, tên test đầy đủ, nguyên văn bước, lần thứ mấy) và những chữ của nó. Cùng bước đó, giống từ nửa số chữ trở lên là chỗ cũ, coi mọi con số là như nhau (giờ, ngày). Mọi cặp được xếp chung một hạng: giống nhau nhất thì ghép trước, bằng nhau thì cặp giống cả con số thắng, không theo thứ tự hiện ra. Chữ dài được cắt còn 80 dấu kèm mã của cả đoạn: phần chữ cái không phụ thuộc con số, phần chữ số thì có, nên hai cách so đều dùng được. Ở test khác thì phải giống hệt, kể cả con số.
- **Lượt `before` ghi những gì đã xem được, không ghi những gì thiếu:** dấu "có xem chuyển động", từng bước đã xem, test và file đã xem trọn, test dừng sớm. Lượt `after` chỉ báo khi có căn cứ:

| `before` biết gì về chỗ đang đứng yên | `after` làm gì |
|---|---|
| Không có `before` nào | Báo như mọi luật khác (`compared: false`) |
| Có `before`, không có dấu "có xem chuyển động" | Không báo, `not_compared` |
| Đã xem đúng bước đó | So chữ, như trên |
| Test hoặc file đã xem trọn mà chưa có bước này | Báo, kèm câu "chưa ai xem chỗ này trước đó"; riêng khi đúng những chữ ấy đã đứng yên ở chỗ khác thì không báo |
| Test dừng sớm, file không chạy được | Không báo, đếm vào `motion_not_compared` |

- Ghi chú `nsh-app: allow arrives_still because …` ngay trên một `test(…)` làm test đó không được nhắc nữa. Không ai phải viết nó (mục 17). Bản chép đánh dấu ngay sau chữ `test`, nên không lan sang test trùng tên ở `describe` khác.

**Ca biên bắt buộc:**

- Chạy: hết giờ, quá nhiều chữ, NSH cũ không có `--trace`, tiến trình bị huỷ → `motion: null` hoặc `whole: false` cho đúng file đó, phần đã đọc và phần đo cỡ màn vẫn dùng được (lỗi một phần không xoá kết quả đã có).
- Đọc: chữ của trace đổi (app thăm dò sai) → không báo lỗi nào; trace cụt giữa dòng; chữ trong app giống hệt một dòng của trace.
- App: test cho hệ khác hay mở với `reducedMotion: true` không tính; một bước vẽ làm nhiều đợt (dữ liệu tới sau) tính từng đợt; app mở lại thì đếm lại từ đầu; hai app mở cùng lúc; test hỏng giữa chừng vẫn giữ các bước đã qua; app thiếu mạng thật (`network: "live"`) không gọi mạng thêm lần nữa.
- `before` rồi `after`: chỗ đứng yên từ trước không bị tính; gỡ chuyển động khỏi khối chung thì bị tính; đổi tên test, bật lại test bị bỏ qua, thêm test cho màn cũ; một bước có hai lần hiện ra hay mở hai cửa sổ.
- Ghép khung với mốc: xem danh sách đầy đủ ở mục 14 và 15.
- Test, `beforeEach` hay `afterEach` quá giờ, hoặc để lại code còn chạy: cả file không tính. `beforeEach` hỏng thì test không bắt đầu, và những gì nó đã vẽ không thuộc test nào.
- Race: worker bị giết giữa chừng → mọi lượt con chết theo trong chớp mắt, khoá nhả đúng lúc; ghi khoá lỗi (đầy đĩa) → lệnh vừa mở bị kết thúc rồi mới báo lỗi; `last-failed.json` của người dùng không lượt nào ghi được; bị giết ngay lúc tạo thư mục tạm → lượt sau biết đường dẫn mà dọn.
- Đĩa và giờ: lượt nào in không dứt thì bị dừng, phần đã đọc trọn vẫn dùng, không ghi gì ra đĩa; lượt nào bị dừng (hết giờ, quá nhiều chữ, bị giết) thì file đó luôn là chưa xem trọn; bản chép chỉ được ghi ngay trước lượt của nó, và chép xong mà hết giờ thì không mở lượt.
- Idempotency: chạy lại ra cùng kết quả, đã thử. Dữ liệu đã xoá: không áp dụng, chỉ đọc.

**Giới hạn chấp nhận** (luật này là phép đoán theo kinh nghiệm, không phải chứng minh; sót một chỗ thì cũng như trước khi có luật):

- App cố tình in ra stdout dòng giống hệt một mục của trace: ca đó mất, không báo sai.
- Video không tải được vẫn tính là chuyển động: trace không nói video phát được hay không, và coi là đứng yên thì đổ oan cho video đã phát xong rồi được gỡ.
- Hai app cùng vẽ giữa hai mốc, hay hai bước chạy chồng nhau: test đó, và các test sau còn dùng app đó, tính là chưa xem trọn. App thật đo được: 4 trên 155 test có hai app cùng vẽ, 0 trên 2.092 bước chồng nhau.
- Một chỗ không theo dõi được trong test thì mọi bước của test đó không được kể, kể cả bước trước chỗ ấy. Hai ống lệch nhau thì cả file không được kể. Luật bỏ sót nhiều hơn, đổi lại không đổ oan và không ghi “đã xem trọn” khi có mất.
- Thứ hiện ra rồi biến mất ngay trong cùng một bước: không được kể. Biến mất sau khi test xong thì vẫn được kể.
- Animation tự chạy hết thì trace không nói. Khối tới sau, trong cùng bước, gắn vào đúng giá trị đã chạy xong thì vẫn được tính là có chuyển động. Sang bước sau thì tính theo việc bước trước có chờ hay không (mục 16).
- Thứ hiện ra dưới mép cửa sổ vẫn được kể: ở cửa sổ cao hơn thì người dùng thấy nó. Hướng dẫn nói rõ điều này.
- Test hẹn giờ rồi kết thúc, và giờ hẹn đó bấm vào app dùng chung khi test sau đang chạy: bước ấy bị ghi cho test sau. NSH không cho biết hàm hẹn giờ của ai, và một test như vậy tự nó đã sai. Chỗ đứng yên được kể vẫn có thật, chỉ sai tên test.
- Chú thích miễn nhắc đứng trên một `test` bọc lại trong file dùng chung rồi import vào: lượt xem chuyển động của file đó hỏng, ghi `not_seen`. Phần đo cỡ màn không đổi.
- Test kết thúc mà không chờ một bước của mình: bước đó và test đó tính là chưa xem trọn.
- Khối đã có sẵn trong cây và chỉ được bật lên bằng `opacity` hay class: không thấy, vì không có chữ nào mới. NSH và kit gỡ khối ra khỏi cây khi ẩn (`If`).
- Cùng một bước mà màn cũ biến mất, màn khác thế chỗ và chỉ khác con số: coi là màn cũ. Sửa quá nửa số chữ của một chỗ vốn đứng yên: chỗ đó tính là mới.
- Ghép chỗ cũ với chỗ mới theo cặp giống nhau nhất trước, không tìm cách ghép tối ưu cho cả bước. Muốn lệch thì phải có hai chỗ đứng yên cùng bước, chung nửa số chữ, và cả hai cùng bị sửa.
- Tiến trình mà test cố tình tách khỏi nhóm (`detached`) sống lâu hơn worker, như với `nsh test` chạy tay.
- Hạn giờ của lượt con do worker canh nên có thể trễ vài trăm mili giây khi worker đang chép file; trần 256 MB đếm theo ký tự, chữ nhiều byte thì thực tế cao hơn.

**Luật này chỉ nhắc** (mục 17): chỗ đứng yên không làm `verify` khác `clean`, và agent không phải sửa, chứng minh hay lách.

**Mức của lỗi:** treo, crash, tiến trình sót, mất kết quả đo cỡ màn, ghi vào file của người dùng, luật khác đậu hay trượt sai, một lời nhắc làm `verify` không `clean` → P1. Lời nhắc sai, sót hay ghi nhầm test → P3.

**Bề mặt rủi ro:** chữ trong app của người dùng đi vào câu báo lỗi (đã có giới hạn độ dài như `fit`); bản chép nằm trong thư mục riêng của lượt chạy và bị xoá sau đó như hiện nay. Không mạng mới, không dữ liệu cá nhân mới.

**Xong khi:** mỗi ca trên một test trong `tests/core/fit.test.mjs` hay `tests/adapters/fit.test.mjs`; `tests/fit/real.test.mjs` xanh với NSH thật.

### Bước 3. Kit

- `Enter`: nội dung lên 8 điểm và hiện dần; `index` cho danh sách vào thành làn sóng, chỉ 12 dòng đầu; chạy một lần khi được tạo. Quay lại màn cũ là chuyển động của `NavStack`, không chạy lại.
- `Media`: ảnh hoặc video trong khung có tỉ lệ cố định; video tắt tiếng, lặp, có ảnh chờ, dừng khi app xuống nền, khi `active` là false và với người xin ít chuyển động.
- `DataState` là một khung duy nhất cho mọi trạng thái; dữ liệu nằm thẳng trong khung và khung tự chạy chuyển động khi dữ liệu tới. Nút "thử lại" trong thông báo giữ focus khi dữ liệu thành trống rồi có lại.

**Ca biên bắt buộc:** ít chuyển động; ảnh lỗi, video lỗi, cả ảnh chờ cũng lỗi → nền màu; app xuống nền rồi trở lại; danh sách 1.000 dòng; ảnh thiếu `alt`; tải lại dữ liệu không diễn lại hiệu ứng; app có kit cũ mà `index.ts` chưa xuất khối mới → `kit` nói rõ thiếu gì. Huỷ, mất job: không áp dụng, khối chỉ vẽ.

**Bề mặt rủi ro:** địa chỉ ảnh, video do app đưa vào; khối không tải ở đâu khác và không ghi địa chỉ ra log.

**Xong khi:** `tests/kit` xanh trên cả hai thư viện gốc với `nsh` thật.

### Bước 4. Hướng dẫn

- `design.md`: mục "Motion" thêm luật "what arrives, moves", bảng chọn chuyển động, `frameRate` cho animation và `animationFrameRate` cho keyframe trong style; mục mới "Pictures and video"; bảng "Before the code" bỏ "None" ở cột chuyển động, thêm cột "Picture or video".
- `performance.md`: hai số mới `late frames` và `hitch`, đoạn code đo, cách làm ba lượt; Normal cần lượt tốt nhất là 0 khung trễ và `dropped` 0. `dropped` chỉ nhớ 120 khung cuối nên ghi mức cao nhất của mỗi lượt.

**Ca biên bắt buộc:** đo một khung khi app đang bận → nhịp chậm hơn tần số máy báo thì không nhận, đo lại tới khi app theo kịp một lần; đổi ca thì đếm lại, bỏ giây đầu; cửa sổ chuyển sang màn có tần số khác → đo lại một khung; app ở nền hoặc chạy ẩn không có khung → ghi "–" và nói là chưa đo, không ghi 0; tắt panel thì vòng đo dừng.

**Bề mặt rủi ro:** không, code đo chỉ chạy trong bản dev.

**Xong khi:** `tests/core/content.test.mjs` xanh với test mới; đoạn code chép từ trang chạy được trên NSH thật.

### Bước 5. Chạy thật

Một agent `claude-sonnet-5-6` nhận đề không nhắc tới chuyển động, ảnh hay hiệu năng. **Ca biên:** agent tự thêm chuyển động vô nghĩa hay ảnh trang trí để qua luật → em xem ảnh chụp. **Bề mặt rủi ro:** không, app thử trong thư mục tạm. **Xong khi:** mọi màn nó làm có chuyển động, có ảnh hay hình vẽ đúng chỗ hoặc lý do không có, `verify` sạch, Normal không trễ khung.

## 5. Xong khi

Năm bước xong, `npm test` xanh, review chéo `gpt-6.2-sol` không còn P1.

## 6. Review plan (`gpt-6.2-sol`, 3 P1, 14 P2, 1 P3)

| Lỗi | Xử lý |
|---|---|
| P1: số đo dùng `refreshRate`, plan lại dùng trung vị lúc rảnh | Đã thử lại bằng trung vị, bảng ở mục 2 là số mới |
| P1: mức 5 ms mỗi giây và 1 % vẫn cho lọt khung trễ | Đổi thành 0 khung trễ ở lượt tốt nhất trong ba |
| P1: sai tên cổng, thiếu thay đổi hợp đồng | Bỏ luật đọc code; bảng cổng ghi thay đổi của `Fit.measure` |
| P2: thế nào là một màn, file xuất lại, symlink, khối không dùng, style và class, luật nào thoả luật nào (6 lỗi) | Không còn: đo chuyển động thật, không đọc file |
| P2: `moved_by_code` nhầm việc một lần với vòng lặp | Bỏ luật này; số đo khung trễ bắt được hậu quả |
| P2: phạm vi màn đang sửa | `before` giữ lỗi cũ; gỡ chuyển động khỏi khối chung là lỗi mới |
| P2: bộ đọc in `null` hoặc `[]` khi lỗi | Sửa trong `ast-grep`, có test |
| P2: kit cũ và mới lẫn nhau | `kit` nói `index.ts` thiếu gì |
| P2: ảnh lỗi; `Enter` khi quay lại | Ghi vào bước 3 |
| P2: chữ của luật và máy bắt khác nhau | Một câu cho cả hai: nội dung mới hiện ra thì có chuyển động |
| P2: đi thử với `--headless` không có khung; đếm lại giữa các ca | Ghi vào bước 4 |
| P3: `animationFrameRate` | Ghi vào bước 4 |

## 7. Review code lượt 1 (`gpt-6.2-sol`, 4 P1, 13 P2, 2 P3)

| Lỗi | Xử lý |
|---|---|
| P1: các lượt trace chạy song song đè `last-failed.json` của người dùng ở máy không khoá được quyền ghi | Cất lại mỗi 25 ms trong lúc chạy, chỉ trả lại khi file là của lượt mình. Máy Mac khoá quyền ghi nên không có ca này |
| P1: huỷ worker, khoá nhả khi vài lượt trace còn sống | Một tiến trình duy nhất đứng trên mọi lượt, kết thúc sau lượt cuối |
| P1: lỗi ở phần chuyển động làm mất kết quả đo cỡ | Bắt lỗi riêng, trả `motion: null` kèm số đo cỡ |
| P1: khoá so trước / sau trùng nhau giữa hai file test | Khoá gồm file, test, bước, lần thứ mấy |
| P2: hết giờ vẫn mở lượt mới; file không đọc được vẫn tính là đã xem; khối bị cắt dở | Hết giờ không mở thêm; từng file có `whole`; khối thiếu dòng thì bỏ cả test đó |
| P2: bước `before` chưa tới bị coi là đứng yên mới | `before` ghi bước đã tới của test dừng sớm; phần không so được báo ở `motion_not_compared` |
| P2: lần `open` bị loại làm dừng cả test | Chạy đúng như app viết, chỉ không tính |
| P2: lẫn cửa sổ, lẫn app, nhãn lặp, chuyển động chỗ khác, video đang dừng, node chữ dùng lại (5 lỗi) | Viết lại bộ đọc theo cây node và dòng mốc |
| P2: ngoại lệ làm im cả file | Chỉ cho test ngay dưới ghi chú |
| P2: `frames.ts` có thể chạy hai vòng, giữ mọi khung | Viết lại, chạy thử đúng đoạn code trên trang bằng test |
| P2: `Media` giữ trạng thái giữa các lần tải | Mỗi lần tải một trạng thái riêng; chạy clip thật trên macOS |
| P2: `DataState` diễn lại khi nguồn bỏ giá trị | Giữ hành vi, sửa lời: nội dung đã mất rồi hiện lại là nội dung mới, và luật đòi nó có chuyển động. Tải lại mà giá trị còn thì không diễn lại, có test |
| P2: `ast-grep` lỗi mà có kết quả vẫn nhận | Mã thoát khác 0 là hỏng |
| P3: đếm lại request giữa ca; ký tự điều khiển, nhãn quá dài | Giây thứ hai chỉ đếm lại khung; lọc ký tự, cắt ngắn |

## 8. Chạy thật

- **Agent `claude-sonnet-5-6`** (13 phút): màn nào cũng có chuyển động, tự vẽ 9 hình cây, `verify` sạch. Hai chỗ yếu, đã sửa trong hướng dẫn: `NavPage` tự tô xám của hệ thống nên phải có `class="bg-background"`; agent bỏ panel hiệu năng vì coi là gợi ý, nay ghi rõ là phần phải có.
- **App desktop thật** (bản sao, 14 file test, 160 test): lần đầu cả lượt chuyển động mất trắng, vì app thăm dò đi chung nhóm với 12 file và nhóm đó quá 4 phút. Sau khi mỗi file chạy một lượt riêng: đọc được trọn 14 file, cả lượt `fit` từ 494 giây còn 336 giây, báo đúng một chỗ, và chỗ đó đứng yên thật (dải thông báo trên màn Sản phẩm).
- **Cùng app đó sau lượt review 2:** luật chặt hơn làm lộ ra 16 test chưa xem trọn. Hai nguyên nhân: test viết cho cửa sổ hẹp bị ép về cỡ thường nên hỏng, và hai bước cùng lúc của một app bị coi là không đọc được. Sửa cả hai: 155 trên 155 test xem trọn, `motion: seen`, vẫn đúng một chỗ đó, 354 giây.
- **Cùng app đó sau lượt review 3:** bộ đọc chặt lúc đầu chỉ xem trọn 139 trên 155 test. Lưu nguyên trace (109 MB) ra đọc thì thấy ba nguyên nhân: Escape đóng dialog có nhãn `back`; `perf …` và dòng mốc chen vào giữa khung, 8 lần giữa một dòng; test mở nhiều app cùng nhãn. Sửa cả ba: 155 trên 155 test xem trọn, `motion: seen`, vẫn đúng một chỗ đó, 344 giây.
- **Cùng app đó sau lượt review 4:** 341 giây, vẫn đúng một chỗ đó, nhưng chỉ 154 trên 155 test xem trọn. Lúc đó máy đang chạy một lượt review song song và stderr tới trễ. Đây là lý do thứ hai để thiết kế lại bộ đọc.
- **Cùng app đó với bộ đọc mới (sau lượt review 5):** 338 giây trong lúc máy cũng đang chạy bộ test và thử phá code, 14 trên 14 file và 155 trên 155 test xem trọn, `motion: seen`, vẫn đúng một chỗ đó.
- **Cùng app đó với bộ đọc đếm theo app (sau lượt review 6):** hai lượt, mỗi lượt 14 trên 14 file; 155 trên 155 test xem trọn, `motion: seen`, vẫn đúng một chỗ đó. Riêng lượt soi chuyển động mất khoảng 4 phút. Đọc lại dữ liệu thô bằng bốn cách xen hai ống ra cùng một kết quả; coi hai lượt là "trước" và "sau" theo cả hai chiều: 0 chỗ bị đổ oan. Phá code 70 chỗ, mỗi lần một chỗ: test bắt được tất cả, trừ một chỗ chỉ để khỏi hỏi lại app đã đóng.

## 9. Review code lượt 2 (`gpt-6.2-sol`, chỉ phần sửa: 9 P1, 9 P2, 1 P3)

Hai lượt liền ra P1 mới ở cùng phần chuyển động, nên phần đó được liệt kê lại hết ca biên và sửa thiết kế (mục 4, bước 2), không vá từng lỗi.

| Lỗi | Xử lý |
|---|---|
| P1: máy không khoá được quyền ghi vẫn có thể mất `last-failed.json` | Máy đó không có lượt chuyển động, ghi `not_seen`; bỏ việc canh file mỗi 25 ms |
| P1: giết worker thì tiến trình trung gian chết theo, bỏ lại lượt trace; quyền ghi chỉ khoá một lần lúc đầu | Bỏ `follow.mjs`. Adapter tự mở từng lượt, khoá quyền ghi riêng cho từng lượt, khoá của `verify` nhớ mọi tiến trình con còn sống |
| P1: test không đọc được vẫn tính là đã xem | Test bị lạc dấu tính là chưa xem trọn, file vào `motion_missed`; các bước từ chỗ lạc trở đi không ghi là đã xem |
| P1: test quá giờ kết thúc muộn, đóng nhầm test sau | Mọi test sau nó trong file tính là chưa xem trọn |
| P1: khoá trùng (`panel1` / `panel2`, hai cửa sổ trong một bước) | Giữ nguyên văn bước, thêm lần hiện ra thứ mấy |
| P1: test sau quá giờ xoá luôn bằng chứng của test trước | `before` ghi từng bước đã xem |
| P1: ngoại lệ lan sang test trùng tên | Dấu gắn vào tên của đúng test đó trong bản chép |
| P1: video ở khối bên cạnh che khối đứng yên | Chỉ tính khi video nằm trong cùng khối vừa hiện ra |
| P2: trace quá dài vẫn ghi đầy đĩa; bản chép ghi trước khi xem giờ | Xem cỡ file mỗi 100 ms, quá 64 MB thì dừng lượt; bản chép ghi ngay trước lượt của nó |
| P2: dòng cuối bị cắt; test bị bỏ qua che lỗi tải file | Chỉ đọc dòng trọn; cần mã thoát 0 |
| P2: đổi tên test, thêm test cho màn cũ bị coi là lỗi mới | Đúng những chữ đã đứng yên trước đó thì không báo; còn lại báo kèm câu "chưa test nào mở chỗ này lúc bắt đầu". Vẫn báo, vì màn mới có test mới chính là chỗ luật cần bắt |
| P2: bản cũ của skill ghi `before`, bản mới chạy `after` | Không nhận: khi không còn ghi chú để so, mọi luật đều báo hết và trả `compared: false`, luật này theo đúng như vậy. Ghi chú có mà thiếu dấu chuyển động thì không báo |
| P2: chữ bị gỡ ở cửa sổ này xoá chữ mới ở cửa sổ khác; bước sau sửa bằng chứng của bước trước; `"\n"` tính là chữ | Chỉ khớp trong cùng cửa sổ và cùng chỗ; chốt kết quả trước khi bước sau vẽ; giải mã trước khi xét |
| P2: `Media` bỏ qua ảnh import cùng địa chỉ | So cả kích thước và các mật độ; thử bằng trace của NSH thật |
| P2: khung đầu sau khi màn nghỉ bị tính trễ | Một bộ đếm giờ phân biệt màn nghỉ với app bị treo; app treo 5 giây vẫn tính là trễ |
| P3: `follow.mjs` không chạy khi thư mục là symlink | Không còn tiến trình này |

## 10. Review code lượt 3 (`gpt-6.2-sol`, cả nhánh: 9 P1, 7 P2, 3 P3)

Ba lượt liền ra P1 ở đọc trace và tiến trình con, nên hai phần này được thiết kế lại lần nữa từ gốc. Trước khi viết đã thử trên NSH thật: 2.197 khung của app thật, nhãn đầy đủ luôn có ở đầu khung; app của test đã xong không in khung nào nữa. Viết xong thì chạy lại app thật và lộ ra ba chỗ mà bản giả không có (mục 8): nhãn `back`, dòng chen giữa khung, nhiều app cùng nhãn.

| Lỗi | Xử lý |
|---|---|
| P1: ghi khoá lỗi thì lệnh vừa mở vẫn chạy | `run` gắn đủ trình theo dõi trước, ghi khoá lỗi thì kết thúc lệnh rồi mới báo lỗi. Lỗi này có từ trên `main` |
| P1: giết worker thì không còn ai canh giờ cho lượt trace; bản skill cũ chiếm được khoá khi vài lượt còn sống | Lượt con chết cùng worker, nên không còn lượt nào sót. Bỏ `others` khỏi khoá, `lock.mjs` về như `main` |
| P1: đánh số sau khi lọc nên chỗ này nhận tên của chỗ khác; `Lesson 1` với `Lesson 4` bị coi là một | So theo chữ, như mục 4 |
| P1: hai app đổi khung cho nhau | Theo nhãn đầy đủ, rồi số hiệu node; không rõ thì bỏ ca |
| P1: bước chạy chồng bị hỏng xoá luôn bằng chứng | Test đi tới cuối thì mọi bước đều tính |
| P1: đóng dialog che nội dung đứng yên ở cửa sổ khác | Chỉ tính trong cùng cửa sổ |
| P1: chữ `\n` viết thật bị đọc thành xuống dòng | Giải mã mỗi dấu đúng một lần |
| P2: mở lượt sau hạn giờ; trần dung lượng vẫn ghi đầy đĩa | Hạn giờ tính trước khi viết mẫu thử, xem lại sau mỗi lần chép; đọc qua ống, không ghi đĩa |
| P2: log thụt đầu dòng; câu hỏi giữa lúc cuộn; `afterEach` tính cho test sau | Đọc chặt; câu hỏi không đổi tính chất của bước; bước dọn dẹp không thuộc test nào |
| P2: app trễ đều đặn bị coi là màn chậm | So với tần số máy báo |
| P2, P3: hướng dẫn mâu thuẫn (lượt đo khung chạy tay, ngoại lệ được phép); lý do ngắn bị lờ đi; thư mục tạm mồ côi | Sửa cả bốn |

## 11. Review code lượt 4 (`gpt-6.2-sol`, cả nhánh: 9 P1, 13 P2, 2 P3)

Phần tiến trình con không còn P1 mới. Phần đọc trace còn năm chỗ mà đọc lại trace thật (465.683 mục, 155 test) thì siết được, sửa xong vẫn đọc trọn 155 trên 155.

| Lỗi | Xử lý |
|---|---|
| P1: mốc chen giữa dòng đầu của khung làm test đóng sớm | Mốc gặp khi một dòng còn dở thì chờ tới sau khung đó |
| P1: log chen giữa một mục, nửa đầu vẫn được tính là một mục | Mục phải trọn từ đầu tới cuối |
| P1: `id:settings` nhận khung của `id:settings-advanced` | So tới hết selector. Vế hai (hai app khác trạng thái): giới hạn chấp nhận, ghi lại cho đúng |
| P1: bật khối có sẵn bằng `opacity` | Không nhận: giới hạn chấp nhận |
| P1: video không tải được vẫn tính là chuyển động | Video đã bị gỡ thì không tính |
| P1: đóng dialog che dialog mới đứng yên | Dialog mới phải tự có chuyển động |
| P1: khác con số vẫn khớp khi còn chữ giống y nguyên | Code đúng ý, câu trong plan sai: đã sửa câu |
| P1: hai đoạn dài giống nhau 80 dấu đầu bị coi là một | Thêm mã băm của cả đoạn |
| P1: `run()` treo khi máy không có `ps` | Hết thời gian chờ thì giết thẳng tiến trình con trực tiếp |
| P2: `beforeEach` hỏng, test quá giờ làm lẫn sang test sau | Harness báo lúc bắt đầu chuẩn bị một test; hỏng ở đó thì bỏ phần đã vẽ |
| P2: gỡ animation khi xong thì mất dấu | Giá trị đã gắn thì nhớ luôn |
| P2: lượt bị giết vẫn ghi là trọn | Luôn là chưa trọn |
| P2: hai cửa sổ giống hệt nhau chỉ nhớ một | Nhớ kèm số thứ tự |
| P2: đi thử trước khi hiệu chỉnh xong; đo bản release | Ghi rõ trong `performance.md` |
| P2: `DataState` làm con xếp dọc | Nội dung nằm thẳng trong khung của `DataState`, có test |
| P2: tiến trình tách nhóm, hạn giờ lệch, trần đếm theo ký tự, ghép tham lam | Không nhận: giới hạn chấp nhận |
| P2: `cancelAnimationFrame(undefined)` | Không nhận: `nsh check` của NSH nhận đoạn này, và đoạn này chỉ dùng trong app NSH |
| P3: thư mục tạm mồ côi khi bị giết lúc đang ghi dấu; tên mục "Motion inventory" | Sửa cả hai |

## 12. Review code lượt 5 (`gpt-6.2-sol`, chỉ phần sửa: 6 P1, 5 P2, 1 P3) và thiết kế lại bộ đọc

Hai lượt liền ra P1 mới ở cùng bộ đọc trace. Gốc chung là gộp hai ống làm một rồi gỡ các dòng ra khỏi nhau. Thiết kế mới (bước 2) đọc hai ống riêng và ghép bằng `perf commit`; phần gỡ, nối dòng đã xoá.

Đo trên dữ liệu thu từ app thật: đọc stdout trước, stderr trước hay xen nhau ra cùng một kết quả. Coi hai lượt chạy của cùng một bản app là "trước" và "sau" thì: một file chạy 16 lần, 240 cặp, 0 chỗ bị đổ oan; cả app 3 lượt, 6 cặp, khoảng 330 chỗ mỗi lượt, 0 chỗ bị đổ oan. Lấy thêm một lượt đo bằng bộ đọc trước đó vào so thì có 4 chỗ, đều ở một test có dữ liệu tới lúc sớm lúc muộn.

| Lỗi | Xử lý |
|---|---|
| P1: log chen giữa một mục, nửa đầu cộng log thành một mục | Hết đường xảy ra: log ở ống khác |
| P1: test đóng trước khi ghi nhận khung bị mất | Hết đường xảy ra: khung rách nằm đúng chỗ commit của nó |
| P1: `beforeEach` quá giờ, phần đã vẽ tính cho test sau | Harness nói phần chuẩn bị trước đó chưa xong; bỏ phần đó, các test sau trong file là chưa xem trọn |
| P1: video đã phát rồi được gỡ bị coi là đứng yên | Đã phát thì tính. Video hỏng vẫn được tính: giới hạn chấp nhận |
| P1: mã băm làm hỏng cách so coi mọi con số như nhau | Băm sau khi thay con số; mã chỉ có chữ cái |
| P1: thứ tự hiện ra thắng chỗ giống hệt | Cặp giống nhất trong cả bước ghép trước |
| P2: hai selector dài bị coi là một | Kể gần trọn selector |
| P2: animation đã tháo khỏi khối vẫn được tính | Chỉ tính khi đã chạy lúc còn gắn |
| P2: dialog đã đi vẫn được tính cho nội dung tới sau | Dialog gỡ khỏi cây là hết |
| P2: nút "thử lại" của `DataState` mất focus | Một khung duy nhất, có test bàn phím |
| P2: `dropped` quên khung rớt lúc đầu | Ghi mức cao nhất của mỗi lượt |
| P3: xoá thư mục trống của người khác trong `.nsh/fit` | Chỉ xoá thư mục có tên của một lượt chạy |

## 13. Review code lượt 6 (`gpt-6.2-sol`, chỉ phần sửa: 9 P1, 4 P2, 1 P3) và bộ đọc đếm theo app

Lại có P1 ở bộ đọc trace, nên lần này liệt kê hết ca biên rồi mới sửa. Gốc chung của các P1 ghép sai: khung của app không ai gọi bị NSH giữ lại, nên thứ tự khung khác thứ tự `perf commit`, và nhãn khung không đủ để biết khung của ai.

**Đo trên NSH 0.11.1 thật trước khi chọn cách mới:**

- `app.workCounts()` trả lời ngay, đếm riêng từng app, và hỏi nó thì mọi khung còn giữ được in ra. App bị đóng thì nó ném lỗi.
- Bản đầu của cách mới cộng `mountItems` rồi so với tổng số mục đã in: đúng trên app thử nhỏ, **sai trên app thật** (10 trên 14 file mất). NSH đếm trước khi gộp các mục trùng của một lượt vẽ phải xếp bố cục hai lần; có khi in nhiều hơn số đếm. Bỏ hẳn `mountItems`.
- `commits` có thể lớn hơn số dòng `perf commit` (có lượt vẽ không được nói tới), nên nó chỉ dùng để biết app nào có vẽ, không dùng để đếm khung.
- Dòng `perf commit` được in đúng lúc vẽ: 195 trên 195 mốc của một file app thật khớp cả số khung lẫn số mục từng khung. Ba app cùng vẽ mỗi 20 ms: dòng đó có thể đi trước khung tới 100 lượt khi một bước đang chạy dở, và khung tới sau vẫn về đúng mốc.
- Đã thử và bỏ: mở thêm một app nhỏ để in số thứ tự vào stdout. Lệnh bấm không chờ thì chạy trễ, số in ra lệch với mốc.
- Số hiệu của khối và của giá trị animation không bao giờ được dùng lại trong một app (244.073 và 39.181 số hiệu). `reset()` dừng animation bằng `Animation(Set …)`, không phải `StopAnimation`.

**Ca biên (mỗi dòng có test trong `trace.test.mjs` hoặc `harness.test.mjs`):**

| Nhóm | Ca |
|---|---|
| Ghép khung với mốc | ống nào tới trước, trễ bao xa, cắt ở đâu (400 cách xen ngẫu nhiên); khung giữ lại của app nền in sau khung của app khác; khung in sau mốc mà được nói trước mốc; app vẽ thêm ngay sau khi được hỏi, một app và hai app; lượt vẽ được đếm mà không được nói; lượt vẽ 0 mục |
| Khung không khớp | khung không ai nói tới; được nói mà không có; khác số mục; lệch dồn tới cuối file; khung rách, mất dòng đầu, thừa mục, bị cắt ngay sau dòng đầu; toolchain không đếm |
| Khung của ai | chỉ một app có vẽ; hai app cùng vẽ mà chỉ một app hợp; cả hai cùng hợp, có và không có gì đáng kể; app vừa đóng; app đóng giữa test; app mở hỏng sau khi đã vẽ; hai app mở cùng lúc; khung đầu của app mới sau app đã đóng |
| Lượt chạy của test | test, `beforeAll`, `beforeEach`, `afterEach` quá giờ mà code còn chạy, xong tốt hay hỏng; chuỗi `beforeEach` theo khối `describe` bị bỏ dở; hook hỏng; test trùng tên; test bị bỏ qua, `fails`; app mở ở `beforeAll` dùng qua nhiều test |
| Thời điểm | chuyển động bắt đầu sau khi test xong, lúc dọn dẹp, lúc app đóng, hay ở test sau; chữ mới hiện sau khi test xong; bước không được chờ; hai bước cùng lúc của một app |
| Chuyển động | gắn rồi gỡ; dừng bằng `StopAnimation`, bằng `Set`, rồi chạy lại; video đã phát rồi dừng, gỡ, thay nguồn; khối hiện ra sau khi video đã dừng |
| Nhận ra bước và chữ | selector dài 5.000 dấu khác phần đuôi; chữ dài chỉ khác con số; giống nửa phần mà thắng cặp giống trọn khi coi con số như nhau |

| Lỗi | Xử lý |
|---|---|
| 1. P1: commit của app nền lấy mất khung của app khác | Hỏi mọi app ở mỗi mốc, không còn commit nào thiếu khung |
| 2. P1: bỏ một commit của app nền làm sai những gì biết về app đó | Như trên; app duy nhất cũng phải hợp với khung |
| 3. P1: khung bị cắt ngay sau dòng đầu thì biến mất | Vẫn là một khung rách |
| 4. P1: khung không có commit mà file vẫn "xem trọn" | Khung thừa thì cả file không tính |
| 5. P1: hook quá giờ xong trễ, test sau nhận phần của nó | Mỗi hook và test là một lượt riêng, lượt mới bắt đầu khi lượt cũ chưa xong thì từ đó không tính nữa |
| 6. P1: chốt bước cuối quá sớm, mất chuyển động tới trễ | Chốt khi app sang bước khác hoặc đóng |
| 7. P1: hai selector chung 60 dấu đầu bị coi là một | So theo cả selector |
| 8. P1: dừng video xoá luôn phần nó đã phát | Nhớ khung cuối cùng nó còn phát |
| 9. P1: cặp giống một nửa giành chỗ của cặp giống trọn | Xếp chung một hạng |
| 10. P2: animation đã xong vẫn tính cho khối tới sau | Dừng hay đặt lại thì hết; tự chạy hết là giới hạn chấp nhận |
| 11. P2: mã của chữ dài coi mọi con số như nhau cả khi phải giống hệt | Mã gồm hai phần, một phần theo con số |
| 12. P2: `DataState` đưa khung trống vào bằng chuyển động của nội dung cũ | Dừng và trả về chỗ cũ khi nội dung mất; đọc trace thật để kiểm |
| 13. P2: đọc `dropped` mỗi giây một lần thì sót ở màn trên 120 Hz | Đọc mỗi `60_000 / refreshRate` mili giây |
| 14. P3: xoá nhầm thư mục trống tên `8feb709a` | Thư mục của lượt chạy có tiền tố `run-` |

## 14. Review code lượt 7 (`gpt-6.2-sol`, chỉ phần sửa: 8 P1, 3 P2, 1 P3) và luật "không đoán"

Lượt thứ ba liền có P1 ở bộ đọc trace. Sáu trên tám P1 có chung một gốc: bộ đọc cố suy ra khung là của app nào, của bước nào, khi có nhiều khả năng. Thêm điều kiện cho phép suy luận thì lượt sau lại tìm ra tổ hợp mới. Nên bỏ hẳn phần suy luận: đoạn nào chỉ có một khả năng thì nhận, còn lại nói là chưa xem trọn.

**Đo trước khi chọn, trên app thật (14 file, 155 test, 2.092 bước, hai lượt):**

| Câu hỏi | Kết quả |
|---|---|
| Bao nhiêu bước chạy chồng nhau | 0 |
| Bao nhiêu test kết thúc khi còn bước dở | 0 |
| Giữa hai mốc có vẽ, bao nhiêu đoạn chỉ một app vẽ | 1.186 trên 1.197 |
| Bao nhiêu test mất vì hai app cùng vẽ | 4 trên 155 |
| Có gì được vẽ ngoài bước không | Chỉ `host.send`: vẽ ngay trong lúc gọi, trước khi harness kịp ghi mốc bắt đầu |
| App vẽ đúng lúc vừa được hỏi | 1 lần trong một lượt; không ai nói tới thì lệch mốc |

Cái giá của luật mới là 4 test. Đổi lại, bỏ được toàn bộ phần xét số hiệu khối, chữ nào "không đáng kể", khung rách tính cho ai. Hai dòng cuối bảng là hai lỗ hổng tự tìm ra khi đo, sửa bằng mốc ghi trước khi gọi và `since`.

**Ca biên (mỗi dòng có test trong `trace.test.mjs` hoặc `harness.test.mjs`):**

| Nhóm | Ca | Kết luận |
|---|---|---|
| Một app, một bước | khung in trước hay sau mốc, trễ bao xa, cắt ở đâu (400 cách xen); app nền vẽ trong lúc bước của app khác chạy | nhận, tính cho bước cuối của app đã vẽ |
| Vẽ đúng lúc ghi mốc | ngay trước dòng mốc, ngay sau, lúc mốc bắt đầu; của app khác với app của bước; app kia vẽ ngay trong đoạn kế | nhận khi còn một khả năng; đoạn kế có app khác vẽ thì mất |
| Hai app cùng vẽ | cùng số mục, khác số mục, khác số hiệu animation, một bên chỉ đổi chữ hay khung | mất cả hai; test sau có app riêng vẫn trọn |
| App mở cho mọi test | hai app cùng vẽ trong một test, hay trước test đầu | test đang chạy mất, test sau dùng app đó mất, test dùng app khác vẫn trọn, file không trọn |
| Bước chồng nhau | cùng app, hai app, ba bước nối nhau, một bước hỏng, không ai vẽ gì, gõ chữ kèm `waitFor` | các bước đó không được kể, test không trọn |
| App đóng giữa test | test quá giờ mà vẫn tự xong; bước đang chạy lúc đó; app kia trong test; app của `beforeAll` | test không trọn; app của `beforeAll` đóng sau test thì không sao |
| Khung hỏng | mất dòng đầu, hai lần liền, rồi tới một khung lành cùng cỡ; thiếu mục, thừa mục; khung không ai nói tới; được nói mà không có | phần trước vẫn tính, phần sau mất; thừa thì cả file mất |
| Câu hỏi | hỏi lần đầu, lần sau, giữa lúc bước khác chạy, ném lỗi ngay; câu hỏi cũ nay lại chạy lâu | không phải bước; ca cuối thì từ đó không tính |

| Lỗi | Xử lý |
|---|---|
| 1. P1: bước đang chạy đổi khung cho app khác | Bước chồng nhau thì không nhận khung nào |
| 2. P1: bỏ qua một lần đổi chữ rồi sau đó báo oan | Không còn "không đáng kể"; app mất khung thì thôi kết luận |
| 3. P1: test xong khi còn bước dở mà vẫn "trọn" | Bước và test đó mất ngay lúc test xong |
| 4. P1: mất khung mà không test nào bị ghi | Mất khung thì test đang chạy và cả file không trọn |
| 5. P1: test quá giờ mà thân test vẫn chạy xong | App bị đóng khi test chưa xong nghĩa là runner đã dừng test |
| 6. P1: hai khung hỏng dòng đầu liền nhau | Từ khung hỏng đầu tiên không đọc nữa |
| 7. P1: `9` thành `10` làm lệch chỗ cắt chữ | Một con số tính là một dấu khi cắt |
| 8. P1: gõ chữ, `waitFor` chồng lên, bị báo oan | Như lỗi 1 |
| 9. P2: số hiệu animation phân biệt được hai app | Không xét nữa: hai app cùng vẽ là mất |
| 10. P2: khối bị xoá sau khi test xong làm mất chính nó | Xoá sau khi test xong không tính |
| 11. P2: bản release không có nhịp đọc khung rớt | `-v` ghi `nsh::fps` mỗi giây, đọc `over` ở đó |
| 12. P3: xoá nhầm thư mục `run-notes` | Chỉ `run-` kèm đúng tám chữ số hex |

Sửa lại một câu sai của lượt 6 (mục 13, lỗi 13): `perfStats()` chỉ có số mới mỗi giây một lần (đã đo), nên đọc nhanh hơn không thêm gì. Màn trên 120 Hz thì làm mỗi việc vài lần.

## 15. Review code lượt 8 (`gpt-6.2-sol`, chỉ phần sửa: 6 P1, 1 P2, 2 P3) và luật cuối của bộ đọc

Sáu P1 đều nằm ở phần cứu vớt: test đã có chỗ không rõ mà bộ đọc vẫn giữ lại các bước trước đó, hoặc file đã lệch mà vẫn giữ các test trước chỗ lệch. Giữ một phần thì phải biết chính xác chỗ hỏng bắt đầu từ đâu, và đó là câu mà hai ống không trả lời được. Nên bỏ hẳn phần cứu vớt, chỉ còn hai câu trả lời:

- **Mỗi test một câu:** theo dõi được trọn vẹn (từng bước một, giữa hai mốc chỉ một app vẽ, tự chạy tới cuối) thì kể mọi bước; không thì chỉ kể tên.
- **Mỗi file một câu:** hai ống khớp nhau từ đầu tới cuối thì đọc; lệch một chỗ thì không kể gì của file đó.

Bộ đọc ngắn hơn bản trước, và trên app thật không mất thêm test nào: vẫn 151 trên 155 được xem trọn, vẫn đúng một chỗ đứng yên thật, hai lượt cho cùng kết quả, bốn cách xen hai ống cho cùng kết quả.

**Ca biên (mỗi dòng có test trong `trace.test.mjs`, `harness.test.mjs` hoặc `real.test.mjs`):**

| Nhóm | Ca | Kết luận |
|---|---|---|
| Trong một test | hai bước chồng nhau, bước trước đó của app cũng có thể đổi; hai app cùng vẽ; test xong khi còn bước dở; app đóng giữa test | test đó chỉ còn tên, test khác vẫn đủ |
| App dùng chung | mất khung ở test trước | mọi test sau còn dùng app đó chỉ còn tên |
| Hai ống lệch | khung thừa hay thiếu ở đầu, giữa, cuối; thừa rồi lại lệch cỡ; số thừa bằng số thiếu | cả file không kể |
| Khung rách | thiếu mục cuối rồi tới một dòng đầu bị tách đôi; mất dòng đầu; có dòng lạ xen giữa | cả file không kể |
| Quá giờ | test, `beforeEach`, `afterEach`, `beforeAll`, `afterAll`; thân test chạy xong muộn trước khi test sau bắt đầu; app của `beforeAll` | cả file không kể |
| Lượt bị dừng | hết giờ, quá nhiều chữ, bị giết, chưa tới dòng kết thúc | cả file không kể |
| Câu hỏi | hỏi lần đầu, lần sau, lần sau nữa lại chạy lâu và vẽ; nằm giữa hai lần vẽ của hai app; ném lỗi ngay | là chỗ đếm, không phải bước; chạy lâu thì là bước |
| Con số trong chữ | 9 thành 10, 20 thành 21 chữ số | coi là cùng một dòng |

| Lỗi | Xử lý |
|---|---|
| 1. P1: hoãn đếm làm bước đã xong bị báo oan | Bước chồng nhau thì cả test chỉ còn tên, kể cả bước trước đó của app |
| 2. P1: khung thừa sống sót khi sau đó lệch cỡ | Lệch ở đâu cũng là cả file không tính |
| 3. P1: dòng đầu bị tách đôi làm hai khung nhập một | Giữa một khung chỉ được có mục trọn, dòng khác là khung rách |
| 4. P1: test quá giờ mà thân chạy xong muộn vẫn "trọn" | Đọc câu NSH báo quá giờ (đo trên NSH thật, có test chạy thật) |
| 5. P1: câu hỏi đã nhớ nay chạy lâu, đổ cho bước trước | Không nhớ gì, lần gọi nào cũng có mốc |
| 6. P1: số dài thêm một chữ số làm lệch chỗ cắt | Cả dãy số tính là một dấu |
| 7. P2: màn trên 120 Hz, lặp đúng một nhịp thì luôn hụt khung rớt | Hướng dẫn: mỗi việc ba lần, mỗi lần lệch một phần ba giây so với số mới |
| 8. P3: rút câu hỏi làm mất một chỗ đếm | Giữ lại làm chỗ đếm |
| 9. P3: hướng dẫn nói phần mất chỉ nằm trong một test | Viết lại dòng `partly_seen` trong `design.md` |

Thử bằng cách cố ý làm hỏng 93 chỗ của bộ đọc và harness: test bắt được 92. Chỗ còn lại (bỏ điều kiện "quá nhiều chữ") không đổi kết quả, vì lượt bị dừng vì lý do đó cũng luôn mang dấu bị giết.

## 16. Review code lượt 9 (`gpt-6.2-sol`, cả nhánh: 7 P1, 1 P2, 1 P3) và đủ cách chuyển động của NSH

Phần ghép khung của mục 15 đứng vững: không lỗi nào nằm ở đó. Bảy P1 rải ở rìa. Khi thử lỗi 5 trên NSH thật thì lộ ra một lỗ lớn hơn mà chín lượt review không thấy: **bộ đọc chỉ biết vài cách chuyển động, và NSH có nhiều hơn thế.** Đo trên NSH 0.11.1, bảy cách có trong tài liệu bị báo là đứng yên: `x.timing()`, `x.spring()`, class `transition` trên khung có sẵn, class `transition` ngay sau khi hiện, `sharedElement`, `sharedBounds`, keyframe chạy hữu hạn.

Nên lần này không đọc theo mẫu đã gặp nữa mà theo danh sách lệnh trong mã nguồn `nsh-core` (`AnimationOp`, `Composite`, `Driver`, `MountItem`):

| Lệnh | Bộ đọc hiểu |
|---|---|
| `Start`, `StartComposite` với `Timing`, `Spring`, `Decay` | giá trị bắt đầu chạy; `Timing` 0 ms thì không |
| `Loop` vô hạn | chỉ bỏ đúng phần đó, phần còn lại của animation vẫn tính |
| `Set`, `Stop`, `StopAnimation`, `ResetComposite` | giá trị dừng |
| `LayoutAnimation` `create`, `update`, kể cả đường cong lò xo | khối mới hiện dần; khối đặt hai lần trong một khung (phần tử chung) hoặc bị dời chỗ thì di chuyển, chỉ đổi cỡ thì không |
| `ViewStyle` có `transition` | di chuyển khi `opacity` hay `transform` đổi và nằm trong nhóm được chuyển; đổi màu thì không |
| `ViewStyle` có `animation` | keyframe hữu hạn thì di chuyển, vô hạn là đang chờ |
| `ShaderTransition`, `NavShader` | nội dung đi qua shader là có chuyển động |

**Bước trước còn đang chạy.** Tài liệu NSH nói một bước chỉ trả về khi không còn animation hữu hạn nào chạy, tối đa 2 giây. Đo lại đúng vậy, trừ `wait`, `waitFor`, `waitUntil` và đồng hồ đang giữ. Nên thứ bắt đầu chạy ở bước trước được mang sang bước sau trong đúng ba trường hợp: bước trước là một bước chờ, đồng hồ đang đứng, hoặc animation dài hơn 2 giây (mang qua đủ số bước cần để hết).

Mẫu thử đi kèm mỗi lượt đo cũng có đủ các cách trên: NSH đổi cách in một cách nào thì lượt đo tự báo `not_seen`, không báo sai.

| Lỗi | Xử lý |
|---|---|
| 1. P1: hẹn giờ của test A bấm vào app dùng chung khi B đang chạy | Không sửa, ghi vào giới hạn ở mục 4: NSH không có cách biết hàm hẹn giờ của ai |
| 2. P1: khung dở ở cuối vẫn "trọn"; file toàn test bỏ qua mà có khung thừa vẫn "trọn" | Khung hay dòng còn dở ở cuối là lệch; file toàn test bỏ qua chỉ được miễn dòng kết thúc |
| 3. P1: đổi thứ tự hai cửa sổ thành lỗi mới | Tên bước có tên cửa sổ |
| 4. P1: thứ nằm dưới mép cửa sổ vẫn kể | Giữ, vì cửa sổ cao hơn thì thấy; hướng dẫn nói rõ |
| 5. P1: bước sau quên thứ còn đang chạy | Mang sang theo luật ở trên |
| 6. P1: gộp hai ghi chú làm lỗi cũ thành lỗi mới | Ghi chú nào không xem được test đó thì theo ghi chú kia |
| 7. P1: chú thích miễn không ăn khi tên test là biến | Đánh dấu ở `test`, không ở tên: `test.quiet(…)` trong bản chép |
| 8. P2: màn 480 Hz lệch ba nhịp vẫn hụt | Số lần lặp theo tần số màn |
| 9. P3: hướng dẫn nói quá về phần còn lại | Viết lại dòng `partly_seen` |

App thật cho cùng kết quả như trước: 151 trên 155 test xem trọn, một chỗ đứng yên thật. Dialog, Sheet, Popover, menu, HoverCard của `nsh-ui` đều được nhận là có chuyển động. Cố ý phá 168 chỗ của bộ đọc, harness và phần gộp ghi chú: test bắt được 165, ba chỗ còn lại không đổi kết quả.

## 17. Đứng yên thì chỉ nhắc (anh chốt 30/12/2026)

Chín lượt review cho thấy luật này là phép đoán: mỗi lượt lại có ca báo nhầm mới, trong khi `verify` đang coi nó là lỗi và bắt agent sửa cho hết. Anh chốt: chỉ nhắc, không cần sửa hết, không đổ lỗi cho app.

- **Mục tiêu:** chỗ đứng yên mới được nói ra một lần, và không có gì khác đổi theo nó.
- **Cách làm:** phát hiện có thêm mức `reminder`. `verify` và `fit` để các lời nhắc ở trường riêng `consider` (`found` tối đa 10 mục, `more` là số còn lại), không tính vào `new`, `more`, `earlier`, `found` hay `code`. `fixes` có cách làm, và nói ngay câu đầu là có thể nhầm.
- **Giữ nguyên:** bộ đọc trace, cách so trước / sau, và độ chặt của mọi luật khác. Màn nào cũng có animation vẫn là luật khi thiết kế; chỉ phép kiểm bằng máy là nhắc.
- **Ngoài phạm vi:** làm bộ đọc chính xác hơn nữa.

**Ca biên bắt buộc**, mỗi ca một test trong `tests/core/fit.test.mjs`:

- Chỉ có lời nhắc mới: `clean`, `step_clean`, `nothing_found`; việc kết thúc và nhả lease như mọi lần `clean`.
- Lời nhắc đi cùng lỗi cỡ màn: `new_problems` hay `found`, và `new` chỉ có lỗi cỡ màn.
- Đã đứng yên từ trước: không nhắc lại, không đếm vào `earlier`.
- Không ai xem được chuyển động, hay chỉ xem được một phần, ở lượt trước hoặc lượt sau: `clean`.
- Hai phiên có hai ghi chú, một ghi chú không xem được: vẫn `clean`, chỉ nhắc thứ chắc chắn là mới.
- Nhiều hơn 10 lời nhắc: đếm phần còn lại.
- Huỷ, thử lại, chạy đồng thời, tắt giữa chừng: không áp dụng, phần này chỉ xếp lại kết quả đã có.

**Bề mặt rủi ro:** một luật khác lỡ mang mức `reminder` thì sẽ lọt. Chỉ một chỗ trong code đặt mức này, và test cỡ màn đi kèm lời nhắc giữ điều đó.

**Xong khi:** các test trên xanh, toàn bộ test và test với NSH thật xanh, review phần sửa không còn P1.

## 18. Review code lượt 10 (`gpt-6.2-sol`, chỉ phần sửa: 1 P1, 2 P2, 1 P3)

| Lỗi | Xử lý |
|---|---|
| 1. P1: quên `--lease` mà có test hỏng tên bắt đầu bằng "still " thì `verify` sập | `unseenBy` nhận tên luật, chỉ đọc khoá của `arrives_still`; khoá của luật khác là chữ của app |
| 2. P2: hướng dẫn nói test hỏng cũng làm các test sau dùng chung app mất phần theo dõi | Câu đó chỉ còn nói về hai ca đúng là như vậy |
| 3. P2: màn trên 120 Hz, rớt khung đều nhịp với lượt báo thì làm lệch giờ cũng không thấy | Bỏ cách làm lệch giờ của mục 16. Màn đó thì 0 không phải bằng chứng: theo `late frames`, và lấy `dropped` ở màn 120 Hz trở xuống nếu có |
| 4. P3: chú thích trên một `test` do file tự viết làm hỏng lượt xem của file | Chỉ đánh dấu khi `test` được import |

## 19. Review code lượt 11 (`gpt-6.2-sol`, chỉ phần sửa của mục 18: 0 P1, 3 P2, 1 P3)

| Lỗi | Xử lý |
|---|---|
| 1. P2: câu về các test sau dùng chung app vẫn nói quá | Viết theo đúng điều kiện: không phân được app đó vẽ gì ở bước nào |
| 2. P2: `late frames` không đếm từng nhịp bị lỡ | Nói đúng việc nó làm: nhìn khoảng cách giữa hai khung liền nhau |
| 3. P2: đoạn đo bản release còn trỏ tới cách làm đã bỏ | Đo ở màn 120 Hz trở xuống nếu có; màn nhanh hơn thì 0 chưa phải bằng chứng |
| 4. P3: `test` bọc lại trong file khác rồi import vào | Không sửa, ghi vào giới hạn ở mục 4: chỉ mất lời nhắc của file đó |
