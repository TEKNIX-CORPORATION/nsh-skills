import { computed, resource, Scroll, signal, View } from "nsh";
import { type Driver, DRIVER_WORDS, loadDrivers } from "../data";
import { Body, Button, SearchInput } from "../ui";
import { Listing } from "../ui/listing";
import { Row } from "../ui/look/row";

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase();

export function DriversScreen() {
  const drivers = resource(loadDrivers);
  const word = signal("");
  const found = computed(() => (drivers() ?? []).filter((one: Driver) => plain(`${one.name} ${one.truck}`).includes(plain(word().trim()))));
  return (
    <Listing
      testID="drivers"
      source={drivers}
      failed="Không tải được danh sách tài xế. Kiểm tra mạng rồi thử lại."
      nothing={{ title: "Chưa có tài xế nào", note: "Mời tài xế đầu tiên để bắt đầu xếp chuyến.", action: <Button onPress={() => {}}>Mời tài xế</Button> }}
    >
      {() => (
        <Scroll testID="drivers-there" class="flex-1" keyboardShouldPersistTaps="handled">
          <View class="w-full gap-3 px-4 pb-6 md:px-7">
            <View class="w-full md:max-w-90"><SearchInput testID="find" value={word()} onChange={(text) => word.set(text)} placeholder="Tìm theo tên hay biển số" /></View>
            <View class="w-full">
              <Each of={found()} key={(one) => one.truck}>{(one, i) => <Row index={i()} title={one().name} note={`${one().truck}, ${one().where}`} value={one().hours} mark={{ state: one().state, label: DRIVER_WORDS[one().state] }} onPress={() => {}} />}</Each>
              <If when={found().length === 0}><View class="py-6"><Body tone="muted">{`Không có tài xế hay biển số nào khớp với "${word().trim()}".`}</Body></View></If>
            </View>
          </View>
        </Scroll>
      )}
    </Listing>
  );
}
