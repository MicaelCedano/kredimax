// Los avisos funcionan sin Firebase (revisión en segundo plano + notificación local).
// Si algún día se agrega google-services.json, se incluye solo.
const fs = require("node:fs");
const hasGoogleServices = fs.existsSync(`${__dirname}/google-services.json`);
// APP_VARIANT=local arma una app aparte ("Kredimax ADM Local") que usa el servidor propio
// y se instala junto a la normal sin reemplazarla.
const local = process.env.APP_VARIANT === "local";

module.exports = {
  expo: {
    name: local ? "Kredimax ADM Local" : "Kredimax ADM",
    slug: "kredimax-solicitudes",
    version: local ? "1.0.0-local" : "1.0.0",
    orientation: "default",
    icon: "./assets/icon.png",
    userInterfaceStyle: "automatic",
    android: {
      package: local ? "com.kredimax.solicitudes.local" : "com.kredimax.solicitudes",
      versionCode: Number(process.env.APP_BUILD) || 1,
      permissions: ["android.permission.REQUEST_INSTALL_PACKAGES"],
      adaptiveIcon: { foregroundImage: "./assets/icon.png", backgroundColor: "#12294B" },
      ...(hasGoogleServices ? { googleServicesFile: "./google-services.json" } : {}),
    },
    plugins: [
      "expo-secure-store",
      "expo-background-task",
      ["react-native-android-widget", {
        widgets: [{
          name: "Ganancias",
          label: "Kredimax Ganancias",
          description: "Gráfica de ganancias de los últimos 7 días, hoy y capital más interés generado.",
          minWidth: "250dp", minHeight: "150dp", targetCellWidth: 4, targetCellHeight: 3,
          previewImage: "./assets/widget-preview.png", resizeMode: "horizontal|vertical", updatePeriodMillis: 1800000,
        }],
      }],
      ["expo-notifications", { icon: "./assets/notification-icon.png", color: "#006BE0" }],
    ],
    extra: {
      // Dirección del servidor Kredimax. Se puede cambiar en la pantalla de acceso sin recompilar.
      apiUrl: process.env.EXPO_PUBLIC_API_URL || (local ? "https://app.kredimax.com.do" : "https://kredimax.com.do"),
      // La variante local no busca actualizaciones: las de Releases son de la app normal.
      checkUpdates: !local,
    },
  },
};
