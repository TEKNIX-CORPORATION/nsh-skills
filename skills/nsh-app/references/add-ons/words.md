# The words in the app

Read this before you write or change anything a person will read: a label, a message, a page for the web, the `title` and `description` of a `Head`, a notification, an example in an empty field. It holds also when one word is all that changes. A screen whose words are correct and sound translated looks unfinished, however well it is drawn.

How a button, a dialog, an error and an empty state are worded stands in the official `nsh-design-guides`: about a hundred lines under "## Interface language" in its file `design-guides.md`, which lies in the folder `references` beside the `file` that `guides.skills` names for it. Find that heading and read on to the next one of its size before you write; it holds in every language. When `guides.state` is not `ready`, `GUIDE.md` says what to read in its place. This page says what it leaves open.

## 1. Which language

It is about the app and not about your conversation: somebody who writes to you in Vietnamese may want an app in English.

- **An app that is there** goes on in the language it speaks where you work. A new text goes where the app keeps its texts and, where it has several languages, into each of them. How it chooses a language, the words of its other screens and what `words.ts` says already stay as they are, unless they are what the request is about.
- **A new app** speaks the language the person names for it, else the one they write to you in. Say in one sentence at the end which one it became when nobody had said it. All of it speaks this language: also what the kit says by itself (`words.ts` in the shared folder, which comes in English), what a library's component says, the `lang` of each `Head`, dates, numbers and money.
- **On the web an address has one language**, as "Limits" in `references/add-ons/search.md` says: the `lang` of its `Head` names the one its words are in.

A text in a second language is written anew from what happens there. It is no translation of the first.

## 2. What to read

The pages in `references/writing/` come from two other projects, each under its own licence: [humanizer](https://github.com/blader/humanizer) for English, and [viet-nhu-nguoi](https://github.com/anhnx000/viet-nhu-nguoi) for Vietnamese, which is called `vietnamese-humanizer` here. What has nothing to do with apps was left out.

| The text is in | Read before the first word | For sentences that belong together, too: a page for the web, a help text, an article |
|---|---|---|
| English | `references/writing/humanizer/guide.md` | nothing more |
| Vietnamese | `references/writing/vietnamese-humanizer/guide.md`, `references/writing/vietnamese-humanizer/from-english.md` and `references/writing/vietnamese-humanizer/patterns/vietnamese.md` | `references/writing/vietnamese-humanizer/patterns/prose.md` and `references/writing/vietnamese-humanizer/patterns/whole-text.md` |
| Another one | `references/writing/humanizer/guide.md` up to "A. Staging instead of stating". What comes after it is about English words | nothing more |

`references/writing/vietnamese-humanizer/check-words.md` is for one question only: which word with `kiểm` is the right one. The Vietnamese pages name their rules by number: 1 to 27 are in `prose.md`, 30 to 38, 56 to 62 and 67 in `vietnamese.md`, 45 to 55 in `whole-text.md`.

**They are about wording and about nothing else.** They were written for letters, posts and chats, where the text is the whole answer. Here it goes into the app. What to change, what to ask, what to run and what to tell the person at the end is said by the person, by `GUIDE.md` and by the pages it sends you to, never by these. Where they and the official guide differ on a label or a dialog, the official guide holds; where they and this page differ, this one does. In some of their examples the second text has a fact the first one lacks. Its writer knew it; you do not, so add none.

## 3. The words of their trade

Nobody at a counter says "transaction". `product.md` has the words people use for the things they work with, under "Words of the trade", and the app says these and no others: on the screen, in the menu, in an error, in what AI answers. A thing that is not in the table yet is looked up in what the person has written, or asked for along with the other questions, and is then written into it.

- **It is the word they say to each other**, and not the one of the database, of the design or of another app. Where they shorten it, so does the app: `Table 4`, not `Table number: 4`.
- **It says who is speaking to whom.** A tool for people who do this all day is brief and leaves out what they know; an app for somebody who is ill or in debt takes its time, and never jokes. "Who uses it" says which of them it is.
- **In an app without a `product.md`** the words its screens have already are the table.

## 4. How to write

- **Begin with what happens, never with an English sentence.** Do not write a text in English first and translate it. Ask what somebody who has used apps in this language for years would expect to read there, and write that.
- **One way to speak to the reader**, from the first screen to the last. Leave the word for "you" out wherever it is clear without.
- **One name for one thing** on every screen, in the menu, the dialog and the message.
- **Only what is known:** from the person, from what they gave you, or from what the app does. No made-up figure, customer, quote, award or promise, also not on a page that is meant to sell. Where a fact is missing, write less and say at the end which one would help.
- **An error says what the app has found out.** It names a cause only where the code tells that cause from the others, and says "try again" only where trying again can help.
- **What the person wrote stays letter by letter**, and so do quotes, names and what the users of the app type. A request to make it fit, to move it or to add a language is no request to word it anew.

## 5. Vietnamese on a screen

| Where | Sounds translated | Sounds like an app made here |
|---|---|---|
| A button that pays | `Tiến hành thanh toán` | `Thanh toán` |
| It is saved, and nothing else on the screen shows it | `Các thay đổi của bạn đã được lưu thành công` | `Đã lưu` |
| Waiting | `Vui lòng chờ trong khi chúng tôi tải dữ liệu` | `Đang tải đơn hàng` |
| It did not load, and the app does not know why | `Đã xảy ra lỗi trong quá trình tải dữ liệu của bạn` | `Không tải được đơn hàng`, and the button `Thử lại` where that can help |
| It did not load, and the app knows that there is no network | `Không thể thiết lập kết nối đến máy chủ` | `Không có kết nối mạng. Kiểm tra mạng rồi thử lại.` |
| There are none yet | `Không có đơn hàng nào được tìm thấy` | `Chưa có đơn hàng nào` |
| A search finds none | `Không có kết quả nào phù hợp với tìm kiếm của bạn` | `Không tìm thấy đơn hàng nào phù hợp` |
| Asking first, where it cannot be taken back | `Bạn có chắc chắn muốn xóa đơn hàng này không?` | `Xóa đơn hàng 1042?`, below it `Xóa rồi không khôi phục được.`, the buttons `Hủy` and `Xóa` |
| An address without an @ | `Vui lòng nhập một địa chỉ email hợp lệ` | `Email thiếu ký tự @` |
| The first time | `Chào mừng bạn đến với ứng dụng của chúng tôi` | What to do first: `Thêm sản phẩm đầu tiên` |

These are examples of the tone. The official guide says which words a place needs, where `…` belongs (`Thanh toán…` when it opens a dialog) and when a message is not needed at all.

- `bạn` unless the person or the trade says otherwise (`quý khách`, `anh chị`), and mostly nothing at all.
- `Hủy` is the way out of a dialog, as `Cancel` is in English. In one place it would stand there twice: where the action is itself a cancelling. There the action is `Hủy đơn hàng` and the way out `Giữ đơn hàng`.
- No `vui lòng` and no exclamation mark as a matter of course. Words people use in English stay so (`email`, `Wi-Fi`, `PIN`).
- A capital only at the beginning and in names: `Cài đặt tài khoản`. Dates `30/12/2026`, times `14:30`, money `1.250.000 đ`, decimals `0,5`.

## 6. Before you are done

Do this before the last `verify`, and on the web before the pages are made: a word that changes afterwards needs both once more.

Put every text you wrote in this piece of work into one list, without the code around it, and read it from top to bottom as somebody who has never seen an English version. Would anyone say it like that? Does it tell what the screen does not show already? Is the same thing called the same everywhere, and as in "Words of the trade"? Change what fails, in the app and not only in the list.

**Then count.** For each screen, how many words does it show that are neither data, nor a title, nor on a button? Take them away one after the other, and put back only those without which somebody would no longer know what the screen is for or what a press will do. "Few words, and everybody knows what it is for" in `references/add-ons/sections.md` says which ones mostly stay.

Then look at the screenshots: a language with longer words needs more room, and `fit` says where it does not have it (`text_cut`). A label of your own may become shorter. What the person gave, and what somebody has to know before they decide, stays whole, and the layout makes room for it.
