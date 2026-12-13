// Los avisos funcionan sin Firebase (revisión en segundo plano + notificación local).
// Si algún día se agrega google-services.json, se incluye solo.
const fs = require("node:fs");
const hasGoogleServices = fs.existsSync(`${__dirname}/google-services.json`);

module.exports = {
  expo: {
    name: "Kredimax Solicitudes",
    slug: "kredimax-solicitudes",
    version: "1.0.0",
    orientation: "portrait",
    icon: "./assets/icon.png",
    android: {
      package: "com.kredimax.solicitudes",
      versionCode: 1,
      adaptiveIcon: { foregroundImage: "./assets/icon.png", backgroundColor: "#12294B" },
      ...(hasGoogleServices ? { googleServicesFile: "./google-services.json" } : {}),
    },
    plugins: [
      "expo-secure-store",
      "expo-background-task",
      ["expo-notifications", { icon: "./assets/notification-icon.png", color: "#006BE0" }],
    ],
    extra: {
      // Dirección del servidor Kredimax. Se puede cambiar en la pantalla de acceso sin recompilar.
      apiUrl: process.env.EXPO_PUBLIC_API_URL || "https://kredimax.com.do",
    },
  },
};
