// Menú móvil
const toggle = document.querySelector(".menu-toggle");
const menu = document.getElementById("menu");
if (toggle && menu) {
  toggle.addEventListener("click", () => {
    const open = menu.classList.toggle("open");
    toggle.setAttribute("aria-expanded", String(open));
  });
  menu.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => {
    menu.classList.remove("open");
    toggle.setAttribute("aria-expanded", "false");
  }));
}

// Año del pie
const year = document.getElementById("year");
if (year) year.textContent = String(new Date().getFullYear());

// Aparición suave al bajar
const items = document.querySelectorAll("[data-r]");
if ("IntersectionObserver" in window) {
  const io = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
  }), { rootMargin: "0px 0px -10% 0px" });
  items.forEach((el) => io.observe(el));
} else {
  items.forEach((el) => el.classList.add("in"));
}

// Cotizador: mismo cálculo que la app (30% de inicial, 72% anual a 6 meses, 96% a 12 meses,
// RD$1,000 de gastos de cierre, cuota mensual redondeada hacia arriba a RD$50). Todo en centavos.
const quoteInput = document.getElementById("quote-price");
if (quoteInput) {
  const out = { down: document.getElementById("quote-down"), m6: document.getElementById("quote-6"), m12: document.getElementById("quote-12") };
  const RATE_BPS = { 6: 7200, 12: 9600 };
  const LEGAL = 100000; // RD$1,000 en centavos
  const fmt = (cents) => "RD$" + (cents / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 });
  const halfUp = (n, d) => Math.floor((n + Math.floor(d / 2)) / d);
  const ceilDiv = (n, d) => Math.floor((n + d - 1) / d);
  const cuota = (principal, months) => {
    const interest = halfUp(principal * RATE_BPS[months] * months, 120000);
    const base = ceilDiv(principal + interest + LEGAL, months);
    return ceilDiv(base, 5000) * 5000;
  };
  const update = () => {
    const digits = quoteInput.value.replace(/\D/g, "").slice(0, 7);
    const pesos = Number(digits);
    quoteInput.value = digits ? pesos.toLocaleString("en-US") : "";
    if (pesos < 1000) { out.down.textContent = out.m6.textContent = out.m12.textContent = "—"; return; }
    const price = pesos * 100;
    const down = halfUp(price * 3000, 10000);
    const principal = price - down;
    out.down.textContent = fmt(down);
    out.m6.textContent = fmt(cuota(principal, 6));
    out.m12.textContent = fmt(cuota(principal, 12));
  };
  quoteInput.addEventListener("input", update);
  update();
}
