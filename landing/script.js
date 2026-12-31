// Menú móvil
const toggle = document.querySelector(".menu-toggle");
const menu = document.getElementById("menu");
if (toggle && menu) {
  toggle.addEventListener("click", () => {
    const open = menu.classList.toggle("open");
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Cerrar menú" : "Abrir menú");
  });
  menu.querySelectorAll("a").forEach((a) =>
    a.addEventListener("click", () => {
      menu.classList.remove("open");
      toggle.setAttribute("aria-expanded", "false");
    }),
  );
}

// Año del pie
const year = document.getElementById("year");
if (year) year.textContent = String(new Date().getFullYear());

// Aparición suave de las secciones
if ("IntersectionObserver" in window) {
  const targets = document.querySelectorAll(".section h2, .steps li, .req-list li, .card, .faq details, .cta-card");
  targets.forEach((el) => el.classList.add("reveal"));
  const io = new IntersectionObserver(
    (entries) => entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add("visible"); io.unobserve(e.target); }
    }),
    { rootMargin: "0px 0px -8% 0px" },
  );
  targets.forEach((el) => io.observe(el));
}
