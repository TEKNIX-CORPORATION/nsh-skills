<a id="nhom-i"></a>

## I. Cả bài: dấu hiệu còn lại sau khi từng câu đã sạch

Nhóm này rút ra từ một bài đăng có thật, dài 1.740 chữ về một dự án hệ điều hành. Bài đã bỏ hết từ vựng AI, gạch ngang dài, in đậm, lời chatbot. Bộ kiểm tra bản 2.1.0 chấm 3/100, vậy mà người đọc vẫn nhận ra ngay. Lý do: người sửa (hoặc mô hình) bỏ cụm bị cấm rồi thay bằng cụm cùng kiểu, và các khuôn câu lặp lại đều đặn suốt bài. Người đọc không soi từng câu, chỉ cần thấy một kiểu lặp tới lần thứ ba là nhận ra.

Cách đọc nhóm này: đếm trên cả bài. Một lần thì có thể là giọng người viết, ba lần là tật.

### 45. Nhãn báo giọng: "nói gọn", "nói thật", "nói rõ"
**Dấu hiệu:** Nói cho thật:; Nói cho công bằng:; Nói rõ để bạn khỏi hiểu lầm:; Nói gọn thì; tiêu đề có đuôi ", nói gọn"; hiểu đơn giản là; nói nôm na là; cứ hiểu nó như; thành thật mà nói; công bằng mà nói; thú thật là; "Thú thật,"; "Điều mình muốn nói là:"; "mình chỉ muốn nói:"; to be honest; to be fair; simply put.
**Vấn đề:** Câu báo trước mình sắp nói thật, nói gọn, nói công bằng, rồi mới nói. Đây là mục 4 và mục 5 khoác áo mới: cấm "Nói thẳng ra thì" thì mô hình viết "Nói cho thật:". Cấm một cụm kiểu này là cấm cả kiểu câu đó, kể cả cụm chưa có trong danh sách.
**Sửa:** Xóa nhãn, giữ câu sau nó. Bỏ nhãn mà câu sau vẫn đủ nghĩa thì nhãn thừa. Muốn gọn thì viết gọn, không cần báo.
**Trước:**
> Nói cho thật: tiến độ không dễ. Có báo nước ngoài nói nhà máy đang chậm so với mốc đề ra.
**Sau:**
> Có báo nước ngoài nói nhà máy đang chậm so với mốc đề ra.
**Trước:**
> Nói rõ để bạn khỏi kỳ vọng sai: đây là dự án nghiên cứu, chưa phải hệ điều hành dùng hằng ngày.
**Sau:**
> Đây mới là dự án nghiên cứu, chưa dùng hằng ngày được.

### 46. Đối lập lặp cả bài
**Dấu hiệu:** mẫu ở mục 1 xuất hiện từ ba lần trong một bài, kể cả các dạng ngụy trang: "không X, mà Y"; "X chứ không Y"; "X, không phải Y"; tách hai câu cùng chủ ngữ ("Mình không cần bạn giỏi kernel. Mình cần bạn kiên nhẫn."; "Con số đó không nói Linux dở. Nó nói một điều đơn giản hơn:").
**Vấn đề:** Từng câu đều có vẻ chính đáng vì "người đọc có thể đang nghĩ X". Bài mẫu có mười câu như vậy. Ngoại lệ ở mục 1 chỉ dùng được một lần trong một bài, dành cho chỗ người đọc dễ hiểu sai nhất.
**Sửa:** Đếm cả bài. Giữ nhiều nhất một câu. Các câu còn lại nói thẳng vế sau, vế phủ định bỏ.
**Trước:**
> Khó nhất không phải là code, mà là chọn việc gì để làm.
**Sau:**
> Khó nhất là chọn việc gì để làm.
**Trước:**
> Không phải agent tự lái cả dự án, mà là mình đưa việc, agent làm, mình kiểm tra.
**Sau:**
> Mình đưa việc, agent làm, mình kiểm tra.

### 47. Câu chốt gắn ở cuối đoạn
**Dấu hiệu:** đoạn nào cũng kết bằng một câu ngắn, cân đối, nghe như châm ngôn: "Máy đã nhanh rồi, giờ cái đắt là một lỗ hổng."; "Cùng một nhân, chỉ khác là AI giỏi lên."; "Kernel càng to thì càng khó chứng minh nó không có lỗi."; "Nhưng hướng đi thì đã rõ, và tiền đã đổ vào."
**Vấn đề:** Mục 2 cấm câu chốt đứng riêng một dòng, nên câu chốt chui vào cuối đoạn. Cả bài có một câu như vậy thì hay, còn đoạn nào cũng có thì thành khuôn: sự việc, sự việc, câu đúc kết.
**Sửa:** Đọc riêng câu cuối của từng đoạn. Câu nào không thêm sự việc mới thì bỏ, để đoạn kết ở sự việc. Cả bài giữ một hai câu đúc kết ở chỗ đáng nhất.

### 48. Nêu sự việc xong giải nghĩa hộ, hai chấm dồn dập
**Dấu hiệu:** "Tức là...", "Nghĩa là...", "Nói cách khác..." mở câu ngay sau một con số hay một sự việc; câu dựng sân khấu rồi mới nói sau dấu hai chấm ("Chi tiết mình thấy quan trọng nhất:", "Thêm một thống kê:", "Nó nói một điều đơn giản hơn:", "Cái hay của làm OS là kết quả rất rõ:"); từ khoảng một phần sáu số câu trở lên có dấu hai chấm (bài mẫu: 19 trên 88 câu).
**Vấn đề:** Gạch ngang dài bị cấm thì dấu hai chấm vào làm thay. Cùng họ là mỗi ý kèm một ví von dắt tay ("Giống quán ăn: ...", "Giống đánh cờ, ...", "Hiểu nôm na: ..."): một ví von cho chỗ khó nhất là đủ. Thêm câu "Tức là" là không tin người đọc tự hiểu được con số vừa nêu.
**Sửa:** Bỏ phần trước dấu hai chấm nếu nó chỉ báo hiệu. Câu "Tức là" thì hoặc bỏ, hoặc gộp ý vào câu sự việc. Dấu hai chấm giữ cho liệt kê và trích dẫn.
**Trước:**
> Chi tiết mình thấy quan trọng nhất: nền tảng đó được xây trên RISC-V, một tập lệnh mở. Tức là Việt Nam không đi theo lối mua chip về dùng, mà bắt đầu từ nền móng thiết kế.
**Sau:**
> Nền tảng đó dùng RISC-V, một tập lệnh mở. Việt Nam làm từ khâu thiết kế, không mua chip về dùng.

### 49. Bài ôm hết mọi thứ
**Dấu hiệu:** một bài đăng mà có định nghĩa cơ bản, lịch sử, thống kê, lý do kỹ thuật, tin thời sự, hướng dẫn tham gia và lời kêu gọi; bảy tám mục có tiêu đề; mở bằng giải thích từ số không ("Hệ điều hành là lớp phần mềm nằm giữa app và phần cứng") cho người đọc đang được rủ vào viết kernel; quá 800 chữ trên kênh mà người ta lướt.
**Vấn đề:** Mô hình viết cho đủ mọi kiểu người đọc, nên phần nào cũng có, phần nào cũng vừa đủ. Người thật đăng bài thì có một chuyện muốn kể, bỏ qua thứ người đọc tự tra được, và hay lệch hẳn về phần họ thích. Bài dài thì không sao, dài mà phần nào cũng tròn trịa như nhau mới lộ.
**Sửa:** Hỏi xem đọc xong bài này người đọc cần làm gì, rồi chỉ giữ phần giúp được việc đó. Phần kiến thức nền đổi thành một câu và một link. Phần còn lại đề xuất tách thành bài khác. Khi sửa bài của người dùng, không lặng lẽ cắt: nói rõ đề xuất bỏ phần nào và để họ quyết. Phép thử: xóa một mục mà bài không hụt thì mục đó nên để cho bài khác.

### 50. Bài tự kể dàn ý, mục "KẾT", tiêu đề giả hội thoại
**Dấu hiệu:** "Bài này mình viết để kể..., rủ..., và kể..."; "Cuối bài có phần dành cho..."; "Trong bài này mình sẽ..."; mục cuối tên "KẾT", "Lời kết", "Tóm lại"; tiêu đề mục là câu hỏi dẫn chuyện ("Còn hiện tại thì sao", "Phần mềm thì sao?") hoặc một câu trích dựng lên để bác ("Có người nói X chậm"); tiêu đề rồi câu đầu nối tiếp tiêu đề ("Hệ điều hành cũng là phần mềm" / "Nên nó cũng có test..."); câu kết mời tương tác ("Còn bạn, bài học lớn nhất của bạn là gì? Chia sẻ dưới comment nhé 👇", "Nếu bạn cũng đang ở ngã rẽ như mình, cứ nhắn cho mình nhé", "Ai xem rồi vào chia sẻ cảm nhận với mình nhé", "Ai có con đang tập xe thì cứ kiên nhẫn nhé", "Hãy tiếp tục theo dõi và đồng hành cùng chúng tôi").
**Vấn đề:** Bài đăng của người thật ít khi có mục lục nói bằng lời. Đây là mục 26 (văn bản tự nói về mình) ở dạng thân mật.
**Sửa:** Bỏ đoạn kể dàn ý. Bỏ tiêu đề "KẾT", để đoạn cuối tự kết. Bỏ câu mời tương tác. Cần người đọc làm một việc thật (ứng tuyển, đăng ký, góp ý về một điểm cụ thể) thì nói đúng việc đó. Tiêu đề mục thì gọi tên nội dung.

### 51. Đoạn ngắn đều nhau
**Dấu hiệu:** cả bài toàn đoạn hai ba câu, không đoạn nào quá bốn câu (bài mẫu: 38 trên 40 đoạn); câu nào cũng trọn vẹn, đủ chủ vị, không câu nào bỏ lửng hay chêm ngang.
**Vấn đề:** Mục 12 và mục 38 nói về câu. Ở đây câu có dài ngắn, nhưng đoạn thì đều như cắt bằng thước. Cứ hai câu lại xuống dòng là nhịp "dễ đọc trên điện thoại" mà mô hình áp cho mọi bài.
**Sửa:** Gộp các đoạn cùng một ý thành đoạn dài năm bảy câu. Đoạn một câu thì dành cho chỗ thật sự cần dừng. *Yếu* khi đứng riêng: nhiều người viết Facebook cũng xuống dòng liên tục.

### 52. Nhượng bộ theo khuôn
**Dấu hiệu:** nhận định nào cũng đi kèm một đoạn lùi lại cho cân: "Câu đó không hoàn toàn sai, nhưng..."; "Nói cho công bằng: X vẫn có giá"; "Con số đó không nói Linux dở"; "tiến độ không dễ... Nhưng hướng đi thì đã rõ". Khuôn lặp: khẳng định, nhượng bộ, "nhưng", khẳng định lại.
**Vấn đề:** Là mục 11 (cân bằng máy móc) rải thành từng đoạn. Người có quan điểm thì nhượng bộ ở chỗ họ thật sự phân vân, không đều tay ở mọi chỗ.
**Sửa:** Giữ lời nhượng bộ ở một hai chỗ người viết phân vân thật, và nói rõ phân vân vì gì. Các chỗ còn lại nói thẳng quan điểm.

### 53. Xưng "mình" mà không có chuyện của mình
**Dấu hiệu:** bài chia sẻ cá nhân, xưng "mình", "tôi", nhưng mọi chi tiết đều là số tổng kết (số dòng code, số test, số commit) và kiến thức tra được; không có một lần hỏng, một đêm, một lỗi cụ thể, một người cụ thể; "mình nghĩ" chỉ gắn với nhận định chung về ngành.
**Vấn đề:** Bỏ dấu hiệu thì bài mới sạch, chứ chưa có hơi người. Bài như vậy đọc giống bản tóm tắt dự án do người khác viết hộ.
**Mặt trái:** nhờ viết hộ một bài chia sẻ mà chỉ cho đề bài, mô hình tự bịa chuyện cho có hơi người, chi tiết nào cũng tròn trịa: "sau 5 năm, 3 công ty", "mất 2 tháng xây một tính năng không ai dùng", "tháng thứ tư đau ống đồng, nghỉ gần một tháng", "đặt báo thức 5h15". Người đọc không biết, nhưng người đứng tên thì biết đó không phải chuyện của mình.
**Sửa:** Dùng đúng lời người dùng kể. Không có thì giữ bài ngắn và trung tính. Không bịa kỷ niệm, và không đưa khung điền chỗ trống có tình tiết dựng sẵn.

### 54. Câu vụn: dấu chấm chặt một ý thành nhiều câu
**Dấu hiệu:** hai ba câu ngắn liền nhau cùng nói một ý; câu sau lặp chủ ngữ của câu trước ("Skill giúp văn bản dễ đọc hơn. Skill không cam kết..."); câu chỉ là một cụm bổ sung đứng riêng ("Thường mất chưa tới một phút.", "Codex, Cursor cũng được."); gạch đầu dòng mở bằng một cụm cụt rồi chấm ("Soi lại trước khi gửi. Skill chỉ ra..."); cả bài chừng một phần ba số câu dài không quá mười chữ. Con số này chỉ gợi ý đọc lại, vì tin nhắn và đối thoại nhiều câu ngắn vẫn tự nhiên.
**Vấn đề:** Đây là mặt trái của lời khuyên "viết câu ngắn". Tiếng Anh chấm câu sau mỗi mệnh đề độc lập, còn tiếng Việt nối các vế bằng dấu phẩy và "nên", "thì", "mà", "còn", "rồi". Chấm dày thì quan hệ giữa các vế biến mất, người đọc phải tự nối lại, câu nghe giật như phụ đề.
**Trước:**
> Điểm số chỉ để tham khảo. Điểm cho biết bài có bao nhiêu thói quen viết theo khuôn. Điểm không nói bài do AI viết. Có người vốn viết câu đều nhịp.
**Sau:**
> Điểm số chỉ để tham khảo, vì nhìn điểm chỉ biết bài viết theo khuôn nhiều hay ít, chưa biết được bài có do AI viết hay không. Có người vốn viết câu đều nhịp.
**Sửa:** Gộp các câu cùng ý bằng dấu phẩy và từ nối đúng quan hệ (vì, nên, còn, rồi, thì). Bỏ chủ ngữ lặp, hết ý mới chấm. Giữ câu ngắn ở chỗ cần nhấn, và đừng gộp quá tay thành câu năm sáu vế. Chữ trên slide, ghi chú thuyết trình, tin nhắn chat thì câu ngắn là bình thường. *Yếu* khi chỉ gặp một hai chỗ.

### 55. Câu gộp quá tay: chuỗi vế nối bằng dấu phẩy
**Dấu hiệu:** câu dài bốn năm vế nối nhau bằng dấu phẩy, đọc hết hơi mới tới dấu chấm; hai vế không liên quan dán vào nhau ("Bấm đồng ý khi trợ lý xin phép, thường mất chưa tới một phút, sau đó mở cuộc trò chuyện mới"); từ nối dùng để dán chứ không chỉ quan hệ ("trong đó", "đồng thời", "và" nối hai câu vốn độc lập); ý chính nằm trong ngoặc đơn; câu quá chừng 40 chữ mà không phải câu liệt kê.
**Vấn đề:** Đây là lỗi sinh ra khi sửa mục 54 quá tay. Người đọc mất dấu chủ ngữ ở vế thứ ba, và không biết vế nào là ý chính.
**Trước:**
> Slide và tài liệu nhiều trang có nhóm riêng, trong đó skill bắt tiêu đề chỉ là nhãn, tiêu đề đếm số ý, slide nào cũng đúng ba ý, lời hứa suông và ghi chú thuyết trình viết như công văn, hướng dẫn viết slide nằm ở file riêng.
**Sau:**
> Slide và tài liệu nhiều trang có nhóm riêng. Ở nhóm này skill bắt tiêu đề chỉ là nhãn, tiêu đề đếm số ý, slide nào cũng đúng ba ý, lời hứa suông và ghi chú thuyết trình viết như công văn. Hướng dẫn viết slide nằm ở file riêng.
**Sửa:** Mỗi câu một ý, nhiều nhất hai ba vế có quan hệ rõ. Tìm chỗ đổi ý để chấm. Câu liệt kê thì dài cũng được, nhưng phần dẫn vào danh sách phải ngắn. Đọc thành tiếng: chỗ nào hụt hơi mà chưa hết ý thì câu đang quá dài.

## Giữ lại

Đừng sửa những thứ mang giọng riêng của người viết:
- Chi tiết lạ và cụ thể: "ông luật sư từng làm ở tầng trên phòng khám nha khoa của tôi".
- Cảm xúc lẫn lộn, chưa ngã ngũ: "Tôi thấy nhìn chung ổn, nhưng có gì đó cứ cấn cấn mà chưa nói rõ được."
- Tiếng lóng, meme, chuyện riêng của một thời, một nhóm.
- Câu chêm, ngoặc đơn, tự sửa giữa chừng: "(Định viết 'gần như' nhưng thật ra là chắc chắn.)"
- Một lựa chọn riêng mà người viết nói được lý do: "Tôi chọn ở lại công ty nhỏ vì muốn tự tay làm cả sản phẩm."
- Văn thân mật đã đúng giọng: viết thường, viết tắt, câu cụt, độ gắt của bài chê.
- Không suy nguồn gốc văn bản từ ngày đăng. Văn cũ được nhờ sửa thì vẫn sửa.
- Giọng vùng miền, từ địa phương, "má", "tui", "hông" có sẵn trong bản gốc. Không chuẩn hóa, cũng không tự rải thêm.
- Từ Hán Việt là thuật ngữ đúng, hoặc đúng giọng văn bản (công văn, hợp đồng, học thuật).
