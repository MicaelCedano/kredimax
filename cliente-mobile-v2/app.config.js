// APP_VARIANT=local arma una app aparte ("KrediMax Local") que usa el servidor propio
// y se instala junto a la normal sin reemplazarla.
const local = process.env.APP_VARIANT === "local";

module.exports = {
  expo: {
    name: local ? "KrediMax Local" : "KrediMax",
    slug: "kredimax-cliente-v2",
    version: local ? "1.0.0-local" : "1.0.0",
    orientation: "portrait",
    icon: "./assets/icon.png",
    userInterfaceStyle: "automatic",
    android: {
      package: local ? "com.kredimax.cliente.v2.local" : "com.kredimax.cliente.v2",
      versionCode: Number(process.env.APP_BUILD) || 1,
      adaptiveIcon: {
        foregroundImage: "./assets/icon.png",
        backgroundColor: "#12294B",
      },
    },
    plugins: ["expo-secure-store", "expo-sharing", "expo-font"],
  },
};
