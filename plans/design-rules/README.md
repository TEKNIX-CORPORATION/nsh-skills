# Luật thiết kế kiểm được, tách theo nền tảng

Trạng thái: xong bước 1–5 và review cả nhánh, 29/12/2026.

## 1. Mục tiêu

- Agent làm app NSH biết và **bị kiểm** về: sáng / tối, đang tải / lỗi / trống, chuyển động, và giao diện không vỡ khi cửa sổ hẹp, khi người dùng phóng màn hình 125–150% hoặc tăng cỡ chữ.
- Một skill `nsh-app`. Phần chung một file, mỗi nền tảng một file ngắn (desktop, iOS, Android, web). Agent chỉ đọc file của nền tảng mà app nhắm tới (anh chốt 29/12/2026).
- Không viết bộ luật thứ hai: `nsh-design-guides` chính thức là gốc. File của mình trỏ tới đúng mục trong đó, thêm phần nó không nói, và cho biết máy kiểm cái gì.

**Ngoài phạm vi:** áp một phong cách (để cho skill như `motionsites-web-builder`); chấm đẹp xấu; chạy trên máy thật hay simulator; TUI; app viết giao diện bằng Rust; tự sửa giao diện khi chỉ được nhờ xem.

**Giả định em thêm:**

- App phải dùng được ở cả sáng, tối và theo hệ thống, trừ khi `"appearance"` trong `nsh.json` ghi khác. Nút chọn giao diện chỉ thêm khi app có màn Cài đặt.
- Nền tảng app nhắm tới đọc từ khoá có sẵn của `nsh.json` (`window` / `macos` / `windows` / `linux`, `ios`, `android`, `web`). Không có khoá nào thì xem `platform` trong test. Vẫn không biết thì agent hỏi một lần rồi ghi khoá đó vào.
- Desktop làm kỹ vì có app thật để thử. iOS, Android, web viết theo tài liệu chính thức, ghi rõ trong file là chưa thử trên app thật.

## 2. Phương án đã tìm (29/12/2026)

| Phương án | Mới nhất | Điểm mạnh | Điểm yếu |
|---|---|---|---|
| **A. Đo bằng chính test của app, mở lại ở nhiều cỡ:** [`layoutTree()`](https://nsh.dev/docs/testing-and-trace.md) của `nsh/test` | NSH 0.11.1, thử 29/12 | Tới được mọi màn mà test tới; chạy ẩn, giả lập đủ iOS / Android / desktop / web; không thêm gói nào vào app | Màn không có test thì không đo; không thấy lỗi vẽ |
| **B. Luật tĩnh thêm vào `audit` có sẵn** ([ast-grep](https://github.com/ast-grep/ast-grep) đã ghim) | đang dùng | Không cần chạy app; chỉ ra dòng | Không biết chữ có tràn thật không |
| C. [`@deslint/eslint-plugin`](https://github.com/jaydrao215/deslint) (dark-mode-coverage, prefers-reduced-motion, responsive), `@vizlint/eslint-plugin` | 0.10.0 (14/05/2026); 0.1.1 (07/04/2026) | Có sẵn luật cùng ý | Cho web và React, không hiểu class và import của NSH; quá 6 tháng không ra bản mới; thêm ESLint vào app |
| D. [agnt](https://github.com/standardbeagle/agnt) layout-robustness, luật ACT 59br37 của W3C | 29/12/2026 | Đo tràn khi phóng chữ trên trang thật | Cần trình duyệt và DOM; app NSH không có |
| E. Skill luật UI: [ui-skills](https://github.com/ibelick/ui-skills) (26/12/2026), [ux-ui-agent-skills](https://github.com/plugin87/ux-ui-agent-skills) (24/12/2026), [web-interface-guidelines](https://github.com/vercel-labs/web-interface-guidelines) (05/10/2026) | như bên | Danh sách ca hay | Chữ cho agent đọc, viết cho web; `nsh-design-guides` đã phủ gần hết và đúng với NSH |

**Chốt A + B.** A bắt lỗi thật, B chỉ ra chỗ mà chạy không thấy. C và D không chạy được trên NSH; E chỉ thêm chữ.

**Đã thử A trên bản sao của `desktop-app`** (39 test, 8 cỡ, 312 lượt mở): một tiến trình `nsh test`, 32 giây, 12 giây CPU, 550 MB. 137 nghìn phần tử, 28 nhóm lệch, chỉ một loại báo nhầm (lớp phủ của dialog, tự nó là gốc). Bắt lỗi thật: ở 787×520 bộ lọc Nhật ký trôi 71 pt ra ngoài cửa sổ dù chữ 100%; tên app dài hơn thanh bên 61 pt ở chữ 150%; hàng nút dài hơn card 63 pt ở cửa sổ nhỏ nhất. Test chép vào `<app>/.nsh/fit/` với import viết lại chạy được, nên không phải chép repo và dùng lại phần Rust đã build.

**Chạy phép đo ở đâu** (review P1):

| Cách | Được | Mất |
|---|---|---|
| **Trong `<app>/.nsh/fit/`**, thư mục của công cụ mà repo đã bỏ qua | Dùng lại phần Rust đã build; không vướng repo lớn, symlink | Phải tự dọn; phải giữ `nsh.lock` và `last-failed.json` |
| Bản sao riêng qua cổng `Workspace` | Không đụng app | App có Rust phải build lại từ đầu vài phút mỗi lượt; repo có link ra ngoài thì từ chối |

Chốt cách đầu. Trong `verify` thì như `nsh test` vẫn chạy. Khi chỉ xem (`fit --target`), hệ điều hành chỉ cho ghi vào `.nsh/`, `target/` (cả của workspace Cargo bao ngoài), kho tải về của công cụ và một thư mục tạm riêng mang tên lượt đo (đã thử, chạy đủ cả với app có Rust); máy không chặn được thì từ chối, không chạy.

Hai điều thử ra làm đổi thiết kế: class không nhận token thời lượng (`duration-(--x)` là class lạ), nên token chuyển động nằm trong file TypeScript; và `nsh check` nhận khoá nền tảng rỗng (`"ios": {}`), nên app khai nền tảng ở đó được.

## 3. Cổng và adapter

| Interface (lõi) | Adapter bản đầu | Cắm thêm được | Chọn theo |
|---|---|---|---|
| `Fit`: `capabilities()`, `measure(toolchain, root, { setups, tests, untouched, onChild })` → cây khung của từng màn đã thấy, ở cỡ nào, và bao nhiêu test dừng sớm | `local-fit` (test của app, chạy ẩn) | đo trên máy thật (`--target`), so ảnh chụp | composition |
| `Scanner.look` (có sẵn), thêm sự kiện về chuyển động, tải dữ liệu, độ dài viết tay | `ast-grep` | bộ đọc khác | composition |
| `AppProject.project` (có sẵn), thêm `theme` (hai bên sáng / tối, dòng) và `design` (nền tảng, cỡ cửa sổ, `appearance`) | `local-app` | | composition |
| Cỡ màn và khoá của từng nền tảng | `data/platforms.json` | thêm nền tảng = thêm một mục và một file hướng dẫn | dữ liệu |

Adapter chỉ báo khung của từng phần tử như app vẽ. Cái gì thò ra, bao nhiêu thì là lỗi, cái nào là chủ ý: lõi tính và quyết (`core/fit.mjs`).

## 4. Luật mới

Tĩnh, trong `audit` (mỗi luật có `fix`, ngoại lệ có lý do như các luật cũ):

| Luật | Báo khi | Không báo |
|---|---|---|
| `raw_duration` | thời lượng viết bằng số trong file giao diện: class `duration-300`, hoặc `duration: 850` trong lời gọi chuyển động của NSH | file token chuyển động (`motion.ts`); class bằng đúng một token trong file đó, vì class không trỏ tới token được; `duration` của thứ khác (độ dài bài hát) |
| `still_moves` | thứ di chuyển mà không nhìn tới cài đặt giảm chuyển động **ngay tại đó**: class `scale` / `translate` / `rotate` theo trạng thái hoặc `animate-…` mà cùng chuỗi class không có `motion-safe:` / `motion-reduce:`; lời gọi `.timing(` / `.spring(` / `.keyframes(` / `LayoutAnimation` mà hàm chứa nó không dùng `reduceMotion` hay hàm lấy từ file token chuyển động | `createMotion` (tự theo cài đặt); chỉ đổi màu / độ mờ; `animate-spin` (báo đang chạy); biến dạng đứng yên |
| `one_sided_color` | màu trong theme chỉ có ở `light` hoặc chỉ ở `dark` (NSH dùng một giá trị cho cả hai) | `"appearance"` cố định; màu đặt ở phần chung `theme` |
| `unreadable_pair` | cặp chữ / nền trong theme tương phản dưới 3:1, mức mà chữ cỡ nào cũng khó đọc | màu trong suốt hoặc dạng không đọc được. Mức nên đạt là 4.5:1, ghi trong hướng dẫn |
| `load_without_states` | một `resource(…)` / `computed(async …)` mà chỗ dùng nó không xem đang tải hoặc không xem lỗi, tính cho từng cái một | đưa cả nó cho khối khác, trả ra, export: chỗ nhận mới là chỗ vẽ |
| `too_wide` | bề rộng cố định trên 320 pt (class hoặc `style`) mà không cho co (`max-w-…`, `shrink`, tiền tố cỡ màn) | bề rộng tối đa; ảnh, canvas |

Đo thật, bước `fit` mới của `verify`:

| Luật | Báo khi |
|---|---|
| `text_cut` | khung chữ dài / cao hơn hộp chứa nó, hoặc ra ngoài cửa sổ. Chữ tự rút gọn bằng "…" trong khung của nó thì không tính |
| `out_of_window` | phần tử ra ngoài cửa sổ mà không nằm trong vùng cuộn được |
| `out_of_box` | phần tử lọt ra ngoài hộp cha ở cỡ khác, còn ở cỡ gốc thì không (ở cỡ gốc cũng vậy là chủ ý, như chấm báo ở góc) |

Con cháu chỉ được bỏ qua khi cùng tràn một phía và không nhiều hơn phần tử ngoài. Dialog và lớp phủ tự là gốc. Trong vùng cuộn thì không so với cửa sổ, vẫn so với hộp cha.

Khoá để so trước / sau: luật, đường `testID` từ gốc tới phần tử, loại phần tử, và lỗi có ở cỡ gốc hay chỉ ở cỡ khác. Tràn thêm vài điểm hay thêm một cỡ không thành lỗi mới; đang chỉ hỏng khi hẹp mà nay hỏng cả ở cỡ gốc thì là lỗi mới.

## 5. Các bước

### Bước 1. Thử nhỏ trên app thật: xong (mục 2).

### Bước 2. `fit`: lõi, adapter, bước trong `verify`, lệnh `fit` (em làm)

- `data/platforms.json`: mỗi nền tảng có khoá trong `nsh.json`, `platform` để giả lập, các cỡ kèm lý do. Desktop gồm cỡ mặc định và cỡ nhỏ nhất của chính app, cửa sổ nửa màn Full HD ở 150%, laptop 1366×768 ở 125%, chữ 100 / 125 / 150%. Cỡ nhỏ hơn mức nhỏ nhất app cho phép thì nâng lên mức đó.
- `adapters/local-fit`: chép test và file phụ trợ có dùng `nsh/test` vào `<app>/.nsh/fit/<id>/`, viết lại import, thay `open` bằng bản ép cỡ và ghi bố cục sau mỗi thao tác. Một lần `nsh test` cho mọi cỡ.
- `verify` có thêm bước `fit` (cả `before` lẫn `after`, sau `build`). `fit --target <app>` để xem mà không sửa, dùng chung khoá và việc nền của `verify`.

**Ca biên bắt buộc:**

- *Huỷ / tắt giữa chừng:* `.nsh/fit/<id>` còn sót thì lần chạy sau dọn, chỉ dọn thư mục có dấu của mình; không sót file nào ngoài `.nsh/`. Quá giờ thì `timeout`, không lấy kết quả nửa vời.
- *Lỗi một phần:* test đỏ ở cỡ hẹp thì phần đã thấy trước đó vẫn tính, và nói bao nhiêu test dừng sớm; `fit` không tự coi test đỏ là lỗi (test viết cho cỡ khác, dừng là chuyện thường).
- *Ba loại kết quả:* đã đo; được phép bỏ qua (`no_tests`, `no_screens`: test không mở app, `no_platform`, `unsupported`: bản NSH không đo được), không chặn `clean` nhưng nói ra; chạy dở (`timeout`, `failed`, `too_large`) thì `partly_checked`, không `clean`.
- *`--only fit`:* không cần `build` trước, `nsh test` tự đóng gói. App không đóng gói được thì `failed`, không phải "không có gì để đo". Xong thì `step_clean`, việc vẫn mở.
- *Sửa gãy (`repair`):* danh sách lỗi cũ mà `repair` đem so không gồm `fit`.
- *Chạy đồng thời:* hai phiên cùng app dùng chung khoá của `verify`; `nsh test` của người dùng chạy cùng lúc không bị đụng: nơi chặn ghi được thì `nsh` không ghi được vào `last-failed.json`; nơi khác thì bản có trước lượt đo được chụp một lần, nằm trên đĩa cạnh bản sao, trả lại khi file đó đã mất hoặc là kết quả của lượt đo này, kể cả khi lượt đo chết giữa chừng. Lượt của người dùng ghi xong sau cùng thì giữ nguyên của họ. File này hoặc thư mục chứa nó là link thì không đo.
- *App đổi giữa chừng:* `changed_meanwhile` như các bước khác.
- *Gọi lặp:* hai lần cho cùng kết quả; phần tử lệch thêm vài điểm hay lệch ở thêm một cỡ không thành lỗi mới.
- *Đường dẫn:* `.nsh`, `.nsh/fit` hay test là link dẫn ra ngoài app thì không ghi, không chép; app khác nằm bên trong không bị đo lẫn.
- *Kết quả máy đọc:* mỗi dòng mang mã của lượt chạy; thiếu bản báo cáo cuối hoặc quá dài thì coi là chưa đo; dòng app tự in ra không lẫn vào.
- *Test khác thường:* test nằm trong thư mục con, mở app bằng `./fixtures/X`, qua helper, qua alias; test tự đổi cỡ cửa sổ; test ghi rõ `platform` khác nền tảng đang đo (bỏ qua, có đếm).
- *Báo nhầm:* vùng cuộn, dialog, phần tử ẩn, hộp cao 0, chữ cao hơn hộp vài điểm do chiều cao dòng.
- *Bản NSH cũ không có `layoutTree`:* `unsupported`.
- *Race:* bước này chạy trong việc nền; app bị một lượt sửa gãy (`repair`) chiếm giữa chừng thì `repair_open` như `verify` đang làm. Khoá mất thì dừng trước khi ghi.

**Bề mặt rủi ro:** chạy code của app: chỉ chạy đúng những test mà `verify` vẫn chạy, không tự mở app ngoài test; mạng thật không bao giờ được dùng, kể cả khi test ghi `network: "live"`. Ghi vào app: chỉ trong `.nsh/`, `.nsh/fit` là link thì từ chối. Lệnh chỉ xem thì hệ điều hành chặn mọi chỗ ghi khác. Chữ trong test có thể là dữ liệu cá nhân: câu trả lời chỉ mang `testID` và tối đa 40 ký tự chữ. Đọc nhầm module khác: không, chỉ file dưới gốc app.

**Xong khi:** `node --test tests/core/fit.test.mjs tests/adapters/fit.test.mjs` xanh, trong đó một app mẫu cố định có đủ lỗi và đủ thứ hay bị báo nhầm, chạy bằng `nsh` thật khi máy có; chạy trên bản sao `desktop-app` thì bộ lọc Nhật ký, tên app ở thanh bên và hàng nút của card trạng thái đều được nêu, dialog thì không.

### Bước 3. Sáu luật tĩnh trong `audit` (em làm)

**Ca biên bắt buộc:** mỗi dòng ở bảng mục 4 có một ca "báo" và một ca cho từng ô "không báo". Thêm: `duration` của thứ không phải chuyển động (độ dài bài hát) không báo; `resource` đổi tên khi import; theme ghi thẳng trong `nsh.json`; theme không đọc được hoặc không có; màu `oklch()` / `hsl()` / hex 3–8 số; app không có file token chuyển động. *Huỷ, thử lại, đồng thời, tắt giữa chừng:* không áp dụng, bước này chỉ đọc file đã nạp vào bộ nhớ. *Dữ liệu đổi giữa hai lần chạy:* bản ghi "có sẵn từ trước" mang số bản của skill, đổi luật thì ghi lại từ đầu (đã có).

**Bề mặt rủi ro:** đọc theme: dùng chung một chỗ đọc với phần có sẵn; đường dẫn do chính manifest của app ghi và NSH cũng đọc, nên không chặn `..`. Biểu thức chính quy trên chuỗi dài: không lồng lặp. Dữ liệu cá nhân: không.

**Xong khi:** `node --test tests/adapters/audit.test.mjs tests/core/*.test.mjs` xanh; chạy trên bản sao `desktop-app`, em đọc từng chỗ báo, báo nhầm dưới một phần mười.

### Bước 4. Khối dùng chung trong kit (giao `agy`, chạy song song với bước 2, 3)

- `motion.ts`: token thời lượng, đường cong, khoảng cách theo `nsh-design-guides`; `ms(token)` về 0 khi người dùng tắt chuyển động; class viết sẵn cho nút bấm (`PRESS`).
- `Skeleton`; `DataState` (nhận một `resource`: đang tải → khung chờ, lỗi → thông báo và nút thử lại, trống → khối trống, tải lại mà lỗi → giữ dữ liệu cũ và báo nhỏ); `ThemePicker` (theo hệ thống / sáng / tối, nhớ lựa chọn).
- App đã có kit cũ: `kit` chỉ thêm file còn thiếu và không sửa `index.ts` đang có, nên khối mới phải dùng được khi import thẳng từ file của nó. Câu trả lời nói bản cũ trong app còn thiếu gì (`lacks`).
- Tập file riêng: `assets/ui/`, `data/kit.json`, `tests/kit/`. Em gộp, đọc hết diff, tự viết test ca biên.

**Ca biên bắt buộc:** tải lại lỗi khi đã có dữ liệu; đổi nguồn giữa lúc tải; danh sách rỗng khác với chưa tải; bấm thử lại hai lần; lựa chọn giao diện đã lưu là chữ lạ; giảm chuyển động bật giữa chừng; chữ 150% và cửa sổ 320 pt. *Tắt giữa chừng:* lựa chọn giao diện ghi một khoá, ghi dở thì về theo hệ thống. *Dữ liệu cá nhân:* thông báo lỗi do app đưa vào, kit không tự in lỗi thô ra màn.

**Bề mặt rủi ro:** không mạng, không file. `Storage` chỉ ghi khoá của mình.

**Xong khi:** test của kit xanh trên cả hai thư viện nền (`nsh-ui`, `tsx-base`), và bốn khối qua được chính bước `fit`.

### Bước 5. Hướng dẫn và quy trình (em làm, sau khi chốt tên ở bước 2–4)

- `references/design.md`: phần chung (sáng / tối, đang tải / lỗi / trống, chuyển động, cỡ chữ, không vỡ khi hẹp), cách đọc kết quả `fit`.
- `references/platforms/{desktop,ios,android,web}.md`: chỉ phần khác nhau, bảng cỡ đem đo (khớp `data/platforms.json`), trỏ tới mục tương ứng của tài liệu chính thức.
- `start` trả `app.platforms`; `design.md` nói nền tảng nào đọc file nào.
- macOS không có cài đặt cỡ chữ (`fontScale()` luôn là 1 trừ khi app tự cho chọn): vẫn đo, và trang desktop nói rõ lỗi chỉ gặp ở chữ lớn thì nặng nhẹ ra sao với app chỉ chạy trên Mac. `screens.md`: trước khi viết màn, ghi vào `ui-map.md` trạng thái, chuyển động (cả khi tắt chuyển động), và cái gì co / ẩn / cuộn khi hẹp.

**Ca biên bắt buộc:** app nhiều nền tảng (đọc từng file); không rõ nền tảng (khi chỉ xem thì nêu ra, không sửa `nsh.json`); `nsh.json` hỏng; `content.test.mjs` đọc cả thư mục con của `references/`. *Còn lại:* không áp dụng, chỉ là chữ và một trường đọc từ manifest. **Bề mặt rủi ro:** không.

**Xong khi:** `tests/core/content.test.mjs` kiểm mọi luật, mã và cỡ được nói đủ; SKILL.md dưới 200 dòng.

### Bước 6. Thử thật, review, gộp, cài, lint

Agent thật dựng một màn từ skill trong bản sao; `gpt-6.2-sol` review cả nhánh; gộp vào `main`; cài lên máy anh; lint `desktop-app` (chỉ xem).

## 6. Review plan

**Lượt 1 (29/12, `gpt-6.2-sol`): 18 P1, 7 P2.** Nhận 20, một phần 4, bỏ 1; đã sửa vào các mục trên. Đổi đáng kể: cổng `Fit` trả cây khung và lõi tính hết; lệnh chỉ xem bị chặn ghi; ba loại kết quả tách rõ; `still_moves` và `load_without_states` xét từng chỗ chứ không theo cả file; `raw_length` (mọi độ dài viết tay) đổi thành `too_wide` (chỉ thứ làm vỡ khi hẹp).

Một phần hoặc không nhận:

- Mục 7, mất độ phủ thì chặn `clean`: không. Test viết cho cửa sổ rộng dừng sớm ở cửa sổ hẹp là chuyện thường và người dùng không sửa được gì. Câu trả lời nói bao nhiêu màn đã đo, bao nhiêu test dừng sớm.
- Mục 8, khoá theo từng test và từng bước: không. Đổi tên test sẽ biến lỗi cũ thành lỗi mới. Đủ đường `testID` từ gốc là phân biệt được hai màn.
- Mục 12, kiểm lại khoá và bản skill suốt lúc chạy: dùng nguyên cơ chế có sẵn của `verify` (khoá mất thì dừng trước khi ghi, bản ghi mang số bản của skill).
- Mục 15, tràn ngang trong vùng cuộn dọc: cây khung không nói vùng cuộn theo chiều nào. Phần tử tràn khỏi hộp cha bên trong vùng cuộn vẫn bị bắt.
- Mục 19, bắt buộc có trạng thái trống: không kiểm tĩnh được mà ít báo nhầm; nằm trong bảng trạng thái phải ghi trước khi viết màn, và khối `DataState` tự lo.

## 7. Review code

**Lượt 1 (29/12, `gpt-6.2-sol`, cả nhánh): 8 P1, 9 P2.** Nhận 14, một phần 2, bỏ 1. Đổi đáng kể:

- Lệnh chỉ xem chuyển từ "cấm ghi vào app" sang "chỉ được ghi vào những chỗ kể tên".
- Mỗi hệ điều hành desktop mà app khai được đo riêng: hệ đầu đủ cỡ, hệ khác hai cỡ. Lỗi giống nhau nói bằng một câu, khoá riêng từng hệ.
- Bản ghi trước khi làm giữ cả danh sách thứ đang nằm trong tầm nhìn. Nút trước đó thấy được mà nay ra hẳn ngoài ở mọi cỡ thì bị nêu; trước đây lẫn với ngăn kéo cất bên ngoài.
- `step-1` và `step-2` là hai phần tử. Số trong tên chỉ được gộp trong vùng cuộn, hoặc khi là mã bản ghi (từ 4 chữ số, uuid).
- Test tự đổi cỡ cửa sổ có thêm một lượt chạy riêng ở đúng cỡ đó.
- Một file test ra quá 2.000 màn thì `too_large`, không còn lặng lẽ bỏ phần sau.
- Lệnh quá giờ thì dừng cả những gì nó đã mở. Chạy được từ Node 18.0.

Một phần hoặc không nhận:

- Mục 11, chữ viết từ phải sang tràn bên trái ở cỡ gốc: không. Cây khung không nói hộp có cắt phần thò ra hay không, nên không tách được với nhãn cố ý đặt lấn mép. Vẫn báo khi cỡ khác tràn nhiều hơn cỡ gốc.
- Mục 15, tính cả màu mặc định của NSH: không. Chép bảng màu của NSH vào skill sẽ lệch khi NSH đổi. Màu gọi bằng tên thường gặp (`white`, `black`…) và khoá không mang tỉ số thì nhận.
- Mục 16, chặn bấm thử lại hai lần khi nguồn báo `loading()` trễ: không. `resource` của NSH báo ngay lúc gọi; thêm cờ riêng thì cờ có thể kẹt và nút không bấm được nữa. Điều kiện này ghi ở kiểu `DataSource`.
- Mục 12, `<Loading>` bọc đúng chỗ đọc: nhận tới mức cùng component. Biết chính xác hơn phải theo dữ liệu qua nhiều hàm, dễ báo nhầm.

**Lượt 2 (29/12, chỉ phần sửa của lượt 1): 4 P1, 4 P2, 2 P3.** Nhận 9, một phần 1. Hai lượt liền có P1 ở chỗ `last-failed.json` và link, nên bớt cơ chế thay vì vá thêm:

- `.nsh/test` hoặc `last-failed.json` là link thì không chạy, ở mọi máy. `target` là link thì lệnh chỉ xem không được ghi theo link đó.
- Test nào tự đổi cỡ cửa sổ do chính lượt chạy báo ra, không dò chữ trong file nữa: qua helper hay trên hệ điều hành thứ hai đều được chạy lại.
- Mọi thứ cần để dọn sau khi chết giữa chừng (bản cũ của `last-failed.json`, thư mục tạm) nằm chung một file đánh dấu trên đĩa.
- Lệnh đã kết thúc thì đồng hồ quá giờ dừng theo; tiến trình con còn giữ đầu ra chỉ được chờ thêm có hạn; đã quá giờ thì không bao giờ tính là xong.
- Câu báo chỉ gộp giữa hai hệ điều hành khi cùng chỗ, cùng cỡ, cùng số điểm.

Một phần: mục 2, máy không chặn ghi được (Linux, Windows) mà người dùng chạy `nsh test` xong trong đúng nửa giây trước khi lượt đo ghi thì danh sách test đỏ của lượt đó mất. `nsh` không cho đặt file này ở chỗ khác (đã thử: test xanh hết nó cũng xoá file), và hai lượt `nsh test` chạy cùng lúc vốn đã ghi đè nhau. Danh sách có lại ở lần `nsh test` sau.

**Lượt 3 (29/12, chỉ phần sửa của lượt 2): 3 P1, 5 P2, 1 P3.** Nhận cả 9. Ba lượt liền có P1 ở `last-failed.json` và thư mục tạm nên bỏ hẳn hai cơ chế đó, không vá nữa:

- `last-failed.json`: bỏ việc canh file nửa giây một lần (canh thì lấy nhầm chính lượt xanh của mình làm của người dùng). Chỉ chụp một lần lúc bắt đầu rồi trả lại. Đổi lại, nơi không chặn ghi được mà người dùng chạy xong `nsh test` khi lượt đo còn dở thì danh sách của lượt đó có thể mất, có lại ở lần `nsh test` sau.
- Test tự đổi cỡ cửa sổ ở bất kỳ cỡ nào, không chỉ cỡ gốc, đều được chạy lại một lần cho mỗi hệ điều hành. Việc chọn chạy lại gì nằm hết ở adapter, lõi không còn các cỡ giả.
- Câu báo chỉ gộp khi thứ bị tràn cũng là một (tràn hộp hay tràn cửa sổ), và nói rõ cỡ của hệ điều hành kia.
- `still_moves`: phần tắt chuyển động phải đúng trạng thái và đúng trục của chuyển động đó.
- Che chữ và chú thích theo vị trí chính xác, đúng cả khi trước đó có chữ nhiều byte.
- Giờ đo bằng đồng hồ không lùi, chỉnh giờ máy giữa chừng không làm lệch.

**Lượt 4 (29/12, chỉ phần sửa của lượt 3): 1 P1, 3 P2, 2 P3.** Nhận cả 6; `last-failed.json` và thư mục tạm không còn P1:

- P1: test đổi cỡ cửa sổ trên web về đúng cỡ gốc của macOS thì lỗi mới của web bị tính là lỗi cũ của macOS, `verify` báo sạch nhầm. Nay cỡ được tìm trong đúng hệ điều hành của nó.
- Thư mục tạm của lệnh chỉ xem không đặt trong app: tên socket trên macOS chỉ được 103 ký tự, app nằm sâu là hỏng.
- Trả lại `last-failed.json` không bao giờ ghi theo link vừa được đặt vào chỗ đó.
- `still_moves` nhận cách tắt chỉ áp ở đúng bề rộng cửa sổ mà chuyển động có mặt (`motion-reduce:md:transition-none`).
- Lượt chạy lại bị đỏ không làm file test bị kể là chưa chạy được.

**Lượt 5 (29/12, chỉ phần sửa của lượt 4): 3 P1, 5 P2, đều là tình huống rất hẹp.** Nhận 7. Thay bằng thao tác không có khe hở, không vá từng khe:

- Bản cũ của `last-failed.json` là một file thật cạnh bản sao, trả lại bằng một lệnh đổi tên: đĩa đầy vẫn trả được, không trả được thì bản đó còn nguyên cho lượt sau thử lại. Nơi chặn ghi được thì không chụp và không xoá gì.
- Thư mục tạm là một thư mục mới, tên ngẫu nhiên, trong `/tmp`: đủ ngắn cho socket, không phụ thuộc `TMPDIR`. Nó và thư mục lượt đo ghi tên nhau; không khớp thì không xoá.
- `still_moves`: bề rộng cửa sổ và hệ điều hành được tính là không đổi giữa chừng, `dark:` thì không.

Không nhận: hai phần tử viết trên cùng một dòng mà một cái mang phần tắt chuyển động của cái kia. Class ghép từ nhiều mảnh trên một dòng cũng gom theo dòng (chủ ý từ đầu), và code đã định dạng hiếm khi để hai phần tử có class dài chung dòng.

**Lượt 6 (29/12, chỉ phần sửa của lượt 5): không còn P1**, 5 P2, 1 P3. Nhận 5: chưa trả lại được danh sách cũ thì không chạy lượt mới; chỉ xoá thư mục tạm có đúng kiểu tên của mình; ghi file đánh dấu hỏng thì thư mục tạm vẫn được dọn; bề rộng cửa sổ do app tự đặt tên cũng được nhận; test trả lại danh sách bắt được cả cách xoá trước rồi mới đổi tên. Không nhận: đọc file đánh dấu kiểu cũ, vì bản đó chưa từng phát hành.
