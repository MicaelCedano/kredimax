module.exports = {
  expo: {
    name: "KrediMax",
    slug: "kredimax-cliente-v2",
    version: "1.0.0",
    orientation: "portrait",
    icon: "./assets/icon.png",
    userInterfaceStyle: "automatic",
    android: {
      package: "com.kredimax.cliente.v2",
      // React Native lo agrega solo para depurar; la app no dibuja sobre otras apps.
      blockedPermissions: ["android.permission.SYSTEM_ALERT_WINDOW"],
      versionCode: Number(process.env.APP_BUILD) || 1,
      adaptiveIcon: {
        foregroundImage: "./assets/icon.png",
        backgroundColor: "#12294B",
      },
    },
    plugins: ["expo-secure-store", "expo-sharing", "expo-font"],
  },
};
