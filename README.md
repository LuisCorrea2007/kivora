# KIVORA Market

Tienda online para Ecuador desarrollada con HTML, CSS y JavaScript, API Node.js/Express y PostgreSQL (Neon). Mantiene el frontend sin React y está desplegada en Render.

## Servicios

- Tienda: https://kivora-market-mnwc.onrender.com/
- Administración: https://kivora-market-mnwc.onrender.com/admin.html
- API: https://kivora-api-m9yl.onrender.com
- Salud de API: /api/health
- WhatsApp comercial configurado: +593 994 327 349

## Modelo de operación

KIVORA utiliza un flujo de dropshipping con confirmación humana antes de cobrar:

1. El cliente envía una solicitud de pedido; todavía no paga.
2. El operador confirma stock, costo y condiciones con el proveedor.
3. El operador cotiza el transporte y registra costo, transportista y plazo.
4. El sistema reserva las unidades confirmadas por 12 horas.
5. El operador comunica el total al cliente y verifica la transferencia directamente en la cuenta bancaria.
6. Al registrar el pago verificado, el sistema descuenta el stock reservado.
7. El operador registra transportista y guía antes de marcar el pedido como enviado.

No hay cobros automáticos. No se muestran productos salvo que el proveedor esté activo, acepte expresamente dropshipping, haya costo de abastecimiento, precio de venta superior al costo, stock mayor que cero confirmado en las últimas 24 horas, imagen/fuente y plazo de despacho. La publicación queda bloqueada por servidor si falta cualquiera de estos requisitos.

## Migración de base de datos

Al arrancar, la API ejecuta migraciones aditivas e idempotentes para incorporar los metadatos de proveedores, abastecimiento, stock reservado, cotizaciones de envío e historial de pedidos. Para una base nueva también se puede ejecutar:

- database/schema.sql
- database/seed.sql

El archivo seed.sql no inserta catálogos ni proveedores ficticios. La migración crea una configuración comercial vacía que se completa en Administración → Configuración.

## Variables de entorno de API
Para cotización logística Sendifico, crear una API key en https://app.sendifico.com/integrations y añadir `SENDIFICO_API_KEY` y `SENDIFICO_SENDER_TERRITORY_ID` como secretos/variables privadas en Render. El panel permite buscar territorios y consultar tarifas con medidas reales del paquete. La API de cotización no crea ni paga envíos; la creación de guías requiere dirección remitente guardada y saldo en la billetera Sendifico. No colocar la API key en el frontend ni en Git.

## Variables de entorno de API

- DATABASE_URL
- JWT_SECRET (mínimo 32 caracteres)
- ADMIN_EMAIL
- ADMIN_PASSWORD
- FRONTEND_ORIGIN (origen exacto de la tienda Render)
- COOKIE_SECURE=true
- DATABASE_SSL=true

Nunca guardar credenciales bancarias, tokens de proveedores, certificados SRI o secretos de pasarela en el frontend o en Git.

## Funciones incorporadas

- Catálogo público con estados vacíos y errores comprensibles.
- Seguimiento privado de pedidos por número y teléfono, sin exponer dirección ni correo.
- Búsqueda, categorías, orden por precio y persistencia local del carrito.
- Consentimiento en el envío de solicitud y campo honeypot anti-spam.
- Validación de servidor para disponibilidad, proveedores y productos publicables.
- Panel con métricas, administración de proveedores y productos, cálculo visible de margen.
- Cotización manual de envío y reserva de inventario con vencimiento.
- Verificación manual del abono, descuento de inventario y transiciones permitidas.
- Configuración administrativa de razón social, RUC, contacto y cuenta bancaria; los mensajes de cobro por WhatsApp se habilitan solo cuando banco, tipo de cuenta, número y titular están completos.
- Registro de eventos del pedido e ingreso de guía.
- SEO básico, sitemap.xml, robots.txt y mejoras responsive/accesibilidad.

## Integraciones aún no habilitadas

El código está preparado para un proceso manual seguro, pero las siguientes integraciones necesitan acuerdos, credenciales o información del titular y no se deben simular:

- Proveedores: contrato/aceptación de dropshipping, lista de precios, inventario y garantías.
- Couriers: Sendifico publica API de cotización y gestión multi-transportadora; para habilitarla se requiere una API key creada desde la cuenta comercial, dirección remitente guardada, wallet con saldo y datos de paquete/destino confirmados. No se compra ni paga ninguna guía sin autorización explícita.
- Dropshipping: Rocket dispone de alta de vendedores y flujo de integración oficial; requiere cuenta del negocio y consentimiento del titular. No automatizar el panel fuera de sus canales aprobados.
- Pagos: afiliación y claves oficiales de una pasarela compatible con Ecuador. Payphone Business exige alta comercial/RUC y credenciales propias; la transferencia sigue siendo manual hasta entonces.
- SRI: RUC, régimen tributario, firma electrónica y proveedor/implementación de facturación electrónica.
- Privacidad y términos: identidad legal del responsable, domicilio, finalidades, conservación, encargados, garantías, devoluciones y procedimiento de reclamos.

No aceptar pagos ni activar productos hasta completar las condiciones comerciales y legales. El plan gratuito de Render/Neon no ofrece SLA y puede suspender servicios por inactividad; para operación comercial continua hay que evaluar disponibilidad, respaldo y límites.

## Pruebas

Desde backend:

    npm install
    npm test

Los tests cubren validación de pedidos, privacidad, anti-spam, catálogo, proveedores, cotizaciones y guías. Las rutas de producción y transacciones de Neon deben probarse también con una base de pruebas antes de aceptar pedidos reales.

## Estructura

- frontend/: escaparate y panel administrativo.
- backend/: API Express, autenticación y pruebas.
- database/: esquema SQL y seed seguro.
- render.yaml: configuración de Render.
