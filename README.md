# KIVORA Market

Tienda online para Ecuador con frontend HTML/CSS/JavaScript, API Node.js/Express y PostgreSQL (Neon). Sin React y sin dominio propio: Render asigna subdominios gratuitos.

## Funciones
- Catálogo, búsqueda, categorías y carrito.
- Solicitudes de pedido con validación de servidor.
- Panel administrativo protegido por JWT en cookie HttpOnly.
- Gestión de productos, proveedores, pedidos y verificación manual de pagos.
- WhatsApp comercial: +593 994 327 349.

## Límites actuales
- No cobra tarjetas ni procesa pagos automáticos.
- La transferencia se verifica manualmente en la banca del comercio.
- No incluye facturación electrónica SRI ni integración logística.
- Los proveedores son prospectos; sus condiciones, stock, despacho, garantías y precios deben verificarse antes de publicar productos.
- No se activan productos con precios/stock sin confirmar.

## Estructura
- frontend/: sitio estático.
- backend/: API Express.
- database/schema.sql y database/seed.sql: esquema y datos de demostración.
- render.yaml: servicios Render.

## Variables de API
DATABASE_URL, JWT_SECRET (mínimo 32 caracteres), ADMIN_EMAIL, ADMIN_PASSWORD, FRONTEND_ORIGIN, COOKIE_SECURE=true, DATABASE_SSL=true.

## Despliegue
El Blueprint de Render crea:
- kivora-api: servicio Node en backend/.
- kivora-market: sitio estático en frontend/.
Render asigna URLs onrender.com. Neon aloja PostgreSQL.

El plan gratuito puede suspender el servicio API por inactividad, tiene límites de uso y no ofrece SLA. Para una tienda con ventas reales se recomienda plan de pago, copias de seguridad, monitoreo y pruebas de carga.

## Desarrollo local
1. Crear PostgreSQL.
2. Ejecutar database/schema.sql y database/seed.sql.
3. Copiar backend/.env.example a backend/.env y configurar secretos.
4. En backend/: npm install && npm test && npm start.
5. Servir frontend/ mediante servidor HTTP estático.

Nunca subir secretos, claves bancarias ni datos de clientes al repositorio.
