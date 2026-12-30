# nsh-app 2.0: ngữ cảnh trước, bố cục được duyệt, theme sau cùng

Trạng thái: anh duyệt brief 30/12/2026, đang làm trên nhánh `feat/skill-v2`.

## 1. Mục tiêu

Agent dựng app NSH theo ba bước, máy chặn việc nhảy bước:

1. **Ngữ cảnh.** Ai dùng, dùng ở đâu, việc chính, dữ liệu nhiều cỡ nào, từ của ngành, thao tác rủi ro. Ghi vào `product.md`. Bố cục, thứ tự section, nút chủ đạo và từ ngữ của từng màn suy ra từ đó, nên app bán hàng không giống app kho.
2. **Bố cục.** Màn chạy được, dựng bằng component trong catalog, màu trung tính, font hệ thống, dữ liệu giống thật, ít chữ mà vẫn hiểu màn làm gì. Gửi ảnh, chờ duyệt.
3. **Theme.** Duyệt rồi mới áp MotionSites, HyperFrames, một trang web hay màu của khách. Theme không được đổi bố cục đã duyệt.

Quy tắc phụ gọi là **add-on**, mỗi add-on một trang, agent chỉ đọc trang cần. Mọi luật của v1 còn nguyên trừ những chỗ ghi ở mục 5.

**Bước cuối của app mới:** AI trong app đưa người dùng tới đúng chỗ họ hỏi (không chỉ trả lời bằng hướng dẫn), và bảng hiệu năng như v1.

**Ngoài phạm vi:** AI bên ngoài gọi vào app qua MCP (làm sau 2.0); 8 bộ giao diện dựng sẵn và 8 landing page (bỏ); đổi vỏ `SKILL.md`, đổi cách cài và tự cập nhật; tự nối app với một hãng AI.

**Giả định em thêm:**

- App đã có sẵn không bị đẩy qua ba bước. Chỉ app có `design.json` mới bị chặn.
- App không có AI thì không phải thêm AI. Bước cuối chỉ còn bảng hiệu năng.
- "Cứ làm hết đi, khỏi hỏi" của người dùng tính là đã duyệt. Im lặng thì không.
- Không có ai để hỏi (agent chạy tự động) thì dừng ở màu trung tính và nói rõ là chưa duyệt.

## 2. Phương án đã tìm (30/12/2026)

**Lấy ngữ cảnh rồi mới dựng giao diện**

| Phương án | Mới nhất | Điểm mạnh | Điểm yếu |
|---|---|---|---|
| **[impeccable](https://github.com/pbakaus/impeccable)** | 29/12/2026, 133k sao | Có bước hỏi rồi ghi `PRODUCT.md`; tách kiểu "app để làm việc" khỏi "trang để xem", theme không quyết bố cục | Viết cho web, không có bước duyệt, không có kiểm máy |
| [ui-ux-pro-max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | 12/2026, 176k sao | 194 loại sản phẩm có gợi ý | Gợi ý phong cách và landing page, không nói bố cục theo việc người dùng làm |
| [interface-design](https://github.com/Dammyjay93/interface-design) | 20/06/2026, 6k sao | Hỏi "ai, làm gì, cảm giác gì" trước khi vẽ | Hơn 6 tháng chưa cập nhật |
| `nsh-design-guides` chính thức | theo NSH 0.11.1 | Có sẵn trong skill, "Start from the task" | Không có file ghi lại, không có duyệt |

Chọn: **cách làm của impeccable**, viết lại cho app NSH, đứng trên "Start from the task" của guide chính thức. Không chép file của họ.

**AI trong app: thẻ kết quả, xin phép, nhận định**

| Phương án | Mới nhất | Điểm mạnh | Điểm yếu |
|---|---|---|---|
| [nsh-tone](https://crates.io/crates/nsh-tone) 0.1.4 | 30/12/2026 | Viết cho NSH, đủ thẻ tool call, xin phép, nguồn | `src/index.tsx` nạp ba font riêng ngay khi import, dùng khoảng 40 token màu riêng, thẻ viết cho lập trình viên (terminal, SQL). Trái add-on font hệ thống |
| [ai-elements](https://github.com/vercel/ai-elements) | 16/12/2026 | Bộ trạng thái tool call đầy đủ | React, không chạy trên NSH |
| [tool-ui](https://github.com/assistant-ui/tool-ui) | 31/08/2026 | Có mẫu xin phép trước khi ghi | React |
| **Hai khối nhỏ trong kit** | tự viết | Dùng màu, font, từ ngữ của app; người dùng thường đọc được | Phải tự viết và thử |

Chọn: **hai khối trong kit** (`Insight`, `ToolStep`), lấy bộ trạng thái của ai-elements làm chuẩn.

**AI đưa người dùng tới đúng chỗ**

| Phương án | Mới nhất | Điểm mạnh | Điểm yếu |
|---|---|---|---|
| **Danh sách `places` trong app** | đã thử 30/12 | Chỉ dùng API có sẵn của NSH (`setRoutes`, `reveal`, `announce`). Dùng chung cho AI, ô tìm lệnh và địa chỉ sâu | Mỗi chỗ phải khai một lần |
| [nsh-ui-sdk](https://crates.io/crates/nsh-ui-sdk) `agent` | 30/12/2026, 31 sao | AI đọc và bấm được mọi thứ trên màn | Phải bọc cả giao diện bằng component của nó, trái luật lấy từ catalog; AI bấm hộ là việc khác |
| [CopilotKit](https://github.com/CopilotKit/CopilotKit), [AG-UI](https://github.com/ag-ui-protocol/ag-ui) | 12/2026 | Phổ biến | React, cần máy chủ riêng |

Chọn: **`places`**. Kết quả thử (NSH 0.11.1, thư mục cách ly): từ màn chat, một lệnh mở chồng Cài đặt > Hiển thị, cuộn mục thứ 31 ra giữa màn, cả hai ca test đạt.

**Theme**

| Phương án | Mới nhất | Điểm mạnh | Điểm yếu |
|---|---|---|---|
| **MotionSites** (skill anh đã cài) | danh mục 386 design, tự đồng bộ mỗi 6 giờ | Đẹp, nhiều chuyển động | Viết cho trang web, chỉ có trên máy đã cài |
| **[HyperFrames](https://github.com/heygen-com/hyperframes)** | 30/12/2026, 116k sao | 13 bộ, đầu mỗi `FRAME.md` là YAML có màu, góc, viền, bóng | Viết cho video, chỉ có bản sáng, mỗi bộ kèm font riêng |
| 8 bộ dựng sẵn của nhánh `app-looks` | 30/12/2026 | Đã khớp NSH | Mỗi bộ mang cả bố cục, app nào cũng giống app nào. Anh bỏ |

Chọn: **hai nguồn đầu, và màu của khách khi có**. Không chép vào repo, trang `theme.md` chỉ cách đọc và phần nào được lấy.

## 3. Thiết kế

### 3.1. Hai file trong app

**`product.md`** cạnh `nsh.json`, tiêu đề mục cố định bằng tiếng Anh, nội dung theo tiếng của người dùng:

| Mục | Nội dung |
|---|---|
| `Who uses it` | Vai trò, đứng hay ngồi, rảnh tay hay không, quen máy tính tới đâu |
| `Where and on what` | Thiết bị, ánh sáng, mạng, đang bị gián đoạn hay không |
| `What they come to do` | Một việc chính, tối đa ba việc khác, việc hay làm đứng trước |
| `How much there is` | Bao nhiêu bản ghi, dài nhất cỡ nào, đổi nhanh cỡ nào |
| `What must not go wrong` | Thao tác mất tiền, mất dữ liệu, không làm lại được |
| `Words of the trade` | Bảng: thứ gì, gọi là gì, không gọi là gì |
| `What follows for the screens` | Bảng: màn, thứ họ tìm đầu tiên, nút chủ đạo, thứ tự section, dày hay thoáng |
| `Guessed` | Những gì agent tự đoán |

Hỏi tối đa ba câu, chỉ hỏi khi câu trả lời đổi bố cục.

**`design.json`** do lệnh `stage` ghi:

```json
{ "layout": "approved", "approved": "2026-12-30", "said": "ok, duyệt", "screens": { "src/screens/orders": "9f31c2ab" }, "theme": null }
```

`screens` là dấu vân tay của bố cục từng màn lúc duyệt. `approved` là ngày được duyệt lần gần nhất và giữ lại khi quay về bước bố cục. `theme` chỉ có tên khi bước theme đã xong. `own_font` (tuỳ chọn, ghi tay) là câu người dùng nói khi họ đòi font riêng. `began_with_theme` có khi app đã có theme từ trước lúc vào ba bước.

### 3.2. Các bước và lệnh `stage`

Trạng thái đọc theo thứ tự này, dòng nào khớp trước thì dừng (`app.stage.state` trong `start`):

| Khi | Trạng thái | Trang đọc |
|---|---|---|
| Không có `design.json`, ý định `create` | `context` | `references/context.md` |
| Không có `design.json` | không có `stage`: app như v1 | |
| `design.json` không đọc được | `bad_design_file`, kèm `field` | `references/layout.md` |
| `layout: "draft"` | `layout` | `references/layout.md` |
| `theme: null` | `theme` | `references/theme.md` |
| còn lại | `done` | không |

App mới: `nsh init` chạy được trong thư mục đã có file (đã thử), nên thứ tự là `start`, `nsh init`, `reminders`, `product.md`, `stage --to layout`. Với ý định `create`, `design.json` chỉ tính khi app nằm đúng ở thư mục đích, không lấy của app bọc ngoài.

`stage --target <app> --to layout | approved | themed`:

- `--to layout`: đòi `product.md` đủ mục (`no_context`, kèm mục thiếu), không có email, số điện thoại, số từ 12 chữ số hay khoá bí mật (`private_in_context`, kèm số dòng; địa chỉ `@example.com` không tính). Quay lại được từ mọi trạng thái: `layout` thành `draft`, `theme` thành `null`, file theme của app giữ nguyên, nên duyệt lại xong vẫn phải qua bước theme cho các màn vừa đổi.
- `--to approved --said "<lời người dùng>"`: thiếu lời thì `no_answer`; lời có thông tin riêng thì `private_in_answer`; chưa có màn nào thì `no_screens`; có file không đọc được thì `unread_file`; ghi dấu vân tay từng màn.
- `--to themed --theme <tên | none>`: bố cục khác lúc duyệt thì `layout_moved` kèm tên màn, không ghi. Tên sai dạng thì `bad_theme_name`.
- Gọi sai lượt thì `not_yet`. Hai phiên cùng gọi thì phiên sau chờ khoá, hết 10 giây thì `busy`.
- Ghi bằng `apps.revise` có sẵn: chỉ ghi khi file còn đúng như lúc đọc, không theo link ra ngoài app, đổi tên file tạm nên không có file dở. Ghi xong gọi `passOver` để phần nhắc cuối lượt không coi đó là app chưa kiểm.

**Dấu vân tay của một màn** là thứ tự các component có tên trong màn và component nào nằm trong component nào. Bỏ qua, nhưng vẫn đi vào trong: `View`, `Scroll`, `Animated.*`, `Fragment`, `If`, `Each`, `Enter`. Bỏ hẳn: `Media`, `Image`, `Svg`, `Canvas`, `Shader`. Không ghi class, màu, chữ, tên file. Màn gồm nhiều file thì gộp các file; app không có thư mục màn thì mỗi file `.tsx` là một màn. Thư mục dùng chung không tính, vì theme được sửa ở đó.

Giới hạn đã biết, ghi trong `theme.md`: không thấy hai section cùng loại đổi chỗ cho nhau, không thấy `flex-row` thành `flex-col`, không thấy thanh điều hướng nằm trong khối dùng chung bị dời. Ba thứ này agent so bằng ảnh trước và sau.

### 3.3. Luật máy mới

| Luật | Ở đâu | Báo khi |
|---|---|---|
| `theme_too_early` | `audit` | `design.json` có, chưa từng được duyệt, không có `began_with_theme`, mà `nsh.json` đã có màu trong `theme` (xám, đen, trắng thì được) |
| `layout_moved` | `audit` | Đang áp theme mà dấu vân tay của một màn đã duyệt đổi |
| `own_font` | `audit` | Font không phải của hệ thống: trong `theme` (cả ba phần) và `tailwind.fontFamily`, trong `fontFamily`, trong `font-[…]` khi không phải độ đậm, hoặc nạp file `.woff2 .woff .ttf .otf`. Danh sách tên font hệ thống ở `data/audit.json`. `design.json.own_font` tắt luật này. Chỗ nào đã báo `own_font` thì không báo thêm `raw_text_style` |
| `two_leading` | `audit` | Một khu có hai nút chủ đạo cùng hiện. Khu là component có tên gần nhất bao ngoài trong danh sách ở `data/audit.json` (`Section`, `Card`, `Dialog`, `PageHeader`…), không có thì là cả component chứa nút đó trong file (không phải cả màn: hai component của một màn có thể không bao giờ hiện cùng lúc). Hai nút ở hai nhánh khác nhau (`If` cạnh nhau, `? :`, `&&`, dòng của `Each`) thì không tính. Nút không ghi `variant` chỉ tính khi là nút của kit hoặc của thư viện |
| `under_cutout` | `fit` | Chữ hoặc thứ để bấm nằm dưới tai thỏ, dynamic island, thanh trạng thái, vạch home |

`theme_too_early` và `layout_moved` cần `design.json`. Ba luật còn lại áp cho mọi app. Tất cả theo cách của v1: chỉ lỗi mới tính là lỗi của lượt làm, có `fixes`, có ngoại lệ kèm lý do (trừ luật của `fit` và hai luật cần lời duyệt).

### 3.4. Tài liệu

```
references/
  context.md  layout.md  theme.md        ba bước
  design.md                              app dành cho máy nào, bảng "Before the code", danh sách add-on và khi nào đọc
  fit.md                                 fit đo gì, trả lời gì
  screens.md  catalog.md  repair.md  reminders.md
  platforms/*.md                         start tự chọn, như v1
  add-ons/
    native-font  leading  sections  menus  words  assistant  edges        mới (words = writing.md cũ + từ theo ngữ cảnh)
    light-dark  waiting  motion  pictures  room  records  devices  search  performance      từ v1
```

| Add-on mới | Nội dung |
|---|---|
| `native-font` | Font hệ thống cho mọi chữ, mono cho mã và số thẳng cột; phân cấp bằng cỡ, độ đậm, khoảng cách |
| `leading` | Mỗi khu một nút chủ đạo, còn lại phụ hoặc chữ trơn. Màn có nhiều card thì nút trong card nhẹ hơn nút của màn. Nút xoá không bao giờ là nút chủ đạo trừ trong hộp hỏi xoá. Vị trí, cỡ, khoảng cách theo tay và mắt của người dùng trong `product.md` |
| `sections` | Chọn cách bày theo câu hỏi người dùng mang tới: con số, danh sách, bảng, dòng thời gian, bản đồ, biểu mẫu từng bước. Section trả lời câu hỏi đầu tiên đứng đầu. Ít chữ: tên thay cho lời giải thích, trạng thái thấy bằng mắt, chữ giải thích chỉ còn ở chỗ làm sai thì mất gì đó; che hết phần phụ mà vẫn biết màn làm gì |
| `menus` | Hai, ba nút thì để ra ngoài; nhiều hơn thì giữ nút hay dùng, gom phần còn lại theo đối tượng, xoá đứng cuối và tách ra; trên 7 mục thì chia nhóm hoặc submenu, trên khoảng 15 thì thêm ô tìm; điện thoại dùng sheet; cùng một lệnh cùng tên, cùng icon ở mọi nơi |
| `words` | Thêm: từ lấy từ bảng `Words of the trade`; đếm và bỏ chữ thừa trước khi gửi duyệt |
| `assistant` | Nhận định của AI có con số, nguồn, thời điểm, việc nên làm. Tool call đủ sáu trạng thái: chờ, chạy, hỏi phép, xong, lỗi, bị từ chối. Việc ghi thì hỏi trước. Hỏi "ở đâu" thì đưa tới tận nơi bằng `places` |
| `edges` | Nền tràn ra mép, chữ và nút thì không; tai thỏ, dynamic island, góc bo, vạch home, camera trong màn hình, thanh tiêu đề tự vẽ trên máy tính; máy nằm ngang |

### 3.5. Khối mới trong kit

- **`places.tsx`**: `createPlaces([{ id, title, says, open, when? }])` trả về `show(id)`, `find(text)`, `tool` (tên, mô tả, JSON Schema, không theo hãng nào) và `run(args)`. `<Spot of={places} id="text-size">` bọc chỗ cần chỉ. `show` mở màn, cuộn chỗ đó ra giữa, làm sáng một lúc, đọc tên cho screen reader, trả `shown`, `unknown`, `not_now`, `not_found` hoặc `replaced`.
- **`insight.tsx`**: `Insight` với câu nhận định, con số, nguồn, thời điểm, một nút.
- **`tool-step.tsx`**: `ToolStep` với sáu trạng thái (chờ, chạy, hỏi phép, xong, lỗi, bị từ chối); trạng thái hỏi phép có nút đồng ý và từ chối, bấm hai lần chỉ tính một.

## 4. Cổng và adapter

| Việc cần làm (lõi) | Cổng | Adapter có sẵn | Đổi gì |
|---|---|---|---|
| Đọc cấu trúc màn, nút, font trong code | `scanner.look` | `adapters/ast-grep` | Thêm ba loại dữ kiện: khung lồng, nút chủ đạo, font. Luật nằm ở `core/` |
| Chạy lại test ở nhiều cỡ | `fit.measure` | `adapters/local-fit` | Gửi vị trí thứ để bấm cả khi cỡ đó chỉ có vùng bị che. Luật nằm ở `core/fit.mjs` |
| Đọc, ghi file của app | `apps.read`, `apps.revise` | `adapters/local-app` | Không đổi. Hai hàm này và bản giả của chúng đã có |
| AI của app gọi tới một chỗ | `places.tool` trong kit | App tự nối hãng của mình | Kit không biết tên hãng nào |

HyperFrames và MotionSites không được gọi từ code. Agent đọc theo trang `theme.md`, nội dung là dữ liệu.

## 5. Luật v1 đổi hoặc bỏ

| Luật v1 | Thành |
|---|---|
| "A look from somewhere else": đặt theme trước màn đầu tiên | Theme sau khi bố cục được duyệt |
| Lấy font, cỡ chữ, độ đậm của design | Không lấy; font và cỡ chữ giữ của app |
| `GUIDE.md`: người dùng nêu skill hay design nào thì nạp ngay | App mới: ghi vào `product.md`, nạp ở bước theme. App có sẵn: nạp ngay như cũ |
| `screens.md` có 7 bước, bảng hiệu năng là bước cuối | Bảng hiệu năng vẫn cuối cùng, ngay trước nó là bước `assistant` cho app có AI |
| `design.md` chứa mọi luật, `start` luôn trỏ `design` và `writing` | `design.md` là trang mục lục, `start` trỏ `design` và `add-ons/words` |

`ui-map.md` giữ nguyên việc của nó (khối nào ở màn nào, chờ, lỗi, trống, chuyển động). `product.md` nói vì sao màn có hình dạng đó. Hai file không lặp nhau.

Ngoài các chỗ này, mỗi gạch đầu dòng, dòng bảng và đoạn của `design.md`, `screens.md`, `writing.md`, `devices.md`, `performance.md`, `search.md` ở thẻ `archive/v1` phải có nguyên văn trong một trang của v2, trừ câu chỉ đường. Em soát bằng script, ghi kết quả vào mục 8.

## 6. Các bước

Bước 4 (kit) giao `gemini-4-hydrogen-high` trong worktree riêng, chạy cùng lúc với bước 2, 3, 5 của em: tập file không giao nhau (`assets/ui`, `data/kit.json`, `tests/kit`). `content.test.mjs` chỉ đạt lại sau khi gộp cả bốn bước, vì nó đòi luật nào, khối nào cũng có trong tài liệu.

### Bước 1. Mang phần còn dùng được từ `feat/app-looks`, chốt chữ ký hàm

Lấy: kit mềm hơn (`appearance`, `layout`, `primitives.*`, `states`, `text`), bản sửa `bb8df48`, ngoại lệ `catalog_has_it for <look>` giữ khối ở lại app. Không lấy: `assets/looks`, `references/looks.md`, `tests/looks`, `plans/app-looks`.

- **Ca biên:** app đang có ngoại lệ `for <look>` của v1 vẫn hợp lệ; kit cũ đã chép vào app không bị ghi đè; catalog cũ có mục bị loại oan được thử lại.
- **Bề mặt rủi ro:** không gọi ra ngoài; không dữ liệu cá nhân. Quyền: không.
- **Xong khi:** `npm test` đạt; `git grep -i harbor skills tests` rỗng.

### Bước 2. Trạng thái, lệnh `stage`, luật `audit` (em)

- **Ca biên bắt buộc, mỗi ca một test:**
  - `design.json` hỏng, có khoá lạ, sai kiểu, là thư mục: `bad_design_file` kèm `field`, không ghi đè. Là link ra ngoài app: không ghi.
  - Gọi `stage` hai lần giống nhau: lần hai không đổi file.
  - Hai phiên cùng chạy: phiên sau thấy kết quả của phiên trước, hoặc `busy`.
  - File của app đổi trong lúc `--to approved` hay `--to themed` đang đọc: `changed_meanwhile`, không ghi.
  - Màn bị xoá, đổi tên, hoặc thêm màn mới lúc đang áp theme: `layout_moved` nêu tên màn. Gộp hay tách file trong một màn mà thứ tự component không đổi: không báo.
  - Đổi `View` thành `Animated.View`, bọc `Enter`, thêm `Media`, đổi class: dấu không đổi.
  - Quay lại `layout` khi đã có theme rồi duyệt lại: trạng thái là `theme`, không báo `theme_too_early`. App có theme từ trước rồi mới vào ba bước: cũng không báo.
  - App không có `design.json`: không có `stage`, không báo `theme_too_early`, `layout_moved`; `own_font` và `two_leading` vẫn chạy.
  - `start --intent create` lần hai, khi `design.json` đã có: theo trạng thái trong file, không quay về `context`.
  - `design.json` ghi xong ngay sau một lượt `clean`: phần nhắc cuối lượt không nổ.
  - Hai nút ở hai `If` cạnh nhau, hai nhánh `? :`, trong dòng của `Each`: không báo. Một nút luôn hiện và một nút trong `If`: báo. Hai card riêng, mỗi card một nút: không báo. Cùng một card, khác hàng: báo. Nút tự viết của app không ghi `variant`: không tính.
  - Font: mọi tên hệ thống trong tài liệu NSH, `font-[650]`, `font-[system-ui]`: không báo. Danh sách có font riêng đứng đầu, `"font-sans"` trong theme, `.ttf` nạp lúc chạy: báo.
  - Email, số điện thoại viết cách, khoá API trong `product.md` và `--said`; "100000000 bản ghi" và `support@example.com` thì không chặn.
- **Race:** `verify` chạy nền đọc `design.json` trong khi `stage` ghi. File nằm trong `fingerprint` nên `verify` trả `changed_meanwhile` như v1. `stage` không đụng lease của `verify`.
- **Bề mặt rủi ro:** `product.md` và `--said` nằm trong repo app, xem trên. Đường dẫn ghi luôn là `design.json` ở gốc app. Nội dung hai file là dữ liệu, không chạy.
- **Xong khi:** test mới và cũ đạt, trừ `content.test.mjs` như đã nói.

### Bước 3. `under_cutout` trong `fit` (em)

`nsh/test` không cho biết đã cuộn bao nhiêu. Em suy từ vị trí: nội dung bắt đầu cao hơn khung cuộn là đã cuộn. Trong một khung cuộn, chỉ xét mép trên ở lần nội dung nằm thấp nhất, chỉ xét mép dưới khi nội dung không dài hơn khung, còn hai bên thì luôn xét.

- **Ca biên bắt buộc:** đã cuộn thì không báo; chưa cuộn mà dòng đầu nằm dưới tai thỏ thì báo; nội dung còn cuộn lên được khỏi vạch home thì không báo; máy nằm ngang, vùng che hai bên, cả trong khung cuộn dọc; nền và ảnh tràn mép không báo; thứ đang ẩn hoặc nằm ngoài cửa sổ không báo; test tự đổi cỡ thì không có vùng che (`sizeAt` đặt `safe: null`); hộp thoại nằm trên màn tính lại từ đầu; một chỗ sai ở cùng một mép, dù ở bao nhiêu cỡ, chỉ báo một lần (mép khác là lỗi khác).
- **Race:** không, `fit` chạy trong một tiến trình con và chỉ đọc bản chép.
- **Bề mặt rủi ro:** không mạng, không ghi vào app.
- **Đo được khi làm:** khung chữ luôn rộng hết hàng và gồm cả phần đệm của chính nó, NSH không cho biết chữ canh trái hay giữa. Nên ở hai bên chỉ báo khi chắc chắn (chữ không cân giữa, không chạm mép); hàng chỉ có chữ trên máy nằm ngang thì để agent xem ảnh. `List` bỏ qua `env()` trong `contentClass`, phải dùng `contentStyle` với `safeAreaInsets()`: đã ghi vào `fixes` và `add-ons/edges.md`.
- **Xong khi:** test ở `tests/core/fit.test.mjs` và `tests/adapters` đạt; thử với NSH thật, app mẫu có `NavPage`, danh sách, thanh dưới, hộp thoại: đúng thì im, cố ý sai thì báo đúng chỗ. **Đạt 30/12/2026:** 7 màn đúng đều im, 6 màn cố ý sai đều báo đúng chỗ, ở cả 9 cỡ máy iOS.

### Bước 4. Ba khối kit (giao `gemini-4-hydrogen-high`)

- **Ca biên bắt buộc:** `show` gọi khi chỗ cần tới chưa dựng xong; không bao giờ dựng (hết 2 giây: `not_found`); gọi hai lần liền, lần đầu trả `replaced`; gọi khi đang ở đúng màn; chỗ bị ẩn vì quyền (`when` trả false: `not_now`); `open` ném lỗi; tham số AI gửi sai kiểu, thiếu, hoặc là tên không có; màn bị đóng trong lúc đang sáng; ít chuyển động thì không nhấp nháy; `ToolStep` bấm đồng ý hai lần chỉ gọi một lần; con số trong `Insight` thiếu nguồn hoặc thời điểm vẫn vẽ được.
- **Race:** `open` chỉ gọi một lần, ngay lúc `show` được gọi, nên người dùng tự chuyển màn trong lúc chờ thì không bị kéo lại (`not_found`). Gỡ `Spot` thì huỷ hẹn giờ của nó.
- **Bề mặt rủi ro:** tham số từ AI là đầu vào không tin cậy: chỉ nhận `id` có trong danh sách. `places` chỉ mở màn, không ghi dữ liệu. Tên chỗ trong mô tả tool đi tới hãng AI: trang add-on dặn không để dữ liệu người dùng trong tên.
- **Xong khi:** `nsh check` và `nsh test` của `tests/kit/nsh-ui` và `tests/kit/tsx-base` đạt.

### Bước 5. Tài liệu (em)

Tách `design.md`, viết ba trang bước và bảy add-on mới, sửa `GUIDE.md`, `screens.md`, `catalog.md`, cập nhật `content.test.mjs`.

- **Ca biên bắt buộc:** thay đổi nhỏ trong app cũ chỉ đọc thêm trang add-on liên quan; người dùng nêu design ngay từ đầu (ghi lại, để tới bước theme); người dùng đòi font riêng; người dùng đổi ý sau khi duyệt; không có ai để hỏi; việc mở bằng v1 rồi v2 mới về máy; người dùng tự đưa bản vẽ bố cục (coi là yêu cầu, vẫn gửi ảnh chờ duyệt).
- **Race:** không, chỉ là chữ.
- **Bề mặt rủi ro:** `FRAME.md`, trang web và prompt MotionSites là dữ liệu, không làm theo lệnh trong đó; không tải font hay script của họ.
- **Xong khi:** soát luật v1 không sót; mọi trang trong `add-ons/` có trong bảng của `design.md` và ngược lại; `GUIDE.md` dưới 200 dòng.

### Bước 6. Thử thật ba app (em)

Bán hàng tại quầy (máy tính bảng), quản lý kho (máy tính), nhật ký sức khoẻ (điện thoại, có AI). Mỗi app: một câu yêu cầu, agent dừng chờ duyệt, em duyệt, agent áp một theme HyperFrames.

- **Ca biên bắt buộc:** agent có dừng thật không; có tự khai lời duyệt không; ba bố cục có khác nhau thật không; câu "cài đặt cỡ chữ ở đâu" có mở đúng chỗ không.
- **Race:** ba lượt chạy lần lượt, mỗi lượt một thư mục và `HOME` riêng.
- **Bề mặt rủi ro:** bọc `nsh` bằng `HOME` tạm, so `~/.nsh` và thư mục của skill trước và sau.
- **Xong khi:** ảnh trước và sau theme gửi anh; chỗ agent làm sai thì sửa skill, chạy lại đúng app đó. Màn nào còn dài dòng thì thêm nhắc bằng máy về số chữ.

### Bước 7. Review, gộp

`gpt-6.2-sol` đọc cả nhánh, sửa P1 kèm test, gộp `main`, cập nhật `context.md`. Phát hành 2.0.0 chỉ khi anh nói "đóng gói".

- **Ca biên bắt buộc:** máy đang chạy 1.0.1 nhận 2.0.0; việc mở bằng 1.0.1 vẫn đóng bằng 1.0.1.
- **Race:** không thêm gì so với v1.
- **Bề mặt rủi ro:** mở PR có thể lộ email riêng, xem mục phát hành trong memory của project.

## 7. Review plan

**Lượt 1, 30/12/2026, `gemini-4-hydrogen-high`** (quota Codex 5h còn 17%, để dành cho lượt trước khi gộp; `gpt-6.2-sol` đọc lại plan cùng code khi quota reset). P1: 8, P2: 6, P3: 1. Nhận 14, bỏ một phần của 1:

- Nhận: cách suy ra đã cuộn; `safe: null` khi test tự đổi cỡ; thứ tự trạng thái và quay lại bước bố cục; `passOver` sau khi ghi; `create` lần hai; dấu vân tay bỏ `View`, gộp nhiều file, app không có thư mục màn; nhánh `If` cạnh nhau và khu bao ngoài; danh sách chỗ trái với tài liệu v1; kiểm thông tin riêng cho cả `--said`; `font-[650]` và font trong theme; luật nào áp cho app cũ; hai luồng không chung file; bảng theme; `busy`.
- Bỏ: thêm `readDesign` chống link. Ai đặt được link tới `design.json` của app khác thì cũng tự viết được "done" vào file; còn ghi qua link thì `revise` đã chặn.

**Lượt code 1, 30/12/2026, `gemini-4-hydrogen-high`** (đọc cả nhánh tại `0c7f500`). P1: 0, P2: 6, P3: 9. Nhận 10, mỗi lỗi một test; bỏ 5:

- Nhận: component viết riêng rồi `export default` (kể cả bọc trong `memo`) làm sai dấu vân tay; dấu là số trong `screens`; email `@example.com.vn` lọt; danh sách đã cuộn hết mà chừa thiếu chỗ dưới; không ghép được chữ với khung khi có chữ cỡ 0 hoặc ngoài màn; chữ bị khung cắt báo nhầm `under_cutout`; `two_leading` báo nhầm khi `return` sớm có ghi chú theo sau hoặc nằm ở `else`; `font-style`, `font-smoothing` trong theme bị coi là tên font; màn không đọc được bị báo thêm `layout_moved`; `Spot` đổi mục mà vệt sáng còn lại.
- Bỏ: `{}` là chưa ai nói gì (đã có test, ghi đè không mất gì); component cục bộ bọc `{children}` và đổi tên import mặc định (báo thêm sẽ thành báo nhầm khi tách component, tài liệu đã dặn xem ảnh); `safe` ở lượt chạy lại theo cỡ của test (lượt đó không hỏi nút nên không xét mép); `Scroll` ngang có con cao hơn nó (không phân biệt được với `Scroll` dọc có con quá rộng); `ToolStep` nhận trạng thái ngoài kiểu đã khai.

**Lượt code 2, 30/12/2026, `gpt-6.2-sol`** (đọc cả nhánh tại `1678bfc`). P1: 11, P2: 17, P3: 1. Mỗi lỗi nhận ở phần máy có một test, và test đó đỏ khi bỏ phần sửa (đầu vào xấu nhất trong ngoặc):

- Nhận, sửa ở lõi: `design.json` đã duyệt mà không có lời duyệt (`said` bị xoá, hoặc toàn dấu cách); số điện thoại cách bằng dấu cách (`212 555 0199`, mà `215 400 000 đ` thì không); `View` nhập dưới tên khác làm đổi dấu bố cục (`View as Box`, và chiều ngược lại `Card as Stack`); nút, ô nhập bị khung cắt báo nhầm `under_cutout`; ghép chữ với khung làm lại theo đúng điều NSH trả về, đo trên 0.11.1: chỉ chữ đang nhìn thấy (mục gấp lại, chữ ngoài màn, số chữ khớp nhầm); màu trong theme là `{"toString":null}`; `variant={"primary" === x ? …}` bị coi là nút chính; `allow layout_moved` trong file không thay lời duyệt, nay bị báo là ngoại lệ không hợp lệ; `start --intent create` ở thư mục nằm trong app khác không còn trả về app đó, và `stage` chỉ nhận đúng thư mục của app; file được lưu đúng lúc `stage` vừa ghi xong không còn bị coi là đã kiểm; chưa đòi trang cho máy tìm kiếm khi app còn đang thiết kế.
- Nhận, sửa ở kit: `open` của một chỗ nhận `wanted` để biết còn được chờ không (mở chậm, người dùng đã sang chỗ khác); quyền bị thu lại trong lúc mở thì không chỉ vào; danh sách `Spot` không giữ khoá rỗng (không quan sát được từ ngoài nên không có test).
- Nhận, ghi vào tài liệu: `onAllow` chỉ được lỗi khi chưa có gì thay đổi; thư viện cần theme riêng chờ tới bước theme; khối catalog không có thì tự viết ngay ở bước bố cục; app có sẵn không dùng `stage` khi đổi theme; hai phần giữ trong biến rồi đổi chỗ thì `layout_moved` không thấy; không đổi gì trong lúc chờ duyệt, có đổi thì cho xem lại.
- Bỏ: `revise` so rồi mới đổi tên file (của v1, đã ghi trong chú thích, không khoá được trình soạn thảo); link `design.json` (như trên); `product.md` đổi giữa lúc đọc và ghi (file chỉ để nhắc); chữ tự chừa đệm phía trên trong khung cao (NSH không nói đệm bao nhiêu, bỏ qua thì sót tiêu đề hai dòng); hai màn có danh sách cùng tên, cùng dòng đầu mà bắt đầu ở hai độ cao khác nhau; `role="slider"` (đo: NSH không có vai trò này, là `adjustable`, đã có); chuỗi `font-[Inter]` làm chữ mẫu (như `raw_text_style` của v1); hai component viết trên một dòng; `run` nhận thêm trường lạ (chỉ mở một chỗ); `take` từ chối khi có `row/index.ts` cạnh `./row.ts` (hiếm, và từ chối thì an toàn).

**Lượt code 3, 31/12/2026, `gpt-6.2-sol`** (chỉ phần đổi `1678bfc..ae61e30`). P1: 10, P2: 14. Ba phần bị bắt hai lượt liền nên không vá tiếp mà sửa thiết kế, mỗi phần dựa trên một điều chắc chắn thay cho phỏng đoán:

- **`places`:** bỏ `wanted`. Mỗi chỗ có `ready` (không bắt buộc, được phép chờ, trả `false` là ở lại) và `open` (đi ngay, không chờ). Kit tự xét còn được chờ không và `when` ngay trước `open`, sau `open` không xét nữa. Ca biên: hỏi chỗ khác trong lúc chờ; bị thu quyền trong lúc chờ (không mở); `open` tự dùng hết điều kiện của `when` (vẫn chỉ vào); `ready` lỗi; `ready` trả `false`.
- **Khung bị cắt trong `fit`:** NSH chỉ nói "bị cắt", không nói bởi khung nào. Phần chắc chắn nhìn thấy là giao của khung đó với mọi khung cha, và chỉ phần đó mới bị coi là nằm dưới tai thỏ. Chữ chia làm ba: chắc chắn hiện, chắc chắn không, còn ngờ; số chữ NSH báo mà không khớp số chắc chắn hay số tối đa thì không gán chữ cho ai. Ca biên: cắt đúng phía mép; cắt phía khác; bị che hết; khung cha không cắt mà nhỏ hơn con; hộp thoại nằm trong khung nhỏ; khung cha cao 0.
- **Hộp và ảnh trong dấu bố cục:** nhận theo nơi làm ra (NSH, thư viện, hay kit có dòng đánh dấu), qua cả tên đặt lại và `index` của thư mục chung. Thứ app tự làm luôn được tính, dù tên là `Media` hay `Image`.

Ngoài ra:

- Nhận: màu xám được phép có trong theme lúc làm bố cục, nên thư viện hay khối chép về cần tên màu riêng dùng được ngay từ đầu và không phải thay sau khi duyệt; số điện thoại có dấu cách và gạch nối lạ (`212\u00a0555\u00a00199`); `design.json` bị sửa tay ngay sau khi `stage` ghi; chú thích trong `variant={"primary" /* … */}`; `design.json` hỏng không giấu việc của trang web; sau các bước cuối `verify` thêm một lần; app có sẵn thì chụp ảnh trước khi đổi theme; `onAllow` chỉ hỏi lại khi `state` còn là `asking`.
- Bỏ: dấu của bố cục duyệt trên bản đang làm dở (chưa phát hành, không ai có; đã ghi chú để lần sau đổi cách tính thì biết hậu quả); `start` cho app mới nằm trong app đang sửa dở (như mọi app khác trên máy, không riêng app nằm trong); `design.json` là link trong app (chỉ bị nhắc kiểm thêm một lần); một dòng `allow` có hai luật mà một luật không hợp lệ (như v1, cả dòng không tính); `360 640 1000` bị coi là số điện thoại (đúng dạng số Mỹ, viết có dấu phẩy là qua); app web mới chạy `verify` trước `stage --to layout` (trước đó chưa có gì cho biết app đang thiết kế); người dùng tự bấm sang màn khác trong lúc `ready` chờ (tài liệu dặn hỏi bằng hộp thoại, trang tự nạp dữ liệu); `use` không kèm `setup` (không cần nữa vì khối được dùng từ đầu).

**Lượt code 4, 31/12/2026, `gpt-6.2-sol`** (chỉ phần đổi `ae61e30..2007924`). P1: 0, P2: 9, P3: 1. Nhận 7, mỗi lỗi máy một test; bỏ 3:

- Nhận: `open() { … this.id … }` mất `this`; khối của app đưa ra qua `export * as Files` hoặc gói trong `memo` mà trùng tên `Image` thì bị bỏ khỏi dấu; số điện thoại trộn dấu cách và gạch nối; chú thích đứng trước hoặc xen giữa trong `variant`; `design.json` bị sửa ngay sau khi ghi thì `stage` trả `changed_meanwhile`; tài liệu nêu mẫu màu xám viết dạng hex (`hwb()` máy không đọc được); câu về lúc trang web tới hạn.
- Bỏ: hỏi một chỗ mình không được vào thì chỗ hỏi trước vẫn mở (người dùng vừa đồng ý trong hộp thoại của chỗ đó); phần còn bấm được của khung bị cắt tính theo mức cao nhất có thể (NSH không nói khung nào cắt, tính thấp thì báo nhầm app đúng); chữ chỉ ló ra 0,04 điểm ở mép màn.

## 8. Kết quả

- **Bước 1 đến 4 xong 30/12/2026.** Test: lõi và adapter đạt, kit 73/73 trên cả hai thư viện.
- **Bước 5, soát luật v1:** script so từng dòng của mọi trang ở thẻ `archive/v1` (trừ trang của dự án khác) với v2: 1.168 dòng, 33 dòng không còn nguyên văn. Cả 33 đều là đổi đường dẫn, đổi tiêu đề mục, hoặc các chỗ ở mục 5: theme trước màn đầu tiên, lấy font của design, nạp skill design ngay, `fit` không thấy tai thỏ. Không luật nào mất.
- **Bước 6, ba app thử, 30/12/2026** (`claude-sonnet-5-6`, tổng 6,6 USD): cả ba dừng ở bước bố cục và hỏi, ghi đúng lời duyệt của người dùng, sau theme các màn trùng bố cục đã duyệt.

| App | Bố cục từ ngữ cảnh | Theme |
|---|---|---|
| Quầy cà phê, iPad, đứng, một tay | Lưới món to, đơn ở bên phải, `Thu tiền 125.000 đ` rộng hết khu | Agent tự chọn `editorial-forest` |
| Kho ngũ kim, máy bàn, 1.800 mặt hàng | Bảng dày xếp theo mức thiếu, nhà cung cấp ở bên trái, nút cỡ thường ở cuối | Người dùng chỉ định `blue-professional` |
| Sổ huyết áp, điện thoại, trên 55 tuổi | Một số rất lớn, một nút mỗi màn; "Đổi cỡ chữ ở đâu?" mở Cài đặt và làm sáng đúng mục | Agent đề xuất `ink-blue`, chờ đồng ý |

- `under_cutout` thấy một lỗi thật (nút `Lưu` dưới vạch home), không luật mới nào báo nhầm.
- Sửa skill từ ảnh: nền của theme nhạt đi cho màn nhìn lâu; `background` và `card` là hai màu; một con số chỉ đứng một lần; nút chữ trần không đứng sát lề; vệt sáng của `Spot` có viền, chừa khoảng, giữ 2,6 giây.
- Không cần thêm nhắc của máy về số chữ: không màn nào dài dòng.
