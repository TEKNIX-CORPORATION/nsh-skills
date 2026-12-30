import { List, resource, Scroll, View } from "nsh";
import { loadTrips, type Trip, TRIP_WORDS, wayOf } from "../data";
import { Button } from "../ui";
import { Listing } from "../ui/listing";
import { Row } from "../ui/look/row";
import { Signature } from "../ui/look/signature";

export function TripsScreen(props: { onOpen: (code: string) => void; onAdd: () => void }) {
  const trips = resource(loadTrips);
  /** The one that needs somebody first is on the chart. */
  const first = (all: readonly Trip[]) => all.find(({ state }) => state === "broken") ?? all[0]!;
  return (
    <Listing
      testID="trips"
      source={trips}
      failed="Không tải được danh sách chuyến. Kiểm tra mạng rồi thử lại."
      nothing={{ title: "Hôm nay chưa có chuyến nào", note: "Chuyến xếp xong sẽ rời bến từ đây.", action: <Button onPress={props.onAdd}>Xếp chuyến đầu tiên</Button> }}
    >
      {(all) => (
        <Scroll testID="trips-there" class="flex-1">
          <View class="w-full gap-3 px-4 pb-6 md:px-7">
            <Signature testID="chart" stops={first(all()).stops} at={first(all()).at} label={wayOf(first(all()))} />
            <List viewport="parent" each={all()} keyExtractor={(trip) => trip.code} estimatedItemSize={60} class="w-full">
              {(trip, i) => (
                <Row
                  testID={`trip-${i()}`}
                  index={i()}
                  title={`${trip().from} đi ${trip().to}`}
                  note={`${trip().code}, ${trip().driver}`}
                  value={trip().leaves}
                  mark={{ state: trip().state, label: TRIP_WORDS[trip().state] }}
                  onPress={() => props.onOpen(trip().code)}
                />
              )}
            </List>
          </View>
        </Scroll>
      )}
    </Listing>
  );
}
