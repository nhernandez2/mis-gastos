/* Mis Gastos — PWA con Ionic. Los datos viven solo en este dispositivo (localStorage). */
(() => {
  'use strict';

  const CLAVE = 'misgastos.v1';
  const COLORES = ['#1f9a66', '#ec7334', '#66b33f', '#337ad9', '#8c59d9', '#4d52b3', '#e64d80', '#1a9ead', '#9e7350', '#80858f'];
  const ICONOS = ['cart', 'restaurant', 'nutrition', 'home', 'gift', 'car', 'speedometer', 'medkit', 'balloon', 'paw', 'tv', 'pricetag',
    'cafe', 'bag-handle', 'shirt', 'game-controller', 'heart', 'fast-food', 'bus', 'school', 'fitness', 'flash', 'water', 'receipt'];
  const LOCALE = 'es-CL';

  // ---------- utilidades ----------
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clp = (n) => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString(LOCALE);
  const soloDigitos = (t) => parseInt(String(t).replace(/\D/g, '').slice(0, 12) || '0', 10);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad2 = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const desdeYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const hoy = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  const mayus = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const icono = (nombre) => `<ion-icon name="${esc(nombre)}" aria-hidden="true"></ion-icon>`;
  const cuadro = (cat, tam = '') =>
    `<div class="icono-cat ${tam}" style="--c:${cat ? esc(cat.color) : '#80858f'}">${icono(cat ? cat.icono : 'pricetag')}</div>`;

  function enlazarMonto(input, onCambio) {
    input.addEventListener('input', () => {
      const v = soloDigitos(input.value);
      input.value = v ? clp(v) : '';
      onCambio && onCambio(v);
    });
  }
  const leerMonto = (input) => soloDigitos(input.value);
  const ponerMonto = (input, v) => { input.value = v ? clp(v) : ''; };

  // ---------- periodo (el "mes" parte el día que llega el sueldo) ----------
  function pagoEnMes(y, m, dia) {
    const dias = new Date(y, m + 1, 0).getDate();
    return new Date(y, m, Math.min(Math.max(dia, 1), dias));
  }
  // Cada mes se identifica por el mes calendario en que toca el sueldo ("2026-12" = sueldo de fines de diciembre).
  // S.inicios guarda la fecha real cuando el mes se empezó a mano otro día.
  const claveMes = (y, m) => { const d = new Date(y, m, 1); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`; };
  const inicioNormal = (y, m) => { const d = new Date(y, m, 1); return pagoEnMes(d.getFullYear(), d.getMonth(), S.diaPago); };
  const inicioReal = (y, m) => { const f = S.inicios[claveMes(y, m)]; return f ? desdeYmd(f) : inicioNormal(y, m); };
  function periodoMes(y, m) {
    const normal = inicioNormal(y, m), ini = inicioReal(y, m), fin = inicioReal(y, m + 1);
    const medio = new Date(normal.getFullYear(), normal.getMonth(), normal.getDate() + 15);
    const ultimo = new Date(fin.getFullYear(), fin.getMonth(), fin.getDate() - 1);
    const corto = { day: 'numeric', month: 'short' };
    return {
      y, m, clave: claveMes(y, m), ini: ymd(ini), fin: ymd(fin), normal,
      nombre: mayus(medio.toLocaleDateString(LOCALE, { month: 'long' })),
      rango: `${ini.toLocaleDateString(LOCALE, corto)} – ${ultimo.toLocaleDateString(LOCALE, corto)}`.replace(/\./g, ''),
    };
  }
  function periodoActual() {
    const h = hoy();
    let m = h.getMonth() + 1;
    while (inicioReal(h.getFullYear(), m) > h) m--;
    return periodoMes(h.getFullYear(), m);
  }
  const periodoAnterior = () => { const a = periodoActual(); return periodoMes(a.y, a.m - 1); };
  const enPeriodo = (g, p) => g.fecha >= p.ini && g.fecha < p.fin;

  // ---------- datos ----------
  function semilla() {
    const base = [
      ['Súper', 'cart', 0], ['Proteína', 'restaurant', 1], ['Verdulería', 'nutrition', 2],
      ['Casa y farmacia', 'home', 3], ['Libre disposición', 'gift', 4], ['Otro', 'pricetag', 9],
    ];
    const categorias = base.map(([nombre, icono, c]) => ({ id: uid(), nombre, presupuesto: 0, icono, color: COLORES[c], enMiCuenta: true }));
    return { version: 1, categorias, gastos: [], diaPago: 30, saldoBanco: 0, nuevo: true };
  }

  function cargar() {
    try {
      const raw = localStorage.getItem(CLAVE);
      if (raw) {
        const d = JSON.parse(raw);
        if (d && Array.isArray(d.categorias) && Array.isArray(d.gastos)) return d;
      }
    } catch (e) { /* sin datos */ }
    return semilla();
  }
  const normalizar = (d) => { d.inicios = d.inicios || {}; d.presuMes = d.presuMes || {}; return d; };
  let S = normalizar(cargar());

  // Los montos de las categorías son los del mes actual; al cerrar un mes se guarda una copia de los suyos.
  const fotoMontos = () => Object.fromEntries(S.categorias.map((c) => [c.id, c.presupuesto]));
  function congelarAnterior() {
    const ant = periodoAnterior();
    let cambio = false;
    if (!S.presuMes[ant.clave]) { S.presuMes[ant.clave] = fotoMontos(); cambio = true; }
    for (const k of Object.keys(S.presuMes)) if (k < ant.clave) { delete S.presuMes[k]; cambio = true; }
    for (const k of Object.keys(S.inicios)) if (k < ant.clave) { delete S.inicios[k]; cambio = true; }
    if (cambio) guardar();
  }
  function montoEn(c, p) {
    const foto = p.clave === periodoActual().clave ? null : S.presuMes[p.clave];
    return foto ? (foto[c.id] || 0) : c.presupuesto;
  }

  function guardar() {
    try { localStorage.setItem(CLAVE, JSON.stringify(S)); }
    catch (e) { aviso('No se pudo guardar en el teléfono', 'danger'); }
  }

  function limpiarViejos() {
    const limite = periodoAnterior().ini;
    const antes = S.gastos.length;
    S.gastos = S.gastos.filter((g) => g.fecha >= limite);
    if (S.gastos.length !== antes) guardar();
  }

  const catPorId = (id) => S.categorias.find((c) => c.id === id) || null;
  const ordenarGastos = (lista) => [...lista].sort((a, b) => (b.fecha.localeCompare(a.fecha)) || ((b.creado || 0) - (a.creado || 0)));

  // ---------- avisos y alertas ----------
  // Da un par de cuadros a Ionic para dibujar el componente antes de mostrarlo
  const listo = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  async function aviso(mensaje, color = 'dark') {
    const t = document.createElement('ion-toast');
    Object.assign(t, { message: mensaje, duration: 1800, position: 'top', color });
    document.body.appendChild(t);
    await listo();
    try { await t.present(); } catch (e) { t.remove(); }
  }
  function confirmar(header, message, textoBoton) {
    return new Promise(async (resolve) => {
      const a = document.createElement('ion-alert');
      a.header = header;
      a.message = message;
      a.buttons = [{ text: 'Cancelar', role: 'cancel', handler: () => resolve(false) },
        { text: textoBoton, role: 'destructive', handler: () => resolve(true) }];
      document.body.appendChild(a);
      await listo();
      await a.present();
      const { role } = await a.onDidDismiss();
      if (role === 'backdrop') resolve(false);
    });
  }

  // ---------- pestañas ----------
  let pestana = 'resumen';
  function irA(tab) {
    pestana = tab;
    ['resumen', 'gastos', 'ajustes'].forEach((t) => $(`#vista-${t}`).classList.toggle('oculta', t !== tab));
    $('#tabbar').selectedTab = tab;
    render();
  }
  $('#tabbar').addEventListener('click', (e) => {
    const b = e.target.closest('ion-tab-button');
    if (b) irA(b.getAttribute('tab'));
  });

  // ---------- RESUMEN ----------
  let verAnterior = false;
  $('#seg-periodo').addEventListener('ionChange', (e) => { verAnterior = e.detail.value === 'anterior'; renderResumen(); });

  function gastadoPorCat(lista) {
    const m = {};
    for (const g of lista) m[g.categoriaId || '_'] = (m[g.categoriaId || '_'] || 0) + g.monto;
    return m;
  }

  function renderResumen() {
    const act = periodoActual(), ant = periodoAnterior();
    const p = verAnterior ? ant : act;
    $('#lbl-anterior').textContent = ant.nombre;
    $('#lbl-actual').textContent = act.nombre;

    const lista = S.gastos.filter((g) => enPeriodo(g, p));
    const porCat = gastadoPorCat(lista);
    const cats = S.categorias.map((c) => ({ ...c, presupuesto: montoEn(c, p) }));
    const presu = cats.reduce((s, c) => s + c.presupuesto, 0);
    const gastado = lista.reduce((s, g) => s + g.monto, 0);
    const queda = presu - gastado;

    $('#total-titulo').textContent = verAnterior ? `Te quedó en ${p.nombre.toLowerCase()}` : 'Te queda este mes';
    const tq = $('#total-queda');
    tq.textContent = clp(queda);
    tq.classList.toggle('negativo', queda < 0);
    $('#total-barra').style.width = (presu > 0 ? Math.min(100, (gastado / presu) * 100) : 0) + '%';
    $('#total-barra').parentElement.classList.toggle('pasada', gastado > presu);
    $('#total-gastado').textContent = `Gastaste ${clp(gastado)}`;
    $('#total-presu').textContent = `de ${clp(presu)}`;
    $('#total-rango').textContent = p.rango;

    $('#bienvenida').classList.toggle('oculta', !(S.gastos.length === 0 && presu === 0));
    $('#lista-categorias').innerHTML = cats.filter((c) => !verAnterior || c.presupuesto || porCat[c.id]).map((c) => {
      const g = porCat[c.id] || 0, q = c.presupuesto - g;
      const pct = c.presupuesto > 0 ? Math.min(100, (g / c.presupuesto) * 100) : (g > 0 ? 100 : 0);
      const pie = q < 0 ? 'Te pasaste' : `de ${clp(c.presupuesto)}${c.enMiCuenta ? '' : ' · en otra cuenta'}`;
      return `<button class="cat" data-cat="${esc(c.id)}" style="--c:${esc(c.color)}">
        ${cuadro(c)}
        <div class="info">
          <div class="arriba"><span class="nombre">${esc(c.nombre)}</span><span class="queda ${q < 0 ? 'negativo' : ''}">${clp(q)}</span></div>
          <div class="barra ${g > c.presupuesto ? 'pasada' : ''}"><span style="width:${pct}%"></span></div>
          <div class="abajo ${q < 0 ? 'negativo' : ''}"><span>Gastado ${clp(g)}</span><span>${esc(pie)}</span></div>
        </div>
        <ion-icon class="chev" name="chevron-forward" aria-hidden="true"></ion-icon>
      </button>`;
    }).join('');

    $('#btn-mes').classList.toggle('oculta', verAnterior);
    $('#btn-mes-texto').textContent = tocaMesNuevo() ? `Empezar ${mesSiguiente().nombre.toLowerCase()}` : `Repartir la plata de ${act.nombre.toLowerCase()}`;

    // Cuadrar cuenta (solo mes actual)
    $('#tarjeta-cuadrar').classList.toggle('oculta', verAnterior);
    const deberia = S.categorias.filter((c) => c.enMiCuenta).reduce((s, c) => s + c.presupuesto - (porCat[c.id] || 0), 0) - (porCat._ || 0);
    $('#cuadrar-deberia').textContent = clp(deberia);
    const banco = $('#cuadrar-banco');
    if (document.activeElement !== banco) ponerMonto(banco, S.saldoBanco);
    const res = $('#cuadrar-resultado');
    res.hidden = !S.saldoBanco;
    if (S.saldoBanco) {
      const dif = S.saldoBanco - deberia, ok = Math.abs(dif) <= 1000;
      const d = $('#cuadrar-dif');
      d.textContent = clp(dif);
      d.style.color = ok ? 'var(--verde)' : 'var(--rojo)';
      $('#cuadrar-nota').textContent = ok ? 'Todo cuadra.' : (dif < 0 ? 'Falta anotar algún gasto.' : 'Te sobra plata: pásala al ahorro.');
    }
  }
  $('#btn-ir-respaldo').addEventListener('click', () => irA('ajustes'));
  $('#lista-categorias').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (b) abrirDetalleCategoria(b.dataset.cat);
  });
  enlazarMonto($('#cuadrar-banco'), (v) => { S.saldoBanco = v; guardar(); renderResumen(); });

  // ---------- lista de gastos (reutilizable) ----------
  function htmlItemGasto(g, conFecha) {
    const c = catPorId(g.categoriaId);
    const titulo = g.detalle || (c ? c.nombre : 'Sin categoría');
    let sub = c ? c.nombre : 'Sin categoría';
    if (conFecha) sub += ' · ' + desdeYmd(g.fecha).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' }).replace('.', '');
    return `<ion-item-sliding>
      <ion-item button="true" detail="false" data-gasto="${esc(g.id)}">
        <div slot="start">${cuadro(c, 'sm')}</div>
        <div class="gasto-texto"><span class="t1">${esc(titulo)}</span><span class="t2">${esc(sub)}</span></div>
        <span slot="end" class="monto-item">${clp(g.monto)}</span>
      </ion-item>
      <ion-item-options side="end">
        <ion-item-option color="danger" data-borrar="${esc(g.id)}">Borrar</ion-item-option>
      </ion-item-options>
    </ion-item-sliding>`;
  }

  async function manejarClickLista(e) {
    const borrar = e.target.closest('[data-borrar]');
    if (borrar) {
      const id = borrar.dataset.borrar;
      const sliding = borrar.closest('ion-item-sliding');
      if (await confirmar('¿Borrar este gasto?', 'No se puede deshacer.', 'Borrar')) {
        S.gastos = S.gastos.filter((g) => g.id !== id);
        guardar(); render();
        aviso('Gasto borrado');
      } else if (sliding) sliding.close();
      return;
    }
    const item = e.target.closest('[data-gasto]');
    if (item) abrirGasto(item.dataset.gasto);
  }

  // ion-item-sliding revisa sus opciones al conectarse; al insertar con innerHTML las opciones aún no están listas,
  // así que lo volvemos a conectar para que las encuentre.
  const fijarLados = (cont) => requestAnimationFrame(() => cont.querySelectorAll('ion-item-sliding').forEach((s) => {
    s.querySelectorAll('ion-item-options').forEach((o) => { o.side = 'end'; });
    const padre = s.parentNode, sig = s.nextSibling;
    padre.removeChild(s); padre.insertBefore(s, sig);
  }));
  // Aviso interno de Ionic cuando una lista se redibuja antes de terminar de cargar: es inofensivo
  window.addEventListener('unhandledrejection', (e) => {
    if (String(e.reason && e.reason.message || e.reason).includes('valid value for [side]')) e.preventDefault();
  });

  // ---------- GASTOS ----------
  function renderGastos() {
    const cont = $('#lista-gastos');
    if (!S.gastos.length) {
      cont.innerHTML = `<div class="vacio">${icono('receipt')}<b>Sin gastos</b><br>Toca + para anotar tu primer gasto.</div>`;
      return;
    }
    const grupos = {};
    for (const g of ordenarGastos(S.gastos)) (grupos[g.fecha] = grupos[g.fecha] || []).push(g);
    cont.innerHTML = Object.keys(grupos).sort().reverse().map((dia) => {
      const items = grupos[dia];
      const total = items.reduce((s, g) => s + g.monto, 0);
      const titulo = mayus(desdeYmd(dia).toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' }));
      return `<div class="dia-header"><span>${esc(titulo)}</span><span>${clp(total)}</span></div>
        <ion-list class="dia-lista" lines="inset">${items.map((g) => htmlItemGasto(g, false)).join('')}</ion-list>`;
    }).join('');
    fijarLados(cont);
  }
  $('#lista-gastos').addEventListener('click', manejarClickLista);

  // ---------- MODAL GASTO ----------
  const mGasto = $('#modal-gasto');
  let gastoEditando = null, catElegida = null;

  function renderChips() {
    $('#gasto-cats').innerHTML = S.categorias.map((c) =>
      `<button class="chip ${c.id === catElegida ? 'sel' : ''}" data-chip="${esc(c.id)}" style="--c:${esc(c.color)}">${icono(c.icono)}<span>${esc(c.nombre)}</span></button>`
    ).join('');
  }
  $('#gasto-cats').addEventListener('click', (e) => {
    const b = e.target.closest('[data-chip]');
    if (b) { catElegida = b.dataset.chip; renderChips(); validarGasto(); }
  });
  function validarGasto() {
    $('#gasto-guardar').disabled = !(leerMonto($('#gasto-monto')) > 0 && catElegida);
  }
  enlazarMonto($('#gasto-monto'), validarGasto);
  ['#gasto-monto', '#gasto-detalle'].forEach((s) => $(s).addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); }));

  function abrirGasto(id = null, catInicial = null) {
    gastoEditando = id ? S.gastos.find((g) => g.id === id) : null;
    const g = gastoEditando;
    $('#gasto-titulo').textContent = g ? 'Editar gasto' : 'Nuevo gasto';
    ponerMonto($('#gasto-monto'), g ? g.monto : 0);
    $('#gasto-detalle').value = g ? g.detalle : '';
    $('#gasto-fecha').value = g ? g.fecha : ymd(hoy());
    catElegida = g ? g.categoriaId : catInicial;
    $('#gasto-borrar').classList.toggle('oculta', !g);
    renderChips(); validarGasto();
    mGasto.present();
  }
  mGasto.addEventListener('didPresent', () => { if (!gastoEditando) $('#gasto-monto').focus(); });
  $('#gasto-cancelar').addEventListener('click', () => mGasto.dismiss());
  $('#gasto-guardar').addEventListener('click', () => {
    const monto = leerMonto($('#gasto-monto'));
    if (!(monto > 0 && catElegida)) return;
    const fecha = $('#gasto-fecha').value || ymd(hoy());
    const detalle = $('#gasto-detalle').value.trim();
    if (gastoEditando) Object.assign(gastoEditando, { monto, fecha, detalle, categoriaId: catElegida });
    else S.gastos.push({ id: uid(), monto, fecha, detalle, categoriaId: catElegida, creado: Date.now() });
    guardar();
    mGasto.dismiss();
    render();
    aviso(gastoEditando ? 'Gasto actualizado' : `Anotado: ${clp(monto)}`, 'success');
  });
  $('#gasto-borrar').addEventListener('click', async () => {
    if (!gastoEditando) return;
    if (await confirmar('¿Borrar este gasto?', 'No se puede deshacer.', 'Borrar')) {
      const id = gastoEditando.id;
      S.gastos = S.gastos.filter((g) => g.id !== id);
      guardar(); mGasto.dismiss(); render();
      aviso('Gasto borrado');
    }
  });
  $('#fab-resumen').addEventListener('click', () => abrirGasto());
  $('#fab-gastos').addEventListener('click', () => abrirGasto());

  // ---------- MODAL DETALLE CATEGORÍA ----------
  const mDet = $('#modal-catdet');
  let catDetalle = null;
  function abrirDetalleCategoria(id) {
    catDetalle = id;
    renderDetalle();
    mDet.present();
  }
  function renderDetalle() {
    const base = catPorId(catDetalle);
    if (!base) return;
    const p = verAnterior ? periodoAnterior() : periodoActual();
    const c = { ...base, presupuesto: montoEn(base, p) };
    const lista = ordenarGastos(S.gastos.filter((g) => g.categoriaId === c.id && enPeriodo(g, p)));
    const gastado = lista.reduce((s, g) => s + g.monto, 0), q = c.presupuesto - gastado;
    $('#catdet-titulo').textContent = c.nombre;
    $('#catdet-cuerpo').innerHTML = `
      <div class="pad"><section class="tarjeta" style="display:flex;gap:14px;align-items:center">
        ${cuadro(c)}
        <div><div class="sub">Queda</div><div class="grande ${q < 0 ? 'negativo' : ''}" style="margin:0;font-size:34px">${clp(q)}</div>
        <div class="nota">Gastado ${clp(gastado)} de ${clp(c.presupuesto)}</div></div>
      </section></div>
      <div class="dia-header"><span>${esc(p.nombre)} · ${esc(p.rango)}</span><span>${lista.length} gasto${lista.length === 1 ? '' : 's'}</span></div>
      ${lista.length ? `<ion-list class="dia-lista" lines="inset">${lista.map((g) => htmlItemGasto(g, true)).join('')}</ion-list>`
        : '<div class="vacio" style="padding:30px">Todavía no hay gastos aquí.</div>'}`;
    fijarLados($('#catdet-cuerpo'));
  }
  $('#catdet-cuerpo').addEventListener('click', manejarClickLista);
  $('#catdet-cerrar').addEventListener('click', () => mDet.dismiss());
  $('#catdet-agregar').addEventListener('click', () => abrirGasto(null, catDetalle));

  // ---------- AJUSTES ----------
  function renderAjustes() {
    $('#ajustes-categorias').innerHTML = S.categorias.map((c) => `
      <ion-item button="true" detail="true" data-editcat="${esc(c.id)}">
        <div slot="start">${cuadro(c, 'xs')}</div>
        <ion-label>${esc(c.nombre)}${c.enMiCuenta ? '' : '<br><span class="etiqueta-cata">En otra cuenta</span>'}</ion-label>
        <span slot="end" class="monto-fin">${clp(c.presupuesto)}</span>
      </ion-item>`).join('');
    const total = S.categorias.reduce((s, c) => s + c.presupuesto, 0);
    $('#ajustes-total').textContent = `Total separado: ${clp(total)}. Toca una categoría para cambiar su monto, nombre, ícono o color.`;
    $('#dia-pago').textContent = S.diaPago;
  }
  $('#ajustes-categorias').addEventListener('click', (e) => {
    const it = e.target.closest('[data-editcat]');
    if (it) abrirCategoria(it.dataset.editcat);
  });
  $('#btn-nueva-cat').addEventListener('click', () => abrirCategoria(null));
  $('#dia-menos').addEventListener('click', () => { S.diaPago = Math.max(1, S.diaPago - 1); guardar(); render(); });
  $('#dia-mas').addEventListener('click', () => { S.diaPago = Math.min(31, S.diaPago + 1); guardar(); render(); });

  $('#btn-borrar-todo').addEventListener('click', async () => {
    if (await confirmar('¿Borrar todos los gastos?', 'No se puede deshacer. Las categorías se mantienen.', 'Borrar todo')) {
      S.gastos = []; guardar(); render(); aviso('Gastos borrados');
    }
  });

  // Respaldo
  $('#btn-exportar').addEventListener('click', async () => {
    const nombre = `respaldo-mis-gastos-${ymd(new Date())}.json`;
    const texto = JSON.stringify(S, null, 2);
    try {
      const archivo = new File([texto], nombre, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
        await navigator.share({ files: [archivo], title: 'Respaldo Mis Gastos' });
        return;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
    const url = URL.createObjectURL(new Blob([texto], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = nombre;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  });
  $('#btn-importar').addEventListener('click', () => $('#input-importar').click());
  $('#input-importar').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (!d || !Array.isArray(d.categorias) || !Array.isArray(d.gastos)) throw new Error('formato');
      if (await confirmar('¿Restaurar este respaldo?', `Tiene ${d.gastos.length} gastos. Reemplaza lo que hay ahora en la app.`, 'Restaurar')) {
        S = normalizar({ version: 1, diaPago: 30, saldoBanco: 0, ...d, nuevo: false });
        guardar(); congelarAnterior(); limpiarViejos(); render(); aviso('Respaldo restaurado', 'success');
      }
    } catch (err) {
      aviso('Ese archivo no es un respaldo válido', 'danger');
    }
  });

  // ---------- MODAL MES (empezar uno nuevo o repartir el actual) ----------
  const mMes = $('#modal-mes');
  let mesNuevo = false;
  const mesSiguiente = () => { const a = periodoActual(); return periodoMes(a.y, a.m + 1); };
  // Se puede adelantar el mes hasta 10 días antes del día de sueldo
  const tocaMesNuevo = () => {
    const n = mesSiguiente().normal;
    return hoy() >= new Date(n.getFullYear(), n.getMonth(), n.getDate() - 10) && ymd(hoy()) > periodoActual().ini;
  };
  const inputsMes = () => [...document.querySelectorAll('#mes-montos input')];
  function totalMes() {
    $('#mes-total').textContent = clp(inputsMes().reduce((s, i) => s + leerMonto(i), 0));
  }
  function abrirMes() {
    mesNuevo = tocaMesNuevo();
    const p = mesNuevo ? mesSiguiente() : periodoActual();
    $('#mes-titulo').textContent = p.nombre;
    $('#mes-guardar').textContent = mesNuevo ? 'Empezar' : 'Guardar';
    $('#mes-fecha-grupo').classList.toggle('oculta', !mesNuevo);
    $('#mes-nota').classList.toggle('oculta', !mesNuevo);
    if (mesNuevo) {
      const act = periodoActual(), f = $('#mes-fecha');
      const min = desdeYmd(act.ini); min.setDate(min.getDate() + 1);
      f.min = ymd(min); f.max = ymd(hoy()); f.value = ymd(hoy());
      $('#mes-nota').textContent = `Los gastos desde esa fecha cuentan para ${p.nombre.toLowerCase()}. ${act.nombre} queda guardado como mes anterior y se borran los gastos de antes del ${desdeYmd(act.ini).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long' })}.`;
    }
    $('#mes-montos').innerHTML = S.categorias.map((c) =>
      `<label class="campo"><span>${esc(c.nombre)}</span><input class="monto-input" data-mes-cat="${esc(c.id)}" inputmode="numeric" placeholder="$0" autocomplete="off"></label>`).join('<div class="linea"></div>');
    inputsMes().forEach((i) => { ponerMonto(i, catPorId(i.dataset.mesCat).presupuesto); enlazarMonto(i, totalMes); });
    totalMes();
    mMes.present();
  }
  $('#btn-mes').addEventListener('click', abrirMes);
  $('#mes-cancelar').addEventListener('click', () => mMes.dismiss());
  $('#mes-guardar').addEventListener('click', () => {
    let texto = 'Montos guardados';
    if (mesNuevo) {
      const f = $('#mes-fecha'), act = periodoActual(), sig = mesSiguiente();
      if (!f.value || f.value < f.min || f.value > f.max) { aviso('Revisa la fecha de inicio', 'danger'); return; }
      S.presuMes[act.clave] = fotoMontos();
      S.inicios[sig.clave] = f.value;
      S.saldoBanco = 0;
      texto = `Empezó ${sig.nombre.toLowerCase()}`;
    }
    inputsMes().forEach((i) => { const c = catPorId(i.dataset.mesCat); if (c) c.presupuesto = leerMonto(i); });
    guardar(); congelarAnterior(); limpiarViejos();
    mMes.dismiss(); render(); aviso(texto, 'success');
  });

  // ---------- MODAL CATEGORÍA ----------
  const mCat = $('#modal-cat');
  let catEditando = null, catIcono = 'pricetag', catColor = COLORES[0];

  function renderCatForm() {
    $('#cat-preview').style.setProperty('--c', catColor);
    $('#cat-preview').innerHTML = icono(catIcono);
    $('#cat-iconos').innerHTML = ICONOS.map((i) =>
      `<button class="${i === catIcono ? 'sel' : ''}" data-icono="${i}" style="--c:${catColor}" aria-label="${i}">${icono(i)}</button>`).join('');
    $('#cat-colores').innerHTML = COLORES.map((c) =>
      `<button class="${c === catColor ? 'sel' : ''}" data-color="${c}" style="--c:${c}" aria-label="Color"></button>`).join('');
    $('#cat-guardar').disabled = !$('#cat-nombre').value.trim();
  }
  $('#cat-iconos').addEventListener('click', (e) => { const b = e.target.closest('[data-icono]'); if (b) { catIcono = b.dataset.icono; renderCatForm(); } });
  $('#cat-colores').addEventListener('click', (e) => { const b = e.target.closest('[data-color]'); if (b) { catColor = b.dataset.color; renderCatForm(); } });
  $('#cat-nombre').addEventListener('input', () => { $('#cat-guardar').disabled = !$('#cat-nombre').value.trim(); });
  enlazarMonto($('#cat-presu'));

  function abrirCategoria(id) {
    catEditando = id ? catPorId(id) : null;
    const c = catEditando;
    $('#cat-titulo').textContent = c ? 'Editar categoría' : 'Nueva categoría';
    $('#cat-nombre').value = c ? c.nombre : '';
    ponerMonto($('#cat-presu'), c ? c.presupuesto : 0);
    $('#cat-micuenta').checked = c ? c.enMiCuenta : true;
    catIcono = c ? c.icono : 'pricetag';
    catColor = c ? c.color : COLORES[S.categorias.length % COLORES.length];
    $('#cat-borrar').classList.toggle('oculta', !c);
    renderCatForm();
    mCat.present();
  }
  $('#cat-cancelar').addEventListener('click', () => mCat.dismiss());
  $('#cat-guardar').addEventListener('click', () => {
    const nombre = $('#cat-nombre').value.trim();
    if (!nombre) return;
    const datos = { nombre, presupuesto: leerMonto($('#cat-presu')), icono: catIcono, color: catColor, enMiCuenta: $('#cat-micuenta').checked };
    if (catEditando) Object.assign(catEditando, datos);
    else S.categorias.push({ id: uid(), ...datos });
    guardar(); mCat.dismiss(); render();
  });
  $('#cat-borrar').addEventListener('click', async () => {
    if (!catEditando) return;
    const n = S.gastos.filter((g) => g.categoriaId === catEditando.id).length;
    if (await confirmar(`¿Borrar "${catEditando.nombre}"?`, n ? `Sus ${n} gastos quedan como "Sin categoría".` : 'No tiene gastos.', 'Borrar')) {
      const id = catEditando.id;
      S.categorias = S.categorias.filter((c) => c.id !== id);
      S.gastos.forEach((g) => { if (g.categoriaId === id) g.categoriaId = null; });
      guardar(); mCat.dismiss(); render();
    }
  });

  // ---------- render general ----------
  function render() {
    renderResumen();
    if (pestana === 'gastos') renderGastos();
    if (pestana === 'ajustes') renderAjustes();
    if (mDet.isOpen || mDet.classList.contains('show-modal')) renderDetalle();
  }

  // Al volver a la app (por ejemplo al día siguiente) recalcula el mes
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { congelarAnterior(); limpiarViejos(); render(); } });

  // Inicio
  congelarAnterior();
  limpiarViejos();
  guardar();
  render();

  // Pedir que el navegador no borre los datos
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  // Funcionar sin internet
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
})();
