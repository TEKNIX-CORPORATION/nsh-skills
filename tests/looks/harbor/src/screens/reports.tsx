import { resource, Scroll, View } from "nsh";
import { type Day, loadWeek, ROUTE_WORDS } from "../data";
import { Body, Button, Heading, Title } from "../ui";
import { Facts } from "../ui/facts";
import { Listing } from "../ui/listing";
import { Row } from "../ui/look/row";
import { Tide } from "../ui/tide";

const sum = (days: readonly Day[], of: (day: Day) => number) => days.reduce((total, day) => total + of(day), 0);
const busiest = (days: readonly Day[]) => days.reduce((most, day) => (day.done > most.done ? day : most));
const FULL: Record<string, string> = { T2: "Thứ Hai", T3: "Thứ Ba", T4: "Thứ Tư", T5: "Thứ Năm", T6: "Thứ Sáu", T7: "Thứ Bảy", CN: "Chủ nhật" };
const share = (part: number, all: number) => `${(all > 0 ? (100 * part) / all : 0).toFixed(1).replace(".", ",")} %`;

export function ReportsScreen() {
  const week = resource(loadWeek);
  return (
    <Listing
      testID="reports"
      source={week}
      isEmpty={({ days }) => days.length === 0}
      failed="Không tải được số liệu tuần này. Kiểm tra mạng rồi thử lại."
      nothing={{ title: "Tuần này chưa có số liệu", note: "Báo cáo có từ chuyến đầu tiên tới nơi.", action: <Button variant="secondary" onPress={() => {}}>Xem tuần trước</Button> }}
    >
      {(found) => {
        const days = () => found().days;
        const done = () => sum(days(), (day) => day.done);
        const late = () => sum(days(), (day) => day.late);
        return (
          <Scroll testID="reports-there" class="flex-1">
            <View class="w-full gap-7 px-4 pb-8 md:px-7">
              <View class="w-full gap-0.5">
                <Title>{`${done()} chuyến tới nơi, ${late()} chuyến trễ`}</Title>
                <Body tone="muted">Mực nước là số chuyến tới nơi mỗi ngày, số trong ô là chuyến trễ.</Body>
              </View>
              <Tide testID="tide" days={days()} label={`Số chuyến tới nơi mỗi ngày: ${days().map((day) => `${FULL[day.name]} ${day.done}, trễ ${day.late}`).join("; ")}`} />
              <View class="w-full gap-7 lg:flex-row lg:gap-12">
                <View class="w-full min-w-0 gap-1 lg:flex-3">
                  <Heading>Tuyến hay trễ</Heading>
                  <Each of={found().routes} key={(route) => route.from}>{(route, i) => <Row index={i()} title={`${route().from} đi ${route().to}`} note={route().why} value={`${route().late} lần`} mark={{ state: route().state, label: ROUTE_WORDS[route().state] }} />}</Each>
                </View>
                <View class="w-full min-w-0 gap-1 lg:flex-2">
                  <Heading>Cả tuần</Heading>
                  <Facts facts={[["Đúng giờ", share(done() - late(), done())], ["Ngày đông nhất", `${FULL[busiest(days()).name]}, ${busiest(days()).done} chuyến`], ["Trung bình mỗi ngày", `${Math.round(done() / days().length)} chuyến`]]} />
                </View>
              </View>
            </View>
          </Scroll>
        );
      }}
    </Listing>
  );
}
