import json, sys, urllib.request
d = json.load(urllib.request.urlopen("http://localhost:8787/informe")); print(json.dumps(d, ensure_ascii=False))
paso = sys.argv[1]; vence = sys.argv[2] if len(sys.argv) > 2 else ""
if paso == "activos":
    assert d["puestos"] == 2, "deben quedar 2 puestos"
    assert [x["id"] for x in d["informe"]] == [f"cuota-{vence}-antes", f"cuota-{vence}-hoy"]
    assert d["informe"][1]["at"] == f"{vence}T12:00:00.000Z"  # 8 a. m. en RD
    assert not any(t in json.dumps(d) for t in ("RD$", "2000", "Equipo", "KM-"))
else:
    assert d["puestos"] == 0 and d["vistos"] == 0, "no debe quedar ninguno"
print("BIEN", paso)
