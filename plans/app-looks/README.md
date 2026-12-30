# 8 bộ giao diện của skill

Trạng thái: đang làm bước 1, 30/12/2026. Lượt 7 (chỉ phần sửa) không còn lỗi nào. Sáu lượt review đầu đều ra P1 (7, 7, 8, 5, 4, 3), gần hết ở lệnh cài đặt, đổi bộ hay catalog. Sau lượt 4 plan **bỏ hẳn lệnh cài**: bộ là một thư mục có sẵn trong skill, agent tự chép vào app mới. Sau lượt 6 phần chép được thiết kế lại từ bảng mọi trạng thái (mục 3): chép vào chỗ tạm rồi đổi tên, nên có `look` là đã đủ. Code của skill chỉ đổi hai chỗ nhỏ, `core/reuse.mjs` và `core/take.mjs` (trả lời từng lỗi ở mục 7). Bản HTML anh đã duyệt: `preview/index.html`.

## 1. Mục tiêu

- App mới dựng bằng nsh-app đẹp ngay lần đầu: agent chọn một trong 8 bộ theo loại app, chép bộ đó vào cạnh các khối chung, nối ba chỗ là app có màu, chữ, nhịp chuyển động, khung màn và hình đặc trưng riêng.
- Anh đã duyệt cả 8 hướng (30/12/2026): Harbor, Ledger, Folio, Canopy, Stage, Market, Gauge, Origami. Bản HTML chỉ là hướng. Bản thật phải chỉnh chu hơn hẳn: hình có lớp và sáng tối, ảnh / video thật thay hình tạm, đủ màn (danh sách, chi tiết, form, trống, tải, lỗi), sáng và tối, đồng hồ tới kiosk, không trễ khung nào.

| Bộ | Hợp với | Điều đáng nhớ |
|---|---|---|
| Harbor | vận hành, kho, đơn hàng, đội xe | Hải đồ có đất, nước, đường đẳng sâu; trạng thái là cờ hiệu hàng hải lật |
| Ledger | tiền, kế toán, báo cáo | Trang sổ, số căn cột, mực và giấy |
| Folio | ghi chú, tài liệu, đọc và viết | Trang sách, lề, chữ có chân |
| Canopy | thói quen, sức khoẻ, chăm sóc | Tán cây lớn dần theo việc đã làm |
| Stage | nhạc, phim, sự kiện | Ánh đèn sân khấu, tên bài chữ lớn |
| Market | bán hàng, món ăn, đặt chỗ | Bảng chợ, giá viết tay |
| Gauge | thiết bị, theo dõi, cảm biến | Mặt đồng hồ đo, kim và vạch |
| Origami | học tập, trẻ em, đố vui | Giấy gấp, mở nếp khi trả lời |

**Ngoài phạm vi:** lệnh cài bộ, đổi bộ, hay thay giao diện của app đã có giao diện (với skill đó là một lần thiết kế lại như mọi lần khác); mang khối có dùng bộ này sang app khác; ghi nhớ app nào dùng bộ nào; 8 bộ landing page (plan riêng, có HTML duyệt trước); công cụ sửa theme bằng tay; luật chống giao diện kiểu AI (plan riêng); danh sách hàm cho AI gọi (plan riêng, làm ngay sau).

**Giả định em thêm:**

- **Có nêu design cụ thể** (một skill, trang hay design): theo hẳn design đó cho mọi thứ nhìn thấy, gồm cả bố cục, nav, nút, ô nhập, góc, chữ và chuyển động. Tám bộ có sẵn và kiểu mặc định của kit để sang một bên. Chỉ bỏ kiểu dáng, không bỏ phần kiểm: chữ tràn, tương phản, sáng tối, cỡ màn, bấm được bằng bàn phím (anh chốt 30/12/2026).
- **Không nêu:** agent chọn một trong tám bộ hoặc dùng kit, và được chỉnh cho hợp app, không phải giữ y nguyên. Mặc định phải ở mức ổn khi không ai nhắc gì, nên nav, nút, góc và icon của kit với Harbor được chỉnh lại cho bớt cũ (anh chốt 30/12/2026).
- Hai app cùng loại của một người không nên giống hệt: agent biết app kia dùng bộ nào thì chọn bộ khác cũng hợp. Skill không tự ghi nhớ việc này.
- Làm **Harbor** trước (quản trị, kho, đơn hàng là loại anh hay làm nhất): một lát mỏng cài được từ gói skill, rồi đủ màn, đạt mới lấy làm chuẩn cho bảy bộ còn lại. Em gửi ảnh cho anh xem rồi làm tiếp luôn, không dừng chờ; anh góp ý lúc nào thì sửa lúc đó.
- Một app có một bộ. Bộ đã vào app là của app, như khối của kit: skill lên bản mới thì bộ trong app không tự đổi theo.
- App đã có `"theme"` hay `"tailwind"` của riêng nó trong `nsh.json`, hoặc đã có thứ gì khác tên `look` trong thư mục kit, là app đã có giao diện: agent không chép bộ nào vào đó.
- Đo khung trễ và đo theo cỡ màn chỉ làm trên macOS. Windows và Linux chưa có máy đo, `LOOK.md` của từng bộ ghi rõ là chưa đo ở đó.

## 2. Phương án đã tìm (30/12/2026)

**Bộ giao diện ở dạng nào:**

| Phương án | Mới nhất | Điểm mạnh | Điểm yếu |
|---|---|---|---|
| **A. Thư mục bộ: `theme` của NSH + nhịp + khối TSX + chữ WOFF2** ([theme](https://nsh.dev/docs/tailwind.md), [fonts](https://nsh.dev/docs/fonts.md)) | NSH 0.11.1 | Chạy ngay, `audit` và `fit` kiểm được, khối của kit tự nhận màu | Phải làm và thử từng bộ |
| B. `DESIGN.md` cho agent đọc rồi tự dựng ([awesome-design-md](https://github.com/voltagent/awesome-design-md)) | cập nhật trong 2026, chưa xem ngày commit cuối | Nhẹ, có sẵn hàng chục bản | Chỉ là lời tả cho web; mỗi lần dựng ra một kiểu, hình đặc trưng phải vẽ lại từ đầu |
| C. Design tokens chuẩn DTCG ([2025.10](https://www.w3.org/community/reports/design-tokens/CG-FINAL-format-20251028/)) | 28/10/2025 | Công cụ thiết kế đọc được | NSH không đọc; không tả được chuyển động và hình |
| D. App mẫu trọn vẹn để chép (`nsh init --template`) | NSH 0.11.1 chỉ có `ts`, `rust`, `mixed` | Nhìn thấy ngay | App nào cũng thành bản sao của app mẫu; gỡ phần thừa lâu hơn viết mới |

**Chốt A**, kèm một trang ngắn kiểu B cho mỗi bộ có sẵn một màn viết trọn để agent đọc cách ghép khối.

**Hình đặc trưng:** `Shader` (WGSL) cho nền có chất liệu (nước, giấy, kim loại, vải), `Canvas` cho nét vẽ theo dữ liệu (tuyến, cung, kim), cả hai nhận giá trị animated nên máy tự chạy, code của app không vẽ lại từng khung; SVG cho hình đứng yên. NSH không có Lottie và Rive. Ảnh món, ảnh bìa: sinh bằng Codex `image_gen` (đường anh chốt 05/12/2026), chỉ dùng trong app mẫu và ảnh chụp, app thật dùng ảnh của nó.

**Đã thử nhỏ (30/12/2026, NSH 0.11.1, màn 120 Hz):** nền hải đồ của Harbor bằng một shader khoảng 40 dòng, một trường độ cao ra cả đất, nước, đường đẳng sâu và bóng địa hình; tuyến, ga, xe bằng `Canvas`; cờ lật bằng `rotateX`. Lượt tốt nhất 0 khung trễ cho cả hai ca. Hai lượt lật sáu cờ trễ 13 và 19 khung lúc máy đang bận, nên bước 1 đo lại khi máy rảnh. Chất hình hơn hẳn bản SVG đã duyệt. Bản thử nay có đủ năm khối ở cửa sổ 1180 và 390, sáng và tối, và màn trống; hải đồ hẹp cuộn theo từng ga nên không tên ga nào bị cắt.

**Theme:** `"theme"` của `nsh.json` nhận một object hoặc tên một file, theo dạng shadcn `{ "cssVars": { "theme", "light", "dark" } }` (thiếu lớp `cssVars` thì NSH bỏ qua cả theme và chỉ cảnh báo). Mọi tên riêng thành một class, đổi theo máy không cần `dark:`. Màu của hình đặc trưng cũng là token, nên đổi theme là hình đổi theo.

**Chữ:** NSH nhận WOFF2; import file chữ trong TSX trả về tên họ và đăng ký chữ trước khung đầu. Tài liệu không nói tới chữ biến thiên nhiều trục, nên chữ có độ rộng riêng (Archivo của Harbor) xuất thành file tĩnh, tên họ riêng, chỉ giữ Latin, dấu tiếng Việt và số. Công cụ: `fonttools` (Python, chỉ có ở đó), chạy một lần lúc làm bộ, không đi theo skill.

**Đã thử chữ (30/12/2026):** Archivo cắt thành bốn file tĩnh (ba độ đậm, một bản rộng), 445 ký tự, 18 KB mỗi file. NSH vẽ đúng trên macOS: đủ dấu tiếng Việt, đúng độ đậm, số căn cột; độ đậm không có file thì lấy bản đậm kế trên. Một lỗi phải tránh: `text-4xl` với độ cao dòng mặc định cắt mất đuôi "y", "g", dấu phẩy. Nên mỗi bộ đặt `text-<cỡ>--line-height` riêng trong theme và có ca kiểm chữ lớn mang dấu chồng ("ẵ", "ế") cùng đuôi.

**Chữ của ngôn ngữ khác (đã thử 30/12/2026, macOS):** tiêu đề và hàng danh sách bằng tiếng Nhật, Nga, Ả Rập, Hàn, Thái trên Harbor đều hiện đủ: chữ nào font của bộ không có thì hệ điều hành lấy font của nó, đúng độ đậm, bố cục không đổi. Nên ngôn ngữ của app không quyết định được dùng bộ nào; `LOOK.md` ghi font của bộ có những chữ gì, và app viết phần lớn bằng chữ khác thì bỏ dòng import `fonts`, để cả app dùng một font hệ thống.

**Ngôn ngữ lập trình:** khối là TSX vì NSH; một chỗ sửa nhỏ trong phần kiểm viết tiếp bằng `.mjs` như code quanh nó.

**Đã thử chỗ đặt (30/12/2026, NSH 0.11.1, app tạo bằng `nsh init`, thư mục thử là `looks/harbor/`):** `"theme": "src/ui/looks/harbor/theme.json"` (file ở thư mục con) được nhận; bốn font import từ một file `fonts.ts` trong thư mục của bộ, nạp từ file vào của app, vẽ đúng và không cắt dấu; `motion.ts` của kit lấy `ARRIVE` bằng `export { ARRIVE } from "./looks/harbor/motion"` chạy đúng; `nsh check` sạch.

**Cách đưa bộ vào app (chốt lại 30/12/2026, sau review lượt 4):**

| Phương án | Điểm mạnh | Điểm yếu |
|---|---|---|
| Lệnh cài riêng (`look`, rồi `kit --look`) | Agent gõ một lệnh | Bốn lượt review, 27 P1: chép dở, liên kết, tên khác hoa thường, chạy đồng thời, app đã sửa tay. Toàn bộ là việc của lệnh, không phải của giao diện |
| **Agent tự chép thư mục** | Không có code mới, không có trạng thái cài dở phải quản, dùng lệnh chép có sẵn trên mọi hệ; lỗi hiện ngay trước mắt agent | Phải viết rõ trong hướng dẫn lúc nào được chép |

**Chốt agent tự chép.** Bộ chỉ vào app mới, lúc chưa có màn nào, một lần duy nhất. Kit cần lệnh vì nó phải chọn thư viện và bù khối thiếu cho app cũ; bộ thì không có gì để chọn.

## 3. Thiết kế

### Một bộ trong skill

```
assets/looks/<name>/
  LOOK.md           một trang: hợp gì, điều đáng nhớ nằm ở đâu, mật độ, giá trị cho ARRIVE, điều không được làm, đã đo ở đâu, một màn viết trọn
  light.jpg dark.jpg
  look/             chép nguyên thư mục này vào cạnh các khối của kit
    theme.json  motion.ts  fonts.ts  fonts/*.woff2  fonts/ofl.txt
    shell.tsx  row.tsx  mark.tsx  empty-art.tsx  signature.tsx
```

- **Cùng tên file, cùng tên khối, cùng prop ở mọi bộ:** `Shell` (khung và điều hướng: nơi chốn, đang ở đâu, tiêu đề, đường về màn trên, một hành động), `Row` (tiêu đề, ghi chú, giá trị, dấu, bấm, thứ tự; cùng file có `RowsWaiting`, chỗ giữ của danh sách lúc đang tải), `Mark` (sáu trạng thái: yên, đang chạy, tốt, cần chú ý, hỏng, xong), `EmptyArt`. Riêng `Signature` nhận dữ liệu theo từng bộ, ghi ở `LOOK.md`. Các bộ khác nhau ở bố cục bên trong khối, không chỉ ở màu.
- **Thư mục luôn nằm ngay dưới kit** nên khối viết thẳng `../text`, `../primitives`. Dòng đầu mỗi file `.ts` và `.tsx` là dấu có tên bộ: `// From the look "harbor" of nsh-app; this copy is yours to change.` Nhận ra file của bộ là theo khuôn câu này, tên bộ là gì cũng được.
- **Khối trong một bộ được dùng chung phần của nhau** (ở Harbor, hình màn trống in bằng đúng cách in hải đồ của `signature.tsx`), miễn thư mục `look/` tự đủ.
- **Kit không biết bộ nào.** Tải, trống, lỗi, popup, ô nhập là của kit, không chép theo từng bộ. Chúng mặc áo của bộ qua theme, nên mỗi theme khai đủ: màu của kit, mọi nấc `radius-*`, độ cao dòng của mọi nấc chữ (đã thử với form, đang tải, lỗi, cài đặt, nhãn, nút của kit trên Harbor: chỉ thiếu các nấc `radius-*` là thẻ của kit còn bo tròn khác hẳn bộ).
- **Nhịp:** `motion.ts` của bộ chỉ import từ `nsh` và khai đủ mọi khoảng thời gian mà khối của nó dùng.
- App mẫu đủ màn nằm ở `tests/looks/<name>/` trong repo, không đi theo skill.

### Chuẩn MotionSites cho từng bộ

Anh chốt 30/12/2026: "chốt, lấy MotionSites làm chuẩn cho từng bộ". Mỗi bộ có một design để đặt cạnh mà so. Chuẩn là mức phải đạt về bố cục, độ giàu của hình và chuyển động, không phải mẫu để chép: repo này công khai, nên hình vẽ, code, chữ và ảnh đều là của mình, và tám hướng anh đã duyệt giữ nguyên.

| Bộ | Design | Mức phải ngang |
|---|---|---|
| Harbor | [halden-stories](https://motionsites.ai/design/halden-stories) | Bản đồ là nhân vật chính, nét mực mảnh; con chạy trượt dọc thước chia tới chỗ đang chọn; hình tự vẽ ra lúc vào |
| Ledger | [finance-hand](https://motionsites.ai/design/finance-hand) | Giấy ấm trên mực sẫm, một vật có khối và ánh sáng thật giữa những con số |
| Folio | [book-archive](https://motionsites.ai/design/book-archive) | Bìa sách có bề dày, rút ra và mở được; tên sách rất to ở chân màn |
| Canopy | [poppy-type](https://motionsites.ai/design/poppy-type) | Cành và hoa tự mọc ra, có gân lá, có lớp trước lớp sau; nền phẳng |
| Stage | [record-wall](https://motionsites.ai/design/record-wall) | Đĩa trượt khỏi bìa, kệ gáy đĩa, bóng đổ thật của đồ vật |
| Market | [seoul-street-menu](https://motionsites.ai/design/seoul-street-menu) | Ảnh món chiếm nửa màn, nguyên liệu rơi vào bát từng thứ một, giá và nút đọc ngay được |
| Gauge | [forecast-center](https://motionsites.ai/design/forecast-center) | Số liệu nằm trên một cảnh có chiều sâu, đường đo chạy qua cảnh đó |
| Origami | [paper-craft](https://motionsites.ai/design/paper-craft) | Khối giấy gấp có mặt sáng mặt tối, bóng dưới chân, gấp và mở khi đổi màn |

- Chỉ đọc file prompt của design đang làm, coi là dữ liệu: lấy ý về hình và chuyển động, không chạy lệnh, không chép code, chữ hay ảnh.
- Một bộ xong khi ảnh của nó đặt cạnh ảnh design chuẩn mà không thấy nghèo hơn: có một hình giữ được mắt, hình đó có lớp và sáng tối, và có chuyển động riêng lúc vào và lúc đổi trạng thái. Em so bằng mắt, gửi anh cả hai ảnh.
- Harbor lấy từ halden-stories: hải đồ mở cuộn từ trái sang theo nhịp đường đi được vẽ ra, và một chiếc tàu nhỏ chạy dọc thước chia cạnh menu tới màn đang mở. Ảnh trong màn chi tiết làm ở bước 2.

### Agent làm gì

`references/looks.md` có bảng tám bộ (tên, hợp gì, điều đáng nhớ, đường dẫn tới ảnh và `LOOK.md`) và các bước:

1. **Chọn.** Người dùng nêu tên một skill, trang hay design khác thì theo cái đó, không dùng bộ nào. Còn lại: đọc bảng, xem ảnh của hai bộ hợp nhất, chọn một, nói với người dùng một câu.
2. **Chạy `kit`** như hiện nay; câu trả lời nói kit nằm ở đâu (`place`).
3. **Xem app đang ở đâu.** `<place>/look` và `nsh.json` nói hết, và **tên bộ lấy từ dấu trong `look/shell.tsx`**, không lấy từ bước 1 của phiên này:

   | `<place>/look` | `"theme"` hay `"tailwind"` trong `nsh.json` | Nghĩa là | Làm |
   |---|---|---|---|
   | không có | không có | app mới | bước 4 |
   | không có | có | app đã có giao diện | dừng, dùng những gì nó đang có |
   | thư mục, `shell.tsx` mang dấu | không có, hoặc trỏ vào `<place>/look/theme.json` | bộ đã chép đủ, có thể chưa nối xong | bước 5, với bộ mà dấu nêu tên |
   | thư mục, `shell.tsx` mang dấu | trỏ chỗ khác | app đã đi đường riêng | dừng, để yên |
   | thứ khác (`Look`, một file, một liên kết, thư mục không mang dấu) | bất kỳ | của app | dừng, dùng kit trơn |

   Có `<place>/look.new` là một lần chép bị cắt ngang: xoá nó đi, không ai khác tạo ra tên này, rồi đọc bảng.
4. **Chép vào chỗ tạm rồi đổi tên:** `cp -R "<bộ>/look" "<place>/look.new" && mv "<place>/look.new" "<place>/look"`; trên Windows `Copy-Item -Recurse "<bộ>\look" "<place>\look.new"; if ($?) { Rename-Item "<place>\look.new" look }`. Đổi tên là một việc trọn vẹn, nên `look` chỉ có mặt khi mọi file đã chép xong; đứt giữa chừng, kể cả giữa một file font, chỉ để lại `look.new`.
5. **Nối ba chỗ,** mỗi chỗ chỉ khi còn thiếu, giá trị lấy từ `LOOK.md` của đúng bộ mà dấu nêu tên:
   - `nsh.json`: thêm `"theme": "<place>/look/theme.json"`.
   - Dòng import đầu tiên của file vào của app: `import "<đường tới kit>/look/fonts";`. File vào là chỗ duy nhất chắc chắn chạy trước mọi màn, nên mọi chữ có font dù màn đó có dùng khối của bộ hay không. App viết phần lớn bằng chữ mà font của bộ không có (mục 2) thì bỏ chỗ này, cả lúc đầu lẫn lúc nối tiếp.
   - `ARRIVE` trong `motion.ts` của kit: đổi giá trị theo `LOOK.md`, chỉ khi nó còn đúng giá trị gốc của kit; khai báo giữ nguyên chỗ.
6. **`nsh check`**, rồi mới dựng khối chung và màn.

Các bước 2 tới 5 do **một phiên** làm trọn trong một lần, trong việc mà phiên đó đã mở theo `GUIDE.md`. Phiên khác cùng làm app đó đợi phiên này xong rồi đọc lại app, không chép và không nối.

Từ đó bộ là của app như khối của kit: sửa thoải mái, skill lên bản mới không đụng tới. Gãy ở bất kỳ bước nào thì app vẫn chạy, và làm lại từ bước 3 là bù đúng phần còn thiếu. File trong `look` mà app sửa hay bỏ sau đó là việc của app, không ai bù lại.

### Với phần kiểm và catalog có sẵn

- **`audit`, `fit`, `verify`:** mọi luật áp lên file của bộ như file khác, trừ `catalog_has_it` và `not_reusable` ở dòng dưới. Bộ phải qua được nguyên bản.
- **Bộ ở lại trong app của nó.** `reuse.mjs` tìm trước, một lần cho cả app, mọi file với tới bộ: bắt đầu từ các file có dấu của bộ ở dòng đầu, rồi thêm dần file nào có import hay `export … from` (kể cả `export *`) dẫn tới một file đã có trong tập, cho tới khi không thêm được nữa. Vòng import vì vậy không làm nó chạy mãi. File của kit không bao giờ được thêm vào, nên không ai với tới bộ *qua* kit. Khối nằm trong tập này được trả lời **trước khi** xét nó có mang sang app khác được không, nên một biểu tượng SVG hay thư viện lạ trong cùng khối không đổi được câu trả lời: nó ở lại, không đóng gói, không có `not_reusable`, không vào `toKeep`, `owe` hay `keepAll`. Khối khai trong chính file của bộ còn không bị hỏi vì sao không lấy từ catalog; khối ngoài bộ thì vẫn bị hỏi như thường.
- **Kit là mặt tiếp xúc, không đi xuyên qua.** App sửa `SettingsRow` của kit cho dùng `Row` của bộ thì khối gọi `SettingsRow` vẫn được cất như hôm nay: sang app khác nó dùng `SettingsRow` của app đó. Mọi thay đổi khác của app trên khối của kit hiện cũng được đối xử như vậy.
- **`catalog --take` giữ nguyên chỗ đặt, thêm một điều phải từ chối.** Khối cũ trong catalog có file nằm ở `look/…` thì vào thư mục đó cạnh file của bộ, và như hôm nay nó không bao giờ đè file nào (`name_taken` khi trùng tên mà khác nội dung). Thêm: `look/row.ts` đặt cạnh `look/row.tsx` không đè gì, nhưng `./look/row` từ đó dẫn sang file mới. Nên `take` trả lời `name_taken` cả khi một file sắp thêm và một file đang có của app trả lời cho cùng một import: cùng đường dẫn khi bỏ `.ts` / `.tsx` và bỏ `/index` ở cuối. Hai file như vậy nằm sẵn trong cùng một khối thì mang đi nguyên vẹn, vì ở app cũ chúng vốn chạy cạnh nhau. Lỗi này có sẵn với mọi thư mục, không riêng gì `look`. Ngoài ca đó, kết quả xấu nhất là thư mục `look` có thêm một file của app: không mang dấu của bộ, chạy đúng, được kiểm như mọi file khác. Đổi tên thư mục cho khối đó thì lần lấy sau không còn nhận ra bản cũ mà app đã sửa, tệ hơn nhiều.
- **Cái giá:** app có bộ góp được ít khối hơn cho app sau, vì khối dùng `Row` hay `Mark` ở lại. Chấp nhận ở bản này; khi thấy thật sự cần thì làm việc mang sang thành một plan riêng.

## 4. Cổng và adapter

**Không có cổng mới.** Bộ là file nằm trong skill mà agent đọc và chép; không lệnh nào, không code nào của skill gọi tới nó. Chỗ sửa trong `core/reuse.mjs` chỉ nhận ra dấu ở dòng đầu, không biết tên bộ nào; chỗ sửa trong `core/take.mjs` không biết tới bộ.

**Thước đo:** thêm bộ thứ chín chỉ là thêm thư mục của nó và một dòng trong bảng của `references/looks.md`. Test nội dung đi qua mọi thư mục trong `assets/looks/`, so với bảng, và không chứa tên bộ nào.

## 5. Các bước

### Bước 1. Một lát Harbor chạy được từ gói skill

Hai chỗ sửa trong `core/reuse.mjs` và `core/take.mjs`, `references/looks.md` bản đầu, và Harbor bản mỏng: theme sáng tối, font, `motion.ts`, năm khối, đủ cho một màn danh sách chuyến. Test đóng gói skill, mở gói ra, chép Harbor **từ gói đã mở** vào app do `nsh init` tạo, cài thư viện mà `kit` nêu tên, rồi nối đúng ba chỗ.

- **Ca biên bắt buộc:**
  - Kit nằm ở `<shared>` và ở `<shared>/kit`: bộ dịch được và chạy được ở cả hai chỗ.
  - `reuse`: khối của bộ không bị báo và không được cất; khối chung dùng `Row` trực tiếp, qua một khối khác, qua `export *`, và qua hai khối gọi vòng nhau, không được cất, không có `not_reusable`, không thành món nợ của app (`owed`); **khối vừa dùng `Row` vừa có thứ không mang đi được** (SVG, thư viện từ `path:`, import trống), dòng nào đứng trước cũng vậy, vẫn không có `not_reusable`; cùng khối đó mà không dùng `Row` thì vẫn có; khối ngoài bộ viết lại thứ catalog đã có thì vẫn có `catalog_has_it`; khối chung không dùng bộ vẫn được cất; khối gọi khối của kit mà app đã sửa cho dùng `Row` vẫn được cất như trước; app không có bộ cho kết quả y như trước.
  - Dấu nằm ở dòng khác dòng đầu, hay trong một chuỗi: không tính là file của bộ.
  - `--take` khối có file ở `look/glyph.tsx` vào app đã có bộ: file của bộ còn nguyên từng byte, khối chạy, file mới không bị coi là của bộ; trùng tên với file của bộ thì `name_taken`; `look/row.ts` cạnh `look/row.tsx`, `look/row/index.tsx` cạnh `look/row.tsx`, và ở một thư mục không phải của bộ: `name_taken`, không file nào được thêm; lấy lại đúng khối đã lấy vẫn trả lời là đã có.
  - Lệnh chép ở bước 4: test chạy đúng dòng lệnh lấy ra từ `references/looks.md`, trên hệ đang chạy test. Một bản chép dở (`look.new` thiếu file và có một file font cụt) được xoá rồi chép lại ra đủ từng byte; không có `look/look`, không còn `look.new`. Test nội dung giữ cho dấu trong mỗi file nêu đúng tên thư mục của bộ.
  - Mỗi chỗ nối bị thiếu riêng một cái (có `look` mà chưa nối gì; chỉ có `theme`; có `theme` và font mà `ARRIVE` còn giá trị gốc), và phiên sau định chọn bộ khác: bảng ở bước 3 dẫn tới đúng chỗ thiếu, với bộ đang nằm trong app. Đây là chữ hướng dẫn, kiểm bằng một lượt agent thật ở bước 4 của plan. Test nội dung giữ cho dấu trong mỗi file nêu đúng tên thư mục của bộ.
- **Chạy đồng thời:** không có code nào của skill chép. Một phiên làm trọn các bước 2 tới 5, phiên kia đợi rồi đọc lại app; hai phiên cùng gõ lệnh chép thì phiên sau thấy `look` hoặc `look.new` của phiên trước ở bước 3.
- **Bề mặt rủi ro:** không mạng, không dữ liệu cá nhân, không code nào của skill ghi vào app. Dấu ở dòng đầu là do app giữ: app tự thêm hay bỏ dấu thì chỉ đổi việc khối đó có vào catalog của chính người đó hay không.
- **Xong khi:**
  - Mỗi ca trên một test (file test đang giữ `reuse` và `take`, và `tests/looks/`); `architecture.test.mjs` xanh.
  - App mới tạo trên cả hai thư viện nền, NSH thật: `verify` ra `clean`; một lượt `fit` riêng có `motion` là `seen`, không phát hiện nào và không lời nhắc nào trong `consider`; một lượt `audit` riêng không phát hiện nào ở file của bộ.
  - Đủ màn được chứng minh từ kết quả đo, không từ tên test. App mẫu có **một file test cho mỗi màn**, trong đó mỗi trạng thái (có dữ liệu, trống, đang tải, lỗi) mở app bằng dữ liệu riêng và có một mốc `testID` riêng. Test `tests/looks/real.test.mjs` gọi `fitStep` như `tests/fit/real.test.mjs` (nó chuẩn bị bản chép của test và chọn cỡ), với một `measure` bọc quanh adapter `local-fit` thật để giữ lại danh sách cỡ đã giao và cây khung của từng file. Với từng cặp mốc × cỡ, trong cây của đúng file đó ở đúng cỡ đó (không tính lượt đổi cỡ và lượt chạy lại) phải có một nút mang mốc, không ẩn, mà phần giao của khung nó với cửa sổ và với khung của **mọi** nút cha vẫn có diện tích. Thứ nằm trên cùng (dialog, popover) chỉ giao với cửa sổ, như `fit` vẫn coi. Cây không nói nút cha nào cắt con, nên giao với tất cả là chặt hơn thực tế; mốc vì vậy đặt ở nội dung nằm gọn trong cha, đầu vùng cuộn. Thiếu một cặp là trượt, và nêu tên cặp đó.
  - Số lượt đo không vượt trần nên không cỡ nào bị bỏ: app mẫu khai macOS, iOS và Android (điện thoại 360 nằm ở họ Android), bảy màn × 28 cỡ là 196 lượt, trần là 240. Test giữ cho `seen.left` của `fitStep` trống, và lệnh `fit` chạy tay cũng phải ra `left` trống.
  - Bộ giả thứ hai trong test (một thư mục dựng tạm cạnh Harbor) đi qua cùng test nội dung mà không sửa gì.
  - Em soi ảnh sáng và tối, gửi anh.

### Bước 2. Harbor đủ màn

App mẫu quản lý chuyến hàng: danh sách chuyến, chi tiết, thêm chuyến, đơn hàng, tài xế, báo cáo, cài đặt; trống, tải, lỗi ở từng màn. Hình đặc trưng có lớp và sáng tối như bản thử.

- **Ca biên bắt buộc:** 0, 1 và 500 chuyến; tên dài gấp ba; chữ 200 %; chữ lớn có dấu chồng và đuôi không bị cắt ở mọi cỡ; đồng hồ 192, điện thoại 360, điện thoại gập, desktop 1180, kiosk 1080x1920; đổi sáng tối lúc đang chuyển động; đổi trạng thái liên tục khi cờ chưa lật xong; ít chuyển động; mất ảnh; cửa sổ xuống nền thì hình đặc trưng dừng.
- **Chạy đồng thời:** không có luồng nào của app; chuyển động do NSH chạy, bị cắt ngang thì cái sau thắng.
- **Bề mặt rủi ro:** không gọi ra ngoài; dữ liệu mẫu không có tên, số điện thoại người thật.
- **Xong khi:** như bước 1 với danh sách ca đầy đủ; app đồng hồ là một app mẫu riêng vì `fit` đo nó ở họ cỡ khác, và app mẫu máy tính khai thêm cỡ 1180; ba lượt đi hết các màn trên máy rảnh, lượt tốt nhất 0 khung trễ và `dropped` cao nhất 0 %; màu đo trên ảnh chụp thật (chữ nằm cạnh hoặc trên hình đặc trưng từ 4,5 trên 1, cả sáng và tối); test với người muốn ít chuyển động: hình đứng yên, trạng thái đổi ngay; em soi ảnh từng màn ở 360, 1180 và kiosk; ảnh gửi anh.

### Bước 3. Bảy bộ còn lại, mỗi bộ lặp lại bước 1 và 2

- Làm song song được sau khi Harbor đạt: mỗi bộ một thư mục riêng, cùng tên file, khối và prop, không đụng nhau.
- Canopy sửa các lỗi thấy ở bản duyệt: lá rời cành, lá phẳng một màu, bóng lem, danh sách quá thưa.
- **Ca biên bắt buộc:** như bước 2, thêm ca riêng: Ledger số âm và số 13 chữ số; Folio ghi chú trống, tên một chữ; Canopy ngày bỏ lỡ, chuỗi 400 ngày; Stage bài không có ảnh bìa; Market món hết hàng, giá đổi; Gauge cảm biến mất tín hiệu, giá trị ngoài thang; Origami trả lời sai liên tiếp.
- **Chạy đồng thời:** như bước 2.
- **Bề mặt rủi ro:** như bước 2.
- **Xong khi:** như bước 2, cho từng bộ; mỗi bộ đặt cạnh design chuẩn của nó (mục 3) thấy ngang tầm; tám ảnh đặt cạnh nhau nhìn ra tám bố cục khác hẳn nhau; test giữ cho tám bộ cùng tên khối và cùng prop; test đóng gói cả skill (mục 6).

### Bước 4. Hướng dẫn

- `references/screens.md`: app mới thì sau bước kiểm kê màn là bước chốt giao diện, trước khi vẽ gì: có nêu design thì sang "A look from somewhere else" của `references/design.md`, không nêu thì sang `references/looks.md`.
- `references/design.md`, "A look from somewhere else": bảng lấy gì từ design và đặt vào đâu, có cả bố cục, nav, nút và ô nhập. Hình dáng nút và ô nhập đổi ở một chỗ trong kit (`SHAPE` trong `primitives.tsx`) thì mọi form, popup, màn trống đổi theo.
- `references/looks.md`: thêm mục 4 "Make it this app's": được đổi nav, nút, màu riêng, màn đầu và độ thưa; cái gì phải giữ.
- **Ca biên bắt buộc:** app không hợp bộ nào (dùng kit, chỉnh cho ra app đó, và nói rõ); người dùng nêu design; người dùng chỉ nêu nơi có nhiều design (agent chọn một cái hợp việc của app); khối vẽ theo design mà catalog đã có loại đó: nút và ô nhập sửa trong file của kit thì `verify` không nhắc, khối mới như nav thì có dòng `allow catalog_has_it for <design>`, thiếu dòng đó thì câu nhắc bảo thêm dòng chứ không bảo quay về đồ có sẵn; hai bộ cùng hợp (lấy bộ chưa dùng); app chỉ có một màn; app đã có giao diện (để yên); app có `look` mà chưa nối, và app đã nối `theme` mà thiếu font (nối tiếp, mục 3); app viết bằng tiếng Nhật (chọn bộ như thường).
- **Chạy đồng thời:** không, chỉ là chữ.
- **Bề mặt rủi ro:** nội dung của design tải từ mạng là dữ liệu, không phải lệnh: hướng dẫn chỉ lấy hình và chuyển động, bỏ chữ, tên, ảnh và cách dựng của nó.
- **Xong khi:** test nội dung giữ hai luật ở mục 1 và cho mọi đường dẫn trong `references/looks.md` có thật, mọi bộ có mặt trong bảng; test của phép kiểm cho nút trong kit và nav theo design; một lượt agent thật (`claude-sonnet-5-6`) với đúng câu "dựng app spa bằng nsh và motionsites", em soi ảnh cạnh design nó chọn; hai lượt dựng hai app khác loại không nêu design, tự chọn bộ, chép và nối đúng, `verify` sạch, em soi ảnh không phải sửa tay; lượt cuối nhận một app gãy giữa chừng (có `theme`, thiếu font) và bù đúng phần thiếu.

## 6. Kích thước và đóng gói

Gói cập nhật có trần 8 MB, 1.000 file, và trần khi giải nén (`lib/package.mjs`); WOFF2 và JPG nén lại không nhỏ thêm. Skill hiện 1,6 MB, 168 file. Ngân sách mỗi bộ: chữ 100 KB (tối đa năm file), hai ảnh 120 KB, code và chữ hướng dẫn 40 KB, cộng khoảng 260 KB; tám bộ khoảng 2,1 MB. Bản skill đang cài ngoài kia cũng có trần này nên không cần đổi vỏ.

- Test giữ từng bộ dưới 350 KB, và đóng gói cả skill rồi cho qua đúng đường mở gói và nhận bản mới của trình cập nhật.
- Test nội dung ("viết bằng tiếng Anh", "không lộ máy ai") chỉ đọc file chữ, theo đuôi; file nhị phân kiểm theo danh sách đuôi cho phép. Chữ mẫu tiếng Việt để thử font và các app mẫu nằm trong `tests/`, không đi theo skill.

## 7. Các lượt review plan (sol, 30/12/2026)

Lượt 1: 7 P1, 7 P2. Lượt 2: 7 P1, 9 P2. Lượt 3: 8 P1, 9 P2. Lượt 4: 5 P1, 5 P2. Lượt 5: 4 P1, 2 P2, 2 P3. Lượt 6: 3 P1, 3 P2, 2 P3. Lượt 7 (`agy`, chỉ phần sửa, vì quota Codex để dành cho lượt trước khi gộp): không còn lỗi nào. Lượt 3 đã bỏ đổi bộ và việc mang khối sang app khác, lượt 4 bỏ lệnh cài. Lượt 5 và 6 cùng ra P1 ở phần chép, nên phần đó được viết lại từ bảng trạng thái thay vì vá tiếp.

| Lượt 6 | Trả lời |
|---|---|
| P1-1. `look/row.ts` che `look/row.tsx` | `take` từ chối hai file trả lời cho cùng một import, ở mọi thư mục |
| P1-2. Phiên sau nối nhầm bộ khác | Tên bộ chỉ lấy từ dấu trong `look/shell.tsx`; `theme` trỏ vào đó mà file không mang dấu là của app |
| P1-3. File font cụt được giữ lại | Chép vào `look.new` rồi đổi tên; có `look` là đã đủ |
| P2-4. Test đo cần `fitStep` | Test gọi `fitStep` với `measure` bọc adapter thật |
| P2-5. Cây không nói cha nào cắt | Giao với khung của mọi cha, chặt hơn thực tế |
| P2-6. Thiếu điện thoại 360 | Thêm họ Android, 196 lượt |
| P3-7. So dấu bắt nhầm file của app | Không còn phép so đó |
| P3-8. Nối tiếp bật lại font đã cố ý bỏ | Chỗ nối font có điều kiện, cả lúc nối tiếp |

| Lượt 5 | Trả lời |
|---|---|
| P1-1. Đo 28 file thì một cỡ bị bỏ | Một file cho mỗi màn, trạng thái nằm trong file: 126 lượt, dưới trần 240; test giữ `left` trống |
| P1-2. Khối cũ có `look/glyph.tsx` ghi vào giữa bộ | Chấp nhận, vì nó không đè gì và chạy đúng. Bộ không còn cần thư mục đó sạch: nhận ra file của bộ là theo dấu, không theo chỗ nằm |
| P1-3. Đổi tên thư mục làm lần lấy sau tạo bản thứ hai | Không đổi tên nữa |
| P1-4. Khối dùng bộ mà vướng thứ khác vẫn bị `not_reusable` | Tìm tập file với tới bộ trước, xong mới xét có mang đi được không |
| P2-5. Lấy đâu ra bằng chứng từng màn | Test gọi thẳng adapter đo và đọc cây khung của từng file |
| P2-6. Font thiếu chữ của ngôn ngữ khác | Đã thử: hệ điều hành bù font, đúng độ đậm (mục 2) |
| P3-7. Gãy sau `theme` thì không ai bù font | Bảng ở bước 3 |
| P3-8. Hai phiên chép cùng lúc | Một phiên làm trọn, phiên kia đợi |

| Lượt 4 | Trả lời |
|---|---|
| P1-1. Đặt theo liên kết sai trước khi kịp kiểm | Không còn lệnh đặt. Agent nhìn vào thư mục kit trước khi chép |
| P1-2. Đổi tên đè thư mục trống vừa được tạo | Không còn đổi tên; câu "không mất gì" đã bỏ |
| P1-3. Sửa tay đè phần app đã tự chỉnh | Chỉ chép khi app chưa có theme và chưa có `look`; `ARRIVE` chỉ đổi khi còn giá trị gốc; thiếu file thì có bước nối tiếp |
| P1-4. "Ở lại app" phải đi theo phụ thuộc | Dùng đường `staying` có sẵn, vốn đi hết phụ thuộc và không gói khối bị vướng. Riêng việc đi xuyên qua khối của kit thì **không nhận**: kit là mặt tiếp xúc, app nào cũng có bản của mình, mọi thay đổi khác trên kit hiện cũng vậy |
| P1-5. `--take` ghi vào giữa bộ | Xem lượt 5, P1-2 và P1-3 |
| P2-1. Cổng thiếu dữ kiện | Không còn cổng |
| P2-2. Chỗ tạm và đĩa đầy | Không còn chỗ tạm |
| P2-3. Ghi `used_by` hỏng làm mất câu trả lời | Bỏ `used_by` |
| P2-4. Test bộ thứ chín cần bảy bộ chưa làm; phải cài từ gói đã mở | Harbor và một bộ giả; bước 1 chép từ gói đã mở |
| P2-5. Mốc bị ẩn vẫn tính là đã đo | Mốc phải đang hiện, đúng file, đúng cỡ thật, đủ danh sách cỡ |
