/**
 * The pages that come from other projects. Each set names the commit that was
 * read before it was taken. A `from` that ends in "/" is a whole folder.
 *
 * What is left out of the pages about words is what tells an agent to do
 * something else than word a text: to ask and stop, to run a program that is
 * not here, how to answer. `references/writing.md` says so as well.
 */
const PATTERNS = "skills/viet-nhu-nguoi/references/patterns.md";

export const SETS = {
  search: {
    repository: "coreyhaines31/marketingskills",
    commit: "47035bbd89c1b472dc54c011189d234d68e9c234",
    target: "references/search",
    pages: [
      { from: "LICENSE", to: "LICENSE" },
      { from: "skills/ai-seo/", to: "ai-seo/", leave: ["evals/"] },
      { from: "skills/schema/", to: "schema/", leave: ["evals/"] },
    ],
  },
  humanizer: {
    repository: "blader/humanizer",
    commit: "897c4c2d4ba6af94e842382c0a1df9fea419e121",
    target: "references/writing/humanizer",
    pages: [
      { from: "LICENSE", to: "LICENSE" },
      {
        from: "SKILL.md",
        to: "guide.md",
        without: ["### What to return"],
        change: [[" If a passage needs a concrete detail, you can add a fact you know to be true even when the draft and supplied sources don't mention it. If you lack a useful detail, simplify or ask.", " If you lack a useful detail, simplify."]],
      },
    ],
  },
  "vietnamese-humanizer": {
    repository: "anhnx000/viet-nhu-nguoi",
    commit: "5d876fe470ba88da2faf6e854be53871c67feb4c",
    target: "references/writing/vietnamese-humanizer",
    pages: [
      { from: "skills/viet-nhu-nguoi/LICENSE", to: "LICENSE" },
      { from: "skills/viet-nhu-nguoi/LICENSE-humanizer", to: "LICENSE-humanizer" },
      {
        from: "skills/viet-nhu-nguoi/SKILL.md",
        to: "guide.md",
        without: ["## Chọn chế độ theo lời người dùng"],
        change: [
          [" Bài chia sẻ kinh nghiệm, bài học, bài giới thiệu đứng tên người dùng mà họ chưa kể chuyện hay ý riêng nào thì hỏi hai đến bốn câu rồi dừng.", ""],
          ["trong mẫu thì bỏ và báo một câu ngoài bài.", "trong mẫu thì bỏ."],
          ["(references/kiem.md)", "(check-words.md)"],
        ],
      },
      { from: "skills/viet-nhu-nguoi/references/vietnamese.md", to: "from-english.md", change: [["(patterns.md)", "(patterns/vietnamese.md)"]] },
      { from: "skills/viet-nhu-nguoi/references/kiem.md", to: "check-words.md" },
      {
        from: PATTERNS,
        to: "patterns/vietnamese.md",
        take: ["## G. Riêng tiếng Việt", "## K. Văn dịch sâu: câu nghĩ bằng tiếng Anh, viết bằng chữ Việt", "## M. Đổi chữ cho khác bản cũ"],
        change: [
          ["các từ khác ở `kiem.md`", "các từ khác ở `../check-words.md`"],
          ["(đổi lịch hay đổi phí?) thì hỏi, không tự chọn.", "(đổi lịch hay đổi phí?) thì không tự chọn."],
        ],
      },
      {
        from: PATTERNS,
        to: "patterns/prose.md",
        take: ["## A. Dàn dựng thay vì nói thẳng", "## B. Nhịp theo luật", "## C. Thổi phồng và mượn uy tín", "## D. Trình bày theo luật", "## E. Đồ thừa của chat và bản nháp (sửa ngay khi gặp)"],
        change: [
          [", xem phần “Khi nào giữ nguyên” trong [hướng dẫn sửa](edit.md).", "."],
          ["Danh mục tài liệu tham khảo thì tra từng mục; mục không tra ra thì báo người dùng, không tự điền DOI hay số trang.", "Không tự điền DOI hay số trang."],
          [", và chỉ giữ link khi đã mở thử thấy đúng nguồn.", "."],
        ],
      },
      {
        from: PATTERNS,
        to: "patterns/whole-text.md",
        take: ["## I. Cả bài: dấu hiệu còn lại sau khi từng câu đã sạch", "## Giữ lại"],
        change: [
          ["Bài gốc và bản viết lại nằm ở `examples/bai-dang-truoc.md` và `examples/bai-dang-sau.md` trong repo.\n\n", ""],
          [" Bộ kiểm tra không phân biệt được chuyện thật với chuyện bịa, `scan.py` chỉ liệt kê các chi tiết có con số trong bài xưng \"mình\", \"tôi\" để hỏi lại.", ""],
          ["Hỏi người dùng một hai chuyện thật: lần nào kernel không boot, mất bao lâu, vì lỗi gì, lúc đó nghĩ gì. Dùng đúng lời họ kể.", "Dùng đúng lời người dùng kể."],
          // Its count is for posts. A page of the web keeps the headings that help to find something.
          [" Bài dưới chừng 600 chữ thì bỏ hết tiêu đề mục. Tiêu đề còn giữ thì gọi tên nội dung.", " Tiêu đề mục thì gọi tên nội dung."],
          [" (`scan.py` báo từ 30%)", ""],
          [" `scan.py` chỉ báo câu từ 60 chữ, câu ngắn hơn thì phải tự đọc.", ""],
          [" Xem phần “Khi nào giữ nguyên” trong [hướng dẫn sửa](edit.md).", ""],
        ],
      },
    ],
  },
};
