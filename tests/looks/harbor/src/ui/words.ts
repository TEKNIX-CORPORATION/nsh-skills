// From the nsh-app kit; this copy is yours to change.
/**
 * Every word the kit says by itself. An app in another language changes this
 * file and nothing else.
 */
export const WORDS = {
  appearance: { label: "Giao diện", system: "Theo máy", light: "Sáng", dark: "Tối" },
  busy: "Đang tải",
  cancel: "Thôi",
  checkFields: "Xem lại các ô được đánh dấu.",
  clear: "Xoá chữ",
  close: "Đóng",
  confirm: "Confirm?",
  copied: "Copied",
  copy: "Copy",
  copyFailed: "Could not copy",
  empty: "Chưa có gì",
  failed: "Có lỗi rồi",
  hide: "Hide value",
  loadFailed: "Không tải được",
  required: (label: string) => `Chưa nhập ${label.toLowerCase()}`,
  retry: "Thử lại",
  save: "Lưu",
  secret: "Secret",
  show: "Show value",
  tones: { neutral: "Neutral", info: "Info", success: "Success", warning: "Warning", danger: "Danger" },
};
