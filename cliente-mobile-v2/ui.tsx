import React, { createContext, useContext, useState } from "react";
import {
  View,
  Text,
  Pressable,
  TextInput,
  Image,
  ActivityIndicator,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import Eye from "lucide-react-native/icons/eye";
import EyeOff from "lucide-react-native/icons/eye-off";
import { type LucideIcon } from "lucide-react-native";
export const light = {
  bg: "#F3F6FC",
  card: "#FFFFFF",
  ink: "#102346",
  sub: "#566886",
  line: "#DFE6F2",
  blue: "#1456DE",
  tint: "#E9F1FF",
  green: "#047453",
  mint: "#DEF7EC",
  red: "#B62340",
  rose: "#FFE6EA",
};
export const dark = {
  bg: "#081326",
  card: "#12223D",
  ink: "#F0F6FF",
  sub: "#AFBED6",
  line: "#283D5E",
  blue: "#87B7FF",
  tint: "#1C3660",
  green: "#6BE2B3",
  mint: "#123F39",
  red: "#FF94AA",
  rose: "#51283A",
};
export const Theme = createContext(light);
export const useTheme = () => useContext(Theme);
export const row: ViewStyle = {
  flexDirection: "row",
  alignItems: "center",
  gap: 10,
};
export const between: ViewStyle = { ...row, justifyContent: "space-between" };
export const logo = (
  <Image
    source={require("./assets/logo.png")}
    style={{ width: 134, height: 33 }}
    resizeMode="contain"
  />
);
export function T({
  children,
  size = 14,
  bold = false,
  color,
  style,
}: {
  children: React.ReactNode;
  size?: number;
  bold?: boolean;
  color?: string;
  style?: TextStyle;
}) {
  const t = useTheme();
  return (
    <Text
      style={{
        fontFamily: bold ? "Extra" : "Medium",
        fontSize: size,
        color: color ?? t.ink,
        letterSpacing: size >= 22 ? -0.8 : 0,
        ...style,
      }}
    >
      {children}
    </Text>
  );
}
export function Card({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        padding: 18,
        borderRadius: 22,
        backgroundColor: t.card,
        gap: 14,
        borderWidth: 1,
        borderColor: t.line,
        ...style,
      }}
    >
      {children}
    </View>
  );
}
export function Button({
  label,
  icon: Icon,
  onPress,
  tone = "primary",
  busy = false,
  disabled = false,
}: {
  label: string;
  icon?: LucideIcon;
  onPress: () => void;
  tone?: "primary" | "white" | "soft" | "danger" | "plain";
  busy?: boolean;
  disabled?: boolean;
}) {
  const t = useTheme();
  const [bg, fg] = {
    primary: ["#1456DE", "#fff"],
    white: ["white", "#1045BE"],
    soft: [t.tint, t.blue],
    danger: [t.rose, t.red],
    plain: ["transparent", t.blue],
  }[tone];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={busy || disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        ...row,
        minHeight: 49,
        padding: 10,
        borderRadius: 15,
        justifyContent: "center",
        backgroundColor: bg,
        opacity: pressed || disabled ? 0.6 : 1,
      })}
    >
      {busy ? (
        <ActivityIndicator color={fg} />
      ) : (
        Icon && <Icon color={fg} size={20} />
      )}
      <T bold color={fg} style={{ flexShrink: 1 }}>
        {label}
      </T>
    </Pressable>
  );
}
export function Field({
  label,
  value,
  set,
  id = false,
}: {
  label: string;
  value: string;
  set: (v: string) => void;
  id?: boolean;
}) {
  const t = useTheme();
  const [visible, show] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <View style={{ gap: 7 }}>
      <T bold>{label}</T>
      <View
        style={{
          ...row,
          paddingHorizontal: 14,
          borderRadius: 14,
          borderWidth: 1,
          borderColor: t.line,
          backgroundColor: t.bg,
        }}
      >
        <TextInput
          accessibilityLabel={label}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType={id ? "number-pad" : "default"}
          secureTextEntry={!id && !visible}
          maxLength={id ? 13 : 128}
          value={value}
          onChangeText={(s) => set(id ? s.replace(/\D/g, "").slice(0, 11) : s)}
          placeholder={id ? "11 dígitos" : "••••••••"}
          placeholderTextColor={t.sub}
          style={{
            flex: 1,
            fontFamily: "Medium",
            color: t.ink,
            fontSize: 16,
            minHeight: 54,
          }}
        />
        {!id && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={(visible ? "Ocultar " : "Mostrar ") + label}
            hitSlop={10}
            onPress={() => show(!visible)}
          >
            <Icon size={20} color={t.sub} />
          </Pressable>
        )}
      </View>
    </View>
  );
}
export function Skeleton() {
  const t = useTheme();
  return (
    <View
      accessible
      accessibilityLabel="Cargando tu cuenta"
      style={{ gap: 18 }}
    >
      {[32, 220, 28, 105, 105].map((height, i) => (
        <View
          key={i}
          style={{
            height,
            width: height < 40 ? "55%" : "100%",
            backgroundColor: t.line,
            borderRadius: 20,
          }}
        />
      ))}
    </View>
  );
}
