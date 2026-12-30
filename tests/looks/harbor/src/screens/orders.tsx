import { List, resource, Scroll, View } from "nsh";
import { loadOrders, ORDER_WORDS } from "../data";
import { Button } from "../ui";
import { Listing } from "../ui/listing";
import { Row } from "../ui/look/row";

export function OrdersScreen() {
  const orders = resource(loadOrders);
  return (
    <Listing
      testID="orders"
      source={orders}
      failed="Không tải được đơn hàng. Kiểm tra mạng rồi thử lại."
      nothing={{ title: "Chưa có đơn nào cập bến", note: "Đơn mới sẽ neo ở đây, chờ xếp vào chuyến.", action: <Button onPress={() => {}}>Nhập đơn đầu tiên</Button> }}
    >
      {(all) => (
        <Scroll testID="orders-there" class="flex-1">
          <View class="w-full px-4 pb-6 md:px-7">
            <List viewport="parent" each={all()} keyExtractor={(order) => order.code} estimatedItemSize={60} class="w-full">
              {(order, i) => <Row index={i()} title={order().what} note={`${order().code}, ${order().who}`} value={order().due} mark={{ state: order().state, label: ORDER_WORDS[order().state] }} onPress={() => {}} />}
            </List>
          </View>
        </Scroll>
      )}
    </Listing>
  );
}
