# KIVORA Market

Starter de tienda y panel administrativo para Ecuador. HTML/CSS/JavaScript + Node.js/Express + PostgreSQL.

## Componentes
- `frontend/`: tienda pública, carrito, búsqueda, checkout, panel administrativo.
- `backend/`: API, sesión administrativa HttpOnly, validación Zod, operaciones de pedidos, productos y proveedores.
- `database/`: esquema y datos iniciales de demostración.
- `.github/workflows/pages.yml`: despliegue del frontend en GitHub Pages.

## Importante
Este starter no procesa pagos. Las transferencias se verifican manualmente. Los productos son datos de demostración y deben sustituirse por productos, precios, stock y proveedores confirmados. No contiene secretos ni datos bancarios.

## Desarrollo local
1. Crear PostgreSQL.
2. Ejecutar `database/schema.sql` y `database/seed.sql`.
3. Copiar `backend/.env.example` a `backend/.env` y completar variables.
4. En `backend/`: `npm install`, luego `npm run dev`.
5. Configurar `frontend/config.js` con la URL API y el número real de WhatsApp comercial.
6. Servir `frontend/` con un servidor estático local.

## Despliegue
GitHub Pages aloja únicamente el frontend estático. La API Node y PostgreSQL requieren servicios independientes. Configurar `DATABASE_URL`, `JWT_SECRET` (mínimo 32 caracteres aleatorios), `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `FRONTEND_ORIGIN` y `COOKIE_SECURE=true` en el hosting del backend. Usar HTTPS y backups de base de datos.

## Administración
Ruta: `admin.html`. El primer administrador se crea desde `ADMIN_EMAIL` y `ADMIN_PASSWORD` al iniciar el backend. Cambiar la contraseña antes de producción.

## WhatsApp
Configurar `whatsappNumber` en `frontend/config.js` con código internacional de Ecuador sin `+` (ej. `5939XXXXXXXX`). No subir secretos al repositorio.

## Pruebas
`cd backend && npm test`

## Pendiente antes de producción
- Probar integración con PostgreSQL real.
- Configurar proveedor/stock/logística verificados.
- Completar privacidad, términos, garantías y devoluciones con revisión legal.
- Configurar facturación tributaria aplicable.
- Añadir monitoreo, backups, CAPTCHA y pruebas end-to-end.
