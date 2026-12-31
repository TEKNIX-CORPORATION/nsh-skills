# Skill Native Shell công khai (nsh-skills)

Trạng thái: bước 1 đến 5 xong 28/12/2026, đang ở bước 6. Bản 3: một skill duy nhất, tự quyết theo ngữ cảnh.

## 1. Mục tiêu

Một skill mã nguồn mở, ai cũng cài được bằng `npx skills add TEKNIX-CORPORATION/nsh-skills -g`, giúp agent dựng app Native Shell (NSH) tốt hơn khi chỉ có skill chính thức. Người dùng chỉ nói việc muốn làm; skill tự xem app đang ở tình trạng nào rồi tự chọn việc phải làm.

1. **Luôn ở bản mới (P1).** Cập nhật NSH một lần mỗi ngày. Người dùng nhắc cập nhật thì chạy lại ngay.
2. **Catalog tự lớn.** Cũng lúc đó, tìm repo UI mới cho NSH. Repo nào qua cổng kiểm thì dùng luôn.
3. **Nhiều màn, một bộ component.** Phần lặp lại thành khối dùng chung trong app.
4. **Gãy thì tự sửa.** App hỏng sau khi nâng version, hay khuyết điểm bước khác để lại, đều được sửa trước khi làm tiếp.

**Ngoài phạm vi:** cấu hình trên máy người dùng (hook nhắc kiểm nằm trong app: [plans/reminders](../reminders/README.md)); trình quản lý nhiều version; viết lại NSH hay thư viện của người khác; telemetry.

**Độc lập hoàn toàn:** không nhắc tên người, công ty, project hay đường dẫn riêng; không đọc file ngoài app đang làm và thư mục trạng thái của skill.

**Giả định:**

- Nội dung trong `skills/` viết tiếng Anh. `plans/` và `context.md` không đi kèm khi cài.
- Giấy phép MIT.
- Kiểm thật trên macOS trước. Linux và Windows viết để chạy được, ghi rõ là chưa kiểm.
- Script chạy bằng Node 18 trở lên, không cài package. Máy không có Node thì agent làm theo bước viết tay trong skill.
- Skill không dừng lại hỏi. Gặp thứ không tự quyết an toàn được thì bỏ qua, chọn đường khác và báo một dòng.

## 2. Quyết định đã chốt (28/12/2026)

| Việc | Chốt |
|---|---|
| Phạm vi | Skill công khai, tách khỏi mọi project riêng |
| Số skill | **Một skill duy nhất, không lệnh con, không chế độ phải nhớ. Tự quyết theo rules và ngữ cảnh** |
| Mức tự động | Mọi thứ tự động |
| Nền component | `nsh-ui` + `tyray-nsh-ui` + kit của skill |
| Repo UI mới | Tìm mỗi ngày lúc cập nhật NSH, ổn thì dùng luôn |
| mise | Không dùng |
| NSH lên minor mới | Lên luôn. App gãy thì phần tự sửa lo |
| Khuyết điểm phát sinh | Bù bằng phần tự sửa trong cùng skill |

## 3. Điều đo được

| Kiểm | Kết quả | Hệ quả |
|---|---|---|
| Nhịp phát hành NSH | 0.7 đến 0.11 ra ngày 25/11, 02/12, 09/12, 16/12, 23/12; 0.8 đến 0.11 bản nào cũng có breaking changes | Tự sửa sẽ chạy gần như hằng tuần, là phần chính |
| App khoá dải version cũ | `nsh check` và `nsh test` dừng: `this app requires nsh >=0.10, <0.11; this is nsh 0.11.1` | Lỗi đầu tiên gặp sau mỗi minor |
| Nâng thật trong `HOME` tạm | 0.11.0 lên 0.11.1 mất 6 giây, chạy lại 0,12 giây; ngắt sau 2 giây thì bản cũ vẫn chạy | Đủ nhanh để chờ tại chỗ |
| `nsh upgrade` đứng trong thư mục app | Nâng xong tự build module Rust của app ở nền; `NSH_PREBUILD=0` tắt được | Phải chạy từ thư mục trung lập |
| Cài bản cũ cạnh bản mới | Trình cài luôn ghi lại `$HOME/.local/bin/nsh`. Đặt `HOME` riêng thì không đụng; 0.10.1 chạy `check` và `test` xanh | Đường lui phải có `HOME` riêng |
| Cổng kiểm trong môi trường cách ly | `HOME`, `NSH_HOME`, `NSH_CACHE` riêng, chặn mạng, chỉ ghi trong thư mục thử: `check` + `build` dưới 1 giây mỗi repo, cache 26 MB | Kiểm được ngay trên máy người dùng |
| Cất nguyên bản NSH đang chạy trước khi nâng | 272 MB, chép dưới 1 giây (macOS chỉ nhân bản, chưa tốn chỗ); bản chép tự chạy `check` được | Lui được ngay, không cần tải lại, đúng cả với nightly |
| Bốn thư viện TSX qua cổng đó | `shadcn-nsh`, `tyray-nsh-ui`, `nsh-material` sạch; `nacre-ui` đỏ vì dùng token của theme riêng | Cần trạng thái "cần cài theme" |
| `nsh-ui` và `tyray-nsh-ui` chung một app | `check` sạch, test bấm nút xanh. Lần đầu khoảng 8,5 phút và 5,5 GB cache; các lần sau dưới 1 giây | App đã có Rust hoặc đã dùng `nsh-ui` thì dùng tiếp. App mới trên máy chưa build lần nào thì dựng bằng nền TSX trước |
| App mẫu có sẵn `src/ui` mà vẫn lặp | 3 màn: 63 chỗ tự ghi font, 37 chuỗi class chữ khác nhau, 6 dialog tự ghép footer | Cần script kiểm, không chỉ lời dặn |
| Tìm repo UI bằng GitHub API | 43 kết quả cho một câu tìm, lẫn nhiều app | Cần cổng kiểm tự động |
| Quét API nguy hiểm bằng regex | Báo nhầm hàm riêng tên `fetch` và một dòng chú thích | Quét theo cú pháp |
| Lệnh nhúng lúc nạp skill | Bị luật quyền chặn hoặc thoát khác 0 thì **cả skill không nạp**; và không chạy lại ở việc sau trong cùng phiên | Dùng bước đầu tiên của skill, không dùng lệnh nhúng |

## 4. Phương án đã tìm (28/12/2026)

### 4.1 Nguồn component

| Nguồn | Mới nhất | Có gì | Điểm yếu | Vai trò |
|---|---|---|---|---|
| [nsh-ui](https://github.com/native-shell/nsh-ui) (chính thức) | v0.2.0, 28/12 | 55 component, có skill và bảng "dùng cho / không dùng cho" | Pre-alpha, cần Rust | Nền chính |
| [tyray-nsh-ui](https://github.com/TyrayLabs/tyray-nsh-ui) | commit 26/12, chưa có tag | 115 component thuần TSX, hơn 20 loại biểu đồ | 4 ngày tuổi, 1 sao | Nền bù, chủ yếu cho biểu đồ |
| [shadcn-nsh](https://github.com/aningdev/shadcn-nsh) | v0.33.0, 28/12 | Hơn 70 component thuần TSX, 112 đường export; tuổi đời 2 tháng, 61 sao | API đổi nhanh, đẹp nhất khi cài theme của nó | Ứng viên đầu tiên của cổng kiểm |
| [nsh-material](https://github.com/Teages/nsh-material), [nacre-ui](https://github.com/Lemenxzy/nacre-ui) | 27/12, 28/12 | Thuần TSX, phong cách riêng | Mới; `nacre-ui` cần theme riêng | Ứng viên |
| [nsh-shadcn](https://github.com/caoxing9/nsh-shadcn), [nsh-m3](https://github.com/H2Sxxa/nsh-m3), [ELY](https://github.com/ELY-Open-Source/ELY-NSH-Components) | 26/12, 28/12, 27/12 | Thư viện Rust | Cài là chạy `build.rs` của họ | Không tự dùng |

GPUI Kit không import được vào app NSH. A2UI (`gen-ui`) dành cho AI sinh màn lúc app đang chạy. Cả hai không làm nền.

### 4.2 Công cụ (bản mới nhất xem ngày 28/12/2026)

| Việc | Chọn | Bỏ và lý do |
|---|---|---|
| Nâng NSH | `nsh upgrade stable`, có sẵn và kiểm checksum | Tự viết trình tải: làm lại thứ đã có |
| Đổi version trong app | `nsh update` và [trang nâng cấp](https://nsh.dev/releases/upgrade) có bảng thay thế từng version | Codemod riêng: chưa có, viết khi thấy lặp |
| Quét cú pháp | [ast-grep](https://github.com/ast-grep/ast-grep) 0.51.4, tải thẳng file chạy, ghim version và checksum | Regex: đã đo là báo nhầm |
| Tìm đoạn lặp | [jscpd](https://github.com/kucherenko/jscpd) 5.4.4, tải như ast-grep. Bỏ qua tên biến, giữ chữ, nối khoảng hở 3 dòng: bắt được hai màn cùng khung khác dữ liệu, không báo nhầm hai màn ghép đúng từ khối chung | Chế độ mặc định và `--similarity`: đã đo, bỏ sót đúng ca cần bắt |
| Chặn mạng và ghi file khi thử | `sandbox-exec` (macOS), `bwrap` (Linux nếu có) | Docker: bắt người dùng cài thêm |

## 5. Một skill, tự quyết theo ngữ cảnh

Mỗi việc bắt đầu bằng một lệnh `start`. Agent đưa vào thư mục app và ý định rút từ câu người dùng nói: `read` (chỉ hỏi, chỉ xem), `change`, `create`, `update`. Người dùng không thấy và không phải nhớ gì.

`start` **không chạy lệnh nào trên app và không ghi vào app**. Nó đọc manifest, lock, sổ ghi của app, làm phần hằng ngày, rồi trả về: việc phải làm trước theo thứ tự, và **đường dẫn `nsh` phải dùng cho app này**.

**App là app nào:** app chứa thư mục được đưa vào; không có thì app duy nhất nằm bên dưới nó (sâu tối đa 3 tầng), vì agent hay đưa thư mục gốc của repo. Có nhiều app bên dưới thì `start` trả `which_app` kèm danh sách, không đoán. Ý định `create` không tìm bên dưới. Mọi lệnh theo cùng luật này. Rút ra khi đo bằng agent: nhận "không phải app NSH" thì agent sửa trước, kiểm sau, và mất mốc so sánh.

Thứ tự quyết định, nằm trong code để test được:

| # | Skill thấy gì | Tự làm gì |
|---|---|---|
| 1 | Ý định `read`, hoặc người dùng dặn đừng đổi gì | Chỉ đọc: không nâng, không sửa, không cài |
| 2 | Không phải app NSH, ý định không phải `create` hay `update` | Không làm gì |
| 3 | App có lần sửa dở | Làm nốt hoặc bỏ lần đó, bằng đúng bản NSH đã ghi trong nhật ký. **Chưa xong thì chưa nâng NSH**. Ý định `update` thì chỉ báo lý do chưa nâng được, không tự làm nốt |
| 4 | Chưa có NSH | Cài bằng trình cài chính thức |
| 5 | Hôm nay chưa cập nhật, hoặc người dùng nhắc cập nhật | Nâng NSH, tìm repo UI mới ở nền. Ý định `update` **dừng ở đây**: chỉ đụng NSH, không đụng app |
| 6 | App đang dùng bản lui, chưa tới hạn thử lại | Dùng tiếp bản lui, không sửa lại |
| 7 | App khai không hợp bản NSH đang có | Tự sửa (mục 8) trước khi làm việc được nhờ |
| 8 | Còn lại | Làm việc được nhờ |

Trong lúc làm:

| Tình huống | Tự làm gì |
|---|---|
| Yêu cầu từ hai màn trở lên, hoặc app mới | Quy trình nhiều màn (mục 7) |
| Yêu cầu nhỏ trong một màn | Chỉ theo luật tách |
| Thiếu component | Tra catalog, lấy từ nguồn tốt nhất đã qua kiểm |
| Trước khi sửa code | `verify` chụp mốc: lỗi nào có sẵn |
| Sau khi sửa code | `verify` lại, chỉ tính lỗi mới. Lỗi `audit` nào sửa theo đúng loại đó |
| App có sẵn nhiều chỗ lặp | Chỉ gom ở màn đang đụng tới, báo số còn lại |

`verify` là đường duy nhất để chạy `check`, `build`, `test`, `audit` trên app.

- **Chạy tại chỗ, không đoán lock còn khớp hay không.** NSH tự ghi lại `nsh.lock` khi nó lệch với `nsh.json`, đúng như mỗi lần người dùng tự chạy app của mình. Skill chỉ soát trước và sau: lock hay file nào đổi trong lúc kiểm thì lượt đó là `changed_meanwhile`, không bao giờ là mốc hay `clean`, và thư viện vừa vào được nêu tên ở `unchecked`.
- Kết quả cất sẵn chỉ được đưa ra khi không file nào đổi, kể cả file của thư viện lấy theo thư mục, đích của từng symlink, từng file trong `node_modules` và `.nsh/vendor` (cỡ, giờ sửa, số hiệu trên đĩa), và các gói của chính repo mà app khai trong `package.json`. App có quá nhiều file để soi hết thì không dùng lại kết quả.
- **`build` luôn chạy thật.** Test của app có phần native đã dựng một phần của nó, và điều đó không thay được bước `build`.
- **Test từng đạt mà nay không chạy nữa** thì câu trả lời là `tests_gone`, không phải `clean`, và báo hiệu còn giữ. Nghe xong mà gọi lại thì mới `clean`: lúc đó người làm đã biết và đã quyết. Hơn 30 test thì nêu theo file, không bỏ sót âm thầm.
- **Điều chỉ nói một lần** (test bị mất, phần agent lưu muộn) được đánh dấu đã nói *sau khi* câu trả lời ra khỏi tiến trình. Chết trước đó thì lần sau nói lại.
- File mà `audit` không đọc được thì lượt đó là `partly_checked`, dù file ấy có từ trước.
- **Hai phiên bản skill trên một máy** dùng chung khoá và báo hiệu. Mốc và kết quả cất sẵn ghi mã băm của bản skill đã tạo ra chúng; việc bắt đầu bằng bản nào thì kiểm bằng bản đó tới xong, kể cả khi skill được cập nhật giữa chừng: `verify` cất trọn bản đang chạy ở `editions/<mã băm>`, `lease` ghi bản nào làm việc đó ngay từ lúc bắt đầu, nên lần gọi sau và cả tiến trình nền đều giao cho đúng bản ấy trả lời (chỉ chạy khi nội dung đúng với mã băm trong tên; 7 ngày không dùng thì bỏ). Bản ấy không còn hoặc đã bị sửa thì `compared: false` kèm `note_lost: other_version`, không mượn mốc của phiên khác.
- Mốc nhớ cả danh sách gói trong lock. Gói mới mà không nằm trong danh sách tin cậy và chưa qua cổng kiểm đúng commit thì `verify` nêu tên ở `unchecked`, để agent nói với người dùng.
- **Báo hiệu đang dùng NSH** được giữ suốt cả việc: từ lúc chụp mốc tới lần kiểm cuối, và từ lúc tạo bản sao tới lúc chép về. Ai thấy báo hiệu thì chưa thay NSH, kể cả khi lượt nâng được gọi từ chính app đó, vì một phiên khác có thể đang sửa dở ở đấy; báo hiệu hết hạn sau 60 phút hoặc khi tiến trình đã chết.
  - Mỗi việc có **mã riêng** (`lease`), trả về cho đúng phiên đã bắt đầu việc đó và được phiên đó gửi lại ở các lần `verify` sau. Phiên xong thì chỉ gỡ được mã của mình, nên không ai kết thúc hộ việc của người khác và cũng không phải đoán có mấy phiên. Quên gửi mã thì mã cũ hết hạn sau 60 phút, và lượt kiểm đó không biết là việc của ai: chỉ lỗi mà mọi mốc đang có đều đã ghi mới được tính là lỗi cũ, bước nào có mốc chưa kiểm được thì coi như chưa so, và test mà bất kỳ mốc nào từng thấy đạt đều phải còn. Nhờ vậy mốc nào là của chính việc đó thì kết quả vẫn đúng.
  - Lấy kết quả đã có của lần chụp mốc là bắt đầu làm nên có báo hiệu; nghe được `clean` là hết việc nên gỡ.
- Bản NSH lúc kiểm cuối khác lúc chụp mốc thì bỏ mốc cũ, chụp lại.

`start` chạy ở **mỗi việc**, không chỉ lần nạp đầu, vì app B có thể mở sau khi app A đã kích hoạt nâng version. Người dùng nói rõ điều gì thì điều đó thắng, trừ các mục cấm ở mục 8. Skill chạy cùng skill chính thức `nsh`, không thay và không chép nội dung của nó.

## 6. Cập nhật hằng ngày (P1)

1. Đọc dấu ngày. Hôm nay đã xong thì bỏ qua phần này.
2. **Trước khi** nâng: ghi lại bản đang có và các runtime tuỳ chọn, rồi cất nguyên bản đó vào thư mục trạng thái. Giữ hai bản gần nhất và mọi bản app nào đó đang lui về.
3. Mở tiến trình nền giữ khoá: `nsh upgrade stable`, chạy từ thư mục trung lập với `NSH_PREBUILD=0`. Nếu phiên khác đang báo hiệu dùng NSH thì để lần sau, không bắt người dùng chờ. Phiên chính chờ tối đa 90 giây rồi đi tiếp phần không cần `nsh`; tiến trình nền không bị giết.
4. Nâng xong thì **hỏi lại máy** version, kênh và runtime, không tin mã thoát. Thiếu runtime nào so với bản ghi ở bước 2 thì cài lại; chưa đủ thì chưa ghi dấu xong.

| Cách cài | Xử lý |
|---|---|
| Trình cài chính thức | Tự nâng |
| Homebrew | `brew upgrade nsh`, tham số cố định |
| Scoop, mise, build từ mã nguồn, không nhận ra | Chỉ báo một dòng, không chạy lệnh nào |
| Đang ở kênh nightly | Giữ kênh người dùng đã chọn: `nsh upgrade nightly` |

5. Tìm repo UI mới ở tiến trình nền thứ hai. Phần này có dấu ngày riêng, chỉ cần một bản NSH dùng được và không có lượt nâng đang chạy; máy thuộc loại "chỉ báo" vẫn tìm. Mỗi ngày đọc `nsh.json` của tối đa 200 repo (song song, không tốn lượt API), chạy thử tối đa 12 thư viện. Người dùng tắt được bằng `{"discovery": false}` trong `settings.json` ở thư mục trạng thái.
6. Mất mạng thì làm việc với bản đang có, sau 10 phút mới thử lại. Yêu cầu cập nhật trong lúc đang chạy thì chờ chung, không mở lượt thứ hai.

**Khoá:** mỗi lượt có mã riêng, ghi cả số tiến trình của worker và của `nsh upgrade`. Chỉ coi là khoá chết khi cả hai đã dừng. Worker chỉ ghi kết quả khi khoá còn mang mã của nó.

**Trạng thái:** `~/.local/state/nsh-skills/` (Windows: `%LOCALAPPDATA%\nsh-skills`).

**Đầu ra:** mọi lệnh in đúng một JSON có số version, `status` là `ok`, `degraded` hoặc `failed`, kèm mã lỗi cố định. Lệnh con chết, không in gì, in dở hay in sai định dạng đều thành `failed` với mã riêng. Agent không đọc được JSON thì làm theo bước viết tay, không đoán. Chi tiết lỗi nằm trong file log, chỉ in đường dẫn. Chữ do repo ngoài viết không bao giờ in ra cho agent: repo được gọi bằng `owner/name` đã kiểm định dạng, lý do là mã cố định.

### 6.1 Cổng kiểm: thế nào là "ổn"

Đơn vị được duyệt là **từng component**, không phải cả repo.

| Tầng | Kiểm | Không qua |
|---|---|---|
| 1. Hồ sơ | Không phải fork hay repo lưu trữ, có cập nhật trong 30 ngày | Bỏ |
| 2. Đúng loại | `nsh.json` ở gốc có `exports`, hợp version đang dùng, từ 10 component có tên. Đếm tên component, không đếm đường export, theme hay icon | Bỏ, xét lại khi có commit mới |
| 3. An toàn | Thuần TSX, không có dependency nào. Lần theo **từng tên được gọi**, không theo cả file: mọi thứ component gọi tới chỉ dùng module và API trong danh sách cho phép. File cùng bị nạp theo không được làm gì ngoài danh sách ngay lúc nạp. Riêng đổi theme của cả app thì cho qua và đánh dấu `needs-setup` | Component đó bị loại |
| 4. Chạy được | App sinh sẵn nhập **mọi** component sắp đưa vào catalog; `nsh check` và `nsh build` thoát 0 | Thiếu token hoặc class của theme: `needs-setup`. Còn lại: `rejected` |

- **Tải mã:** gói nén của đúng một commit từ GitHub, không qua git. Bỏ qua symlink (không đi theo); từ chối cả gói khi có đường dẫn thoát ra ngoài, hai tên trùng nhau trên đĩa, quá 40 MB nén, 60 MB giải nén hoặc 20.000 file.
- **Danh sách cho phép** gồm module UI của NSH và các tên UI trong đó. Mạng, file, tiến trình, clipboard, mở URL, web view, ảnh từ URL, `eval`, `import()` động đều không nằm trong đó. Tên không lần ra được chỗ khai báo thì tính là không qua. File có chữ tắt bộ quét, sai mã hoá hoặc còn chữ bộ quét không hiểu thì coi như chưa đọc.
- **Môi trường thử:** `HOME` / `NSH_HOME` / `NSH_CACHE` riêng, biến môi trường dựng lại từ đầu, chặn mạng và ghi ra ngoài. Trình biên dịch được tải trước, không kèm mã của repo. **Máy không có công cụ chặn thì không tự tìm repo mới**, chỉ dùng nền đã chọn, kit và catalog đi kèm skill.
- **NSH cũng tự chặn** mạng, file và tiến trình theo `capabilities` của app, và không chạy mã từ chuỗi. Cổng này là lớp thứ hai, cho app đã xin quyền.
- **Kết quả gắn với** mã số repo, commit, version và mã build của NSH, kênh, hệ điều hành, kiến trúc máy. Khác một thứ thì kiểm lại trước khi dùng.
- **Đưa vào app** bằng `nsh add` ở đúng commit catalog trả về. `verify` sau đó so gói mới trong `nsh.lock` với commit đã duyệt (mục 5).
- **`needs-setup`** không bao giờ được tự chọn, trừ khi app đã cài sẵn theme đó.
- **Có Rust:** không tự dùng, vì cài là chạy mã của tác giả. Ngoại lệ ghi trong `data/trusted.json` theo **mã số repo** (đổi chủ thì hết hiệu lực), bản đầu chỉ có `nsh-ui` và module do chính NSH phát hành.
- **Người dùng gọi đích danh một thư viện:** thư viện đó lên đầu thứ tự chọn, vẫn qua tầng 2 đến 4. Nếu là Rust thì lời gọi đích danh là sự đồng ý chạy mã build của nó, ghim đúng version. Component không qua tầng 3 thì dùng nguồn khác và báo lý do.
- **Thứ tự chọn:** `src/ui` của app, kit, rồi theo `priority` trong dữ liệu, rồi theo điểm (độ phủ, tuổi, nhịp cập nhật, số sao). Repo mới chỉ lấp chỗ thiếu, không thay component app đang dùng. Một app dùng tối đa hai thư viện ngoài để không lẫn phong cách.
- Agent luôn báo đã lấy gì, từ repo nào, commit nào.

## 7. Dựng nhiều màn

| Bước | Làm gì | Ra gì | Điều kiện đi tiếp |
|---|---|---|---|
| 1. Kiểm kê | Liệt kê màn và trạng thái, đếm thành phần nào ở màn nào | `ui-map.md` | Chưa xong thì chưa viết màn |
| 2. Gắn nguồn | Mỗi thành phần chọn theo thứ tự ở mục 6.1 | Cột "nguồn" kín hết | Mục "viết mới" ghi đã tìm gì |
| 3. Lớp chung | Token, khối chữ, khung app, các khối đã đếm | `src/ui` + màn gallery | Đã soi ảnh sáng và tối |
| 4. Màn mẫu | Màn phức tạp nhất trước | Một màn hoàn chỉnh | `audit` xanh |
| 5. Màn còn lại | Thiếu khối thì thêm vào `src/ui` trước | Màn chỉ ghép khối | `audit` xanh từng màn |
| 6. Rà lặp | Quét toàn app | Báo cáo | Còn trùng thì gom |

**Luật tách:**

- Phần tử cơ bản là shared ngay lần đầu: chữ theo vai, nút, ô nhập, chip, trống, tải, lỗi, dialog, menu.
- Khối ghép xuất hiện từ hai màn là shared. Mới một màn thì để trong thư mục màn đó.
- `src/ui` không biết nghiệp vụ, chỉ nhận dữ liệu và sự kiện.
- Khác về ý nghĩa thì thêm `variant`. Cờ chỉ phục vụ một màn nghĩa là hai khối khác nhau.
- Màn import component từ `src/ui` và từ thư mục của chính nó; không import thẳng thư viện, không import từ màn khác. `src/ui` xuất lại component thư viện, không bọc chỉ để đổi tên.
- Hành vi toàn app (bỏ focus khi bấm ra ngoài, đóng popup, Esc) cài một lần ở gốc.

**Kit** là file TSX mẫu, chép vào `src/ui` khi cần rồi app sở hữu luôn, theo cách shadcn. File đã có trong app thì không ghi đè:

| Nhóm | Khối |
|---|---|
| Chữ | `Title`, `Body`, `Label`, `Caption`, `Figure` |
| Khung | `AppRoot`, `PageHeader`, `Section`, `SettingsRow` |
| Form | `FormDialog`, `SearchInput`, `SecretField` |
| Thao tác | `CopyButton`, `RevealButton`, `ConfirmButton` |
| Trạng thái | `EmptyState`, `ErrorState`, `LoadingState`, `StatusChip` |

Kit lấy control qua một file `primitives.ts`, có bản cho `nsh-ui` và bản cho nền thuần TSX.

**`audit`** chỉ đọc, chạy trong `verify`, và báo theo mã:

| Mã | Bắt gì |
|---|---|
| `library_in_screen`, `basic_in_screen` | Màn vẽ bằng component thư viện hoặc control gốc của NSH, lần theo cả `import *`, alias và file xuất lại |
| `other_screen`, `component_outside_ui`, `ui_knows_app` | Import sai lớp |
| `raw_color`, `raw_text_style`, `homemade_control` | Màu, cỡ chữ ghi tay; nút tự làm từ `View` |
| `unreadable_class` | Class ghép lúc chạy nên không kiểm được |
| `repeated_block` | Cùng một khối ở hai nơi |
| `exception_without_reason`, `unread_file` | Ngoại lệ thiếu lý do; file không đọc được |

Ngoại lệ ghi `nsh-app: allow <mã> because <lý do>` ở dòng ngay trên. App có sẵn chỉ bị chặn ở lỗi mới.

## 8. Tự sửa

### 8.1 Khi nào chạy

`start` trả bước `repair` khi một trong ba điều đúng:

- dải version app khai không chứa bản NSH đang có;
- lần cuối app sạch là trên một bản NSH khác, nên app không khai dải vẫn được bắt. "Sạch" là một lần `verify --phase after` đủ mọi bước và không có lỗi mới, hoặc một lần `repair` kết thúc tốt; lỗi có sẵn từ trước không tính. App chưa từng được kiểm thì không có gì để so, đi tiếp;
- lần sửa trước không thành, và từ đó đã sang ngày mới, đổi bản NSH, hoặc `nsh.json`, `nsh.lock`, `Cargo.toml`, `Cargo.lock` của app (kể cả của workspace Cargo chứa nó) đã đổi. Mã nguồn đổi thì không tính, vì app đang được làm việc trên bản lui.

`repair --target <app>` làm hết phần máy làm được trong tiến trình nền, như `verify`. Nó chỉ dừng khi cần agent sửa code, và trả về: thư mục để sửa, danh sách lỗi, đường dẫn ghi chú nâng cấp, **mã lượt**. Agent sửa trong thư mục đó rồi gọi lại với mã lượt.

### 8.2 Các bước của một lần sửa

1. **Bản gốc:** chép repo ra ngoài, không bao giờ sửa. Mọi bản sao khác đều chép từ nó, nên một lệnh hỏng giữa chừng không làm bẩn mốc so.
2. **Thử nguyên trạng** khi dải version còn hợp: chạy `check`, `test`, `build` trên bản NSH mới. Không có lỗi nào thì xong, không đụng app. NSH ghi lại lock giữa chừng thì dừng ngay ở đó, không tính lượt này: thứ chạy tiếp không còn là app nguyên trạng. Mốc cũ ở bước 3 cũng vậy. Đa số bản vá dừng ở đây. Có lỗi nhưng bước 3 cho thấy lỗi nào cũng có sẵn thì cũng xong ở đây.
3. **Mốc cũ:** chạy cùng các bước trên bản sao khác bằng bản NSH cũ còn cất, nếu có bản nằm trong dải app khai (app không khai dải: đúng bản đã sạch lần cuối). Lỗi có ở bản mới mà không có ở mốc là **do nâng version**. Bước nào của mốc không chạy tới nơi thì bước đó không có mốc: mọi lỗi của nó đều phải hết, và câu trả lời ghi tên bước đó ở `uncompared`. NSH trước 0.11 không có báo cáo test dạng JSON nên đọc báo cáo JUnit của nó.
4. **Phần máy sửa:** nâng `"nsh"` trong `nsh.json`, chạy `nsh update`, duyệt lock (8.4). Thư viện trong catalog có commit khác đã qua cổng kiểm trên bản NSH này thì chuyển sang commit đó, chỉ giữ khi số lỗi giảm. `nsh update` vẫn hỏng thì dùng bản lui, không giao cho agent: thường là thư viện chưa theo kịp.
5. **Kiểm.** Không còn lỗi do nâng version và đủ điều kiện (8.5) thì chép về (8.6). Còn lỗi thì trả cho agent, quay lại bước này ở lần gọi sau.
6. **Dừng** sau 5 lượt agent, hai lượt liền còn đúng một bộ lỗi, hoặc agent gọi `--give-up`: dùng bản lui (8.7).

Không có mốc cũ thì mọi lỗi đều phải hết mới được chép về, và kết quả ghi rõ là không so được. Riêng bước 2 được dùng danh sách lỗi ghi lại ở lần sạch gần nhất thay cho mốc.

Bước kiểm không chạy tới nơi (mất mạng, thiếu trình biên dịch, quá giờ) thì không ai sửa mã nguồn: dùng bản lui, mai thử lại. Nếu chuyện đó xảy ra lúc kiểm phần agent đã sửa thì giữ nguyên lượt và trả `not_checked`: phần đã sửa không bị bỏ, gọi lại là kiểm lại, vẫn tính vào 5 lượt.

### 8.3 Bản sao

Ba loại, mỗi loại một vai: **bản gốc** không ai đụng; **bàn kiểm** (`bench`) là chỗ duy nhất máy khoá thư viện, duyệt, chạy kiểm và lấy nội dung chép về, đường dẫn của nó không nói cho ai; **bản làm việc** (`work`) là chỗ agent sửa. Mỗi lượt, máy chép các file agent đang có sang bàn kiểm rồi mới duyệt và chạy ở đó, nên không gì đổi được giữa lúc duyệt, lúc chạy và lúc chép về.

- **Chép:** cả repo git chứa app; không có git thì thư mục app. Lấy file đang theo dõi và file chưa theo dõi mà không bị ignore. Lock của app, của workspace quanh nó và cạnh từng `Cargo.toml` trong repo luôn được lấy, kể cả khi repo bỏ qua. `node_modules` và `.nsh/vendor` được chép theo để build, nhưng không nằm trong danh mục và không bao giờ chép về. Submodule đã tải về thì chép đúng như đang nằm trên đĩa, cùng luật, kể cả submodule lồng nhau.
- **Không chép được:** symlink tuyệt đối hoặc dẫn ra ngoài (kể cả khi chính `node_modules` hoặc `.nsh` là symlink), dependency `path` ra ngoài hoặc trỏ vào submodule chưa tải về, repo có crate mà Cargo được chỉ cách dựng từ thư mục phía trên repo (`.cargo/config.toml`, `rust-toolchain`; riêng thư mục nhà thì có hiệu lực ở cả hai nơi nên không sao), quá 50.000 file hoặc 1 GB, hết chỗ.
- **Danh mục** của một cây là tên, loại (file hay symlink), nội dung hoặc đích (mã băm) và quyền của từng file mà git coi là của repo. Mọi so sánh ở mục 8 đều dùng danh mục. Danh mục ghi xong thì bản sao mới được dùng.
- **Lượt nào có bản sao của lượt đó.** Phiên khác nhận tiếp thì được một bản làm việc chép từ bản đang sửa và một bàn kiểm chép từ bản gốc; phiên cũ có chạy tiếp cũng không đụng tới. Không đủ chỗ chép thì lượt cũ giữ nguyên.
- **Bản làm việc của agent không bao giờ bị xoá ngay.** Máy không biết agent, hay người dùng, còn đang lưu gì vào đó. Hết lượt thì mỗi bản được giữ 7 ngày tính riêng cho nó. Hai trường trong câu trả lời nói phần nào chưa vào app: `earlier_copy` khi lần sửa kết thúc hoặc làm lại mà không dùng tới nó, `saved_later` khi có file được lưu sau lúc máy đọc bản đó. Phần lưu muộn được ghi thành một file trạng thái riêng của app ngay khi thấy, và nằm đó tới khi có người nghe: tiến trình chết trước khi trả lời, hay không ai tới lấy câu trả lời, thì lần trả lời kế tiếp vẫn nói. Đang làm lại mà tiến trình chết, hoặc `nsh.json` hỏng, thì lượt sửa vẫn mở và lần gọi sau làm tiếp từ bản đó.
- **Bàn kiểm không dùng lại sau khi một tiến trình chết trên đó.** Lệnh mà nó đã mở có thể còn chạy, nên lượt sau lấy bàn mới từ bản gốc.
- **Bản được kiểm là bản được chép về:** nội dung file đổi được cất từ bàn kiểm *trước* khi chạy. Agent sửa tiếp trong lúc kiểm thì lượt đó không tính, báo tên file. File do chính công cụ sinh ra lúc kiểm (lock, file khai kiểu) thì được duyệt như mọi file khác và chạy lại từ đầu, tối đa ba lần; agent cũng nhận được các file đó, trừ file agent vừa lưu trong lúc ấy: bản của agent còn nguyên và được báo tên.
- Symlink mới, đổi hoặc mất thì báo lỗi, không chép sang bàn kiểm và không chạy gì, kể cả khoá thư viện: thứ nó dẫn tới không có ở đó nên chạy cũng không nói lên điều gì. Không đọc và không ghi gì ở sau một symlink. File mà repo bỏ qua cũng không được chép: app thật sẽ không có chúng.
- Lệnh chạy trong bản sao, bỏ các biến đổi chỗ ghi; máy có `sandbox-exec` thì chặn ghi vào repo thật. Máy khác không có lớp chặn này, và mục 12 nói rõ điều đó: code đang chạy là app của chính người dùng, vẫn chạy hằng ngày trên máy họ.

### 8.4 Duyệt lock

`nsh update` chỉ giải version và ghi file, không chạy mã của thư viện (đã đọc mã nguồn NSH; phần biên dịch trước của nó đã tắt bằng `NSH_PREBUILD=0`). Lock mới được duyệt ngay sau lệnh này, trước mọi lệnh biên dịch hay chạy:

| Gói trong lock mới | Làm |
|---|---|
| Đã có, cùng nguồn | Cho qua. Người dùng đã chọn gói và dải version của nó |
| Đã có, cùng nguồn, trước đây chỉ có TypeScript mà nay có Rust | Dừng: mã biên dịch được quyền chạy lúc build |
| Đã có, đổi nguồn | Dừng |
| Mới, app khai thẳng trong `nsh.json` (lock cũ thiếu hoặc lệch) | Cho qua |
| Mới, kéo theo | Phải thuộc NSH, trong danh sách tin cậy, hoặc đã qua cổng kiểm đúng commit. Không thì dừng |

**Duyệt lại ở mọi lượt của agent**, trước khi chạy gì trong bản sao: agent đổi `nsh.json`, `nsh.lock`, `Cargo.toml` hoặc `Cargo.lock` thì máy khoá lại, không đổi thì thôi, rồi so với lock mà máy đã duyệt lúc đầu. "App khai thẳng" tính theo app gốc, không theo bản agent sửa. Thứ tự cố định, đều trên bàn kiểm: chép sang, khoá lại, chụp danh sách file, duyệt lock và các thư mục được khai, chạy kiểm. NSH tự ghi lại lock ở một bước thì dừng ngay sau bước đó, duyệt lock mới rồi chạy lại từ đầu; ở lượt chạy lại cuối cùng cũng dừng, và báo `nsh.lock` còn đổi. "Khai thẳng" chỉ là tên có trong `nsh.json` của app; gói do một thư viện lấy theo thư mục khai tiếp thì chưa ai chọn. Thư mục mới khai phải được viết thẳng từ file (chỉ có `..` ở đầu, không tuyệt đối, không vòng qua thư mục khác) và có manifest nằm trong danh sách file của repo; cách này loại một lượt cả ba loại: ngoài repo, chỗ repo bỏ qua (`node_modules`), và sau symlink. Vi phạm thì trả cho agent như một lỗi (`library_refused`, `libraries_unresolved`) và chưa build gì.

Ở phần của máy, "dừng" nghĩa là dùng bản lui và nói rõ gói nào. Bản NSH cũ mà ghi lại lock thì không có mốc cũ. Crate Rust của app do Cargo quản lý; `nsh update` chỉ đổi các crate của NSH trong đó, nên không duyệt thêm.

### 8.5 Điều kiện chép về

Máy kiểm chứ không dặn suông. Vi phạm thì trả cho agent như một lỗi, trừ điều cuối:

- Mọi bước chạy tới nơi. `build` luôn chạy thật, không suy từ `test`. "Không có test" chỉ được nhận khi app gốc cũng không có file test.
- Test nào đạt ở mốc cũ thì phải còn và vẫn đạt, so theo tên. Số `test(` và `expect(` trong từng file test không giảm.
- Không file nào bị xoá. `as any`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, ngoại lệ của `audit` không tăng. `tsconfig*.json` không đổi.
- File đổi nằm ngoài thư mục app mà repo có từ hai app: không chép, dùng bản lui ngay. App kia có thể đang chạy bằng bản NSH cũ, nên cả `Cargo.lock` chung cũng không được đổi hộ.

Lỗi có sẵn từ trước không bị đụng tới, và số lượng được báo.

### 8.6 Chép về

Một giao dịch, chỉ có một chiều. Cả máy chỉ chép về một app một lúc.

1. Lấy danh mục của repo thật. **Khác bản gốc ở bất kỳ file nào** (kể cả file không định ghi, file thêm, file mất, chỉ đổi quyền) thì không ghi gì: lấy bản gốc mới, làm lại 8.2, rồi sau bước 4 mới đặt phần agent đã sửa lên. App lúc đó đã chạy được nguyên trạng (người dùng tự sửa xong, hoặc bản NSH mới hơn không còn gãy) thì dừng ở bước 2, không chép gì của agent vào, và chỉ chỗ bản agent đã sửa (`earlier_copy`). Trước khi nói "app chạy được" hay chép về, máy soát lần cuối: app thật còn giống bản gốc, thứ đã cài cho nó (`node_modules`, `.nsh/vendor`) và NSH chưa đổi, không thì làm lại. Chỉ đặt lên file mà bản mới giống hệt bản agent đã bắt đầu sửa; file nào khác thì trả cho agent làm lại, kèm chỗ của bản cũ. Quá 3 lần thì báo là app đang được sửa liên tục.
2. Ghi hẳn xuống đĩa (`fsync`) nội dung, quyền trước và sau của mọi file sẽ đổi, file nào trước đó không có; rồi mới ghi giao dịch. Chỉ dọn sau khi kết quả đã xuống đĩa.
3. Từng file, **lấy ra, soi, đặt vào**: đổi tên file thật sang tên tạm cạnh nó, soi đúng nội dung và quyền đã biết, rồi đặt file mới vào bằng lệnh không ghi đè. Trình soạn thảo lưu đúng lúc đó thì file của họ còn nguyên, lệnh đặt vào báo lỗi. Sai nội dung thì trả file về chỗ cũ, cũng bằng lệnh không ghi đè. Ổ không có hard link thì chép với điều kiện chưa tồn tại; đứt giữa lúc chép thì thành trạng thái lạ và cả hai bản vẫn còn.
4. Đang ghi mà gặp file người dùng vừa lưu: trả các file đã ghi về bản trước bằng đúng cách trên, rồi làm lại như mục 1.
5. Mọi file đã đúng bản sau thì soi các bản cũ của agent trước, **so app lần cuối sau cùng**, rồi ghi kết quả ngay. App không còn là thứ đã kiểm thì ghi `unchecked`: `start` đòi sửa tiếp trên bất kỳ bản NSH nào, kể cả bản mà app từng chạy tốt. Nội dung trước được giữ 7 ngày cho `repair --undo`.

**Đứt giữa chừng**, lần gọi sau nhìn từng file: đúng bản trước, đúng bản sau (còn tên tạm thì dọn), hoặc đang lấy ra (chỗ cũ trống, tên tạm đúng bản trước) thì làm nốt. Có file **không thuộc ba loại đó** thì không đoán: `conflict`, không đụng gì, nói từng file và chỗ cất hai bản. `repair --settled` là người dùng báo đã tự xử lý; app khi đó coi như chưa kiểm. Hết chỗ hoặc bị từ chối ghi thì giao dịch còn đó: gọi lại là ghi tiếp, `--undo` đưa mọi file về bản trước dù mới ghi được một phần, `--settled` là lối ra cuối. Trong lúc này `--give-up` bị từ chối. Trước khi quay chiều, từng file đang dở được đưa hẳn về một trong hai bản, không thì chiều ngược sẽ coi nó là file lạ.

`repair --undo` của một lần sửa **đã xong** là đúng giao dịch này theo chiều ngược: chỉ chạy khi mọi file còn đúng bản sau, chỉ xoá file mà lần sửa đã thêm. Khôi phục xong thì app dùng bản lui, không có bản lui thì ghi `unfit`, nên `start` kế tiếp không sửa lại ngay.

**Không chặn được:** chương trình còn mở file cũ và ghi vào đó *sau* khi file đã được thay xong. Ghi trước lúc đó thì bước soi lại thấy và giữ bản của họ.

### 8.7 Bản lui

- Dùng được khi bản NSH cũ đã `build` được đúng app đó ở mốc cũ. App đang ở bản lui thì `catalog` và `kit` cũng theo bản đó: kết quả thử trên bản hiện tại không được tính, và không thử thêm thư viện mới. Không tạo được bản sao thì không thử trên app thật, vì bản cũ có thể ghi lại lock của nó: dùng bản nằm trong dải app khai, và nói là chưa thử (`tried: false`).
- Ghi theo app: đường dẫn, bản NSH đã thất bại, dấu của bốn file ở 8.1, ngày, lý do. `start` và `verify` lấy bản NSH của app từ một hàm chung. Link `nsh` chung không bao giờ đổi.
- Không có bản nào dùng được thì ghi `unfit` kèm lý do. `start` báo `report_unfit` và không thử lại tới khi có điều kiện ở 8.1.
- Lượt dọn bản cất không xoá bản đang có app lui về hoặc đang dùng làm mốc cũ.

### 8.8 Nhiều phiên, và bản NSH đổi giữa chừng

- Lệnh `repair` và `verify` của một app loại trừ nhau. Hai khoá của `repair` không hết hạn khi tiến trình giữ nó còn sống. Windows không cho biết tiến trình bắt đầu lúc nào, nên ở đó khoá vẫn hết hạn sau 45 phút và được gia hạn sau từng bước. Tiến trình ngủ quá hạn mà có phiên khác nhận khoá thì lúc thức dậy nó tự dừng: trước mỗi lệnh được chạy, trước mỗi lần ghi trạng thái và sau mỗi bước nó đều soát xem khoá còn là của mình không.
- Giữa hai lần gọi, **mã lượt** giữ chỗ: gọi không có mã trong 30 phút nhận `busy_elsewhere`; quá 30 phút, hoặc người dùng bảo giành lấy (`--force`), thì nhận tiếp với mã mới, mã cũ hết hiệu lực ngay từ lúc đó, dù tiến trình nhận tiếp có chết giữa chừng.
- Khoá thuộc về **lần lấy khoá**, không thuộc về mã công việc: một việc được mở hai lần thì chỉ lần sau còn giữ khoá.
- Lần sửa do bản skill khác mở, mà cách ghi đã khác, thì trả `other_version` và không đụng vào.
- Đang sửa dở, đang chép dở hay `conflict`: `verify` cả hai pha trả `repair_open`, kể cả lệnh đã xếp hàng từ trước. `start` không cập nhật NSH cho app đó, và chỉ trả bước giải quyết trước khi cho làm việc khác.
- Lệnh `repair` giữ báo hiệu đang dùng NSH. So lại bản NSH sau khi kiểm và ngay trước khi chép về: khác thì làm lại từ bước 1 của 8.2, mang theo phần agent đã sửa.

**Cấm, kể cả khi đang tự động:** sửa thẳng app thật trong lúc sửa chữa, tự commit hay push.

**Lỗi của chính NSH:** agent viết ca tối thiểu trong thư mục được giao, sửa vòng ở đúng một chỗ, và đưa người dùng nội dung để báo lỗi.

## 9. Cổng và adapter

| Interface (theo việc) | Lõi hỏi gì | Adapter bản đầu | Cắm thêm được | Chọn theo |
|---|---|---|---|---|
| `Toolchain` | Đang có bản nào, nâng, cất bản đang có | `official-install`, `homebrew`, `report-only` | `scoop` | nơi NSH được cài |
| `ModuleProbe` | Bộ export này có chạy được với bản NSH này không | `local-probe` | chạy từ xa | composition |
| `RepoIndex` | Tìm repo, hồ sơ, gói mã của một commit | `github` | `crates-io` | `sources.json` |
| `Boxes` | Trải gói mã lạ ra chỗ riêng để đọc | `local-box` | | composition |
| `SourceScan` | Export này kéo theo file nào, dùng API nào; màn của app vẽ bằng gì | `ast-grep` | bộ phân tích khác | composition |
| `DuplicateScan` | Đoạn nào trùng nhau | `jscpd` | `nsh-devtools` | composition |
| `AppProject` | Đọc app, thêm file mới, nâng dải version | `local-app` | | composition |
| `Workspace` | Chép repo ra ngoài, danh mục của một cây, đặt lại từng file có điều kiện | `local-workspace` | | composition |
| `UpgradeNotes` | Giữa hai version có gì phải đổi | `nsh-site` | | composition |
| `AppChecks` | Lỗi của app dưới một bản NSH, đã xếp dạng chung | `local-checks` | | composition |
| `Clock`, `StateStore`, `Jobs` | Giờ, trạng thái, khoá và tiến trình nền | thật | bản giả cho test | composition |
| `UiPrimitives` (trong app) | Control cơ bản cho kit | `nsh-ui`, `tsx-base` | thư viện khác | app có Rust hay không, ghi ở `ui-map.md` |

- Chạy lệnh ngoài là chuyện riêng của adapter. Lõi không thấy tên lệnh, tham số hay mã thoát.
- Mỗi adapter khai mình làm được gì (vd có chặn được mạng không, có cất được bản cũ không) và trả lỗi theo bộ mã chung. Lõi quyết theo khai báo đó, không hỏi đang chạy adapter nào.
- Mọi luật (cổng kiểm, thứ tự chọn, dấu ngày, các bước sửa, điều kiện dừng) nằm ở lõi. Adapter chỉ trả dữ kiện.
- Tên thư viện, danh sách tin cậy, thứ tự ưu tiên là dữ liệu trong `data/`, không nằm trong lõi.
- Mỗi interface có adapter giả và bộ test hợp đồng. Test `architecture_rules` đỏ khi lõi nhắc tên thư viện hay hãng, import adapter, hoặc adapter gọi nhau. Có một bài thử thêm adapter thứ hai chỉ bằng thư mục của nó và một dòng ở composition.

## 10. Thư mục

```
nsh-skills/
  README.md, LICENSE       cho người dùng, tiếng Anh
  skills/nsh-app/
    SKILL.md               bảng tình huống và luật, ngắn
    references/            screens.md, repair.md, catalog.md: đọc khi cần
    scripts/               nsh-app.mjs, core/, adapters/, composition.mjs
    assets/ui/             kit
    data/                  trusted.json, sources.json, ui-surface.json, catalog.json
  tests/   evals/   plans/   context.md
```

Chỉ một skill nên `scripts/` là mã gốc, không cần bước sinh bản chép.

## 11. Các bước

Sau bước 2, phần kit của bước 4 chạy song song với bước 3.

### Bước 1. Thử nhỏ, chốt hướng

- Đã xong: nâng thật, ngắt giữa chừng, đường dẫn có dấu cách, cài bản cũ bên cạnh, cổng kiểm cách ly, trình cài một lệnh.
- Đã xong: `nsh-ui` và một nền TSX trong cùng app, `check` và `test` xanh. Ảnh sáng và tối làm cùng kit ở bước 4.
- **Ca biên bắt buộc:** ngắt giữa lúc nâng (đã thử); link `nsh` chung bị đổi (đã thấy, chặn bằng `HOME` riêng); đường dẫn có dấu cách (đã thử).
- **Bề mặt rủi ro:** build `nsh-ui` chạy mã bên ngoài, chỉ làm trong thư mục tạm, ghim version. Dữ liệu cá nhân: không.
- **Kết quả:** đạt, 28/12/2026.

### Bước 2. Lõi, `start`, cập nhật hằng ngày (P1)

- **Đã xong 28/12/2026.** 102 test; 25 lần cố tình làm hỏng luật đều bị bắt. Nâng thật 0.11.0 lên 0.11.1 mất 7,75 giây, lần gọi thứ hai 0,10 giây. Phần chờ lượt nâng của `verify` và hai phần cập nhật / tìm repo độc lập làm cùng bước 3.

- **Ca biên bắt buộc** (đầu vào xấu nhất cạnh tên test):
  - `test_second_start_same_day_skips`: 23:59 rồi 00:01; đổi múi giờ; đồng hồ lùi về hôm qua.
  - `test_forced_update_ignores_stamp_and_joins_live_job`: ép cập nhật khi lượt trước còn chạy.
  - `test_two_sessions_run_once`: hai phiên cùng giây; worker chết nhưng `nsh upgrade` còn sống; số tiến trình đã cấp lại cho chương trình khác; worker cũ ghi kết quả sau khi khoá đã đổi chủ.
  - `test_offline_still_works`: đứt mạng giữa chừng; vẫn trả JSON, không ghi dấu.
  - `test_partial_success_is_not_full`: nâng xong nhưng tìm repo lỗi; bản mới đã vào nhưng runtime bị rớt, lần sau vẫn biết thiếu gì.
  - `test_slow_upgrade_goes_background`: quá 90 giây; phiên chính đã thoát; qua ngày mới khi lượt cũ còn chạy.
  - `test_upgrade_waits_for_sessions_using_nsh`: phiên khác đang giữa việc; phiên đó bị giết mà chưa gỡ báo hiệu; báo hiệu quá hạn.
  - `test_previous_build_is_kept`: cất bản cũ lỗi thì chưa nâng; nightly; dọn bản thứ ba nhưng giữ bản app đang lui về.
  - `test_update_intent_leaves_app_alone`: đứng trong app gãy có lần sửa dở mà chỉ nhờ cập nhật NSH.
  - `test_install_kinds`: Homebrew, Scoop, mise, build từ nguồn, nightly, thông báo lạ; đúng lệnh cố định hoặc không lệnh nào; loại "chỉ báo" vẫn tìm repo.
  - `test_start_never_touches_app`: app có module Rust, thiếu `nsh.lock`; so từng byte thư mục app trước và sau.
  - `test_second_app_same_day_is_still_checked`: app A đã kích hoạt nâng, app B mở sau.
  - `test_output_is_one_json_always`: lệnh con chết vì tín hiệu, in nửa chừng, in chữ lạ; thư mục trạng thái không ghi được; file trạng thái hỏng.
  - `test_decision_order`: vừa có lần sửa dở, vừa chưa cập nhật, vừa không hợp version, với từng ý định.
  - `test_read_intent_has_no_side_effect`: `read` khi mọi thứ đều tới hạn.
  - `test_not_an_nsh_app`: thư mục trống, thư mục nhà, `nsh.json` hỏng, thư mục con của app.
- **Race:** đọc lại dấu ngày sau khi giữ khoá; mỗi phần một file trạng thái, ghi bằng file tạm rồi đổi tên; chỉ lượt còn giữ khoá được ghi kết quả.
- **Bề mặt rủi ro:** chỉ gọi GitHub và nsh.dev, không gửi thông tin máy hay project.
- **Xong khi:** test xanh; nâng thật từ bản cũ; lần `start` thứ hai dưới 1 giây.

### Bước 3. Tìm repo và catalog (xong 28/12/2026)

Chạy thật ngày 28/12/2026: đọc 130 repo trong 25 giây, còn 6 thư viện, 1 dùng được ngay (`tyray-nsh-ui`, 300 component), 1 cần theme riêng (`shadcn-nsh`, 350), 4 bị loại có mã lý do. Chạy tay thêm: `nsh-material` qua cả 90 component. 61 lần cố ý phá luật đều bị test bắt.

- **Ca biên bắt buộc:**
  - Mạng và repo: hết lượt API; repo đổi tên, bị xoá, đổi chủ; tag trỏ sang commit khác; quét lỗi giữa chừng không xoá mục đã có.
  - Gói mã: symlink; đường dẫn `../`; gói phình to khi giải nén; tên file lạ.
  - An toàn: TSX nhưng có dependency Rust; ảnh từ URL; clipboard sau khi bấm; gọi mạng qua tên khác hoặc `globalThis`; `import()` động; hàm riêng trùng tên `fetch` không bị loại oan; component sạch nằm chung file gom với component không sạch; file cùng gom gọi API cấm ngay lúc nạp.
  - Chạy thử: lệnh in "xong" nhưng thoát khác 0; build xanh mà cảnh báo thiếu class của theme; máy không có công cụ chặn.
  - Chữ lạ: mô tả repo hoặc thông báo lỗi chứa lệnh dụ agent không lọt vào JSON.
  - Version: kiểm trên 0.10 rồi máy lên 0.11 giữa chừng; repo đang dùng được mà bản mới không qua thì giữ commit cũ; `nsh.lock` ra commit khác với bản đã kiểm; người dùng gọi đích danh thư viện không qua cổng.
- **Bề mặt rủi ro:** cao nhất skill này: mã không tin cậy từ mạng. Không thực thi mã của repo ở tầng nào.
- **Xong khi:** chạy trên kết quả tìm thật, mỗi repo có trạng thái và mã lý do; app không phải thư viện bị loại hết; em đọc lại từng repo được `usable`.

### Bước 4. Quy trình nhiều màn, kit, `audit` (xong 28/12/2026)

- **Đã xong:** 20 khối trên cả hai nền, mỗi nền 26 test, ảnh sáng / tối / khổ 360 đã soi. `verify` chụp mốc rồi chỉ tính lỗi mới: 0,7 giây với app TSX nhỏ. `audit` có 40 app mẫu, kit tự qua `audit`. 365 test; 80 lần cố ý phá luật, còn 3 lần không bị bắt vì không đổi kết quả.
- **Race:** hai phiên cùng kiểm một app thì chạy một lần, cả hai nhận kết quả; app đổi giữa lúc kiểm thì không lưu mốc và không báo sạch; đang kiểm thì lượt nâng NSH phải chờ, kể cả lượt nâng từ chính app đó.

- **Ca biên bắt buộc:** chữ có dấu chồng không bị cắt; nhãn dài ở khổ 360; bấm nút hai lần liền; dữ liệu nền đổi khi đang gõ trong `FormDialog`; popup trong dialog thì Esc chỉ đóng popup; `import * as`; import qua alias và qua file xuất lại; class ghép động; ngoại lệ thiếu lý do; app chưa có `src/ui`; app đã có file trùng tên với kit.
- **Bề mặt rủi ro:** `SecretField` và `CopyButton` chạm bí mật, mặc định che và không ghi log. `audit` chỉ đọc.
- **Xong khi:** kit qua `nsh check` và `nsh test` trên cả hai nền; cài thử từng lỗi thì `audit` đỏ.

### Bước 5. Tự sửa (xong 28/12/2026)

- **Đo trên NSH thật:** app viết cho 0.10.1, dùng `Picker.pickFolder` nay đã bỏ, nằm trong một repo git.
  - Lần gọi đầu mất 1,6 giây, trả đúng hai lỗi do nâng version; app không đổi. Thử chèn `@ts-ignore` thì bị từ chối. Sửa đúng thì chép về hai file, sau đó `--undo` trả lại đúng từng byte.
  - App dùng thư viện chỉ nhận 0.10: đi tới bản lui, `verify` trên bản lui sạch, link `nsh` chung không đổi.
  - Ổ đĩa đầy thật (ảnh đĩa 4 MB): báo `no_room`, file của người dùng còn nguyên.
- **Test:** 616 ca của cả skill. Cố tình làm hỏng từng chỗ trong phần tự sửa và phần lock: chỗ nào không bị bắt thì hoặc thêm test, hoặc bỏ điều kiện thừa, hoặc đã có lớp chặn thứ hai.
- **Lỗi tìm ra nhờ chạy thật và làm hỏng thử:** 0.10 không nhận `--reporter`; lỗi ở file tên `network.ts` bị hiểu là mất mạng; trang ghi chú lạ làm bộ đọc chạy gần hai phút; một file `.DS_Store` làm mất dấu mọi bản sao; mất mạng một nhịp là bỏ hết phần agent đã sửa. Đều đã sửa và có test.


- **Ca biên bắt buộc** (đầu vào xấu nhất cạnh tên test):
  - `test_copy`: sửa chưa commit, file chưa theo dõi, tên có dấu cách, xuống dòng, chữ có dấu; submodule lồng nhau có file sửa, file mới và file đã xoá; không có git; symlink ra ngoài qua một symlink khác; `path` ra ngoài nằm trong `Cargo.toml` của crate con; `path` vào submodule chưa tải; hết chỗ.
  - `test_nothing_to_repair`: bản vá không gãy gì thì app không đổi một byte; app có lỗi sẵn từ trước; app không khai dải; gọi `start` lần nữa không sửa lại.
  - `test_put_one_file`: người dùng lưu đúng lúc file đang được lấy ra; trình soạn thảo ghi tiếp vào file cũ qua tay cầm đang mở; chỉ đổi quyền; file bị thay bằng symlink; thư mục cha bị thay bằng symlink; ổ không có hard link.
  - `test_live_app_moved`: file đổi là file không định ghi; người dùng thêm một file; người dùng và agent cùng sửa một file; app đổi liên tục.
  - `test_interrupted_apply`: đứt trước và sau từng lần ghi, kể cả giữa lần đổi tên cuối và lần ghi kết quả; rồi người dùng sửa một file; hết chỗ ở file thứ hai.
  - `test_undo`: giao dịch mới ghi được một nửa; file có quyền chạy, file không kết thúc bằng xuống dòng, file mới thêm nay đã bị người dùng sửa.
  - `test_turns`: hai phiên cùng gọi trong một giây; mã cũ gọi lại sau khi bị thay; agent cũ ghi tiếp vào bản sao của mình.
  - `test_barrier`: `verify` đã xếp hàng ngay trước khi chép về; `start` khi `conflict`; khoá chép về của một tiến trình ngủ quá 45 phút.
  - `test_libraries_by_agent`: agent đổi lock và mã nguồn ngay giữa `check` và `test`; thư mục trong `node_modules`, sau symlink, tuyệt đối, vòng qua thư mục khác (`scratch/../libs/a`), ở gốc repo; crate khai file chứ không khai thư mục; thư viện trong repo khai tiếp một chỗ ngoài repo, hoặc kéo theo gói không ai chọn; gói đã bỏ khỏi manifest mà còn trong lock.
  - `test_bench`: file thành thư mục và ngược lại; symlink của repo bị thay bằng thư mục; NSH tự ghi lại lock giữa `check`; công cụ sinh file mỗi lần một khác; đường dẫn bàn kiểm lọt vào câu báo lỗi; quét dọn khi lượt sửa còn mở; lock đổi ở lượt chạy lại cuối, kể cả khi repo bỏ qua `nsh.lock`; thư mục thành symlink ra ngoài; agent lưu file đúng lúc file của máy sắp chép sang.
  - `test_edits_survive`: làm lại hai lần liền; làm lại rồi hết chỗ, hỏng lock, hoặc app tự chạy được; tiến trình chết giữa lúc làm lại; người dùng làm hỏng `nsh.json` lúc agent đang sửa; mất bàn kiểm hoặc bản gốc trên đĩa; nhận tiếp lượt mà không đủ chỗ chép; agent lưu tiếp vào bản cũ lúc máy đang kiểm bản mới, hoặc lúc đang chép về; ba bản nối nhau, mỗi bản đủ 7 ngày của nó.
  - `test_last_look`: app hoặc NSH đổi ngay trước lúc kết luận "không cần sửa" và ngay trước lúc chép về.
  - `test_lease`: phiên hai nhập vào lượt kiểm phiên một đang chạy, rồi phiên một xong trước; `clean` cất sẵn không ai lấy; mốc cất sẵn được phiên khác lấy; mất mã; quay lại sau 5 giờ; máy ngủ 10 giờ giữa `check`; tiến trình ngủ quá hạn khoá ở máy không biết giờ bắt đầu.
  - `test_lock_fit`: lock thiếu hoặc lệch khi `verify`, ở cả hai pha, với NSH thật; bản mới hoặc bản cũ ghi lại lock khi thử nguyên trạng; thư viện cạnh app đổi sau khi đã `clean`; hai địa chỉ chỉ khác chữ hoa; địa chỉ có cổng 443, cổng lạ, tên người dùng.
  - `test_two_versions`: mốc, kết quả cất sẵn, lượt sửa đang mở và phần khôi phục của bản skill khác; skill cập nhật giữa `before` và `after` (`tests/cli/editions.test.mjs`); bản cất bị sửa một file thì không chạy file nào của nó.
  - `test_lock_review`: đổi nguồn mà giữ tên; gói mới kéo theo của gói tin cậy; cùng nguồn nhưng nay có Rust; lock thiếu; lock không phải JSON; `nsh update` lỗi sau khi đã đổi `Cargo.toml`.
  - `test_classification`: lỗi có sẵn cùng nội dung khác file; bước test cũ không chạy được; thiếu trình biên dịch; không có bản cũ.
  - `test_cheating_is_refused`: bỏ một thư mục test ra khỏi lượt chạy mà vẫn giữ file; bớt `expect`; `as any`; ngoại lệ `audit`; nới `tsconfig`.
  - `test_shared_files`: hai app chung workspace Cargo; một app nhiều crate.
  - `test_fallback`: bản cũ trả lời `--version` mà không build được app; bản lui bị xoá khỏi đĩa; qua nửa đêm lúc đang làm; lock đổi.
  - `test_toolchain_changes_midway`: NSH bị thay giữa `check` và `build`, cùng số version khác bản dựng.
- **Bề mặt rủi ro:** sửa code người dùng, nên app thật chỉ đổi ở bước chép về và khôi phục được. Ghi chú nâng cấp là chữ từ mạng: nằm trong file riêng, là dữ liệu, không phải lệnh. Dữ liệu cá nhân: bản sao nằm trong thư mục trạng thái, quyền 0700; bản của máy xoá khi xong, bản agent đã sửa xoá sau 7 ngày.
- **Xong khi:** app viết cho 0.10 lên 0.11.1 và xanh; app dùng thư viện chưa theo kịp đi tới bản lui và vẫn chạy, link `nsh` chung không đổi; khôi phục đúng từng byte.

### Bước 6. Đo và chuẩn bị phát hành

- **Tự động có thật không:** chạy agent với câu nhờ bình thường, không nhắc tên lệnh, trong từng tình huống ở mục 5. `start` phải được gọi ở mọi lượt có đụng tới app, với đúng ý định (câu chỉ hỏi kiến thức thì không cần); thiếu một lượt thì sửa lời trong `SKILL.md` rồi đo lại, không dùng lệnh nhúng.
- Cùng đề "app 10 màn", dựng hai lần: chỉ skill chính thức, và thêm skill này. So số chỗ trùng, style ghi tay, kết quả `check` và `test`, ảnh.
- Cài bằng `npx skills add` từ thư mục sạch.
- **Ca biên bắt buộc:** thêm màn thứ 11; nạp skill ở thư mục không phải NSH; máy không có Node; người dùng từ chối lệnh.
- **Bề mặt rủi ro:** lộ thông tin riêng khi công khai. `test_public_content` đỏ khi có đường dẫn nhà, email hoặc chữ không phải tiếng Anh trong `skills/`. Email trong lịch sử git đổi sang địa chỉ ẩn trước khi đẩy lên.
- **Xong khi:** bản có skill không còn chỗ trùng do `audit` báo; `gpt-6.2-sol` review không còn P1.
- **Kết quả đo 28/12/2026** (mỗi bản dựng một lần, cùng model, cùng đề; cả hai qua `check` và `test`):

  | App 10 màn | Có skill | Chỉ skill chính thức |
  |---|---|---|
  | Khối lặp giữa các màn | 0 | 21 |
  | Style chữ ghi tay trong màn | 0 | 153 |
  | Phần tử gốc của NSH dùng thẳng trong màn | 0 | 91 |
  | Dòng code của 10 màn | 1.453 | 3.090 |
  | Dòng code cả app | 4.875 | 6.114 |
  | Thời gian dựng | 16 phút 39 giây | 10 phút 36 giây |

  - Ảnh sáng và tối: bản không có skill bị chữ đè lên nhãn ở màn Overview. Bản có skill bị thanh cuộn đè mép hàng; đã thêm quy tắc vùng cuộn vào `screens.md`, thử lại trên app thì hết.
  - **Màn thứ 11** (agent khác, câu nhờ bình thường): 202 dòng, ghép từ khối có sẵn, không thêm component mới; `audit` vẫn 0 lỗi.
  - **Tự động:** các câu nhờ bình thường (tạo app, sửa app, "đừng đụng NSH", "Update Native Shell please.", thư mục không phải NSH) đều gọi đúng lệnh. Bị từ chối chạy Node thì agent kiểm tay bằng `nsh check` / `nsh test` và nói rõ phần nào chưa kiểm.
  - **Model nhỏ hay bỏ qua skill ở câu đổi một từ:** Haiku 5.5 gọi `start` 2/5 lần; thêm một dòng nhắc trong `CLAUDE.md` của app thì 4/5. Sonnet 5.6 gọi đủ ở mọi câu đã thử và truyền đúng `--lease`. Skill không tự ghi vào file hướng dẫn của người dùng; README chỉ cách thêm dòng đó.
  - **Cài:** `npx skills add` thấy đúng một skill, file giống hệt bản gốc, `start` chạy được.

## 12. Rủi ro còn lại

- **Cổng kiểm không bắt được mọi mã xấu.** Nó chặn theo danh sách cho phép, không thay được người đọc. README nói rõ và có cách tắt tự dùng repo mới.
- Máy không có Node thì phần quyết định tự động không chạy, agent làm theo bước viết tay.
- **Tự sửa chạy app trong bản sao, không phải trong hộp kín.** Trên Mac, lệnh con không ghi được vào repo thật. Trên Linux và Windows thì không có lớp chặn đó.
- **Windows:** máy ngủ hơn 45 phút giữa một bước kiểm rồi thức dậy thì bước đó có thể còn chạy cùng lúc với lượt đã nhận thay. Kết quả của nó bị bỏ, không ghi vào đâu.
- Nâng NSH ảnh hưởng mọi app trên máy. App khác được kiểm và sửa khi người dùng mở nó.

## 13. Review plan

**Lượt 1, `gpt-6.2-sol`, 28/12/2026:** 23 mục (11 P1, 10 P2, 2 P3). Đã kiểm lại các mục nặng trên mã nguồn NSH.

- - **Nhận 22 mục:** 1 đến 4, 6 đến 23.
- **Nhận một phần mục 5** (quyền chạy Rust): bỏ tin theo tên tổ chức, chuyển sang mã số repo. Không ghim từng bản phát hành của `nsh-ui`, vì NSH ra minor hằng tuần và nền này đã được chốt; ghim thì mọi app dùng nó đứng lại chờ duyệt tay.

**Lượt 2 (chỉ phần đổi), 28/12/2026:** 12 mục cũ đã xong, 11 mục cũ mới xong một phần, thêm 11 mục mới (6 P1, 5 P2). Các P1 mới dồn vào `start` và phần tự sửa, nên đổi thiết kế hai phần này thay vì vá: `start` chỉ đọc app, và mọi việc sửa làm trên bản sao rồi mới chép về.

- **Nhận 21 trong 22 mục**, gồm các phần còn lại của lượt 1.
- **Bỏ một phần:** ghim từng bản phát hành của `nsh-ui` (lý do ở trên), và chặn thư viện Rust người dùng đã gọi đích danh. Gọi đích danh là quyết định của chủ máy; skill chỉ báo và ghim version.

**Lượt 3 (chỉ `start`, bản sao, phân loại lỗi), 28/12/2026:** 4 trong 6 P1 của lượt 2 đã xong. Còn 7 P1 cùng một gốc: phiên khác thay NSH giữa chừng, và lệnh con ghi hoặc tải ra ngoài bản sao.

- **Nhận hết** trừ hai điểm đã nêu lý do ở lượt 2. Module Rust kéo theo của `nsh-ui` cũng phải nằm trong danh sách tin cậy.
- Phần tự sửa (mục 8) được review riêng thêm một lượt ngay trước khi code bước 5.

**Lượt 4 (chỉ mục 8 và bước 5), 28/12/2026:** 20 mục (14 P1, 6 P2). Đây là lượt thứ hai liền ra P1 mới ở phần này, nên thiết kế lại cho gọn: giao dịch một chiều không đoán, mỗi lượt một bản sao, bỏ tự cài NSH cũ, bỏ dọn style trong lúc sửa.

- **Nhận 14 mục:** 1 đến 8, 11, 14, 15, 16, 18, 20.
- **Nhận một phần 6 mục:**
  - 9 (cách ly lệnh con): dùng `sandbox-exec` khi có. Không dừng ở máy không có, vì code chạy là app của chính người dùng; bước so danh mục bắt được khi lỡ ghi ra ngoài.
  - 10 (mã biên dịch): chặn gói cùng nguồn mà nay mới có Rust. Không duyệt lại từng bản của gói Rust người dùng đã chọn.
  - 12 (gian lận test): so theo tên test đã đạt, khoá `tsconfig`, `build` chạy thật. Không dò câu `expect` nằm ở nhánh không chạy tới, vì máy không quyết được.
  - 13 (NSH đổi giữa chừng): so bản dựng sau khi kiểm và trước khi chép về. Không cất thêm bản NSH mới.
  - 17 (dấu của bản lui): bỏ hẳn việc theo dõi mã nguồn, chỉ theo bốn file khai version.
  - 19 (cài bản cũ): bỏ. Thêm vào đó, không có bản cũ thì vẫn sửa, với điều kiện mọi lỗi phải hết.

**Lượt 5 (chỉ phần đổi, `gemini-4-hydrogen-high` vì Codex còn 23%), 28/12/2026:** 22 mục (11 P1, 10 P2, 1 P3). Phần lớn là câu chữ chưa nói rõ điều code đã làm.

- **Thêm vào thiết kế:** `--undo` khi giao dịch còn dở; tự trả lại các file đã ghi khi người dùng lưu đúng lúc đó; khoá trên Windows; submodule chưa tải; bước không có mốc; "không có test"; dấu của workspace Cargo; `unfit` sau khi khôi phục.
- **Bỏ:** `verify` chạy trong bản sao khi lock lệch. Trả `lock_out_of_date` là đủ và bớt một đường tải gói.
- **Không nhận:**
  - `HOME` và cache riêng, dừng ở máy không có lớp chặn: đây là app của chính người dùng, và cache riêng thì mỗi lần sửa phải tải lại hết.
  - Khoá theo repo thay cho theo app: app kia chỉ có thể đọc trúng vài mili giây đang ghi, và lần kiểm sau là đúng.
  - Chặn gói có Rust khi app khai thẳng mà không có lock cũ: `nsh dev` của chính người dùng cũng tải và build gói đó.
  - Đổi hộ `Cargo.lock` chung của nhiều app: lý do ở 8.5.

## 14. Review code

**Lượt 1 (cả nhánh, `gpt-6.2-sol`), 28/12/2026:** 11 lỗi, nhận hết, mỗi lỗi một test.

**Lượt 2 (chỉ phần sửa của lượt 1), 28/12/2026:** 17 mục (6 P1, 11 P2). P1 rơi lại đúng ba chỗ vừa vá, nên thiết kế lại ba phần đó thay vì vá tiếp: duyệt thư viện trong lúc sửa (8.4), báo hiệu đang dùng NSH và độ khớp của lock (mục 5). Ca biên đã liệt kê ở bước 5: `test_libraries_by_agent`, `test_lease`, `test_lock_fit`.

- **Nhận 15 mục và một phần mục 17.** Các mục ngoài ba phần trên: so địa chỉ repo theo từng máy chủ; bản lui dùng lại được thư viện đã duyệt trên chính bản đó; `kit` đọc câu import chứ không tìm chữ; `audit` đi theo import ra ngoài các thư mục quen thuộc và nhận nhiều nơi đặt màn; đường dẫn sang ổ đĩa khác không bị coi là ở trong app.
- **Không nhận:**
  - Lượt sửa mở từ trước khi có bản vá thiếu `lock` trong trạng thái: skill chưa phát hành, không ai có lượt sửa như vậy.
  - Tráo thư mục đúng khoảnh khắc giữa kiểm và ghi trên Windows: kẻ làm được việc đó đã có quyền ghi vào app của người dùng.

**Lượt 3 (chỉ phần sửa của lượt 2), 28/12/2026:** 12 mục (8 P1, 4 P2), nhận hết. P1 vẫn ở ba phần của lượt 2, và cùng một gốc: skill đoán việc NSH đã biết, và kiểm trên bản mà người khác còn sửa được. Lần này đọc mã nguồn NSH trước rồi mới chốt lại thiết kế:

- Kiểm trên **bàn kiểm** không ai biết đường dẫn, thay cho bản làm việc của agent (8.3, 8.4).
- Độ khớp của lock theo đúng luật của NSH, có lưới đỡ khi đoán sai cả hai chiều (mục 5).
- Báo hiệu đang dùng NSH theo **mã riêng từng việc**, bỏ cách dùng chung và khoảng chờ 15 phút (mục 5).
- Dấu của app tính cả thư viện lấy theo thư mục. `audit` đọc file theo từng lớp import, nên một file sinh sẵn rất dài không liên quan không làm hỏng cả lượt. Màn hình nằm ở nhiều thư mục cùng lúc đều được tính. `kit` bỏ chú thích mà không cắt nhầm chữ trong chuỗi.
- Windows không có giờ bắt đầu tiến trình: thêm bước tự dừng khi mất khoá (8.8), không gọi PowerShell để lấy giờ vì mỗi lần mất khoảng nửa giây mà khoá được soi liên tục.

**Lượt 4 (chỉ phần sửa của lượt 3), 28/12/2026:** 12 mục (10 P1, 2 P2). Không mục nào nói phần thiết kế lại ở lượt 3 là sai hướng; lỗi nằm ở chỗ nối của nó. Gom theo gốc rồi sửa một lần, mỗi mục một test, và các test đó đều đỏ trên bản đã review:

- **Lock lệch:** gọi lại là qua được. Nay phải nói rõ đã khoá lại (`--updated`). Nguồn của `nsh-extra` theo đúng crate app khai (mục 5).
- **Phần agent đã sửa** có thể mất khi làm lại hai lần. Nay bản cũ chỉ bị xoá khi đã có bản thay (8.3).
- **Hai phiên chung một bàn kiểm** sau khi nhận tiếp. Nay mỗi lượt một bàn (8.3), và soát khoá trước từng lệnh (8.8).
- **Symlink** kéo mã ngoài repo vào bàn kiểm; dấu của app bỏ sót thư mục là symlink (8.3).
- **Kết luận "không cần sửa"** dựa trên bản chụp cũ. Nay có lần soát cuối (8.6).
- **Lock đổi ở lượt chạy lại cuối** mà vẫn chạy tiếp (8.4). File vừa lưu bị file của máy ghi đè (8.3).
- `audit`: màn hình không đọc được mà đổi nội dung thì là lỗi mới. `kit` chỉ đọc cú pháp import thật.
- **Nhận một phần:** trên Windows, bước kiểm đang chạy của tiến trình ngủ quá hạn vẫn chồng lên lượt thay nó. Kết quả bị bỏ, còn việc chồng thì ghi ở mục 12.

**Lượt 5 (chỉ phần sửa của lượt 4), 28/12/2026:** 13 mục (10 P1, 3 P2). P1 lại rơi vào phần lock và phần agent đã sửa, nên bỏ bớt thay vì vá tiếp. Nhận hết, mỗi mục một test:

- **Bỏ hẳn việc đoán lock còn khớp** (mục 5), cùng `lock_out_of_date`, `--updated` và phần đọc `Cargo.toml`. Mỗi luật thêm vào để đoán đúng hơn lại mở ra một cách đoán sai mới. NSH tự biết việc này; skill chỉ cần không gọi lượt đó là sạch.
- **Bản của agent không bị xoá ngay nữa** (8.3), nên không còn khoảnh khắc nào làm mất file vừa lưu. Máy chỉ phải nói có gì ở đó.
- **Khoá theo lần lấy, bàn kiểm mới sau khi tiến trình chết** (8.3, 8.8).
- Chép file về bản của agent bằng lệnh không ghi đè, có soi lại như lúc chép về app.
- Dấu của app theo đích của symlink; file không đọc được không bao giờ là `clean`; kết luận "không cần sửa" soát cả `node_modules`; symlink bị từ chối trước khi khoá thư viện; `export default` không bị coi là tái xuất.
- Phá từng chỗ vừa viết (61 chỗ) để đo test: 12 chỗ lúc đầu không test nào bắt được, trong đó có hai lỗi thật.

**Lượt 6 (chỉ phần sửa của lượt 5), 28/12/2026:** 11 mục (6 P1, 5 P2). Lần này lỗi nằm rải rác, không dồn vào phần vừa thiết kế lại, nên sửa từng chỗ, mỗi mục một test:

- **Lock mà repo bỏ qua** nay được chép vào bản sao và được chép về như mọi file khác. Trước đó bản "chạy đúng như app đang có" không có lock, nên có thể báo "không cần sửa" cho một app đang hỏng.
- **Đĩa đầy** ở nơi không có hard link: file đã lấy ra luôn được trả lại bằng đổi tên, không cần thêm chỗ.
- **Thứ đã cài cho app** được soi trước khi chép, nên cài lại đúng lúc đang chép thì bản sao bị coi là cũ.
- **Dấu của app** tính cả đích cuối của symlink qua nhiều chặng, và cả việc soi có trọn vẹn hay không.
- `unread_file` không còn ngoại lệ nào che được. `kit` chỉ đọc import ở đầu file. Lượt cập nhật tự chạy trong ngày không được tính là lượt người dùng yêu cầu.
- Giành lượt hoặc làm lại từ đầu mà agent trước còn lưu thêm: được báo, mỗi thay đổi một lần. Làm lại mà có symlink bị đổi: báo việc đó trước, không khoá thư viện.
- **Dọn bản sao** theo tên bản sao có mặt ở bất kỳ đâu trong trạng thái, nên bản khác của skill có ghi theo kiểu khác thì bản sao của nó vẫn được giữ. Tình huống reviewer nêu (hai bản chưa phát hành dùng chung trạng thái) không có thật; sửa vì cách này vừa gọn hơn vừa đúng cho các bản sau.
- **Không nhận:** `nsh check` trong bản sao "chạy đúng như app đang có" có thể biên dịch một thư viện chưa ai duyệt. App đó là của người dùng, và `nsh dev` hay `verify` cũng làm đúng việc ấy trên app thật. Phần duyệt lock (8.4) canh thứ do lần sửa mang vào, không canh thứ app đã tự khai.

**Tự tìm ra khi chạy thật (28/12/2026), không phải từ review:** hai phiên gọi `verify` đúng một lúc trên cùng app thì một phiên nhận `worker_lost`, vì cả hai cùng thấy trống và ghi đè yêu cầu của nhau. Test bằng đồng hồ giả không lộ ra, vì ở đó việc nền lên ngay lập tức. Nay `verify` có một cổng như `repair` (vào từng phiên một rồi mới xem và phóng), việc vừa phóng mà chưa lấy khoá được tính là đang chạy, và có test bằng nhiều tiến trình thật.

**Lượt 7 (đọc cả nhánh trước khi gộp, commit `68a63de`), 28/12/2026:** 24 mục (15 P1, 8 P2, 1 P3). Phần thiết kế không bị hỏi lại; lỗi nằm ở những chỗ một câu trả lời nói nhiều hơn điều đã kiểm. Nhận 21 mục, mỗi mục có test riêng:

- **`verify` nói đúng phần đã kiểm:** mỗi phần việc một mốc riêng, nên lỗi phiên này đã sửa không thành "lỗi cũ" khi phiên khác gây lại. Kiểm một bước trả `step_clean`, không phải `clean`. Test biến mất được nêu tên (`tests_gone`). Phần native do test dựng ghi là `built_by_test`.
- **Chép về xong mà app, thư viện đã cài hoặc NSH đã đổi giữa chừng** (lượt chép bị ngắt nhiều ngày, hoặc có người lưu đè): trả `repaired_unchecked`, app vẫn bị coi là cần sửa tới khi được kiểm lại.
- **App chạy được ngay trên bản mới nhưng mất test** không còn được kết luận "không cần sửa".
- **Crate mới trong `Cargo.toml`** do agent thêm cũng qua duyệt như thư viện trong `nsh.lock` (8.4).
- **Bản sao** có thêm lock và cấu hình Cargo mà repo bỏ qua; lock do bước kiểm sinh ra được chép về. **Dấu của app** tính cả thứ đã cài và crate khai ở `rust`.
- **Phần agent lưu muộn** được báo ở mọi cách kết thúc (`saved_later`), kể cả khi tiến trình chết đúng lúc giành lượt. File hoặc link agent đã xoá không mất dấu khi làm lại từ đầu.
- **Kết luận "lui về bản cũ"** gắn với `nsh.json` lúc bắt đầu, và chỉ được dùng khi khoảng phiên bản app khai còn nhận bản đó.
- **Mất điện:** sổ ghi của lượt sửa được ghi xuống đĩa cùng thư mục chứa nó trước khi đụng file đầu tiên của app.
- `audit` đi theo symlink trong app, báo thư mục không đọc được. `kit` chỉ gỡ file còn nguyên như lúc nó ghi, và nói tên file không gỡ được. Catalog báo khi app đang có bản khác với bản được mô tả (`installed_differs`), giữ lại bản đã duyệt cho NSH cũ. Mọi việc ghi vào thư mục cài NSH đều giữ khoá theo tiến trình con.
- **Chữ hướng dẫn:** yêu cầu chỉ xem thì phần làm tay không chạy lệnh `nsh` nào; mọi ví dụ `verify` có `--lease`; bảng mã được test đối chiếu với mã nguồn.

Không nhận:

- **Tráo file đúng vài phần triệu giây khi đĩa đầy và nơi đó không có hard link** (mục 8): Node không có lệnh đổi tên kiểu không ghi đè, và cách còn lại là để app thiếu file, tệ hơn.
- **Đếm thư viện ngoài mà catalog không biết** (một phần mục 17): không cách nào biết một gói là thư viện giao diện.
- **Mã cho từng yêu cầu cập nhật** (mục 19): chỉ rút khoảng nhận lại kết quả từ 60 xuống 15 phút. Thêm mã thì agent phải nhớ thêm một thứ cho một tình huống hiếm và vô hại.
- **Kiểm lại câu trả lời dùng chung** (một phần mục 5): việc nền đã tự so app trước và sau khi chạy.

**Lượt 8 (chỉ phần sửa của lượt 7), 28/12/2026:** 24 mục (14 P1, 9 P2, 1 P3), quá nửa rơi lại đúng chỗ vừa vá. Theo luật "hai lượt liền có P1 mới ở cùng một phần thì ngừng vá", các chỗ đó được viết lại theo cách ít trạng thái hơn, mỗi mục có test riêng:

- **`kit` không tự gỡ file nữa.** Gỡ mà không đụng nhầm file người khác vừa thay là việc không làm trọn được. File đã ghi thì ở lại và được nêu tên; gọi lại đúng lệnh đó thì thêm nốt phần thiếu.
- **`kit` đọc import bằng bộ phân tích cú pháp** có sẵn của `audit`, bỏ hẳn biểu thức chính quy. Nó cũng báo `installed_differs` như catalog.
- **`Cargo.toml` được đọc theo đường dẫn đầy đủ của khoá**, nên mọi cách viết một dependency đều lộ ra. Dòng nào khai nhiều crate một lúc thì cả dòng là một mục cần duyệt.
- **Thứ đã cài cho app** được soi bằng một hàm chung cho `verify` và `repair`, tới từng file.
- **`verify`:** `build` luôn chạy thật; mất test thì không gọi là sạch; quên `lease` thì lấy phần chung của mọi mốc; câu trả lời lấy muộn không ghi đè yêu cầu mới của phiên khác.
- **`repair`:** `unchecked` thành một dấu riêng; so app sau cùng; phần agent lưu muộn có chỗ ghi riêng tới khi có người nghe; bỏ cuộc sau khi `nsh.json` đã lên bản mới thì không lui về bản cũ; gọi từ gốc repo vẫn thấy lượt đang dở của app bên dưới; lần đầu nhìn app mà không thấy test dù có file test thì không gọi là chạy được.
- **Mất điện:** thư mục vừa tạo cũng được ghi xuống đĩa; đĩa lỗi thật thì dừng.
- **Cập nhật NSH:** soát lại khoá sau khi cất bản cũ và trước mỗi lệnh ghi vào chỗ cài.
- Tìm app bên dưới thư mục đi tiếp qua thư mục của thư viện.

Không nhận, kèm lý do:

- **Agent tự thêm `build.rs`, trình bọc biên dịch, hoặc bật một crate có sẵn trong repo** (mục 1): agent có sẵn cửa sổ lệnh với quyền của người dùng. Phần duyệt canh mã của bên thứ ba mà lần sửa kéo vào, không canh agent.
- **Đổi version hay commit của một gói đã có, cùng nguồn** (mục 2): cùng luật với `nsh.lock` ở 8.4. Người dùng đã chọn gói đó.
- **Màn nằm trong một gói con có `package.json` riêng, vào qua symlink** (mục 12): gói con là project khác, có luật riêng, dù vào bằng đường nào.
- **So bản lui theo ngày và dấu lock ở mọi lệnh** (mục 11): ngày và lock chỉ quyết định khi nào `start` thử lại. App đang ở bản lui thì mọi lệnh phải cùng một bản cho tới lúc đó.
- **Agent xoá một lock do chính công cụ sinh ra** (mục 16): công cụ sẽ sinh lại nó ở lần chạy kế tiếp.
- **Duyệt thư viện theo từng bản NSH ở mọi nơi** (mục 19): cổng kiểm đọc mã nguồn, điều đó không phụ thuộc bản NSH. Dựng được hay không thì `verify` thấy ngay.
- **Không có lock thì coi là khác bản** (một phần mục 18): app chưa cài gì thì không có gì để khác.

**Lượt 9 (chỉ phần sửa của lượt 8), 28/12/2026:** 19 mục (reviewer xếp 12 P1, 7 P2). Nhận 13 mục, 3 mục trong đó nhận một phần; mỗi mục có test riêng:

- **Quên `lease`** (P1 ở hai lượt liền nên đổi luật, không vá): luật mới ở mục 4 đúng dù mốc nào là của việc đó.
- **Điều chỉ nói một lần** được đánh dấu sau khi câu trả lời đã ra ngoài; danh sách test bị mất không còn bị cắt âm thầm.
- **`Cargo.toml`:** dòng khai nhiều crate luôn phải duyệt, dù một crate trong đó nằm ở thư mục. Workspace Cargo nằm trên gốc repo thì không chép được, vì bản sao không còn thuộc workspace đó.
- **Dấu của app** đi theo gói của chính repo mà app khai, cài dưới dạng symlink ở `node_modules` chung, kể cả gói mà các gói đó cần. Bỏ giờ đổi trạng thái của file: kho chung của pnpm làm giờ đó đổi khi một project khác cài cùng gói.
- **`repair`:** so nguồn của app sau cùng, sau phần đã cài; `--undo` cũng không lui về bản mà `nsh.json` không còn nhận; gọi từ gốc repo thì `turn` cho biết là app nào, và nhiều lượt cùng mở thì trả `which_app`.
- **`kit`** nhận ra thư viện qua `export type … from`.
- **README** nói rõ xoá thư mục trạng thái thì mất gì, và crate có sẵn có thể lên bản mới kèm những gì bản đó kéo vào.

Không nhận, kèm lý do:

- **Duyệt crate bắc cầu do bản mới của một crate đã có kéo vào** (mục 2): cùng luật với việc đổi version ở lượt 8. README nói rõ điều này.
- **App từng sạch lúc chưa có test, nay có file test mà NSH mới không thấy** (mục 6): không phân biệt được với app có test của công cụ khác, thứ NSH chưa bao giờ chạy. `verify` vẫn ghi `no_tests` ở mỗi câu trả lời.
- **Agent cũ lưu vào bản sao đã bị giành đúng lúc lượt sửa đang kết thúc** (mục 8), và **app được lưu trong lúc soi bản sao cũ ở nhánh "không cần sửa"** (một phần mục 7): cần hai việc hiếm trùng nhau trong một phần giây. Bản sao vẫn còn 7 ngày.
- **Ghi thư mục xuống đĩa trên Windows** (mục 11): Node không làm được việc đó trên Windows, và README ghi Windows là chưa thử.
- **`nsh.lock` có mà không đọc được** (mục 16): `verify` nêu chính `nsh.lock` ở `unchecked`.
- **Máy ngủ hơn 45 phút đúng giữa hai dòng lệnh của lượt cập nhật** (mục 18), và **không có bộ phân tích cú pháp thì `kit` nhìn theo tên trong ngoặc kép** (một phần mục 15): hiếm và không làm hỏng gì.
- **Tìm app sâu quá ba tầng** (mục 19): giới hạn có chủ ý, và câu trả lời luôn nêu app nào được chọn.

**Lượt 10 (chỉ phần sửa của lượt 9), 28/12/2026:** 16 mục (reviewer xếp 11 P1, 5 P2). Không mục nào cho thấy phần sửa của lượt 9 sai hướng; phần lớn là cách viết lạ hoặc hai việc trùng nhau trong vài phần nghìn giây. Nhận 11 mục, mỗi mục có test riêng:

- **`Cargo.toml`:** khoá trong ngoặc kép được giải mã hẳn thay vì đoán, nên `[target."cfg(target_os = \"linux\")".dependencies]` không còn che được crate mới. Workspace được nhận ra qua cùng bộ đọc khoá, chỉ tính cho crate không có workspace riêng trong repo.
- **`repair`:** `turn` được tìm trước mọi cách chọn app khác, kể cả khi lượt đã xong mà câu trả lời chưa ai nghe; `running` cũng chỉ được đánh dấu đã nói sau khi in ra; `--undo` sau khi NSH đã lên bản nữa thì app được giữ ở bản cũ thật sự.
- **`verify`:** test bị mất được so theo đúng tên test, không theo chữ đầu của lỗi; nêu đủ mọi file; quên `lease` thì thư viện nào có mốc không còn thấy cũng được nêu.
- Quyền của file đã cài được tính vào dấu của app. `export type{ … }` viết liền cũng đọc được. README nói rõ bản sao còn giữ phần sửa chưa đưa vào app.

Không nhận, kèm lý do:

- **Hai lệnh cùng một `lease`, hoặc một lượt sửa mới, chen vào đúng lúc câu trả lời vừa in xong** (mục 4, 5): cần hai phiên trùng nhau trong vài phần nghìn giây, và mất nhiều nhất là một lời báo.
- **Mất điện khi câu trả lời được ghi ra file mà chưa xuống đĩa** (mục 6): agent đọc câu trả lời qua đường ống, và mất điện thì phiên agent cũng mất.
- **App đổi trong lúc đang so lần cuối** (mục 8): luôn có một lần nhìn cuối. Thay đổi sau đó là một sửa đổi mới, `verify` kế tiếp sẽ thấy.
- **Gói từ registry lại cần một gói của chính repo** (mục 9): hiếm, và chỉ ảnh hưởng một câu trả lời cũ chưa ai lấy.

**Lượt 11 (chỉ phần sửa của lượt 10, chung một lượt với bản thử qua MCP, nay đã cất), 28/12/2026:** 4 mục (reviewer xếp 1 P1, 3 P2). Nhận 2: app không có crate thì không hỏi thư mục nhà ở đâu; quên `lease` thì thư viện đổi nguồn giữa hai mốc cũng được nêu. Không nhận hai mục: hai test trong một file chỉ khác nhau dấu cách cuối tên, và crate tự khai workspace nằm ngoài repo trong khi repo có workspace riêng. Cả hai không gặp trong thực tế.

**Sau lượt 11, 28/12/2026:** hai lượt review của bản thử qua MCP chỉ ra bốn lỗi nằm trong chính skill, mỗi lỗi có một test:

- Lần nâng NSH theo yêu cầu mà câu trả lời chưa ra ngoài thì lần sau được kể lại, không nâng lần nữa. Người nghe muộn không kéo số thứ tự lùi lại.
- Lệnh lỗi sau khi đã nâng NSH thì câu báo lỗi không tính là đã kể việc nâng.
- NSH ghi lại `nsh.lock` ngay trong lần kiểm mà chưa ai nghe: lần sau nói lại trước, rồi mới kiểm lại. Trước đây thư viện mới vào bị coi là cũ.
- `NSH_SKILLS_STATE` phải là đường dẫn đầy đủ, không thì dùng nơi mặc định (đổi 29/12/2026: ghi tương đối thì mỗi thư mục ra một nơi khác, repo tải về có thể tự đặt sẵn một nơi).

Review riêng bốn bản sửa này: 6 mục, không có P1. Nhận 2 (nhắc lại cả khi lúc bắt đầu chưa đọc hết được app; một test chưa chờ việc nền ghi xong). Không nhận 4: đặt thư mục trạng thái ngay trong app bằng một biến không có trong tài liệu; hai người nghe cách nhau vài phần nghìn giây; một phiên khác chạy lần kiểm khác chen giữa hai lần gọi; một câu đã nghe có thể được nói lại thêm một lần.

**Cập nhật skill giữa chừng, `fit` với import muộn và danh sách đang mở, 29/12/2026:** lượt 1 đọc cả nhánh ra 13 mục (reviewer xếp 4 P1, 8 P2, 1 P3), nhận 11, mỗi mục một test, trừ hai mục chỉ sửa câu chữ. Ba lỗi nặng cùng một gốc: phiên bản được suy ra từ mốc, nên lúc chưa có mốc, lúc mất mốc và trong tiến trình nền thì sai. Nay `lease` ghi phiên bản từ đầu. Lỗi nặng thứ tư: dòng ẩn dùng để đo bề rộng danh sách làm `fit` bỏ qua cả nút không có chữ nằm chỗ khác.

Không nhận:

- Chống người ghi được vào thư mục trạng thái mà sửa đồng bộ cả bản cất, tên thư mục và mốc: ai ghi được vào đó thì cũng đổi được đường dẫn skill mà hook chạy, và thường sửa được chính bản skill đã cài.
- Bản cất đã 7 ngày không dùng bị dọn đúng vài phần nghìn giây trước khi có người gọi lại: chỉ phải gọi lại lệnh.
- Kết quả chưa ai lấy bị lần kiểm khác của phiên khác ghi đè (một phần của một mục đã nhận): có từ trước, chỉ tốn thêm một lần chạy.
- Mốc bị quên sau 24 giờ khi có phiên khác làm việc trên cùng app: giữ lâu hơn thì phiên quên `lease` phải so với cả các mốc cũ. README không còn nói bản cất giữ được việc trong 7 ngày.

Lượt 2 (chỉ phần sửa của lượt 1): 7 mục, không có P1. Nhận 5: phiên bản đã bắt đầu một việc không bị đổi khi bản khác trả lời thay; việc chưa có mốc mà bản của nó đã mất thì cũng không mượn mốc; `fit` chạy riêng cũng cất bản đang dùng; nút trong menu bị mép cửa sổ cắt mất tiêu đề; CR đứng một mình trong chú thích. Đo bằng NSH thật để phân biệt menu đó với dòng ẩn dùng để đo: dòng ẩn luôn có một dòng cùng kích thước đang hiện.

Không nhận hai mục chỉ xảy ra với bản skill cũ hơn thay đổi này (chờ `before` đầu tiên đúng lúc cập nhật lên; cài lùi về bản cũ đúng lúc tiến trình nền sắp chạy): bản đó không tự cất lại nên không có gì để giao, và chỉ gặp một lần lúc chuyển.
