import { mount, signal } from "nsh";
import { DriversScreen } from "./src/screens/drivers";
import { OrdersScreen } from "./src/screens/orders";
import { ReportsScreen } from "./src/screens/reports";
import { SettingsScreen } from "./src/screens/settings";
import { TripScreen } from "./src/screens/trip";
import { TripsScreen } from "./src/screens/trips";
import { AppRoot, Button, FormDialog } from "./src/ui";
import { Glyph } from "./src/ui/glyph";
import { Shell } from "./src/ui/look/shell";

const PLACES = [["trips", "Chuyến", "truck"], ["orders", "Đơn hàng", "list"], ["drivers", "Tài xế", "person"], ["reports", "Báo cáo", "bars"], ["settings", "Cài đặt", "dial"]] as const;
const TITLES: Record<string, string> = { trips: "Chuyến hôm nay", orders: "Đơn hàng", drivers: "Tài xế", reports: "Báo cáo tuần", settings: "Cài đặt" };

function App() {
  const at = signal("trips");
  const code = signal<string | null>(null);
  const adding = signal(false);
  const go = (id: string) => {
    code.set(null);
    at.set(id);
  };
  return (
    <AppRoot>
      <Shell
        name="Harbor"
        places={PLACES.map(([id, label, icon]) => ({ id, label, icon: <Glyph name={icon} /> }))}
        at={at()}
        onGo={go}
        title={code() === null ? (TITLES[at()] ?? "") : `Chuyến ${code()}`}
        back={code() === null ? undefined : { label: "Về danh sách chuyến", onPress: () => code.set(null) }}
        action={at() === "trips" && code() === null ? <Button testID="add" onPress={() => adding.set(true)}>Thêm chuyến</Button> : undefined}
      >
        <If when={at() === "trips" && code() === null}><TripsScreen onOpen={(one) => code.set(one)} onAdd={() => adding.set(true)} /></If>
        <If when={code()}>{(one) => <TripScreen code={one()} onBack={() => code.set(null)} />}</If>
        <If when={at() === "orders"}><OrdersScreen /></If>
        <If when={at() === "drivers"}><DriversScreen /></If>
        <If when={at() === "reports"}><ReportsScreen /></If>
        <If when={at() === "settings"}><SettingsScreen /></If>
      </Shell>
      <FormDialog
        open={adding()}
        testID="new-trip"
        title="Thêm chuyến"
        fields={[{ key: "from", testID: "new-trip-from", label: "Rời từ", initialValue: "Hải Phòng" }, { key: "to", testID: "new-trip-to", label: "Tới", placeholder: "Cảng hay kho nhận hàng", required: true }, { key: "driver", label: "Tài xế", placeholder: "Tên hay biển số" }]}
        submitLabel="Xếp chuyến"
        onSubmit={() => adding.set(false)}
        onClose={() => adding.set(false)}
      />
    </AppRoot>
  );
}

mount(() => <App />);
