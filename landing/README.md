# Web pública de KrediMax (kredimax.com.do)

Página para clientes, estática (HTML, CSS y JS sin compilar). La app de trabajo vive en `app.kredimax.com.do`.

- `index.html`, `styles.css`, `script.js` y `assets/`: la página.
- `vercel.json`: reenvía a `app.kredimax.com.do` lo que todavía se usa en `kredimax.com.do`:
  - `/api/*` y `/cliente/*` (app de clientes, que tiene `https://kredimax.com.do` fijo, y portal web de clientes), junto con `/_next/*` que esas páginas necesitan.
  - `/privacidad`, `/condiciones` y `/acerca`.
  - Las rutas de trabajo (`/login`, `/avisos`, `/cajas`…) redirigen a `app.kredimax.com.do`, para que los enlaces viejos sigan sirviendo.

Datos de contacto tomados del contrato y de `src/lib/portal/pay.ts`. Lo que falta está marcado con la clase `pendiente`.

Vista previa local: `npx serve landing` (o cualquier servidor estático). En Vercel va como proyecto aparte con raíz `landing/`.
