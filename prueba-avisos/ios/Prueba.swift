import XCTest

/// Recorre los recordatorios en el simulador de iPhone, contra el servidor simulado. El flujo cambia los datos entre pruebas.
final class Prueba: XCTestCase {
  let app = XCUIApplication(bundleIdentifier: "com.kredimax.cliente.v2")
  let sistema = XCUIApplication(bundleIdentifier: "com.apple.springboard")

  override func setUp() { continueAfterFailure = false }

  func foto(_ nombre: String) {
    try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "/tmp/capturas-ios/\(nombre).png"))
  }
  func con(_ texto: String, en lugar: XCUIApplication, segundos: TimeInterval = 40) -> XCUIElement {
    let e = lugar.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", texto)).firstMatch
    if !e.waitForExistence(timeout: segundos) { foto("falta-" + texto.prefix(12).replacingOccurrences(of: " ", with: "_")); 
      for donde in [app, sistema] { print("VISTO " + donde.descendants(matching: .any).allElementsBoundByIndex.prefix(150).map { "\($0.elementType.rawValue):\($0.label)" }.filter { !$0.hasSuffix(":") }.joined(separator: " | ")) } }
    XCTAssertTrue(e.exists, "no aparece: \(texto)")
    return e
  }

  func test1Activar() {
    app.launch()
    _ = con("Entra a tu cuenta", en: app, segundos: 90)
    app.textFields["Cédula"].tap(); app.textFields["Cédula"].typeText("00000000000")
    app.secureTextFields["Clave"].tap(); app.secureTextFields["Clave"].typeText("prueba\n"); sleep(1) // el teclado tapa Entrar
    app.buttons["Entrar"].tap()
    let ahoraNo = sistema.buttons.matching(NSPredicate(format: "label IN {'Not Now', 'Ahora no'}")).firstMatch
    if ahoraNo.waitForExistence(timeout: 5) { ahoraNo.tap() }
    _ = con("¿Te recordamos tus cuotas?", en: app); foto("1-inicio")
    app.buttons["Activar recordatorios"].tap()
    let permitir = sistema.buttons.matching(NSPredicate(format: "label IN {'Allow', 'Permitir'}")).firstMatch
    XCTAssertTrue(permitir.waitForExistence(timeout: 20), "no pide el permiso"); foto("2-permiso")
    permitir.tap(); sleep(4)
    XCTAssertFalse(app.buttons["Ahora no"].exists, "la tarjeta sigue en Inicio")
    con("Perfil", en: app).tap(); app.swipeUp()
    XCTAssertTrue(app.buttons["Apagar recordatorios"].waitForExistence(timeout: 15)); foto("3-perfil")
  }

  func test2SalenConLaAppCerrada() {
    app.terminate(); XCUIDevice.shared.press(.home); sleep(130)
    let arriba = sistema.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.005))
    arriba.press(forDuration: 0.1, thenDragTo: sistema.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.8)))
    sleep(2); foto("4-centro-de-notificaciones")
    _ = con("Recordatorio de cuota", en: sistema, segundos: 15)
    XCTAssertEqual(app.state, .notRunning)
  }

  func test3PagoRegistrado() {
    app.launch(); _ = con("Hola, Cliente", en: app); sleep(6); foto("5-despues-del-pago")
  }

  func test4CerrarSesion() {
    app.launch(); _ = con("Hola, Cliente", en: app); sleep(5)
    con("Perfil", en: app).tap(); app.swipeUp(); app.swipeUp()
    app.buttons["Cerrar sesión"].tap(); _ = con("Entra a tu cuenta", en: app)
  }
}
