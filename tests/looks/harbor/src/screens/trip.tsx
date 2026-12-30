import { resource, Scroll, View } from "nsh";
import { loadTrip, LOG_WORDS, type Trip, TRIP_WORDS, wayOf } from "../data";
import { Body, Button, Heading } from "../ui";
import { Facts } from "../ui/facts";
import { Listing } from "../ui/listing";
import { Row } from "../ui/look/row";
import { Signature } from "../ui/look/signature";
import { Photo } from "../ui/photo";

const factsOf = (trip: Trip) => [["Trạng thái", TRIP_WORDS[trip.state]], ["Tài xế", trip.driver], ["Biển số", trip.truck], ["Hàng", trip.load], ["Khối lượng", trip.weight], ["Rời bến", trip.leaves], ["Dự kiến tới", trip.due]] as const;

export function TripScreen(props: { code: string; onBack: () => void }) {
  const trip = resource(() => props.code, loadTrip);
  return (
    <Listing
      testID="trip"
      source={trip}
      failed="Không tải được chuyến này. Kiểm tra mạng rồi thử lại."
      nothing={{ title: "Không còn chuyến này", note: "Có thể chuyến đã bị huỷ hoặc gộp vào chuyến khác.", action: <Button variant="secondary" onPress={props.onBack}>Về danh sách chuyến</Button> }}
    >
      {(found) => {
        const one = () => found()!;
        return (
          <Scroll testID="trip-there" class="flex-1">
            <View class="w-full gap-7 px-4 pb-8 md:px-7">
              <Signature testID="way" stops={one().stops} at={one().at} label={wayOf(one())} />
              <View class="w-full gap-7 lg:flex-row lg:gap-12">
                <View class="w-full min-w-0 gap-1 lg:flex-3">
                  <Heading>Nhật ký hành trình</Heading>
                  <If when={one().log.length > 0} else={<Body tone="muted">Xe chưa rời bến nên chưa có gì để ghi.</Body>}>
                    <Each of={one().log}>{(entry, i) => <Row index={i()} title={entry().what} note={entry().where} value={entry().time} mark={{ state: entry().state, label: LOG_WORDS[entry().state] }} />}</Each>
                  </If>
                  <If when={one().photo}>{(photo) => <View class="w-full pt-5"><Photo testID="photo" image={photo().image} alt={photo().alt} note={photo().note} /></View>}</If>
                </View>
                <View class="w-full min-w-0 gap-1 lg:flex-2">
                  <Heading>Phiếu hàng</Heading>
                  <Facts facts={factsOf(one())} />
                </View>
              </View>
            </View>
          </Scroll>
        );
      }}
    </Listing>
  );
}
