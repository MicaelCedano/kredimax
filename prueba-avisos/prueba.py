"""Recorre los recordatorios de cuota en el emulador, contra el servidor simulado."""
import datetime as dt, json, os, re, subprocess, sys, time, urllib.request
import xml.etree.ElementTree as ET
PKG = "com.kredimax.cliente.v2"; OUT = sys.argv[1]; fallos = []
RD = dt.timezone(dt.timedelta(hours=-4))
def sh(*a, check=False, t=90):
    return subprocess.run(["adb", *a], capture_output=True, text=True, timeout=t, check=check).stdout
def shell(c, **k): return sh("shell", c, **k)
def control(**q):
    u = "http://127.0.0.1:8787/control?" + "&".join(f"{k}={v}" for k, v in q.items())
    return json.load(urllib.request.urlopen(u))
def foto(n):
    with open(f"{OUT}/{n}.png", "wb") as f: f.write(subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True).stdout)
def ok(cond, texto):
    print(("BIEN  " if cond else "FALLA ") + texto, flush=True)
    if not cond: fallos.append(texto); foto(f"falla-{len(fallos)}")
def nodos():
    shell("uiautomator dump /sdcard/v.xml"); x = shell("cat /sdcard/v.xml")
    try: return list(ET.fromstring(x[x.index("<?xml"):] if "<?xml" in x else x).iter("node"))
    except Exception: return []
def buscar(pat, seg=30):
    fin = time.time() + seg
    while time.time() < fin:
        for n in nodos():
            if re.fullmatch(pat, n.get("text") or "") or re.fullmatch(pat, n.get("content-desc") or ""):
                a, b, c, d = map(int, re.findall(r"\d+", n.get("bounds"))); return (a + c) // 2, (b + d) // 2
        time.sleep(1)
    return None
def tocar(pat, seg=30):
    p = buscar(pat, seg)
    if not p:
        foto("busca-" + re.sub(r"\W+", "_", pat)[:20]); print("no encontré", pat, [ (n.get("text"), n.get("content-desc")) for n in nodos() if n.get("text") or n.get("content-desc")][:40]); return False
    shell(f"input tap {p[0]} {p[1]}"); time.sleep(1.5); return True
def avisos():
    """Títulos de las notificaciones de la app que están en pantalla."""
    d = shell("dumpsys notification --noredact"); d = d[:d.find("mArchive")] if "mArchive" in d else d
    r = []
    for b in re.split(r"(?=NotificationRecord\()", d)[1:]:
        if f"pkg={PKG}" in b[:200]:
            g = lambda k: (re.search(k + r"=String \((.*?)\)\n", b) or [None, None])[1]
            if g("android.title"): r.append((g("android.title"), g("android.text"), (re.search(r"vis=(\w+)", b) or [0, "?"])[1]))
    return sorted(set(r))
def trabajos():
    d = shell("dumpsys jobscheduler"); return [l.strip() for l in d.splitlines() if l.strip().startswith("JOB ") and PKG in l]
def revisar():
    """Hace que Android despierte la app ahora, como lo haría cada pocas horas."""
    antes = control()["consultas"]; j = trabajos()
    if not j: print("sin trabajo programado"); return False
    num = re.search(r"/(\d+):", j[0]).group(1); ns = re.search(r"(androidx\.work[\w.]*)", j[0])
    n = f"-n {ns.group(1)}" if ns and "systemjobscheduler" in j[0] else ""
    print("  ", j[0][:140], "->", shell(f"cmd jobscheduler run -f {n} {PKG} {num}").strip())
    for _ in range(40):
        time.sleep(1)
        if control()["consultas"] > antes: time.sleep(5); return True
    return False
def reloj(d): shell(f"date @{int(d.timestamp())}"); time.sleep(2); print("  reloj:", shell("date").strip())
def alarmas():
    d = shell("dumpsys alarm"); d = d.split("Alarm Stats")[0]
    return len(re.findall(r"(?:RTC_WAKEUP|RTC|ELAPSED_WAKEUP).*" + re.escape(PKG), d))
def fondo():
    shell("input keyevent HOME"); time.sleep(3); shell(f"am kill {PKG}"); time.sleep(2)
    return not shell(f"pidof {PKG}").strip()

sh("root"); time.sleep(4); sh("wait-for-device")
shell("settings put global auto_time 0; settings put global auto_time_zone 0; setprop persist.sys.timezone America/Santo_Domingo; am broadcast -a android.intent.action.TIMEZONE_CHANGED")
sh("reverse", "tcp:8787", "tcp:8787")
hoy = dt.datetime.now(RD).replace(hour=10, minute=0, second=0, microsecond=0)
reloj(hoy); dia = lambda n: (hoy + dt.timedelta(days=n)).strftime("%Y-%m-%d")
control(vence=dia(2), saldo=2000)
print(sh("install", "-r", sys.argv[2], t=300))
shell(f"monkey -p {PKG} -c android.intent.category.LAUNCHER 1"); time.sleep(12)
ok(tocar("Cédula", 90), "abre y muestra el acceso"); shell("input text 00000000000")
tocar("Clave"); shell("input text prueba"); time.sleep(1)
tocar("Entrar")
ok(buscar("¿Te recordamos tus cuotas\\?", 40) is not None, "al entrar ofrece los recordatorios"); foto("1-inicio")
if fallos: sys.exit(1)
ok(not trabajos(), "antes de aceptar no revisa nada en segundo plano")
tocar("Activar recordatorios"); time.sleep(2); foto("2-permiso")
ok(tocar("Allow|Permitir"), "pide el permiso del teléfono"); time.sleep(4)
ok(buscar("¿Te recordamos tus cuotas\\?", 3) is None, "la tarjeta desaparece al aceptar")
tocar("Perfil"); time.sleep(1); shell("input swipe 500 1500 500 500 300"); time.sleep(1)
ok(buscar("Apagar recordatorios", 15) is not None, "el perfil los muestra activos"); foto("3-perfil")
ok(len(trabajos()) == 1, "queda una revisión en segundo plano")
ok(not avisos(), "con la app abierta no avisa")

if fallos: sys.exit(1)
print("== dos días antes, con la app cerrada")
ok(fondo(), "la app queda cerrada")
ok(revisar(), "Android despierta la app y consulta el servidor")
a = avisos(); print("  ", a); ok(len(a) == 1 and a[0][0].startswith("Tu cuota vence el "), "avisa con la fecha")
shell("cmd statusbar expand-notifications"); time.sleep(2); foto("4-aviso"); shell("cmd statusbar collapse")
print("== el mismo día")
reloj(hoy + dt.timedelta(days=2)); ok(revisar(), "vuelve a consultar")
a = avisos(); print("  ", a); ok([x[0] for x in a] == ["Tu cuota vence hoy"], "el de hoy reemplaza al anterior")
shell("cmd statusbar expand-notifications"); time.sleep(2); foto("5-aviso-hoy")
tocar("Clear all|Borrar todo", 8); shell("cmd statusbar collapse"); time.sleep(1)
ok(not avisos(), "el cliente lo borra"); ok(revisar() and not avisos(), "no lo repite el mismo día")
print("== pago registrado")
control(vence=dia(3), saldo=2000); ok(revisar() and len(avisos()) == 1, "avisa otra cuota")
control(saldo=0); ok(revisar() and not avisos(), "al registrarse el pago retira el aviso")
print("== servidor caído"); control(vence=dia(4), saldo=2000, caido=1)
revisar(); time.sleep(20); ok(not avisos(), "sin servidor no avisa"); control(caido=0)
print("== de noche")
noche = hoy.replace(hour=21) + dt.timedelta(days=9); control(vence=dia(10), saldo=2000); reloj(noche)
base = alarmas(); ok(revisar(), "consulta de noche"); print("   alarmas", base, alarmas())
ok(not avisos(), "de noche no suena"); ok(alarmas() > base, "queda puesto para la mañana")
control(saldo=0); ok(revisar() and alarmas() == base, "si paga en la noche, se cancela")
control(saldo=2000); revisar(); fondo()
reloj(hoy.replace(hour=7, minute=59, second=50) + dt.timedelta(days=10))
for _ in range(90):
    time.sleep(4)
    if avisos(): break
a = avisos(); print("  ", a, shell("date").strip()); ok([x[0] for x in a] == ["Tu cuota vence hoy"], "sale por la mañana")
ok(revisar() and len(avisos()) == 1, "y no se duplica al revisar de nuevo")
print("== tocar el aviso")
shell("cmd statusbar expand-notifications"); time.sleep(2); tocar("Tu cuota vence hoy"); time.sleep(8)
ok(buscar("Hola, .*", 30) is not None, "abre la app en Inicio"); foto("6-al-tocar")
print("== reinicio del teléfono no probado; cerrar sesión")
control(vence=dia(12)); reloj(hoy + dt.timedelta(days=11)); fondo(); revisar(); ok(len(avisos()) == 1, "hay un aviso en pantalla")
shell(f"monkey -p {PKG} -c android.intent.category.LAUNCHER 1"); time.sleep(8); tocar("Perfil", 40)
for _ in range(3): shell("input swipe 500 1600 500 300 300"); time.sleep(1)
tocar("Cerrar sesión"); time.sleep(6)
ok(buscar("Entrar", 20) is not None, "vuelve al acceso"); ok(not avisos(), "quita el aviso"); ok(not trabajos(), "deja de revisar")
print("FALLAS:", len(fallos), fallos); sys.exit(1 if fallos else 0)
