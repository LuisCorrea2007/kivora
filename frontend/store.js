(() => {
  "use strict";
  const cfg = window.KIVORA_CONFIG || {};
  const api = (cfg.apiBase || "").replace(/\/$/, "");
  const $ = selector => document.querySelector(selector);
  const money = value => new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" }).format(Number(value || 0));
  const cartKey = "kivora_cart_v2";
  let products = [];
  let cart = readCart();
  let filter = "Todos";
  let loadFailed = false;

  function readCart() {
    try {
      const value = JSON.parse(localStorage.getItem(cartKey) || "{}");
      return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    } catch (_) { return {}; }
  }
  function saveCart() {
    try { localStorage.setItem(cartKey, JSON.stringify(cart)); } catch (_) {}
  }
  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[char]));
  }
  function stockOf(product) { return Math.max(0, Number(product.stock || 0)); }
  function pruneCart() {
    const allowed = new Set(products.map(product => String(product.id)));
    Object.keys(cart).forEach(id => {
      const product = products.find(item => String(item.id) === id);
      if (!allowed.has(id) || !product || stockOf(product) <= 0) delete cart[id];
      else cart[id] = Math.min(Math.max(1, Number(cart[id] || 1)), stockOf(product));
    });
    saveCart();
  }
  async function load() {
    const status = $("#catalogStatus");
    status.textContent = "Actualizando disponibilidad…";
    try {
      if (!api) throw new Error("La tienda no tiene configurada su API.");
      const response = await fetch(api + "/products", { cache: "no-store", headers: { "Accept": "application/json" } });
      if (!response.ok) throw new Error("No se pudo consultar el catálogo.");
      const data = await response.json();
      products = Array.isArray(data.items) ? data.items : [];
      loadFailed = false;
      pruneCart();
      status.hidden = products.length > 0;
      status.textContent = products.length ? "" : "Estamos validando nuestros primeros artículos con proveedores locales. El catálogo se publicará cuando precios, stock y despacho estén confirmados. Escríbenos para resolver dudas.";
    } catch (error) {
      products = [];
      loadFailed = true;
      status.hidden = false;
      status.textContent = "No pudimos actualizar el catálogo en este momento. Intenta nuevamente o consulta por WhatsApp.";
    }
    renderCategories();
    renderProducts();
    renderCart();
  }
  function renderCategories() {
    const categories = ["Todos", ...new Set(products.map(product => product.category).filter(Boolean))];
    $("#categories").innerHTML = categories.map(category =>
      '<button type="button" data-cat="' + esc(category) + '" class="' + (category === filter ? "active" : "") + '">' + esc(category) + "</button>"
    ).join("");
  }
  function renderProducts() {
    const query = $("#search").value.trim().toLocaleLowerCase("es");
    const sort = $("#sort").value;
    let list = products.filter(product =>
      (filter === "Todos" || product.category === filter) &&
      (String(product.name + " " + product.category + " " + (product.description || "")).toLocaleLowerCase("es").includes(query))
    );
    if (sort === "price-asc") list.sort((a, b) => Number(a.price) - Number(b.price));
    if (sort === "price-desc") list.sort((a, b) => Number(b.price) - Number(a.price));
    if (sort === "name") list.sort((a, b) => String(a.name).localeCompare(String(b.name), "es"));
    if (sort === "featured") list.sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
    const container = $("#products");
    if (!list.length) {
      container.innerHTML = products.length ? '<p class="empty-inline">No hay resultados para esa búsqueda. Prueba otra palabra o categoría.</p>' : "";
      return;
    }
    container.innerHTML = list.map(product => {
      const image = /^https?:\/\//i.test(String(product.image_url || "")) ?
        '<img src="' + esc(product.image_url) + '" alt="' + esc(product.name) + '" loading="lazy" decoding="async">' :
        '<span class="product-emoji" aria-hidden="true">' + esc(product.emoji || "✦") + "</span>";
      const days = Number(product.shipping_days || 0);
      return '<article class="product">' +
        '<div class="visual">' + image + '<small>Stock confirmado</small></div>' +
        '<div class="pbody"><span class="cat">' + esc(product.category) + '</span>' +
        '<h3>' + esc(product.name) + '</h3><p>' + esc(product.description || "Artículo seleccionado por KIVORA.") + '</p>' +
        '<div class="product-meta"><span>' + stockOf(product) + ' disponibles</span>' +
        (days ? '<span>Despacho estimado: ' + days + ' días</span>' : "") + '</div>' +
        '<div class="price">' + money(product.price) + ' <small>USD</small></div>' +
        '<button class="add" type="button" data-add="' + Number(product.id) + '">Agregar al carrito</button></div></article>';
    }).join("");
  }
  function cartRows() {
    return Object.entries(cart).map(([id, quantity]) => ({
      product: products.find(product => String(product.id) === id),
      id,
      quantity: Number(quantity)
    })).filter(row => row.product && row.quantity > 0);
  }
  function renderCart() {
    const rows = cartRows();
    const count = rows.reduce((sum, row) => sum + row.quantity, 0);
    $("#cartCount").textContent = String(count);
    $("#cartLines").innerHTML = rows.map(row =>
      '<div class="cartline"><div><b>' + esc(row.product.name) + '</b><br>' +
      money(row.product.price) + ' c/u</div><div class="qty">' +
      '<button type="button" data-dec="' + row.id + '" aria-label="Quitar una unidad">−</button> ' +
      row.quantity + ' <button type="button" data-inc="' + row.id + '" aria-label="Agregar una unidad">+</button></div></div>'
    ).join("");
    const total = rows.reduce((sum, row) => sum + Number(row.product.price) * row.quantity, 0);
    $("#subtotal").textContent = money(total);
    $("#cartEmpty").hidden = rows.length > 0;
    $("#checkout").hidden = rows.length === 0;
  }
  function addProduct(id) {
    const product = products.find(item => String(item.id) === String(id));
    if (!product) return;
    const next = Number(cart[id] || 0) + 1;
    if (next > stockOf(product)) {
      $("#orderResult").textContent = "No puedes agregar más unidades que las disponibles.";
      openCart();
      return;
    }
    cart[id] = next;
    saveCart();
    renderCart();
    $("#orderResult").textContent = "Artículo agregado al carrito.";
  }
  function openCart() {
    $("#cartModal").classList.add("show");
    $("#cartModal").setAttribute("aria-hidden", "false");
    $("#cartTitle").focus();
  }
  function closeCart() {
    $("#cartModal").classList.remove("show");
    $("#cartModal").setAttribute("aria-hidden", "true");
    $("#cartOpen").focus();
  }

  document.addEventListener("click", event => {
    const add = event.target.closest("[data-add]");
    if (add) addProduct(add.dataset.add);
    const inc = event.target.closest("[data-inc]");
    if (inc) addProduct(inc.dataset.inc);
    const dec = event.target.closest("[data-dec]");
    if (dec) {
      const id = dec.dataset.dec;
      cart[id] = Math.max(0, Number(cart[id] || 0) - 1);
      if (!cart[id]) delete cart[id];
      saveCart();
      renderCart();
    }
    const category = event.target.closest("[data-cat]");
    if (category) {
      filter = category.dataset.cat;
      renderCategories();
      renderProducts();
    }
  });

  $("#trackForm").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    const result = $("#trackingResult");
    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    button.textContent = "Consultando…";
    result.textContent = "";
    try {
      if (!api) throw new Error("El servicio de seguimiento no está configurado.");
      const response = await fetch(api + "/orders/track", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify(data),
        cache: "no-store"
      });
      const order = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(order.error || "No pudimos consultar el pedido.");
      const states = {
        pending: "Pendiente de revisión",
        stock_confirmed: "Disponibilidad confirmada",
        awaiting_payment: "Esperando pago",
        paid: "Pago recibido",
        processing: "En preparación",
        shipped: "En camino",
        delivered: "Entregado",
        cancelled: "Cancelado",
        incident: "En revisión por incidencia"
      };
      const payment = order.paymentStatus === "verified" ? "Pago confirmado" : "Pago pendiente de confirmación";
      const items = (order.items || []).map(item => "<li>" + esc(item.name) + " × " + Number(item.quantity) + "</li>").join("");
      result.innerHTML = '<article class="tracking-card"><div><small>Pedido</small><b>' + esc(order.orderNumber) +
        '</b></div><div><small>Estado</small><b>' + esc(states[order.status] || order.status) +
        '</b></div><div><small>Pago</small><b>' + esc(payment) +
        '</b></div><div><small>Total confirmado</small><b>' + (order.quoteConfirmed ? money(order.total) : "Pendiente de cotización") +
        '</b></div><div><small>Envío</small><b>' + (order.quoteConfirmed ? money(order.shippingCost) : "Pendiente") +
        '</b></div><div><small>Transportista</small><b>' + (order.shippingCarrier ? esc(order.shippingCarrier) : "Por confirmar") +
        '</b></div>' + (order.shippingEstimateDays ? '<p>Entrega estimada: ' + Number(order.shippingEstimateDays) + ' días</p>' : "") +
        (order.trackingNumber ? '<p>Número de guía: <b>' + esc(order.trackingNumber) + '</b></p>' : "") +
        '<div class="tracking-items"><small>Artículos</small><ul>' + items + '</ul></div></article>';
    } catch (error) {
      result.textContent = error.message;
    } finally {
      button.disabled = false;
      button.textContent = "Consultar estado";
    }
  });

  $("#search").addEventListener("input", renderProducts);
  $("#sort").addEventListener("change", renderProducts);
  $("#cartOpen").addEventListener("click", openCart);
  $("#cartClose").addEventListener("click", closeCart);
  $("#cartModal").addEventListener("click", event => {
    if (event.target.id === "cartModal") closeCart();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && $("#cartModal").classList.contains("show")) closeCart();
  });

  $("#orderForm").addEventListener("submit", async event => {
    event.preventDefault();
    const rows = cartRows();
    if (!rows.length) return;
    if (loadFailed) {
      $("#orderResult").textContent = "No podemos enviar el pedido hasta recuperar el catálogo.";
      return;
    }
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    data.privacyAccepted = form.elements.privacyAccepted.checked;
    data.items = rows.map(row => ({ productId: Number(row.id), quantity: row.quantity }));
    const button = event.submitter;
    button.disabled = true;
    button.textContent = "Enviando solicitud…";
    $("#orderResult").textContent = "";
    try {
      const response = await fetch(api + "/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify(data)
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "No se pudo registrar la solicitud.");
      cart = {};
      saveCart();
      renderCart();
      form.reset();
      const orderNumber = esc(result.orderNumber || "registrado");
      const phone = cfg.whatsappNumber || "593994327349";
      const text = encodeURIComponent("Hola KIVORA. Envié la solicitud " + (result.orderNumber || "") + ". Quedo pendiente de confirmación de stock, envío y total.");
      $("#orderResult").innerHTML = '<p class="success-message">Solicitud recibida. Número de pedido: <b>' + orderNumber + '</b>. Todavía no se ha realizado ningún cobro. KIVORA confirmará stock, envío y total.</p>' +
        '<a class="btn dark full" href="https://wa.me/' + esc(phone) + '?text=' + text + '" target="_blank" rel="noopener noreferrer">Continuar por WhatsApp</a>';
    } catch (error) {
      $("#orderResult").textContent = error.message + " Puedes contactar a KIVORA por WhatsApp.";
    } finally {
      button.disabled = false;
      button.textContent = "Enviar solicitud de pedido";
    }
  });

  $("#year").textContent = String(new Date().getFullYear());
  const whatsapp = cfg.whatsappNumber || "593994327349";
  $("#waLink").href = "https://wa.me/" + encodeURIComponent(whatsapp);
  load();
})();