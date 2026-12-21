module.exports = {
  expo: {
    name: "KrediMax V2",
    slug: "kredimax-cliente-v2",
    version: "1.0.0",
    orientation: "portrait",
    icon: "./assets/icon.png",
    userInterfaceStyle: "automatic",
    android: {
      package: "com.kredimax.cliente.v2",
      versionCode: Number(process.env.APP_BUILD) || 1,
      adaptiveIcon: {
        foregroundImage: "./assets/icon.png",
        backgroundColor: "#12294B",
      },
    },
    plugins: ["expo-secure-store", "expo-sharing", "expo-font"],
  },
};
