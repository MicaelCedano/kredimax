// Los avisos funcionan sin Firebase (revisión en segundo plano + notificación local).
// Si algún día se agrega google-services.json, se incluye solo.
const fs = require("node:fs");
const hasGoogleServices = fs.existsSync(`${__dirname}/google-services.json`);

module.exports = {
  expo: {
    name: "Kredimax ADM",
    slug: "kredimax-solicitudes",
    version: "1.0.0",
    orientation: "default",
    icon: "./assets/icon.png",
    userInterfaceStyle: "automatic",
    android: {
      package: "com.kredimax.solicitudes",
      versionCode: Number(process.env.APP_BUILD) || 1,
      permissions: ["android.permission.REQUEST_INSTALL_PACKAGES"],
      adaptiveIcon: { foregroundImage: "./assets/icon.png", backgroundColor: "#12294B" },
      ...(hasGoogleServices ? { googleServicesFile: "./google-services.json" } : {}),
    },
    ios: {
      bundleIdentifier: "com.kredimax.solicitudes",
      // TestFlight exige que cada subida tenga un número mayor que la anterior.
      buildNumber: String(Number(process.env.APP_BUILD) || 1),
      supportsTablet: true,
      // Solo usa HTTPS, que Apple exime del trámite de cifrado.
      config: { usesNonExemptEncryption: false },
      infoPlist: { CFBundleDevelopmentRegion: "es" },
    },
    plugins: [
      ["expo-secure-store", { faceIDPermission: "Kredimax ADM puede usar Face ID para proteger tu sesión." }],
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
      // En iPhone los avisos son locales, como en Android: sin push remoto no hace falta la clave de avisos de Apple.
      ["expo-notifications", { icon: "./assets/notification-icon.png", color: "#006BE0", enableRemoteNotifications: false }],
    ],
    extra: {
      // Dirección del servidor Kredimax. Se puede cambiar en la pantalla de acceso sin recompilar.
      apiUrl: process.env.EXPO_PUBLIC_API_URL || "https://app.kredimax.com.do",
    },
  },
};
