module.exports = {
  expo: {
    name: "KrediMax",
    slug: "kredimax-cliente",
    version: "1.0.0",
    orientation: "portrait",
    icon: "./assets/icon.png",
    userInterfaceStyle: "light",
    android: {
      package: "com.kredimax.cliente",
      versionCode: Number(process.env.APP_BUILD) || 1,
      adaptiveIcon: { foregroundImage: "./assets/icon.png", backgroundColor: "#12294B" },
    },
    ios: { bundleIdentifier: "com.kredimax.cliente" },
    plugins: ["expo-secure-store"],
    extra: { apiUrl: process.env.EXPO_PUBLIC_API_URL || "https://kredimax.com.do" },
  },
};
