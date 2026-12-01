# KIVORA Market — Ecuador

## Estado de repositorio
Este branch contiene únicamente el bootstrap inicial y documentación de planificación. El paquete fuente completo de la primera versión se mantiene en el ZIP de entrega de esta conversación; todavía no se ha integrado en GitHub ni desplegado.

## Decisiones técnicas
- Frontend estático: Render Static Site gratuito, con URL `onrender.com`.
- API: Node.js + Express en Render Free.
- Base de datos: Neon PostgreSQL Free.
- Código: GitHub.
- WhatsApp comercial: se configurará en el frontend como `593994327349`; no se publica ningún secreto.

GitHub Pages no se utilizará como alojamiento de la tienda: sus condiciones excluyen sitios comerciales/e-commerce como servicio de hosting gratuito.

## Estado operativo
- Base de datos Neon `kivora-market` creada en región AWS us-east-2.
- Tablas `admin_users`, `products`, `suppliers` y `orders` creadas.
- Proveedores cargados como prospectos, no como acuerdos confirmados.
- Productos iniciales guardados como borradores inactivos hasta validar precio, stock, proveedor, garantía y despacho.
- API y tienda aún pendientes de publicación.

## Antes de vender
Confirmar dropshipping real con cada proveedor; validar stock, despacho directo al cliente, tracking, devoluciones y garantías. Confirmar el total con envío antes de enviar datos bancarios. Completar privacidad, términos, garantías y obligaciones tributarias.
