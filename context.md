# nsh-skills

Tài liệu làm việc của repo, không đi kèm khi người dùng cài skill.

## Mục tiêu

Một skill mã nguồn mở giúp agent dựng app Native Shell: luôn ở bản NSH mới, catalog component tự lớn theo cộng đồng, app nhiều màn không lặp component, và tự sửa khi gãy.

## Quyết định đã chốt (28/12/2026)

- Skill dành cho mọi người, tách hoàn toàn khỏi mọi project riêng.
- Một skill duy nhất, không tách, không lệnh con. Skill có rules và tự quyết mọi thứ theo ngữ cảnh với người dùng; mọi thứ tự động.
- Nền component: `nsh-ui` + `tyray-nsh-ui` + kit của skill.
- Nạp skill thì cập nhật NSH một lần mỗi ngày, kèm tìm repo UI mới; repo ổn thì dùng luôn.
- Người dùng cài một lệnh, một skill. Nạp skill thì NSH và skill chính thức `nsh`, `nsh-design-guides` được đưa về đúng bản đang cài trước khi vào việc; hai skill đó nằm trong thư mục trạng thái, không ghi vào thư mục skill của agent.
- Component phải lấy từ catalog. Chỉ viết riêng khi catalog không có, người dùng chê cái có sẵn, hoặc họ cần giao diện riêng (thường do skill khác quyết kiểu dáng). Viết riêng thì thành component dùng chung và được cất vào catalog của máy cho app sau.
- Không dùng mise. Không đụng cấu hình agent của máy người dùng; hook nhắc kiểm chỉ nằm trong skill và trong thư mục của app (app mới tự thêm, app có sẵn hỏi một lần).
- Chỉ là một skill, không làm MCP server. Bản thử qua MCP cất ở tag `archive/skills-over-mcp`.
- Luật thiết kế (sáng / tối, đang tải, chuyển động, màn hẹp và người dùng phóng 125–150%) nằm trong cùng skill: một phần chung và một trang cho mỗi nền tảng, agent chỉ đọc trang của nền tảng mà app nhắm tới. Desktop làm kỹ trước; iOS, Android, web viết theo tài liệu chính thức và ghi rõ là chưa thử trên app thật (anh chốt 29/12/2026).
- Dữ liệu bản ghi: cửa sổ từ 1024 và đủ chỗ cho mọi cột thì hiện bảng, không thì hiện item rút gọn, bấm vào mở popup đủ thông tin như một dòng bảng. Áp dụng cho mọi app (anh chốt 29/12/2026).
- `PerformancePanel` là bước cuối cùng của app mới: panel nổi, bật / tắt trong Cài đặt của app, giả lập máy yếu và mạng yếu chỉ trong app đó, mỗi trường hợp có số đo và mức nên đạt. Skill chỉ hướng dẫn, không viết sẵn component trong repo này (anh chốt 29/12/2026).
- NSH lên minor mới thì lên luôn. App gãy và mọi khuyết điểm khác do phần tự sửa trong cùng skill xử lý.

Chi tiết: [plans/nsh-skills/README.md](plans/nsh-skills/README.md), [plans/official-guides/README.md](plans/official-guides/README.md), [plans/own-catalog/README.md](plans/own-catalog/README.md), [plans/reminders/README.md](plans/reminders/README.md), [plans/design-rules/README.md](plans/design-rules/README.md), [plans/performance-panel/README.md](plans/performance-panel/README.md).

## Câu hỏi mở

1. Phát hành dưới tài khoản hoặc tổ chức GitHub nào?
2. `PerformancePanel` đang chỉ có ở bản dev (đề xuất của em). Có cần cho cả bản đưa người khác thử không?

## Nhật ký

- **28/12/2026:** Khảo sát NSH 0.11.1 và các thư viện cộng đồng. Viết plan, đổi hướng sang bộ skill công khai trong cùng ngày.
- **28/12/2026:** Gom ba skill thành một. Review plan lượt 1 có 23 mục, sửa plan theo đó. Đo được cổng kiểm cách ly chạy dưới 1 giây mỗi repo.
- **28/12/2026:** Xong bước 2 (cập nhật mỗi ngày một lần), bước 3 (tìm thư viện mới, tra catalog) và bước 4 (kit, `verify`, `audit`). Còn tự sửa và phần phát hành.
- **28/12/2026:** Xong bước 5 (tự sửa). Chạy trọn trên app thật từ 0.10.1 lên 0.11.1: sửa, chép về, khôi phục, và lui về bản cũ khi thư viện chưa theo kịp.
- **28/12/2026:** Đo bước 6. Cùng đề 10 màn: có skill thì 0 khối lặp và 1.453 dòng màn, không có thì 21 khối lặp và 3.090 dòng. Thêm màn thứ 11 không sinh component mới. Review code lượt 2 ra lỗi nặng ở đúng chỗ vừa vá nên thiết kế lại ba phần: duyệt thư viện, báo hiệu đang dùng NSH, độ khớp của lock.
- **28/12/2026:** Review code lượt 3 (đọc cả nhánh) vẫn ra lỗi nặng ở phần tự sửa và phần lock, nên ngừng vá từng chỗ và thiết kế lại: máy chạy trên một bản sao riêng mà agent không biết đường dẫn, lock được đối chiếu theo đúng luật của NSH trước khi dựng, mỗi phần việc giữ một báo hiệu dùng NSH của riêng nó.
- **28/12/2026:** Review code lượt 4 ra 12 mục, phần lớn ở chỗ nối của thiết kế mới: lock lệch gọi lại là qua, phần agent đã sửa có thể mất khi phải làm lại, hai phiên chung một bàn kiểm. Gom theo gốc và sửa một lần. Lock lệch nay phải khoá lại rồi nói rõ bằng `--updated`; phần đã sửa mà không dùng tới được giữ 7 ngày.
- **28/12/2026:** Review code lượt 5 ra 13 mục, lại ở phần lock và phần agent đã sửa. Bớt đi thay vì vá: skill không đoán lock còn khớp hay không nữa, NSH tự ghi lại và lượt đó không được tính là sạch; bản agent đã sửa luôn được giữ 7 ngày. Hai phiên bản skill chạy cạnh nhau trên một máy không đọc nhầm mốc của nhau.
- **28/12/2026:** Review code lượt 7 (đọc cả nhánh trước khi gộp) ra 24 mục, nhận 21. Phần lớn là câu trả lời nói nhiều hơn điều đã kiểm: kiểm một bước mà báo sạch, chép về xong mà app đã đổi, mất test mà không nói. Nay mỗi câu trả lời chỉ nói phần đã kiểm, và bảng mã trong tài liệu được test đối chiếu với mã nguồn.
- **28/12/2026:** Review code lượt 8 (chỉ phần sửa của lượt 7) ra 24 mục, quá nửa rơi lại chỗ vừa vá, nên ngừng vá và viết lại theo hướng ít trạng thái hơn: `kit` không tự gỡ file nữa và đọc import bằng bộ phân tích cú pháp, `build` luôn chạy thật, mất test thì không gọi là sạch, phần agent lưu muộn nằm trong trạng thái tới khi có người nghe. Nhận 20 mục (3 mục nhận một phần), phần không nhận có ghi lý do trong plan.
- **28/12/2026:** Review code lượt 9 (chỉ phần sửa của lượt 8) ra 19 mục, nhận 13. Điều chỉ nói một lần nay được đánh dấu sau khi câu trả lời đã ra ngoài; quên `lease` thì theo một luật đúng dù mốc nào là của việc đó; dấu của app đi theo cả gói của chính repo.
- **28/12/2026:** Review code lượt 10 (chỉ phần sửa của lượt 9) ra 16 mục, nhận 11, đều là sửa nhỏ. Không còn mục nào hỏng ở tình huống thường gặp.
- **28/12/2026:** Dừng bản chạy qua MCP, chỉ giữ skill. Bốn bản sửa lỗi của chính skill tìm ra trong lúc đó được mang sang: lần nâng NSH chưa ai nghe được kể lại, câu báo lỗi không đánh dấu điều nó không nói tới, thư viện vào giữa lần kiểm được nhắc lại, thư mục trạng thái ghi tương đối vẫn là một thư mục.
- **28/12/2026:** Gộp hai lệnh cài thành một: `start` tự mang skill chính thức về, đúng bản NSH đang cài, kiểm từng file theo mã băm của GitHub. Review code lượt 1 ra 15 mục, nhận 14; năm mục cùng gốc ở chỗ cất nên thiết kế lại: mỗi bộ là một thư mục không bao giờ bị sửa hay dời, 30 ngày không dùng thì bỏ. Lượt 2 còn 6 mục nhỏ, sửa hết.
- **29/12/2026:** Catalog thành bắt buộc và tự lớn theo app của người dùng. `audit` báo khi app viết lại thứ catalog đã có; chỉ hai ngoại lệ là bị chê hoặc cần giao diện riêng. Component viết riêng được cất khi app sạch, app sau hỏi là thấy. Chạy thật năm lượt với agent `claude-sonnet-5-6` trên các app mẫu, agent tự hỏi catalog và lấy lại đúng component app trước viết. Review code bảy lượt, lượt cuối không còn P1. Lỗi nặng lặp lại ở khoá hết hạn theo giờ nên bỏ hẳn kiểu hết hạn đó cho catalog.
- **29/12/2026:** Nhắc agent kiểm xong mới dừng. Claude Code có sẵn trong skill; Codex, Antigravity, Gemini CLI, Grok Build, Cursor qua file trong app (`reminders`), app mới tự thêm, app có sẵn hỏi một lần. Thêm `audit` để xem hay lint cả app mà không sửa gì. Chạy thật với Claude Code, Codex, Antigravity; ba agent còn lại mới theo tài liệu. Review code sáu lượt. Lệnh nối của Codex ra lỗi nặng hai lượt liền nên thiết kế lại: không chạy file nào trong repo, chỉ chạy bản skill mà máy này đã dùng cho app đó.
- **29/12/2026:** Thêm luật thiết kế: sáng / tối, đang tải, chuyển động, và giao diện khi cửa sổ hẹp hoặc chữ to. `fit` chạy lại chính test của app ở nhiều cỡ và chỉ ra chỗ bị cắt, bị đẩy ra ngoài; `audit` có thêm sáu luật; kit có `DataState`, `Skeleton`, `ThemePicker` và token chuyển động. Hướng dẫn tách theo nền tảng trong cùng một skill. Chạy thật với agent `claude-sonnet-5-6` trên bản sao app: một lượt xem, một lượt dựng màn mới, `fit` bắt được hai chỗ vỡ do agent vừa viết và agent sửa tới khi sạch. Review code sáu lượt, lượt cuối không còn P1. Lỗi nặng lặp lại ở chỗ `fit` trả lại danh sách test đỏ và dọn thư mục tạm nên bỏ cơ chế canh file, chỉ chụp một lần rồi đổi tên trả lại.
- **29/12/2026:** Cài thật lên máy (Claude Code, Codex) và lint `desktop-app`: `audit` 107 chỗ, `fit` 534 màn ra 4 chỗ vỡ, app không đổi file nào. Agent Claude Code tự dùng đúng và chụp ảnh tái hiện được lỗi nặng nhất (bộ lọc Nhật ký tràn khỏi cửa sổ ở 787×560). Lộ hai lỗi của skill, đã sửa: trong sandbox của Codex thì `audit` trả lỗi trống, nay nói rõ thư mục cần quyền ghi và hướng dẫn agent xin quyền; GitHub hết lượt gọi thì chờ đủ một tiếng, nay thử lại đúng giờ GitHub báo.
- **29/12/2026:** `fit` đo thêm các cỡ còn thiếu: web phóng 120% và 125%, iPhone bật Display Zoom và Android chỉnh màn lớn nhất (đều rộng 320), chữ 150% trên hệ thứ hai của app chạy nhiều desktop. `start` trả thẳng danh sách trang thiết kế cần đọc (`app.pages`) theo nền tảng của app, agent không phải tự suy ra. Chạy với NSH thật trên app mẫu cài sẵn lỗi, mỗi lỗi chỉ lộ ở đúng cỡ mới; một agent thật chỉ đọc trang chung và trang iOS. iOS, Android, web, Windows vẫn chưa thử trên app thật.
- **29/12/2026:** Thêm luật bảng hay item vào `design.md`, kèm tên khối dùng chung `Records` để app sau lấy lại từ catalog. Agent `claude-sonnet-5-6` dựng màn Đơn hàng từ đề bài không nhắc tới bảng: ra bảng ở 1280 và 1024, ra item ở 1000, 390 và ở 1280 với chữ 150%, popup đủ 9 trường. `fit` báo khi bảng rộng hơn cửa sổ; bảng nhỏ vẫn lọt trong màn dưới 1024 thì chưa có phép kiểm tự động.
- **29/12/2026:** Thêm hướng dẫn làm `PerformancePanel`: bước cuối của app mới, panel nổi bật / tắt bằng một dòng trong Cài đặt, chỉ có ở bản dev. Giả lập mạng (Slow 4G, Slow 3G, mất mạng) và máy yếu thật bằng cách nhờ macOS đẩy app sang nhân chậm; mỗi trường hợp có số cần xem, mức nên đạt và cách sửa. Agent `claude-sonnet-5-6` dựng app từ đề bài không nhắc tới panel vẫn tự làm bước này, và nhờ nó tìm ra lỗi mất danh sách khi mất mạng. Chỉ thử trên macOS; Windows và Linux ghi sẵn cách làm nhưng chưa chạy, GPU không giả lập được.
- **29/12/2026:** `nsh-app` đi cùng skill thiết kế mà người dùng gọi tên. Đo câu "làm app này bằng native shell và UI thiết kế theo motionsite": trước khi sửa, skill thiết kế được nạp 4/5 lượt, lượt trượt vì mô tả của nó loại trừ UI trong app; sau khi sửa 6/6. `design.md` nói rõ lấy gì từ design cho trang web (màu, chữ, chuyển động, một điểm nhấn) và bỏ gì (hero, cuộn trang, HTML). Mới đo tới lúc chọn design, chưa dựng trọn một app theo cách này.
