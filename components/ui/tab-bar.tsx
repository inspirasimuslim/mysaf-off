import { Pressable, ScrollView, Text } from "react-native";

import type { Option } from "@/types/database";

type Props<T extends string> = {
  value: T;
  options: Option<T>[];
  onChange: (next: T) => void;
};

/**
 * Tab mendatar yang boleh ditatal.
 *
 * Bukan `Segmented`: pemilih itu membahagi lebar sama rata untuk dua hingga
 * tiga pilihan, dan lima label seperti "Maklumat Diri" tidak muat pada skrin
 * telefon tanpa terpotong. Di sini setiap tab selebar labelnya sendiri.
 * Label yang mengandungi "\n" dipaparkan dua baris (semua tab menjadi lebih tinggi supaya sebaris).
 */
export function TabBar<T extends string>({
  value,
  options,
  onChange,
}: Props<T>) {
  const twoLines = options.some((option) => option.label.includes("\n"));
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8 }}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={option.label.replace("\n", " ")}
            onPress={() => onChange(option.value)}
            className={`${twoLines ? "h-12" : "h-11"} items-center justify-center rounded-pill border px-4 active:opacity-70 ${
              active ? "border-primary bg-primary" : "border-line bg-surface"
            }`}
          >
            <Text
              className={`${twoLines ? "text-xs leading-4" : "text-sm"} font-semibold ${twoLines ? "text-center" : ""} ${active ? "text-white" : "text-ink-muted"}`}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
