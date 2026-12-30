# search: app web công khai được tìm thấy và được AI đọc

Trạng thái: xong, 30/12/2026.

## 1. Mục tiêu

- `nsh-app` có thêm **một phần riêng** cho SEO và AIEO (AI trả lời có dẫn nguồn), ngang hàng với `verify`, `catalog`, `repair`. Không nằm trong trang của nền tảng web hay trang thiết kế (anh chốt 30/12/2026).
- Agent luôn nhớ làm: app có bản web thì `start` nói phần này đang ở đâu, và `verify` khi `clean` nhắc nếu chưa quyết hoặc chưa làm.
- Mỗi địa chỉ của app có một file HTML đọc được khi **không chạy JavaScript**: chữ, tiêu đề, link, mô tả, dữ liệu có cấu trúc. App vẫn khởi động và chạy như cũ trên trang đó.
- Kiến thức viết nội dung và dữ liệu có cấu trúc **lấy nguyên từ repo có sẵn**, không tự viết lại (anh dặn 30/12/2026).

**Ngoài phạm vi:** đo thứ hạng, theo dõi AI có dẫn mình không, viết bài hàng loạt, render theo từng lượt truy cập, `hreflang`, App Store.

**Giả định em thêm:**

- App nội bộ, app sau đăng nhập: ghi `"public": false` rồi thôi, không hỏi lại.
- Chưa biết tên miền thì agent hỏi một câu. Không có tên miền thì không ghi file nào, vì `canonical` và `sitemap.xml` cần địa chỉ đầy đủ.
- Mặc định mở cho mọi bot. Chặn bot thu thập để huấn luyện là lựa chọn, không ảnh hưởng tìm kiếm.
- App chỉ có một địa chỉ vẫn làm được, chỉ có một trang.
- Tự sinh `llms.txt` từ tiêu đề và mô tả đã có. Google nói không dùng tới; đo của Ora (10/2026) thấy agent có đọc. Không tốn công của ai nên cứ có, không hứa tác dụng.

## 2. Phương án đã tìm (30/12/2026)

**Đo trước trên NSH 0.11.1 thật, Chrome 159:**

- `nsh package --target web` ghi một `index.html` rỗng (`<div id="app">` và "needs JavaScript"); mọi địa chỉ trả cùng file đó. `Head` của `nsh/web` chỉ gắn khi JS chạy.
- Bot của ChatGPT, Claude, Perplexity gần như không chạy JS ([đo log máy chủ, 11/2026](https://tygartmedia.com/do-ai-crawlers-render-javascript-server-log-white-paper/), một nguồn, chưa có nguồn độc lập). [Google](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) đọc được nội dung từ JS.
- Mở trang bằng trình duyệt ẩn thì DOM có đủ `h1`, `article`, `p`, `a href`, mô tả, JSON-LD. Ba trang mất 2,3 giây.
- Danh sách 300 dòng: cửa sổ thường chỉ có **36** dòng trong DOM, cửa sổ cao 16.000 điểm có đủ **300**.
- Trang nằm dưới trong stack vẫn ở trong DOM, có class `nsh-hidden`.
- Ghi sẵn chữ vào trang rồi mở lại: app khởi động đúng, `Head` thay phần ghi sẵn (cùng dấu `data-nsh-head`) nên không trùng.
- Có sẵn `index.html.br` và `.gz`: không ghi lại thì máy chủ vẫn gửi bản rỗng.
- `nsh package` lần sau xoá sạch thư mục cũ, còn `.nsh/site` cạnh đó thì `nsh package` và `nsh build` không đụng tới.
- NSH đặt mỗi đoạn chữ thành một khối riêng, nhưng tự chèn dấu cách hoặc xuống dòng giữa các đoạn, nên chữ lấy ra không dính nhau.

**Lấy HTML có chữ:**

| Phương án | Mới nhất | Điểm mạnh | Điểm yếu |
|---|---|---|---|
| **A. Trình duyệt có sẵn trên máy, chạy ẩn, script trong trang tự đọc DOM rồi gửi về máy chủ tạm trong máy** | Chrome 159, 12/2026 | Đúng thứ người dùng thấy; không cài gì; biết chính xác lúc app chạy xong; bỏ được phần ẩn | Cần máy có Chrome, Edge hoặc Chromium |
| B. Cùng trình duyệt, `--dump-dom` | như trên | Ngắn nhất (đã thử) | Đoán thời gian chờ; phải tự phân tích HTML bằng regex |
| C. [Puppeteer](https://github.com/puppeteer/puppeteer) / [react-snap](https://github.com/stereobooster/react-snap) | 29/12/2026; 02/02/2026 | Quen thuộc | Thêm gói npm và một Chromium tải riêng; repo này không có phụ thuộc nào |
| D. `examples/seo-site` của NSH | docs có nhắc, repo không có | Chính chủ | Không tồn tại ở 0.11.1 lẫn nhánh chính 30/12 |
| E. Dựng HTML từ `nsh test` | 0.11.1 | Không cần trình duyệt | `Head` không vẽ gì ngoài web; phải tự làm lại cách NSH chọn thẻ |

**Chốt A.** NSH ra bản tự prerender thì thêm adapter mới cho cùng cổng.

**Kiến thức:**

| Repo | Sao, bản mới nhất | Điểm mạnh | Điểm yếu |
|---|---|---|---|
| **[coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills), `ai-seo` + `schema`** | 69 nghìn, 29/12/2026, MIT | Chia trang nhỏ, có bảng "hỏi gì đọc trang nào"; đã theo hướng dẫn Google 2026; có script Node không phụ thuộc, kiểm bot AI có vào được không | Viết cho người làm marketing: có câu hỏi mở đầu và dịch vụ của tác giả, trang của mình phải nói bỏ qua |
| [AgriciDaniel/claude-seo](https://github.com/AgriciDaniel/claude-seo) | 37 nghìn, 28/12/2026, MIT | Rộng nhất, 30 skill con; bằng chứng về `llms.txt` ghi rõ nguồn | Python và nhiều agent con; quá lớn cho một phần của skill khác |
| [Auriti-Labs/geo-optimizer-skill](https://github.com/Auriti-Labs/geo-optimizer-skill) | 1,5 nghìn, 29/12/2026, MIT | Lệnh chấm điểm | Cần Python và 6 gói; điểm số là thang tự đặt |
| [addyosmani/web-quality-skills](https://github.com/addyosmani/web-quality-skills) | 24/08/2026, MIT | Gọn, đúng | Ít về AI |

**Chốt `marketingskills`**, chép nguyên hai thư mục ở commit `47035bb`, kèm giấy phép. Không repo nào ở trên xuất được HTML cho app chạy bằng JS, nên chỉ phần đó tự viết.

## 3. Cổng và adapter

| Cổng (lõi định nghĩa) | Việc | Adapter bản đầu | Cắm thêm được | Chọn theo |
|---|---|---|---|---|
| `Visitor` | mở các địa chỉ của một site đã đóng gói như khách, kể lại trang hiện gì | `local-browser` (Chrome, Edge, Chromium có sẵn) | bản prerender của NSH; trình duyệt khác | adapter đầu tiên nói `ready()` |
| `SiteFolder` | tìm và đọc thư mục đã đóng gói (không bao giờ ghi vào), dựng web ở thư mục riêng rồi đổi chỗ một lần | `local-site` | đích khác (kho file) | một adapter |
| `AppProject` (đã có) | `search.json`, `web.base`, dấu vân mã nguồn | `local-app` | | một adapter |
| `Lock`, `StateStore`, `Clock` (đã có) | mỗi thư mục một lượt chạy; nhớ lượt sạch gần nhất | như cũ | | |

`Visitor` không tự đọc đĩa: lõi đưa cho nó hàm trả lời từng địa chỉ (`page`, `asset`), lấy từ bản nháp của `SiteFolder` hoặc từ các trang vừa dựng trong bộ nhớ. Nhờ vậy luật chặn symlink và đường dẫn chỉ nằm một chỗ, và trang được kiểm trước khi ghi.

Lõi `core/search.mjs` giữ mọi luật: địa chỉ nào thành trang, chữ và link nào được ghi, lỗi nào phải báo, `robots.txt`, `sitemap.xml`. Danh sách bot ở `data/search.json`, lõi không biết tên hãng.

## 4. Hành vi

`search.json` cạnh `nsh.json`, đi cùng repo của app:

```json
{ "public": true, "site": "https://garden.example", "pages": ["/about"], "training": true }
```

`search --target <app> [--folder <thư mục đã đóng gói>]`: đọc `search.json` → chép cả gói và thư mục `public/` cạnh `nsh.json` sang bản nháp `.nsh/site/.<tên app>.new-<uuid>` → mở `/`, các địa chỉ trong `pages` và mọi link cùng site tìm được, đọc từ bản nháp → dựng HTML tĩnh → mở lại vài trang vừa dựng để chắc app vẫn khởi động trên đó → ghi vào bản nháp → xem lại `search.json`, gói và `public/` có đổi giữa chừng không → đổi tên một lần thành `.nsh/site/<tên app>` → trả `clean` hoặc `found`, `folder` là thư mục để đăng.

Không có `--folder`: tìm trong `.nsh/out` những thư mục có `index.html` và `manifest.webmanifest`; đúng một thì dùng, không có thì `not_packaged`, nhiều hơn thì `which_folder`.

Địa chỉ trong `pages` tính từ gốc của app (`/about`, không có tiền tố `web.base`). File ghi tính từ gốc thư mục. `web.base` chỉ thêm vào khi mở trang, trong `canonical` và `sitemap.xml`.

Ghi gì: `index.html`, `<địa chỉ>.html` (thêm `<địa chỉ>/index.html` khi có trang nằm dưới địa chỉ đó: [bảng đo các nơi đặt web](https://github.com/slorber/trailing-slash-guide) cho thấy có cả hai file thì nơi nào cũng trả đúng, còn chỉ có thư mục rỗng thì GitLab Pages báo 404), `404.html` (khung gốc kèm `noindex`: app vẫn mở được địa chỉ không công khai, còn máy chủ trả đúng mã 404; Cloudflare Pages, GitHub Pages, Netlify đều tự dùng tên này), `page-text.<digest>.css`, `robots.txt` (chỉ khi app nằm ở gốc tên miền), `sitemap.xml`, `llms.txt`, kèm `.br` và `.gz` khi thư mục có bản nén.

Báo gì (`rules`): `no_title`, `no_description`, `same_title`, `same_description`, `no_heading`, `several_headings`, `little_text`, `no_language`, `picture_without_words`, `leads_nowhere`, `like_nothing` (chữ y như trang "không có" mà có thứ khác, như ảnh hay đích của link, nên không biết chắc là trang thật hay link hỏng), `hidden_page` (trang trong `pages` mà app nói `noindex`), `needs_base` (nhiều địa chỉ mà `nsh.json` không có `web.base`), `own_robots` (`robots.txt` riêng của người dùng thiếu dòng sitemap, hoặc thiếu phần chặn mà `training: false` đòi), `own_sitemap` (`sitemap.xml` riêng thiếu trang nào), `own_file` (file riêng nằm đúng chỗ một trang), `own_unused` (file trong `public/` không lên web vì trùng tên file của app, hoặc là link). `several_headings` là có hơn một `h1`. `same_title` và `same_description` chỉ so các trang được vào sitemap.

## 5. Các bước

### Bước 1. Kiến thức và trang hướng dẫn

`references/search.md` (của mình, ngắn) dẫn đường: quyết công khai hay không, mỗi màn có `Head` và thẻ đúng nghĩa, địa chỉ thật, chạy `search`, đặt lên máy chủ thế nào, sau khi đăng thì kiểm gì. `references/search/` chép nguyên từ repo ngoài. `tools/take-search-pages.mjs` chép lại được bằng một lệnh.

- **Ca biên bắt buộc:** trang chép về trỏ tới file không có → test mọi link nội bộ; `SKILL.md` lồng trong skill bị trình cài coi là skill khác → đổi tên; trang chép khuyên khác trang của mình → trang của mình nói rõ bên nào đúng.
- **Bề mặt rủi ro:** nội dung người khác viết đi vào ngữ cảnh của agent: ghim commit, đọc hết trước khi chép, test băm để không ai sửa lén. Dữ liệu cá nhân: không.
- **Xong khi:** `content.test.mjs` đạt, có test link và băm.

### Bước 2. Lõi

- **Ca biên bắt buộc:**
  - Chữ có `<`, `&`, `"`, `</script>` trong JSON-LD → thoát đúng, không chèn được thẻ.
  - Link `javascript:`, `data:` → bỏ link, giữ chữ. Link sang site khác → giữ. Link có `?` và `#` → cùng một trang.
  - Địa chỉ `/a/../../x`, `%2e%2e`, `%00`, `\`, dài quá, có đuôi file, trùng file của NSH, hai địa chỉ chỉ khác chữ hoa / thường → không ghi, báo tên địa chỉ.
  - Tiếng Việt trong địa chỉ → file tên đã giải mã, sitemap mã hoá.
  - `canonical` trỏ trang khác → ghi trang, không vào sitemap. `noindex` → không ghi, không vào sitemap.
  - App đặt dưới `/apps/x/` → mọi địa chỉ giữ tiền tố.
  - Quá 300 địa chỉ → dừng và nói, không ghi một nửa.
  - `site` không phải `https`, có đường dẫn, là địa chỉ trong máy → `bad_search_file`. `public: false` thì không cần `site`.
  - `/`, địa chỉ trong `pages` và link tìm được đi qua cùng một hàm chuẩn hoá, cùng luật an toàn, cùng luật `leads_nowhere`.
  - Tiếng Việt dạng NFD và NFC → cùng một trang, ghi NFC. Tên có `:`, `*`, `?`, tên Windows giữ riêng → không ghi.
  - Link chỉ giữ `http`, `https`, `mailto`, `tel` và địa chỉ trong site, xét sau khi bỏ ký tự điều khiển (`java\tscript:`). JSON-LD: mọi `<` thành `\u003c`.
- **Bề mặt rủi ro:** nội dung lấy từ app của chính người dùng, nhưng có thể mang chữ do khách của họ gõ (bình luận): thoát hết, chỉ giữ thẻ trong danh sách. Dữ liệu cá nhân: hồ sơ trình duyệt mới, không đăng nhập, nên chỉ thấy thứ khách lạ thấy.
- **Xong khi:** `tests/core/search.test.mjs` có một test cho mỗi ca.

### Bước 3. Adapter

- **Ca biên bắt buộc:**
  - Không có trình duyệt → `no_browser`, không ghi gì. Trình duyệt chết, treo hoặc app không khởi động → nói trang nào, không ghi gì.
  - Một trang lỗi giữa chừng, hết chỗ, không có quyền ghi → web cũ giữ nguyên, không sót bản nháp.
  - Chạy hai lần liền → kết quả giống hệt. Bị tắt ở bất kỳ chỗ nào (đang chép, đã dời web cũ mà chưa đặt web mới, đặt xong mà chưa xoá web cũ) → lượt sau dọn và phục hồi, không mất web nào.
  - Trang lần trước có, lần này không còn → không có trong web mới, vì web mới dựng từ gói chứ không sửa web cũ. File riêng của người dùng (file xác minh của Google, `vercel.json`, `robots.txt`) nằm ở `public/` cạnh `nsh.json`. Có gì trong web cũ không phải do lệnh này dựng (sửa, thêm, link) → cả web cũ được giữ thành `<tên app> before`; xét sau khi đã dời web cũ đi nên không sót file vừa lưu.
  - App sửa sau khi đóng gói mà quên `nsh package` → `package_again` (so giờ sửa file mới nhất, trừ `search.json`, với giờ đóng gói), không lấy chữ của bản cũ.
  - File trong `public/` trùng tên file của app, kể cả bản nén của nó → dùng file của app, nói tên file.
  - Hai gói khác nhau cùng đích chạy cùng lúc → mỗi yêu cầu gắn với đúng gói, `public/` và mã nguồn lúc hỏi, không nhận nhầm câu trả lời của nhau. App sửa lúc đang dựng → `changed_meanwhile`. Đóng gói lại theo cách khác (đổi biến lúc build) mà mã nguồn không đổi → `due`.
  - Hai trang chỉ khác chữ hoa, đổi tên trang chỉ đổi chữ hoa trên ổ không phân biệt hoa thường → đúng tên mới.
  - Trang mở lại có sẵn chữ nhưng app không khởi động (thiếu file JS) → phải bị bắt: chỉ tính là chạy khi `#status` đã ẩn và chữ nằm trong `#app`, không tính chữ ghi sẵn.
  - App gọi API chậm, có chỗ quay chờ mãi, hoặc gọi mãi không dừng → mỗi trang có giới hạn riêng, thử lại một lần, cả lượt có giới hạn chung.
  - Symlink trong thư mục → không ghi xuyên qua, không phục vụ file ngoài thư mục.
  - Đường race: nhiều tab cùng gửi trang về, địa chỉ mới tới lúc đang sắp xong → chỉ xong khi hàng đợi trống và không tab nào đang mở; `nsh package` chạy cùng lúc, `public/` hoặc `search.json` bị sửa giữa lượt, kể cả file mới cùng cỡ cùng ngày → `changed_meanwhile`, không đổi gì; hai lệnh `search` cùng lúc trên một thư mục, kể cả gọi bằng hai đường dẫn khác nhau → khoá theo đường dẫn thật, lệnh sau báo `running`; huỷ lệnh → trình duyệt và thư mục hồ sơ tạm dọn hết, bị tắt ngang thì lượt sau dọn.
- **Bề mặt rủi ro:** máy chủ tạm chỉ nghe `127.0.0.1`, cổng ngẫu nhiên, đường nhận trang có mã một lần, giới hạn cỡ; trình duyệt hồ sơ tạm, tắt mạng nền. App được mở có thể gọi API thật của nó như một khách.
- **Xong khi:** test hợp đồng chung cho adapter thật và giả; `tests/search/real.test.mjs` với NSH và trình duyệt thật.

### Bước 4. Nối vào `start`, `verify`, `GUIDE.md`

- `start`: app có bản web thì có `search: { state, page }`, `state` là `undecided`, `private` hoặc `public`.
- `verify` pha `after`, `clean`, app có bản web: thêm `search` khi là `undecided`, hoặc `public` mà mã nguồn đổi sau lượt `search` gần nhất, hoặc `public/` đổi, hoặc web đã dựng thiếu file, có file bị sửa (`due`).
- **Ca biên bắt buộc:** app không có bản web → không có trường nào thêm; `search.json` hỏng → `bad_search_file`, không làm hỏng `start` / `verify`.
- **Bề mặt rủi ro:** không.
- **Xong khi:** test CLI của `start`, `verify`; mọi mã mới đều có trong `GUIDE.md` hoặc `search.md`.

### Bước 5. Chạy thật

Một app nhiều trang do agent dựng theo skill, không nhắc gì tới SEO trong lời nhờ. Đạt khi: agent tự làm phần này, `curl` từng địa chỉ thấy đủ chữ, app chạy đúng trên trang tĩnh ở máy tính và điện thoại, script kiểm bot AI báo sạch với máy chủ trong máy.

Rồi review chéo `gpt-6.2-sol`, gộp local bằng squash.

## 6. Review plan

`gemini-4-hydrogen-high` qua `agy-run`, 30/12/2026 (Codex còn 19% quota 5 giờ, phiên khác đang dùng). 20 mục, 8 P1. Đã đưa vào các mục ở trên: 1, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 19, 20. Mục 2 và 3 hết khi dùng `404.html` thay cho khung trả mã 200; địa chỉ mới có sau lần chạy thì ghi ở "Limits" của `search.md`.

Bỏ:

- **7** (chụp ở cửa sổ cao là đưa cho bot nội dung khác): chữ ghi ra đúng bằng chữ người dùng cuộn tới, không có chữ nào chỉ dành cho bot. Chữ tĩnh để ngoài `#app` vì NSH tự quản `#app`; app chạy lên thì phần tĩnh ẩn đi do cùng nội dung đã hiện.
- **17** (dùng CDP): cần WebSocket mà Node 18 không có. Máy chủ tạm là của mình nên không có CSP nào chặn; cửa sổ cao 16.000 đã đo là chạy.

## 7. Review code

**Lượt 1**, `gpt-6.2-sol` đọc cả nhánh ở 71999ce, 30/12/2026: 26 mục (P1 8, P2 17, P3 1). Nhận 24, mỗi mục một test.

Phần lớn cùng một gốc: file nào là của lệnh này. Nên thiết kế lại một lần: mỗi file mang một dòng có mã băm của chính nó (`sealWith` trong `core/pages.mjs`), file không có dòng đó hoặc đã bị sửa là của người dùng và không bao giờ bị đụng; file nén xét bằng cách giải nén ra đọc. Kéo theo:

- Khung gốc nằm trong `404.html`, hoặc `app-shell.html` khi người dùng có `404.html` riêng.
- File của người dùng nằm đúng chỗ một trang → không ghi cả hai file của trang đó, không đưa vào `sitemap.xml`, báo `own_file`.
- Trước khi ghi thì so lại `search.json` và mọi file khác trong thư mục, không chỉ `index.html`. Sau khi ghi thì nhớ danh sách file, thiếu một file là `due`.
- Trang đầu có `noindex` → `index.html` là khung không chữ, `llms.txt` lấy tên app.
- App không có `web.base` → `404.html` có `<base href="/">` để mở được ở địa chỉ sâu (đã thử với NSH thật).

Nhận một phần: **10** (symlink đổi giữa chừng), xét lại đường đi ngay trước mỗi lần đổi tên; Node không có `openat`, và ai làm được việc đó thì đã ghi được vào thư mục rồi. **13**, tiến trình phải có đúng chuỗi tham số của mình chứ không chỉ nhắc tới hồ sơ. **25**, vẫn mở lại 5 trang, nhưng câu trả lời có `tried` và tài liệu nói rõ.

Bỏ: **15** (chương trình khác trên máy đọc được file của trang), đó là file sắp đưa lên mạng cho mọi người; chỗ nhận kết quả thì đã có mã riêng. Nửa sau của **9** (file tên `.new-<UUID>` của người dùng), không ai đặt tên như vậy.

**Lượt 2**, `gpt-6.2-sol` đọc phần sửa 71999ce..979ea7a, 30/12/2026: P1 11, P2 7, P3 2. Chín P1 vẫn cùng gốc cũ: thư mục `nsh package` có file của ba bên trộn lẫn (NSH, lệnh này, người dùng), nên vá chỗ nào cũng hở chỗ khác. **Đổi thiết kế**: thư mục đóng gói chỉ đọc; web dựng riêng ở `.nsh/site/<tên app>` và đổi chỗ một lần. Bỏ được `sealWith`, `app-shell.html` và lỗi "không còn khung gốc". File nào của ai biết được nhờ danh sách mã băm của lần dựng trước, để ngoài app.

Cùng lượt: thân câu trả lời của `fetch` chưa tới thì vẫn chờ; xoá Cache Storage giữa hai địa chỉ; không xem được máy đang chạy gì thì giữ hồ sơ trình duyệt mồ côi cho lượt sau dọn; so trang lạ có tính `noindex`; `sitemap.xml` riêng thiếu trang thì báo; chữ trong `llms.txt` thoát hết dấu Markdown; đường dẫn `nsh` trong ví dụ có dấu ngoặc kép.

Bỏ: **chữ dính nhau giữa hai đoạn**, đo trên NSH thật thì NSH tự chèn khoảng cách. **`grep` mang nguyên dòng lệnh mở trình duyệt cũng bị tắt**: phải chép đủ 16 tham số kèm đúng tên hồ sơ có UUID.

**Lượt 3**, `gpt-6.2-sol` đọc 979ea7a..febe450, 30/12/2026: P1 12, P2 2. Năm mục cùng một gốc: file của người dùng nằm lẫn trong web đã dựng nên phải đoán file nào của ai và mang theo. Bỏ hẳn việc đoán: **web chỉ gồm thứ dựng lại được**, file riêng để ở `public/` cạnh `nsh.json` như Vite và Next, đi cùng mã nguồn của app. Web cũ có gì lạ thì giữ cả thư mục.

Cùng lượt: yêu cầu gắn với gói, `public/` và mã nguồn lúc hỏi; file không đuôi trùng tên địa chỉ là `own_file`; chờ cả câu trả lời đọc từng khúc; `sitemap.xml` riêng đọc theo thẻ `<loc>`, bỏ phần trong chú thích; trang trong web bị sửa thì `verify` nói `due`; `--folder` trỏ vào nơi dựng web thì từ chối; web cũ được giữ lại thì câu trả lời nói mãi tới khi thư mục đó đi.

Bỏ: **trình duyệt mồ côi khi mất luôn thư mục trạng thái**: phải vừa bị tắt ngang vừa bị xoá trạng thái, và chỉ sót một trình duyệt ẩn.

**Lượt 4**, `gpt-6.2-sol` đọc febe450..5da7406, 30/12/2026: P1 5, P2 8, P3 2. Không còn mục nào thuộc gốc cũ. Nhận 12, mỗi mục một test: app sửa lúc đang dựng thì dừng; gói gọi bằng tên khác vẫn bị so giờ; file ai thêm vào web tính là đổi (trừ file ẩn mà công cụ của nơi đặt web để lại); nhớ web dựng từ gói nào; link thay cho cả web hay cho `.nsh/site`; thư mục không mở được, ống, socket; `values()` và `tee()` của câu trả lời; bản nén đứng một mình; `sitemap.xml` có tiền tố tên và mã ký tự.

Bỏ:

- **Web cũ chưa về chỗ khi bị tắt đúng giữa hai lần đổi tên rồi app lại đổi**: `package_again` bảo đóng gói lại, lần `search` sau đó đưa web về; không mất gì.
- **Có người ghi vào web cũ đúng lúc đang xoá nó** và **bản ghi của lượt chưa lắp cộng với tay xoá một file**: hai việc hiếm phải trùng nhau (P3).

**Lượt 5**, `gemini-4-hydrogen-high` đọc phần sửa 5da7406..e5c4836, 30/12/2026 (sol để dành cho lượt trước khi gộp): P1 0, P2 1, P3 2; 12 mục của lượt 4 đã hết. Sửa hai mục đọc `sitemap.xml`. Bỏ mục bản ghi cũ thiếu `place`: chỉ có ở bản chưa phát hành.

**Lượt 6**, `gpt-6.2-sol` đọc cả nhánh ở 6c90da5, 30/12/2026: P1 5, P2 6, mỗi mục một chỗ riêng, không mục nào thuộc cách dựng web. Nhận cả 11, mỗi mục một test: README chỉ đúng thư mục của app; xoá file nguồn rồi quên đóng gói lại (không ngày giờ nào cho biết, nên so với lần dựng trước từ cùng gói đó); `robots.txt` riêng xét theo từng bot tìm kiếm và từng trang có trong `sitemap.xml`; địa chỉ trong `search.json` mà app chuyển đi nơi khác là `moved`; chờ cả `XMLHttpRequest`; app không khai bản web nhưng đã đóng gói cho web vẫn được nhắc; gói của app khác là `other_app`; địa chỉ có `?` không nhận; phần đang gập không lấy chữ; chữ thay ảnh nằm trong dòng; `no_answer` nói rõ máy chủ phải cho hỏi từ địa chỉ khác.

**Lượt 7**, `gpt-6.2-sol`, chỉ phần sửa của lượt 6 (6c90da5..ae03dc5), 30/12/2026: P1 5, P2 9, P3 1. Nhận 13, mỗi mục một test: xoá file nguồn thì ngày của thư mục chứa nó đổi, nên gói cũ bị nhận ra cả khi đã đóng gói lại giữa chừng (`search.json` và `public/` vừa đặt vào thì không tính); một `XMLHttpRequest` hỏi lần hai được chờ lần hai; `robots.txt` so đường dẫn theo đúng cách robot so (UTF-8, `%61`), không để dòng lạ tách nhóm, nhận tên có phiên bản hay dấu sao, chỉ thẳng dòng đang chặn thay vì gợi ý dòng thêm, và không đòi mở `*` khi từng bot tìm kiếm đã có nhóm riêng; app chuyển ra ngoài `base` cũng là `moved`; gói nằm trong `.nsh/out` của app thì nhận cả khi đóng gói với `--id` khác; `.nsh/out` không đọc được thì `start` vẫn chạy; khối gập có viền; chữ thay ảnh trong `li`; `no_answer` nói đúng địa chỉ phải cho hỏi; `/a?` và `/a#` không nhận. Bỏ hai: chép gói web của app khác vào `.nsh/out` của một app máy tính (không ai làm vậy, và `search` vẫn hỏi trước khi làm gì), chữ đặt vị trí tuyệt đối thoát khỏi khối gập (đo trong runtime NSH 0.11.1: mọi khối đều có vị trí nên con luôn nằm trong cha). `package_again` khi xoá một file không dùng tới là cố ý: đóng gói lại mất vài giây, đoán sai thì đăng trang cũ.

**Lượt 8**, `gpt-6.2-sol`, chỉ phần sửa của lượt 7 (ae03dc5..a98bb4d), 30/12/2026: P1 3, P2 7, P3 3, quá nửa nằm ở ba chỗ đã sửa hai lượt liền, nên đổi cách làm ở đó thay vì vá tiếp. (1) Gói cũ: bỏ đoán theo ngày của thư mục; mỗi lần `verify` hay `search` nhìn vào thì nhớ danh sách file nguồn, thấy một file biến mất thì chỉ nhận gói làm sau lúc thấy. Đóng gói lại là qua, nên không lặp mãi được; `public/`, log và ghi chú không nằm trong danh sách. (2) `XMLHttpRequest`: không đi theo từng sự kiện nữa mà nhìn thẳng trạng thái của mỗi yêu cầu, và nghe lỗi trước app; huỷ, mở lại, gửi lại lúc nào cũng đúng. (3) `moved`: nơi không phải trang của web được so và báo bằng địa chỉ đầy đủ, kể cả khi chỉ có một link dẫn tới. Nhận thêm: `%61` xét theo cả hai cách đọc (chuẩn và Google), `*bot` không phải `*`, chữ thay ảnh theo từng dòng liền nhau. Bỏ hai: gói web của app khác được chép tay vào `.nsh/out` của app này (chỗ đó do `nsh package` của chính app ghi, và chặn theo `id` thì chặn oan mọi bản đóng với `--id`), file có ngày ở tương lai che một file sửa sau (hai chuyện hiếm cùng lúc, và lần dựng trước từ cùng gói vẫn được so).

**Lượt 9**, `gpt-6.2-sol`, chỉ phần sửa của lượt 8 (a98bb4d..04c223a), 30/12/2026: P1 2, P2 2, P3 2. Cách làm mới ở ba chỗ đứng được; nhận cả 6, mỗi mục một test: `start` cũng ghi danh sách file nguồn, nên file bị xoá trước lần `verify` đầu tiên vẫn bị nhận ra (đo 3000 file: thêm khoảng 50 ms, lỗi thì bỏ qua chứ không chặn `start`); thời gian yên của trang tính lại từ lúc thấy yêu cầu xong; công cụ mỗi lần đóng gói lại đổi tên một file báo cáo thì chỉ bị đòi đóng gói lại đúng một lần; địa chỉ mà app rời tới giữ cả phần sau dấu hỏi; `XMLHttpRequest` mở mà không gửi thì không tính; hàng dài chữ xen ảnh đọc một lượt.

**Lượt 10**, `gpt-6.2-sol`, chỉ phần sửa của lượt 9 (04c223a..5c415b2), 30/12/2026: P1 3, P2 2, P3 1, nhận cả 6. Gói cũ hay mới là chỗ ra lỗi bốn lượt liền vì mỗi lượt chỉ thêm một ca nghĩ bằng tay, nên lần này ghi thêm lúc nhìn lần trước (file mất trong khoảng nào), và có một test chạy 250 chuỗi việc ngẫu nhiên (bắt đầu, sửa, xoá, đóng gói, kiểm, đổi công khai / nội bộ, công cụ đổi tên file mỗi lần đóng gói) rồi đối chiếu với sự thật: không bao giờ lấy chữ của app cũ, đi đúng quy trình thì đóng gói một lần, công cụ hay xoá file thì nhiều nhất hai lần, hỏi lại thì vẫn nhận. Đã thử 1500 và 4000 chuỗi, và phá từng điều kiện trong code thì test đỏ. App nội bộ cũng được ghi danh sách file, để lúc chuyển thành công khai không đăng nhầm thứ vừa xoá. Còn lại: mở lại `XMLHttpRequest` ngay trong lúc nhận câu trả lời, trang "không có" tự ghi địa chỉ được hỏi theo mọi cách viết.

**Lượt 11**, `gpt-6.2-sol`, chỉ phần sửa của lượt 10 (5c415b2..bd6ef19), 30/12/2026: P1 2, P2 2, P3 1, nhận cả 5. Cả hai P1 do phần miễn hỏi lại cho công cụ hay đổi tên file (thêm ở lượt 9, 10), nên bỏ hẳn phần đó. Luật còn một câu: thấy một file mất thì chỉ nhận gói làm sau lúc thấy. File bị xoá sau khi đóng gói thì lúc thấy luôn muộn hơn gói đó, nên luôn bị chặn, với mọi gói của app; xoá trước khi đóng gói mà chưa ai nhìn thì đóng gói thừa một lần. Script riêng xoá file mỗi lần đóng gói thì bị hỏi mỗi lần, nên trang hướng dẫn dặn chạy thẳng `nsh package`. Test ngẫu nhiên thêm gói thứ hai và cho đóng gói chen vào giữa mọi bước. So nơi app chuyển tới lại bằng đúng địa chỉ như trước, còn trang "không có" tự ghi địa chỉ được hỏi thì nhận ra qua nội dung.

**Lượt 12**, `gpt-6.2-sol`, chỉ phần sửa của lượt 11 (bd6ef19..ddaacf4), 30/12/2026: P1 1, P2 1, P3 1. Luật về gói cũ đứng được. Hai lỗi đầu cùng ở chỗ nhận ra trang "không có", nơi đã đổi đi đổi lại ba lượt, nên có một bảng test: 5 kiểu chữ × 7 kiểu chuyển đi × có / không `noindex` × 3 địa chỉ. Luật: app làm ở đó đúng như ở một địa chỉ chắc chắn không có (hiện cùng chữ, hoặc chuyển tới cùng chỗ) và cùng có hay cùng không có `noindex`; khi cả hai có `noindex` thì chỉ khác nhau cái tên là đủ. Bỏ P3: đọc ghi chép của bản đang làm dở, bản đó chưa từng phát hành.

**Lượt 13**, `gpt-6.2-sol`, chỉ một hàm nhận ra trang "không có" (ddaacf4..e73da7f), 30/12/2026: P1 2, P2 1, nhận cả 3. Trước đây xoá bớt tên ở hai trang rồi so, nên xoá nhầm khi tên trùng một từ trong câu. Giờ làm ngược lại: lấy trang "không có" thật, thay tên giả (duy nhất) bằng tên trang đang xét, ra đúng câu app sẽ nói, rồi so nguyên văn, mọi địa chỉ trong đó được giải mã trước. Ảnh cũng được so. Ba dấu hiệu là cùng chữ, cùng nơi chuyển tới, cùng `noindex`; bảng test phủ đủ các tổ hợp, kể cả chỉ một bên có `noindex`.

**Lượt 14**, `gpt-6.2-sol`, chỉ hàm đó (e73da7f..7591ceb), 30/12/2026: P1 1, P2 1, nhận cả 2. Luật gọn lại: trong ba dấu hiệu, đúng ít nhất hai thì là trang không có. Trang tài khoản hiện màn đăng nhập và tự ghi `noindex` là trang có thật (một dấu hiệu). Đổi lại, app chỉ ghi `noindex` cho trang "không có" ở vài thư mục mà không chuyển đi đâu thì link hỏng tới đó không được báo: không phân biệt được với trang tài khoản, và báo nhầm trang có thật thì hại hơn. Ảnh so theo tên file.

**Lượt 15**, `gpt-6.2-sol`, chỉ hàm đó (7591ceb..73b647e), 30/12/2026: P1 1, P2 2, nhận cả 3, đều do so ảnh theo tên file. Đo trên app NSH 0.11.1 thật (gốc web, thư mục con `/apps/x/`, trang nằm sâu; ảnh import, đường dẫn tương đối, đường dẫn từ gốc, ảnh ở web khác): NSH luôn ghi địa chỉ đầy đủ của ảnh, giống nhau ở mọi trang. Lý do để so theo tên file không có thật, nên bỏ, so nguyên địa chỉ. Chỉ ảnh app tự vẽ lúc chạy (`blob:`) là so bằng lời mô tả, vì mỗi lần một địa chỉ khác.

**Lượt 16**, `gpt-6.2-sol`, chỉ dòng đó (73b647e..da6314d), 30/12/2026: P1 1, P3 1. Nhận P1: trang "không có" của một mục dùng bản sao của logo ở thư mục khác thì link hỏng không được báo. Đo: hai bản sao của một file được NSH cho hai địa chỉ. Liền mấy lượt có P1 ở phần này nên ngừng vá, liệt kê đủ 24 tổ hợp (chữ, ảnh, chỗ chuyển tới, `noindex`) thành bảng test. Gốc: chữ giống hệt mà chỉ khác ảnh thì không có cách nào biết chắc, nên không đoán nữa: giữ trang và báo `like_nothing`, kèm cách làm cho hết mơ hồ (cho ảnh lời mô tả, hoặc tiêu đề riêng). Bỏ P3 (hai địa chỉ ảnh chỉ khác nhau ở `%2F` và `/`, mà trang thật còn phải có chữ y như trang "không có").

**Lượt 17**, `gpt-6.2-sol`, chỉ thiết kế đó (da6314d..23cfaac), 30/12/2026: P1 1, P2 1, P3 1, nhận cả 3. Lượt 16 mới tính địa chỉ ảnh là mơ hồ; thêm bớt ảnh không lời, đổi thứ tự, đổi đích link vẫn im. Chốt theo nguyên tắc thay vì theo từng kiểu: giống hệt mọi thứ là trang không có; chỉ giống phần chữ đọc được (tiêu đề, chữ, lời mô tả ảnh) còn lại khác kiểu gì cũng báo `like_nothing`. Bảng 24 tổ hợp chạy với 8 kiểu khác nhau. Link vừa mơ hồ vừa dẫn ra ngoài thì báo cả hai.

**Lượt 18**, `gpt-6.2-sol`, chỉ phần đó (23cfaac..43727ce), 30/12/2026: không còn P1, P2 1, nhận. "Giống hệt" giờ so cả vị trí của chữ và chỗ link mở, đóng: ảnh nằm trong link khác ảnh đứng sau link. Dừng review ở đây.

