(() => {
"use strict";
const api=((window.KIVORA_CONFIG||{}).apiBase||"").replace(/\/$/,"");
const wa=(window.KIVORA_CONFIG||{}).whatsappNumber||"593994327349";
const $=s=>document.querySelector(s);
const money=n=>new Intl.NumberFormat("es-EC",{style:"currency",currency:"USD"}).format(Number(n||0));
let suppliers=[],products=[],storeSettings={},paymentReady=false;
const esc=v=>String(v==null?"":v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const date=v=>{const d=new Date(v);return v&&!Number.isNaN(d.getTime())?d.toLocaleString("es-EC"):"—"};
function msg(t,error){$("#adminMsg").textContent=t||"";$("#adminMsg").classList.toggle("error",Boolean(error))}
async function request(path,options){const o=options||{};const r=await fetch(api+path,{...o,credentials:"include",cache:"no-store",headers:{"Content-Type":"application/json","Accept":"application/json",...(o.headers||{})}});const d=await r.json().catch(()=>({}));if(!r.ok){const detail=d.details&&d.details.fieldErrors?Object.values(d.details.fieldErrors).flat().join(" "):"";throw Error(detail||d.error||"Error de solicitud.")}return d}
function fill(form,obj){const d=obj||{};for(const f of form.elements){if(!f.name)continue;let v=d[f.name];const map={supplierId:"supplier_id",supplierSku:"supplier_sku",costPrice:"cost_price",imageUrl:"image_url",sourceUrl:"source_url",shippingDays:"shipping_days",providerType:"provider_type",fulfillmentMode:"fulfillment_mode",dropshipSupported:"dropship_supported",shippingPolicy:"shipping_policy",returnsPolicy:"returns_policy"};if(map[f.name])v=d[map[f.name]];if(f.name==="stockConfirmed")v=d.sourcing_status==="confirmed";if(f.type==="checkbox")f.checked=Boolean(v);else f.value=v==null?"":String(v)}if(form.id==="productForm")populateSuppliers(d.supplier_id)}
function populateSuppliers(selected){const s=$("#productForm").elements.supplierId;const current=selected==null?s.value:String(selected);s.innerHTML='<option value="">Seleccionar proveedor</option>'+suppliers.map(x=>'<option value="'+Number(x.id)+'">'+esc(x.name)+" · "+esc(x.status)+"</option>").join("");s.value=current}
async function refresh(){try{const v=await Promise.all([request("/admin/summary"),request("/admin/orders"),request("/admin/products"),request("/admin/suppliers"),request("/admin/settings")]);const summary=v[0],orders=v[1].items||[];products=v[2].items||[];suppliers=v[3].items||[];storeSettings=v[4].settings||{};paymentReady=Boolean(v[4].paymentReady);fill($("#settingsForm"),storeSettings);$("#paymentSetupStatus").textContent=paymentReady?"Cuenta bancaria configurada. Verifica que pertenece al titular del negocio y que está autorizada para recibir pagos.":"Los datos bancarios aún no están completos; el panel no mostrará instrucciones de transferencia al cliente.";const r=summary.readiness||{};$("#stats").innerHTML=[["Pedidos",summary.orders],["Pendientes",summary.pending],["Pagos por verificar",summary.paymentsToVerify],["Ventas entregadas",money(summary.deliveredRevenue)]].map(x=>'<div class="stat"><span>'+esc(x[0])+'</span><b>'+esc(x[1])+"</b></div>").join("");$("#readiness").innerHTML=[["Productos publicados",r.activeProducts||0],["Borradores",r.draftProducts||0],["Proveedores activos",r.activeSuppliers||0],["Prospectos",r.supplierProspects||0]].map(x=>'<div class="readiness-item"><span>'+esc(x[0])+'</span><b>'+esc(x[1])+"</b></div>").join("");renderOrders(orders);renderProducts(products);renderSuppliers(suppliers);populateSuppliers();msg("Datos actualizados.",false)}catch(e){msg(e.message,true)}}
function statusControl(o){const next={pending:["stock_confirmed","cancelled","incident"],stock_confirmed:["cancelled","incident"],awaiting_payment:["cancelled","incident"],paid:["processing","incident"],processing:["shipped","incident"],shipped:["delivered","incident"],incident:["processing","shipped","delivered","cancelled"]}[o.status]||[];if(!next.length)return"";return'<div class="status-change"><select data-status="'+Number(o.id)+'">'+next.map(s=>'<option value="'+s+'">'+s+"</option>").join("")+'</select><button type="button" data-save-status="'+Number(o.id)+'">Actualizar</button></div>'}
function quoteForm(o){
  if(!["pending","stock_confirmed"].includes(o.status)||o.quote_confirmed)return"";
  const id=Number(o.id);
  return '<form class="compact-form" data-quote-form="'+id+'">'+
    '<b>Cotizar y reservar (12 horas)</b>'+
    '<div class="sendifico-panel"><b>Consultar tarifas Sendifico</b>'+
      '<p>Solo consulta precios; no crea ni paga una guía. Requiere API key y territorio de origen configurados en Render.</p>'+
      '<label>Buscar destino<input type="search" maxlength="100" data-territory-search="'+id+'" placeholder="Guayaquil, Quito, parroquia…"></label>'+
      '<button type="button" class="secondary" data-find-territories="'+id+'">Buscar territorio</button>'+
      '<label>Parroquia / territorio<select data-sendifico-destination="'+id+'"><option value="">Selecciona el territorio exacto</option></select></label>'+
      '<div class="parcel-grid">'+
        '<label>Peso kg<input data-parcel-weight="'+id+'" type="number" min="1" max="100" step="0.1" value="1.5"></label>'+
        '<label>Largo cm<input data-parcel-length="'+id+'" type="number" min="1" max="300" value="30"></label>'+
        '<label>Ancho cm<input data-parcel-width="'+id+'" type="number" min="1" max="300" value="20"></label>'+
        '<label>Alto cm<input data-parcel-height="'+id+'" type="number" min="1" max="300" value="10"></label>'+
      '</div>'+
      '<button type="button" data-get-sendifico-rates="'+id+'">Consultar tarifas oficiales</button>'+
      '<div class="sendifico-rates" data-sendifico-rates="'+id+'"></div>'+
    '</div>'+
    '<label>Envío USD<input name="shippingCost" type="number" min="0" max="1000" step="0.01" required></label>'+
    '<label>Transportista / modalidad<input name="carrier" maxlength="120" required placeholder="Selecciona una tarifa o ingresa una cotización manual"></label>'+
    '<label>Entrega en días<input name="deliveryDays" type="number" min="1" max="90" required></label>'+
    '<label>Nota<textarea name="note" maxlength="500"></textarea></label>'+
    '<button type="submit">Confirmar total y reservar</button></form>';
}
function waLink(o){let text="Hola "+(o.customer_name||"")+". KIVORA confirma tu pedido "+o.order_number+". Subtotal: "+money(o.subtotal)+". Envío: "+money(o.shipping_cost)+". Total: "+money(o.total)+". Transportista: "+(o.shipping_carrier||"por coordinar")+". Plazo: "+(o.shipping_estimate_days||"por confirmar")+" días.";if(paymentReady){text+=" Datos para transferencia: "+storeSettings.bankName+", cuenta "+(storeSettings.accountType==="savings"?"de ahorros":storeSettings.accountType==="checking"?"corriente":"")+", número "+storeSettings.accountNumber+", titular "+storeSettings.accountHolder+".";if(storeSettings.ruc)text+=" RUC: "+storeSettings.ruc+".";if(storeSettings.paymentNote)text+=" "+storeSettings.paymentNote;text+=" Envía el comprobante indicando el número de pedido."}else{text+=" Los datos de pago se compartirán cuando KIVORA configure su cuenta bancaria oficial."}return"https://wa.me/"+encodeURIComponent(wa)+"?text="+encodeURIComponent(text)}
function renderOrders(items){$("#ordersBody").innerHTML=items.map(o=>{const names=(o.items||[]).map(x=>esc(x.name)+" × "+Number(x.quantity)).join("<br>");const quote=o.quote_confirmed?"Envío "+money(o.shipping_cost)+" · "+esc(o.shipping_carrier)+" · "+esc(o.shipping_estimate_days||"—")+" días":"Pendiente de cotización";let actions="";if(o.status==="awaiting_payment"&&o.quote_confirmed&&o.payment_status!=="verified")actions+='<p class="action-note">Reserva hasta: '+esc(date(o.reservation_expires_at))+'</p><button type="button" data-paid="'+Number(o.id)+'">Verificar transferencia</button>'+(paymentReady?'<a class="small-link" href="'+waLink(o)+'" target="_blank" rel="noopener">Enviar total e instrucciones por WhatsApp</a>':'<p class="action-note">Configura la cuenta bancaria en la pestaña Configuración antes de enviar las instrucciones de pago.</p>');if(["paid","processing","shipped"].includes(o.status))actions+='<form class="compact-form" data-shipping-form="'+Number(o.id)+'"><b>Transportista y guía</b><label>Transportista<input name="carrier" maxlength="120" required value="'+esc(o.shipping_carrier||"")+'"></label><label>Número de guía<input name="trackingNumber" maxlength="120" required value="'+esc(o.tracking_number||"")+'"></label><button type="submit">Guardar guía</button></form>';actions+=statusControl(o)+'<button class="secondary" type="button" data-events="'+Number(o.id)+'">Historial</button>';return'<tr><td><b>'+esc(o.order_number)+'</b><br><small>'+esc(date(o.created_at))+'</small></td><td>'+esc(o.customer_name)+'<br>'+esc(o.phone)+'<br>'+esc(o.email)+'<br>'+esc(o.city)+'<br>'+esc(o.address)+'</td><td>'+(names||"—")+'</td><td><b>'+money(o.total)+'</b><br>Subtotal '+money(o.subtotal)+'<br>'+quote+(o.tracking_number?"<br>Guía: "+esc(o.tracking_number):"")+'</td><td><span class="status">'+esc(o.status)+'</span><br>Pago: '+esc(o.payment_status)+'<br>Stock reservado: '+(o.stock_reserved?"Sí":"No")+'</td><td>'+quoteForm(o)+actions+"</td></tr>"}).join("")||'<tr><td colspan="6">Todavía no hay solicitudes de pedido.</td></tr>'}
function renderProducts(items){$("#productsBody").innerHTML=items.map(p=>{const margin=p.cost_price==null?"—":(Number(p.price)>0?((Number(p.price)-Number(p.cost_price))/Number(p.price)*100).toFixed(1)+"%":"—");return"<tr><td><b>"+esc(p.name)+"</b><br><small>"+esc(p.category)+"</small></td><td>"+esc(p.supplier_name||"Sin asignar")+"<br><small>"+esc(p.supplier_status||"—")+"</small></td><td>"+money(p.price)+"<br><small>Margen "+esc(margin)+"</small></td><td>"+(p.cost_price==null?"—":money(p.cost_price))+"</td><td>"+Number(p.stock||0)+" / "+Number(p.reserved_stock||0)+"</td><td>"+(p.active?"Publicado":"Borrador")+"<br><small>"+esc(p.sourcing_status||"unverified")+"</small></td><td><button type=\"button\" data-edit-product=\""+Number(p.id)+"\">Editar</button></td></tr>"}).join("")||'<tr><td colspan="7">No hay productos registrados.</td></tr>'}
function renderSuppliers(items){$("#suppliersBody").innerHTML=items.map(s=>"<tr><td><b>"+esc(s.name)+"</b><br><small>"+esc(s.contact||"")+" · "+esc(s.phone||"")+"</small>"+(s.website?'<br><a href="'+esc(s.website)+'" target="_blank" rel="noopener">Sitio oficial</a>':"")+"</td><td>"+esc(s.provider_type||"local")+"<br><small>"+esc(s.fulfillment_mode||"manual")+"</small></td><td>"+(s.dropship_supported?"Confirmado":"No confirmado")+"</td><td>"+esc(s.shipping_policy||"Sin documentar")+"<br><small>"+esc(s.returns_policy||"Devoluciones sin documentar")+"</small></td><td>"+esc(s.status)+'</td><td><button type="button" data-edit-supplier="'+Number(s.id)+'">Editar</button></td></tr>').join("")||'<tr><td colspan="6">No hay proveedores registrados.</td></tr>'}
async function init(){try{await request("/admin/me");$("#login").hidden=true;$("#dashboard").hidden=false;$("#logout").hidden=false;refresh()}catch(_){$("#login").hidden=false}}
$("#loginForm").addEventListener("submit",async e=>{e.preventDefault();try{await request("/admin/login",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.currentTarget)))});$("#login").hidden=true;$("#dashboard").hidden=false;$("#logout").hidden=false;refresh()}catch(err){$("#loginMsg").textContent=err.message}});
$("#logout").addEventListener("click",async()=>{try{await request("/admin/logout",{method:"POST"})}finally{location.reload()}});
$("#refresh").addEventListener("click",refresh);

$("#settingsForm").addEventListener("submit",async e=>{
  e.preventDefault();
  const d=Object.fromEntries(new FormData(e.currentTarget));
  try{
    const result=await request("/admin/settings",{method:"PUT",body:JSON.stringify(d)});
    storeSettings=result.settings||{};
    paymentReady=Boolean(result.paymentReady);
    $("#paymentSetupStatus").textContent=paymentReady
      ?"Cuenta bancaria configurada. Verifica que pertenece al titular del negocio y que está autorizada para recibir pagos."
      :"Datos guardados. Completa banco, tipo, número y titular para habilitar los mensajes de transferencia.";
    await refresh();
    msg("Configuración comercial guardada.",false);
  }catch(err){msg(err.message,true)}
});

document.querySelectorAll("[data-tab]").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll("[data-tab]").forEach(x=>x.classList.toggle("active",x===b));["orders","products","suppliers","settings"].forEach(t=>$("#"+t+"Tab").hidden=t!==b.dataset.tab)}));
$("#newProduct").addEventListener("click",()=>{fill($("#productForm"),{active:false,featured:false,stockConfirmed:false,stock:0,shippingDays:0,emoji:"✦"});$("#productForm").hidden=false;$("#productForm").scrollIntoView({behavior:"smooth",block:"start"})});
$("#cancelProduct").addEventListener("click",()=>$("#productForm").hidden=true);
$("#productForm").addEventListener("submit",async e=>{e.preventDefault();const f=e.currentTarget,d=Object.fromEntries(new FormData(f));d.active=f.elements.active.checked;d.featured=f.elements.featured.checked;d.stockConfirmed=f.elements.stockConfirmed.checked;d.price=Number(d.price);d.stock=Number(d.stock);d.shippingDays=Number(d.shippingDays||0);d.costPrice=d.costPrice===""?null:Number(d.costPrice);d.supplierId=d.supplierId===""?null:Number(d.supplierId);try{if(d.id)await request("/admin/products/"+encodeURIComponent(d.id),{method:"PUT",body:JSON.stringify(d)});else await request("/admin/products",{method:"POST",body:JSON.stringify(d)});f.hidden=true;await refresh();msg("Producto guardado. La publicación exige todas las verificaciones comerciales.",false)}catch(err){msg(err.message,true)}});
$("#newSupplier").addEventListener("click",()=>{fill($("#supplierForm"),{status:"prospect",providerType:"local",fulfillmentMode:"manual",dropshipSupported:false});$("#supplierForm").hidden=false;$("#supplierForm").scrollIntoView({behavior:"smooth",block:"start"})});
$("#cancelSupplier").addEventListener("click",()=>$("#supplierForm").hidden=true);
$("#supplierForm").addEventListener("submit",async e=>{e.preventDefault();const f=e.currentTarget,d=Object.fromEntries(new FormData(f));d.dropshipSupported=f.elements.dropshipSupported.checked;try{if(d.id)await request("/admin/suppliers/"+encodeURIComponent(d.id),{method:"PUT",body:JSON.stringify(d)});else await request("/admin/suppliers",{method:"POST",body:JSON.stringify(d)});f.hidden=true;await refresh();msg("Proveedor guardado. Solo los proveedores activos con dropshipping confirmado podrán abastecer el catálogo.",false)}catch(err){msg(err.message,true)}});
document.addEventListener("submit",async e=>{const q=e.target.closest("[data-quote-form]");if(q){e.preventDefault();const d=Object.fromEntries(new FormData(q));d.shippingCost=Number(d.shippingCost);d.deliveryDays=Number(d.deliveryDays);try{await request("/admin/orders/"+q.dataset.quoteForm+"/quote",{method:"PATCH",body:JSON.stringify(d)});await refresh();msg("Cotización guardada y stock reservado por 12 horas. Comunica el total al cliente antes del pago.",false)}catch(err){msg(err.message,true)}}const s=e.target.closest("[data-shipping-form]");if(s){e.preventDefault();try{await request("/admin/orders/"+s.dataset.shippingForm+"/shipping",{method:"PATCH",body:JSON.stringify(Object.fromEntries(new FormData(s)))});await refresh();msg("Transportista y guía guardados.",false)}catch(err){msg(err.message,true)}}});
document.addEventListener("click",async e=>{try{
const findTerritories=e.target.closest("[data-find-territories]");
if(findTerritories){
  const id=findTerritories.dataset.findTerritories;
  const search=document.querySelector('[data-territory-search="'+id+'"]').value.trim();
  const destination=document.querySelector('[data-sendifico-destination="'+id+'"]');
  if(search.length<2)throw Error("Escribe al menos dos letras para buscar el territorio.");
  const found=await request("/admin/shipping/territories?search="+encodeURIComponent(search));
  destination.innerHTML='<option value="">Selecciona el territorio exacto</option>'+(found.items||[]).map(item=>'<option value="'+esc(item.territoryBaseId)+'">'+esc(item.label)+'</option>').join("");
  msg((found.items||[]).length?"Selecciona la parroquia exacta devuelta por Sendifico.":"No se encontraron territorios para esa búsqueda.",false);
}
const sendificoRates=e.target.closest("[data-get-sendifico-rates]");
if(sendificoRates){
  const id=sendificoRates.dataset.getSendificoRates;
  const destination=document.querySelector('[data-sendifico-destination="'+id+'"]').value;
  const data={
    destinationTerritoryId:destination,
    weight:Number(document.querySelector('[data-parcel-weight="'+id+'"]').value),
    length:Number(document.querySelector('[data-parcel-length="'+id+'"]').value),
    width:Number(document.querySelector('[data-parcel-width="'+id+'"]').value),
    height:Number(document.querySelector('[data-parcel-height="'+id+'"]').value)
  };
  const resultNode=document.querySelector('[data-sendifico-rates="'+id+'"]');
  resultNode.textContent="Consultando transportistas…";
  const result=await request("/admin/orders/"+id+"/shipping/quotes",{method:"POST",body:JSON.stringify(data)});
  resultNode.innerHTML=(result.items||[]).map(rate=>'<button type="button" class="rate-option" data-select-sendifico-rate="'+id+'" data-rate-cost="'+Number(rate.shippingCost)+'" data-rate-carrier="'+esc(rate.carrier)+'" data-rate-days="'+Number(rate.deliveryDays)+'">'+esc(rate.carrier)+' · '+money(rate.shippingCost)+' · '+Number(rate.deliveryDays)+' días</button>').join("")||'<p class="action-note">Sendifico no devolvió tarifas disponibles para este paquete y destino.</p>';
  msg("Tarifas recibidas. Selecciona una para copiarla al formulario; todavía no se ha comprado ninguna guía.",false);
}
const selectRate=e.target.closest("[data-select-sendifico-rate]");
if(selectRate){
  const id=selectRate.dataset.selectSendificoRate;
  const form=document.querySelector('[data-quote-form="'+id+'"]');
  form.elements.shippingCost.value=Number(selectRate.dataset.rateCost).toFixed(2);
  form.elements.carrier.value=selectRate.dataset.rateCarrier;
  form.elements.deliveryDays.value=Number(selectRate.dataset.rateDays);
  msg("Tarifa copiada. Revisa los datos y confirma el total para reservar el stock.",false);
}
const paid=e.target.closest("[data-paid]");if(paid){if(!confirm("Confirma que revisaste el movimiento en la cuenta bancaria del negocio y coincide exactamente con este pedido. ¿Marcar pago verificado?"))return;await request("/admin/orders/"+paid.dataset.paid+"/payment",{method:"PATCH",body:JSON.stringify({paymentStatus:"verified"})});await refresh();msg("Pago verificado manualmente e inventario descontado.",false)}const save=e.target.closest("[data-save-status]");if(save){const id=save.dataset.saveStatus;const status=document.querySelector('[data-status="'+id+'"]').value;await request("/admin/orders/"+id+"/status",{method:"PATCH",body:JSON.stringify({status})});await refresh()}const ep=e.target.closest("[data-edit-product]");if(ep){fill($("#productForm"),products.find(x=>Number(x.id)===Number(ep.dataset.editProduct))||{});$("#productForm").hidden=false;$("#productForm").scrollIntoView({behavior:"smooth",block:"start"})}const es=e.target.closest("[data-edit-supplier]");if(es){fill($("#supplierForm"),suppliers.find(x=>Number(x.id)===Number(es.dataset.editSupplier))||{});$("#supplierForm").hidden=false;$("#supplierForm").scrollIntoView({behavior:"smooth",block:"start"})}const events=e.target.closest("[data-events]");if(events){const d=await request("/admin/orders/"+events.dataset.events+"/events");alert((d.items||[]).map(x=>date(x.created_at)+" · "+x.event_type+" · "+JSON.stringify(x.metadata)).join("\n")||"Sin historial")}}catch(err){msg(err.message,true)}});
init();
})();