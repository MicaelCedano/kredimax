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
      versionCode: Number(process.env.APP_BUILD) || 1,
      adaptiveIcon: {
        foregroundImage: "./assets/icon.png",
        backgroundColor: "#12294B",
      },
    },
    ios: {
      bundleIdentifier: "com.kredimax.cliente.v2",
      // TestFlight exige que cada subida tenga un número mayor que la anterior.
      buildNumber: String(Number(process.env.APP_BUILD) || 1),
      supportsTablet: false,
      // Solo usa HTTPS, que Apple exime del trámite de cifrado.
      config: { usesNonExemptEncryption: false },
      infoPlist: { CFBundleDevelopmentRegion: "es" },
    },
    plugins: [
      [
        "expo-secure-store",
        {
          faceIDPermission:
            "KrediMax puede usar Face ID para proteger tu sesión.",
        },
      ],
      "expo-sharing",
      "expo-font",
      "expo-background-task",
      [
        "expo-notifications",
        {
          icon: "./assets/notification-icon.png",
          color: "#1456DE",
          // Los recordatorios son locales: sin push remoto no hace falta la clave de avisos de Apple.
          enableRemoteNotifications: false,
        },
      ],
    ],
  },
};
