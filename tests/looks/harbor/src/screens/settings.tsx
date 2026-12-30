import { Scroll, signal, View } from "nsh";
import { Button, Section, SettingsRow, ThemePicker } from "../ui";
import { Switch } from "../ui/switch";

export function SettingsScreen() {
  const late = signal(true);
  const daily = signal(false);
  return (
    <Scroll testID="settings-there" class="flex-1">
      <View class="w-full max-w-180 gap-5 px-4 pb-6 md:px-7">
        <Section title="Thông báo">
          <SettingsRow label="Báo khi chuyến trễ" hint="Gửi ngay khi quá giờ dự kiến 15 phút" control={<Switch testID="tell-late" label="Báo khi chuyến trễ" on={late()} onChange={(on) => late.set(on)} />} />
          <SettingsRow label="Tóm tắt cuối ngày" hint="Lúc 18:00" control={<Switch testID="tell-daily" label="Tóm tắt cuối ngày" on={daily()} onChange={(on) => daily.set(on)} />} />
        </Section>
        <Section title="Kho và bến">
          <SettingsRow label="Kho chính" hint="Hải Phòng" control={<Button variant="secondary" size="sm" onPress={() => {}}>Đổi</Button>} />
        </Section>
        <Section title="Giao diện"><ThemePicker testID="appearance" /></Section>
      </View>
    </Scroll>
  );
}
