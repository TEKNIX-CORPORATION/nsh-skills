/**
 * What the sample shows. A real app asks its server here; this one says what it
 * has at once, or, where a test has put a word into the storage, that nothing
 * is there yet, that it takes its time, or that it went wrong: `none`,
 * `waiting`, `broken` and `many`, for everything or for one place as in
 * `trip:none`.
 */
import { type ImageAsset, Storage } from "nsh";
import loading from "./photos/loading.jpg";
import quay from "./photos/quay.jpg";
import type { State } from "./ui/look/mark";
import type { Stop } from "./ui/look/signature";

export interface Entry {
  time: string;
  what: string;
  where: string;
  state: State;
}

export interface Photo {
  image: ImageAsset;
  alt: string;
  note: string;
}

export interface Trip {
  code: string;
  from: string;
  to: string;
  driver: string;
  truck: string;
  leaves: string;
  due: string;
  state: State;
  load: string;
  weight: string;
  stops: Stop[];
  at: number;
  log: Entry[];
  /** What was photographed on the way, with what there is to say of it. */
  photo: Photo | null;
}

export interface Order {
  code: string;
  what: string;
  who: string;
  due: string;
  state: State;
}

export interface Driver {
  name: string;
  truck: string;
  where: string;
  state: State;
  hours: string;
}

export interface Day {
  name: string;
  done: number;
  late: number;
}

export interface Route {
  from: string;
  to: string;
  why: string;
  late: number;
  state: State;
}

export interface Week {
  days: Day[];
  routes: Route[];
}

/** What each state is called when it is said of a trip. */
export const TRIP_WORDS: Record<State, string> = { idle: "Chờ xuất bến", running: "Đang chạy", good: "Đúng giờ", attention: "Chờ giấy tờ", broken: "Trễ giờ", done: "Đã tới" };
export const ORDER_WORDS: Record<State, string> = { idle: "Chưa xếp chuyến", running: "Đang giao", good: "Đủ hàng", attention: "Thiếu chứng từ", broken: "Khách từ chối", done: "Đã giao" };
export const DRIVER_WORDS: Record<State, string> = { idle: "Nghỉ", running: "Đang lái", good: "Sẵn sàng", attention: "Sắp hết giờ lái", broken: "Mất liên lạc", done: "Xong ca" };

/** How a road has done in the week. */
export const ROUTE_WORDS: Record<State, string> = { idle: "Chưa chạy", running: "Đang chạy", good: "Đúng giờ", attention: "Hay trễ", broken: "Trễ nhiều nhất", done: "Đã xong" };

export const LOG_WORDS: Record<State, string> = { idle: "Sắp tới", running: "Đang làm", good: "Ổn", attention: "Cần xử lý", broken: "Sự cố", done: "Đã qua" };

/** What is said of the way of a trip to people who cannot see the chart. */
export const wayOf = ({ code, stops, at }: Trip) => `Chuyến ${code}: ${stops.map(({ name }) => name).join(", ")}. ${at >= stops.length - 1 ? "Đã tới nơi" : `Đã qua ${stops[Math.floor(at)]!.name}`}`;

const trip = (code: string, from: string, to: string, driver: string, truck: string, leaves: string, due: string, state: State, load: string, weight: string, middle: Stop[], at: number, log: Entry[], photo: Photo | null = null): Trip => ({
  code, from, to, driver, truck, leaves, due, state, load, weight, at, log, photo,
  stops: [{ name: from, note: `rời ${leaves}` }, ...middle, { name: to, note: `dự kiến ${due}` }],
});

const TRIPS: Trip[] = [
  trip("SG-118", "Cát Lái", "Biên Hoà", "Trần Mỹ Linh", "51C-482.16", "10:15", "12:05", "broken", "Linh kiện điện tử", "6,4 tấn", [{ name: "Thủ Đức", note: "tới 10:52" }, { name: "Dĩ An", note: "dự kiến 11:20" }], 1.45, [
    { time: "11:34", what: "Kẹt xe ở cầu Đồng Nai", where: "Trễ khoảng 25 phút", state: "broken" },
    { time: "10:52", what: "Qua trạm Thủ Đức", where: "Cân xe 14,2 tấn", state: "done" },
    { time: "10:15", what: "Rời Cát Lái", where: "Niêm chì số 90412", state: "done" },
    { time: "09:40", what: "Xếp hàng xong", where: "Kho B, cửa 7", state: "done" },
  ], { image: loading, alt: "Thùng xe mở, hàng xếp kín và đã chằng dây", note: "Hàng đã chằng dây, 09:38 ở kho B, cửa 7" }),
  trip("HP-204", "Hải Phòng", "Vinh", "Nguyễn Hữu Tài", "15C-207.93", "05:10", "14:40", "running", "Gạo ST25", "18 tấn", [{ name: "Thanh Hoá", note: "tới 08:25" }], 1.3, [{ time: "08:25", what: "Qua Thanh Hoá", where: "Đổ 60 lít dầu", state: "done" }, { time: "05:10", what: "Rời Hải Phòng", where: "Niêm chì số 90377", state: "done" }], { image: quay, alt: "Bến container buổi sớm, một container màu mận giữa các container xám", note: "Lúc nhận container, 04:52 ở bến Hải Phòng" }),
  trip("DN-077", "Đà Nẵng", "Huế", "Phạm Quốc Bảo", "43C-118.40", "10:50", "13:20", "good", "Hải sản đông lạnh", "4,8 tấn", [{ name: "Lăng Cô", note: "tới 11:58" }], 1.2, [{ time: "10:50", what: "Rời Đà Nẵng", where: "Thùng lạnh âm 18 độ", state: "done" }]),
  trip("CT-031", "Cần Thơ", "Cà Mau", "Lê Thị Hoa", "65C-090.27", "11:20", "15:10", "attention", "Thuốc thú y", "2,1 tấn", [{ name: "Sóc Trăng" }, { name: "Bạc Liêu" }], 0, [{ time: "11:02", what: "Thiếu phiếu xuất kho", where: "Kho Cần Thơ đang in lại", state: "attention" }]),
  trip("HN-262", "Hà Nội", "Lạng Sơn", "Đỗ Văn Khang", "29H-664.05", "12:05", "16:30", "idle", "Vải cuộn", "9,6 tấn", [{ name: "Bắc Giang" }], 0, []),
  trip("SG-120", "Cát Lái", "Tây Ninh", "Võ Minh Đạt", "51C-771.88", "06:30", "09:45", "done", "Phân bón", "15 tấn", [{ name: "Củ Chi", note: "tới 07:40" }], 2, [{ time: "09:38", what: "Tới Tây Ninh", where: "Đã ký nhận đủ hàng", state: "done" }]),
  trip("HP-209", "Hải Phòng", "Nam Định", "Bùi Thu Hà", "15C-330.12", "07:00", "09:50", "done", "Sữa hộp", "7,2 tấn", [{ name: "Thái Bình", note: "tới 08:35" }], 2, [{ time: "09:44", what: "Tới Nam Định", where: "Đã ký nhận đủ hàng", state: "done" }]),
];

const ORDERS: Order[] = [
  { code: "DH-5521", what: "Linh kiện điện tử, 40 kiện", who: "Công ty Minh Long", due: "Hôm nay", state: "running" },
  { code: "DH-5518", what: "Gạo ST25, 360 bao", who: "Siêu thị Hoa Sen", due: "Hôm nay", state: "running" },
  { code: "DH-5530", what: "Vải cuộn, 120 cây", who: "Xưởng may Bắc Hà", due: "Mai", state: "idle" },
  { code: "DH-5527", what: "Thuốc thú y, 18 thùng", who: "Trại giống Sông Hậu", due: "Mai", state: "attention" },
  { code: "DH-5509", what: "Kính cường lực, 24 tấm", who: "Nội thất An Phú", due: "28/12", state: "broken" },
  { code: "DH-5502", what: "Sữa hộp, 900 thùng", who: "Đại lý Thành Nam", due: "28/12", state: "done" },
];

const DRIVERS: Driver[] = [
  { name: "Trần Mỹ Linh", truck: "51C-482.16", where: "Gần cầu Đồng Nai", state: "running", hours: "3 g 10" },
  { name: "Nguyễn Hữu Tài", truck: "15C-207.93", where: "Nghi Sơn, Thanh Hoá", state: "attention", hours: "3 g 45" },
  { name: "Phạm Quốc Bảo", truck: "43C-118.40", where: "Hầm Hải Vân", state: "running", hours: "1 g 05" },
  { name: "Lê Thị Hoa", truck: "65C-090.27", where: "Kho Cần Thơ", state: "good", hours: "0 g" },
  { name: "Đỗ Văn Khang", truck: "29H-664.05", where: "Lần cuối ở Gia Lâm, 40 phút trước", state: "broken", hours: "0 g 20" },
  { name: "Võ Minh Đạt", truck: "51C-771.88", where: "Tây Ninh", state: "done", hours: "3 g 15" },
];

const DAYS: Day[] = [
  { name: "T2", done: 31, late: 2 }, { name: "T3", done: 38, late: 5 }, { name: "T4", done: 34, late: 1 }, { name: "T5", done: 44, late: 6 },
  { name: "T6", done: 52, late: 4 }, { name: "T7", done: 40, late: 2 }, { name: "CN", done: 18, late: 0 },
];

const ROUTES: Route[] = [
  { from: "Cát Lái", to: "Biên Hoà", why: "Kẹt ở cầu Đồng Nai", late: 9, state: "broken" },
  { from: "Hải Phòng", to: "Vinh", why: "Chờ cân ở Thanh Hoá", late: 6, state: "attention" },
  { from: "Cần Thơ", to: "Cà Mau", why: "Thiếu phiếu xuất kho", late: 5, state: "attention" },
];

/** So many of them that no window holds them all. */
const many = <T extends { code: string }>(all: readonly T[], count: number): T[] => Array.from({ length: count }, (_, i) => ({ ...all[i % all.length]!, code: `${all[i % all.length]!.code}-${i + 1}` }));

async function give<T>(place: string, usual: T, none: T, lots: () => T): Promise<T> {
  const said = (await Storage.getItem("sample"))?.split(":") ?? [];
  const sample = said.length > 1 && said[0] !== place ? null : said.at(-1);
  if (sample === "waiting") return new Promise<T>(() => {});
  if (sample === "broken") throw new Error("offline");
  return sample === "none" ? none : sample === "many" ? lots() : usual;
}

export const loadTrips = () => give<Trip[]>("trips", TRIPS, [], () => many(TRIPS, 500));
export const loadTrip = (code: string) => give<Trip | null>("trip", TRIPS.find((one) => one.code === code) ?? TRIPS[0]!, null, () => TRIPS[0]!);
export const loadOrders = () => give<Order[]>("orders", ORDERS, [], () => many(ORDERS, 500));
export const loadDrivers = () => give<Driver[]>("drivers", DRIVERS, [], () => DRIVERS);
export const loadWeek = () => give<Week>("reports", { days: DAYS, routes: ROUTES }, { days: [], routes: [] }, () => ({ days: DAYS, routes: ROUTES }));
