/* =========================================================
   Inscripciones: clase gratis de bienvenida y matrícula.
   Envía los datos al backend (/api/inscripciones) por conexión cifrada.
   La validación de aquí es solo ayuda para la persona: el servidor
   vuelve a validar todo.
   ========================================================= */
(function () {
  'use strict';
  const q = (sel, root) => (root || document).querySelector(sel);
  const qa = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const tabs = qa('.ins-mode');
  const forms = { 'clase-gratis': q('#panel-clase'), matricula: q('#panel-matricula') };
  const alerta = q('#insAlert');
  const hecho = q('#insDone');
  let config = null;
  const leidos = new Set();
  const docs = new Map(); // documentos de la matrícula ya preparados: nombre del campo → { formato, blob, fotos }

  const avisar = (texto) => {
    alerta.textContent = texto || '';
    alerta.hidden = !texto;
    if (texto) alerta.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };

  /* ---------- modo: clase gratis o matrícula ---------- */
  function elegir(modo, mover) {
    if (!forms[modo]) modo = 'clase-gratis';
    tabs.forEach((t) => t.setAttribute('aria-selected', String(t.dataset.modo === modo)));
    Object.entries(forms).forEach(([m, f]) => { f.hidden = m !== modo; });
    hecho.hidden = true;
    avisar('');
    if (mover) history.replaceState(null, '', `#${modo}`);
  }
  tabs.forEach((t) => t.addEventListener('click', () => elegir(t.dataset.modo, true)));
  window.addEventListener('hashchange', () => elegir(location.hash.slice(1), false));
  elegir(location.hash.slice(1) || 'clase-gratis', false);

  const programa = new URLSearchParams(location.search).get('programa');
  if (programa) qa('select[name="programa"]').forEach((s) => { if (qa('option', s).some((o) => o.value === programa)) s.value = programa; });

  /* ---------- errores por campo ---------- */
  const cajaDe = (input) => input.closest('.field');
  function marcar(input, mensaje) {
    const caja = cajaDe(input);
    if (!caja) return;
    caja.classList.toggle('has-error', !!mensaje);
    const p = q('.field__err', caja);
    if (p) p.textContent = mensaje || '';
    input.setAttribute('aria-invalid', mensaje ? 'true' : 'false');
  }

  function revisar(input) {
    if (input.name === 'sitio_web' || input.closest('[hidden]')) return '';
    if (input.type === 'file') {
      const doc = docs.get(input.name);
      if (doc && doc.procesando) return 'Espera un momento: estamos preparando el archivo.';
      return doc ? '' : 'Sube este documento (foto o PDF).';
    }
    const v = input.type === 'checkbox' ? input.checked : input.value.trim();
    const obligatorio = input.required || (input.closest('[data-solo-menor]') && input.type === 'checkbox');
    if (!v) return obligatorio ? (input.type === 'checkbox' ? 'Marca esta casilla para continuar.' : 'Este dato es obligatorio.') : '';
    if (input.type === 'email' && !/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(v)) return 'Escribe un correo válido.';
    if (input.type === 'tel' && !/^\+?\d{7,15}$/.test(v.replace(/[\s().-]/g, ''))) return 'Escribe un número de celular válido.';
    if (input.name === 'edad' && !(Number(v) >= 3 && Number(v) <= 100)) return 'Escribe una edad entre 3 y 100 años.';
    if (/numero_documento$/.test(input.name) && !/^[A-Za-z0-9-]{4,20}$/.test(v.replace(/[\s.]/g, ''))) return 'Escribe el número sin puntos.';
    if (input.name === 'fecha_nacimiento') {
      const edad = edadDe(v);
      if (!(edad >= 3 && edad <= 100)) return 'Revisa la fecha de nacimiento.';
    }
    return '';
  }

  /** Revisa los campos de un bloque; devuelve el primero con error. */
  function revisarBloque(bloque) {
    let primero = null;
    qa('input, select, textarea', bloque).forEach((input) => {
      const mensaje = revisar(input);
      marcar(input, mensaje);
      if (mensaje && !primero) primero = input;
    });
    return primero;
  }

  Object.values(forms).forEach((form) => {
    // los documentos se revisan solos al terminar de prepararse (alElegir)
    form.addEventListener('input', (e) => { if (e.target.type !== 'file' && cajaDe(e.target) && cajaDe(e.target).classList.contains('has-error')) marcar(e.target, revisar(e.target)); });
    form.addEventListener('change', (e) => { if (e.target.name && e.target.type !== 'file') marcar(e.target, revisar(e.target)); });
  });

  function edadDe(fecha) {
    const [a, m, d] = fecha.split('-').map(Number);
    if (!a || !m || !d) return NaN;
    const hoy = new Date();
    return hoy.getFullYear() - a - (hoy.getMonth() + 1 < m || (hoy.getMonth() + 1 === m && hoy.getDate() < d) ? 1 : 0);
  }
  const soloMenor = (form, esMenor) => qa('[data-solo-menor]', form).forEach((el) => { el.hidden = !esMenor; });

  /* ---------- clase gratis ---------- */
  const clase = forms['clase-gratis'];
  clase.elements.edad.addEventListener('input', () => {
    const edad = Number(clase.elements.edad.value);
    soloMenor(clase, edad >= 3 && edad < 18);
  });

  /* ---------- matrícula por pasos ---------- */
  const mat = forms.matricula;
  const pasos = qa('.paso', mat);
  const atras = q('#stepBack');
  const siguiente = q('#stepNext');
  const enviar = q('#stepSend');
  let paso = 1;
  let menor = null; // null: todavía no se sabe (falta la fecha de nacimiento)

  const PASOS = pasos.length; // 5: deportista, salud, acudiente, documentos, firma
  const saltado = (n) => n === 3 && menor === false;
  function irA(n, enfocar) {
    paso = Math.min(PASOS, Math.max(1, n));
    pasos.forEach((p) => { p.hidden = Number(p.dataset.paso) !== paso; });
    atras.hidden = paso === 1;
    siguiente.hidden = paso === PASOS;
    enviar.hidden = paso !== PASOS;
    q('#stepFill').style.width = `${[4, 28, 52, 76, 100][paso - 1]}%`;
    qa('[data-paso-ind]', mat).forEach((li) => {
      const n = Number(li.dataset.pasoInd);
      li.classList.toggle('is-on', n <= paso && !saltado(n));
      li.classList.toggle('is-skip', saltado(n));
    });
    const titulo = q('.paso__t', pasos[paso - 1]).textContent;
    q('#stepLive').textContent = `Paso ${paso} de ${PASOS}: ${titulo}`;
    if (enfocar) {
      const primero = q('input:not([type="checkbox"]), select', pasos[paso - 1]);
      mat.scrollIntoView({ block: 'start', behavior: 'smooth' });
      if (primero) primero.focus({ preventScroll: true });
    }
  }

  function revisarEdad() {
    const edad = edadDe(mat.elements.fecha_nacimiento.value);
    menor = Number.isNaN(edad) ? null : edad < 18;
    q('#minorNote').hidden = !menor;
    soloMenor(mat, !!menor);
  }
  mat.elements.fecha_nacimiento.addEventListener('change', () => { revisarEdad(); irA(paso, false); });

  siguiente.addEventListener('click', () => {
    revisarEdad();
    const malo = revisarBloque(pasos[paso - 1]);
    if (malo) { malo.focus(); return; }
    irA(saltado(paso + 1) ? paso + 2 : paso + 1, true);
  });
  atras.addEventListener('click', () => irA(saltado(paso - 1) ? paso - 2 : paso - 1, true));
  // Enter en un campo avanza de paso en vez de enviar a medias
  mat.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT' && paso < PASOS) { e.preventDefault(); siguiente.click(); }
  });
  irA(1, false);

  /* ---------- documentos: fotos reducidas o PDF ----------
     Las fotos se reducen a 1600 px por su lado mayor (sobra para leer un documento) y
     el frente y el reverso se juntan en un solo JPEG. Así cada documento pesa unos 300 KB
     y sube rápido con datos móviles. Los PDF se envían tal cual (máximo 3 MB). */
  const LADO_MAX = 1600;
  const CALIDAD = 0.8;
  const PDF_MAX = 3 * 1024 * 1024;
  const peso = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  const esPdf = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
  const esFoto = (f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name);

  function abrirFoto(file) {
    return new Promise((ok, mal) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); ok(img); };
      img.onerror = () => { URL.revokeObjectURL(url); mal(new Error('No pudimos abrir esa foto. Prueba con otra o súbela en PDF.')); };
      img.src = url;
    });
  }

  async function reducir(file) {
    const img = await abrirFoto(file);
    const escala = Math.min(1, LADO_MAX / Math.max(img.naturalWidth, img.naturalHeight));
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.max(1, Math.round(img.naturalWidth * escala));
    lienzo.height = Math.max(1, Math.round(img.naturalHeight * escala));
    lienzo.getContext('2d').drawImage(img, 0, 0, lienzo.width, lienzo.height);
    return lienzo;
  }

  /** Junta las fotos (frente y reverso) una debajo de la otra en un JPEG. */
  function unir(fotos) {
    const ancho = Math.max(...fotos.map((f) => f.width));
    const altos = fotos.map((f) => Math.round((f.height * ancho) / f.width));
    const espacio = 24;
    const lienzo = document.createElement('canvas');
    lienzo.width = ancho;
    lienzo.height = altos.reduce((s, h) => s + h, 0) + espacio * (fotos.length - 1);
    const ctx = lienzo.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, lienzo.width, lienzo.height);
    let y = 0;
    fotos.forEach((f, i) => { ctx.drawImage(f, 0, y, ancho, altos[i]); y += altos[i] + espacio; });
    return new Promise((ok, mal) => lienzo.toBlob((b) => (b ? ok(b) : mal(new Error('No pudimos preparar la foto. Intenta de nuevo.'))), 'image/jpeg', CALIDAD));
  }

  const vistas = new Map(); // nombre del campo → URL de la miniatura (se libera al cambiar)
  function pintarDoc(input) {
    const caja = cajaDe(input);
    const doc = docs.get(input.name);
    const listo = !!doc && !doc.procesando;
    caja.classList.toggle('is-busy', !!doc && !!doc.procesando);
    caja.classList.toggle('is-ready', listo);
    const ico = q('.up__ico', caja);
    const estado = q('[data-up-estado]', caja);
    const detalle = q('[data-up-detalle]', caja);
    if (!caja.dataset.detalle) caja.dataset.detalle = detalle.textContent;
    if (vistas.has(input.name)) { URL.revokeObjectURL(vistas.get(input.name)); vistas.delete(input.name); }
    ico.classList.toggle('up__ico--pdf', listo && doc.formato === 'pdf');
    q('.up__quitar', caja).hidden = !listo;

    if (!doc) {
      ico.replaceChildren('+');
      estado.textContent = 'Subir foto o PDF';
      detalle.textContent = caja.dataset.detalle;
    } else if (doc.procesando) {
      ico.replaceChildren('…');
      estado.textContent = 'Preparando…';
      detalle.textContent = 'Un momento';
    } else if (doc.formato === 'pdf') {
      ico.replaceChildren('PDF');
      estado.textContent = 'PDF listo';
      detalle.textContent = `${doc.nombre} · ${peso(doc.blob.size)} · toca para cambiarlo`;
    } else {
      const url = URL.createObjectURL(doc.blob);
      vistas.set(input.name, url);
      ico.replaceChildren(Object.assign(document.createElement('img'), { src: url, alt: '' }));
      const dos = doc.fotos.length > 1;
      estado.textContent = dos ? 'Listo: frente y reverso' : 'Listo';
      detalle.textContent = `${peso(doc.blob.size)} · ${dos ? 'toca para cambiarlo' : 'toca para agregar el reverso'}`;
    }
  }

  async function alElegir(input) {
    const elegidos = Array.from(input.files || []);
    input.value = ''; // permite volver a elegir la misma foto
    if (!elegidos.length) return;
    const previo = docs.get(input.name);
    // una sola foto previa: la nueva se suma como reverso; si no, se empieza de cero
    const base = previo && previo.formato === 'jpg' && previo.fotos.length === 1 ? previo.fotos.slice() : [];
    docs.set(input.name, { procesando: true });
    pintarDoc(input);
    try {
      if (elegidos.some(esPdf)) {
        if (elegidos.length > 1) throw new Error('Sube un solo PDF o fotos, no las dos cosas.');
        const pdf = elegidos[0];
        if (pdf.size > PDF_MAX) throw new Error(`Ese PDF pesa ${peso(pdf.size)} y el máximo es 3 MB. Tómale una foto al documento.`);
        const cabeza = new Uint8Array(await pdf.slice(0, 5).arrayBuffer());
        if (String.fromCharCode.apply(null, cabeza) !== '%PDF-') throw new Error('Ese archivo no es un PDF válido.');
        docs.set(input.name, { formato: 'pdf', blob: pdf, nombre: pdf.name, fotos: [] });
      } else {
        if (!elegidos.every(esFoto)) throw new Error('Sube una foto o un PDF.');
        const fotos = base;
        for (const f of elegidos) fotos.push(await reducir(f));
        const dos = fotos.slice(-2); // máximo frente y reverso
        docs.set(input.name, { formato: 'jpg', fotos: dos, blob: await unir(dos) });
      }
      marcar(input, '');
    } catch (err) {
      if (previo && !previo.procesando) docs.set(input.name, previo); else docs.delete(input.name);
      marcar(input, err.message || 'No pudimos preparar el archivo.');
    }
    pintarDoc(input);
  }

  const camposDoc = qa('input[type="file"]', mat);
  camposDoc.forEach((input) => {
    const quitar = Object.assign(document.createElement('button'), { type: 'button', className: 'up__quitar', textContent: 'Quitar', hidden: true });
    quitar.addEventListener('click', () => { docs.delete(input.name); pintarDoc(input); input.focus(); });
    q('.up__box', cajaDe(input)).after(quitar);
    input.addEventListener('change', () => alElegir(input));
  });
  const limpiarDocs = () => { docs.clear(); camposDoc.forEach((input) => { marcar(input, ''); pintarDoc(input); }); };

  /* ---------- lector de documentos ---------- */
  const dlg = q('#docDialog');
  const dlgBody = q('#docDialogBody');
  const dlgAceptar = q('#docAccept');
  const TITULOS = { reglamento: 'Reglamento del club 2027', instructivo: 'Instructivo de matrícula 2027', politica: 'Política de tratamiento de datos' };
  const ORIGEN = { reglamento: 'documentos.html', instructivo: 'documentos.html', politica: 'privacidad.html' };
  const cache = {};
  let docAbierto = '';

  async function traer(doc) {
    if (!cache[doc]) {
      const r = await fetch(ORIGEN[doc], { credentials: 'omit' });
      if (!r.ok) throw new Error('sin documento');
      const pagina = new DOMParser().parseFromString(await r.text(), 'text/html');
      const articulo = pagina.querySelector(`[data-documento="${doc}"]`);
      if (!articulo) throw new Error('sin documento');
      cache[doc] = document.importNode(articulo, true);
      cache[doc].removeAttribute('id');
    }
    return cache[doc];
  }

  async function abrirDoc(doc) {
    try {
      const articulo = await traer(doc);
      docAbierto = doc;
      q('#docDialogTitle').textContent = TITULOS[doc];
      dlgBody.replaceChildren(articulo);
      dlgAceptar.hidden = doc === 'politica';
      dlg.showModal();
      dlgBody.scrollTop = 0;
      dlgBody.focus();
    } catch (err) {
      window.open(ORIGEN[doc] + (doc === 'politica' ? '' : `#${doc}`), '_blank', 'noopener');
    }
    leidos.add(doc);
    qa(`.check__read[data-doc="${doc}"]`).forEach((b) => b.classList.add('is-read'));
  }

  document.addEventListener('click', (e) => {
    const el = e.target instanceof Element ? e.target.closest('[data-doc]') : null;
    if (el && !dlg.contains(el)) { e.preventDefault(); abrirDoc(el.dataset.doc); return; }
    if (e.target instanceof Element && e.target.closest('[data-doc-cerrar]')) dlg.close();
    if (e.target === dlg) dlg.close(); // clic en el fondo
  });
  dlgAceptar.addEventListener('click', () => {
    const casilla = q(`input[data-requiere-doc="${docAbierto}"]`, mat);
    if (casilla) { casilla.checked = true; marcar(casilla, ''); }
    dlg.close();
  });
  // No se puede aceptar un documento que no se ha abierto
  qa('input[data-requiere-doc]', mat).forEach((casilla) => {
    casilla.addEventListener('click', (e) => {
      if (casilla.checked && !leidos.has(casilla.dataset.requiereDoc)) {
        e.preventDefault();
        abrirDoc(casilla.dataset.requiereDoc);
      }
    });
  });

  /* ---------- Turnstile (solo si el club lo activó) ---------- */
  const widgets = new Map();
  function activarTurnstile(sitekey) {
    window.sermasTurnstile = () => {
      Object.values(forms).forEach((form) => {
        const caja = q('[data-turnstile]', form);
        if (!caja || !window.turnstile) return;
        widgets.set(form, window.turnstile.render(caja, {
          sitekey,
          language: 'es',
          // casi nadie lo ve: solo aparece si Cloudflare necesita que la persona confirme
          appearance: 'interaction-only',
          // el normal mide 300 px y no cabe en los celulares angostos
          size: window.innerWidth < 400 ? 'compact' : 'flexible',
        }));
      });
    };
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=sermasTurnstile';
    s.async = true;
    document.head.appendChild(s);
  }

  /* ---------- envío ---------- */
  function recoger(form) {
    const datos = { tipo: form.dataset.tipo };
    qa('input:not([type="file"]), select, textarea', form).forEach((input) => {
      if (!input.name || input.closest('[hidden]')) return;
      if (form === mat && input.closest('.paso[data-paso="3"]') && !menor) return;
      if (input.type === 'checkbox') datos[input.name] = input.checked;
      else if (input.name === 'edad') datos.edad = Number(input.value);
      else if (input.value.trim()) datos[input.name] = input.value.trim();
    });
    // los pasos ocultos de la matrícula también cuentan
    if (form === mat) {
      qa('.paso[hidden] input:not([type="file"]), .paso[hidden] select, .paso[hidden] textarea', form).forEach((input) => {
        if (!input.name || input.closest('[data-solo-menor][hidden]')) return;
        if (input.closest('.paso[data-paso="3"]') && !menor) return;
        if (input.type === 'checkbox') datos[input.name] = input.checked;
        else if (input.value.trim()) datos[input.name] = input.value.trim();
      });
    }
    datos.versiones = config ? config.versiones : {};
    if (widgets.has(form) && window.turnstile) datos.turnstile = window.turnstile.getResponse(widgets.get(form)) || '';
    return datos;
  }

  function mostrarErrores(form, errores) {
    let primero = null;
    Object.entries(errores).forEach(([nombre, mensaje]) => {
      const input = form.elements[nombre];
      if (!input || !input.name) return;
      marcar(input, mensaje);
      if (!primero) primero = input;
    });
    if (primero) {
      const suPaso = primero.closest('.paso');
      if (suPaso) irA(Number(suPaso.dataset.paso), false);
      primero.focus();
    }
  }

  function terminado(form, referencia) {
    const esMatricula = form === mat;
    q('#doneRef').textContent = referencia;
    q('#doneTitle').textContent = esMatricula ? '¡Tocaste la pared!' : '¡Nos vemos en el agua!';
    q('#doneText').textContent = esMatricula
      ? 'Recibimos tu matrícula y la aceptación del reglamento. El club revisará los datos y te escribirá para confirmar el cupo.'
      : 'Recibimos tu solicitud. Te escribiremos por WhatsApp para agendar tu clase gratis de bienvenida.';
    q('#doneDocs').hidden = !esMatricula;
    const wa = q('#doneWa');
    if (wa) {
      const texto = esMatricula
        ? `¡Hola Team SER+! Hice la matrícula 2027 en la página (referencia ${referencia}). Les envío el soporte de pago y el certificado médico.`
        : `¡Hola Team SER+! Acabo de pedir la clase gratis en la página (referencia ${referencia}).`;
      wa.href = `${wa.href.split('?')[0]}?text=${encodeURIComponent(texto)}`;
    }
    if (esMatricula) limpiarDocs();
    form.reset();
    form.hidden = true;
    hecho.hidden = false;
    hecho.focus();
    hecho.scrollIntoView({ block: 'start', behavior: 'smooth' });
    if (esMatricula) { menor = null; soloMenor(mat, false); q('#minorNote').hidden = true; irA(1, false); } else soloMenor(clase, false);
  }

  async function mandar(form) {
    avisar('');
    if (form === mat) revisarEdad();
    if (!config) { avisar('No pudimos conectar con el servidor. Revisa tu conexión y recarga la página.'); return; }
    let malo = null;
    if (form === mat) {
      for (const p of pasos) {
        if (saltado(Number(p.dataset.paso))) continue;
        const oculto = p.hidden;
        p.hidden = false; // para revisar también los pasos que no están a la vista
        const m = revisarBloque(p);
        p.hidden = oculto;
        if (m && !malo) malo = m;
      }
      if (malo) { irA(Number(malo.closest('.paso').dataset.paso), false); malo.focus(); return; }
    } else {
      malo = revisarBloque(form);
      if (malo) { malo.focus(); return; }
    }

    if (widgets.has(form) && window.turnstile && !window.turnstile.getResponse(widgets.get(form))) {
      avisar('Un momento: estamos comprobando que la conexión es segura. Vuelve a intentarlo en unos segundos.');
      return;
    }

    const boton = q('button[type="submit"]', form);
    const textoBoton = boton.innerHTML;
    boton.disabled = true;
    // la clase gratis va en JSON; la matrícula, con sus documentos, en multipart
    const datos = recoger(form);
    let cuerpoEnvio = JSON.stringify(datos);
    const cabeceras = { 'Content-Type': 'application/json' };
    if (form === mat) {
      cuerpoEnvio = new FormData();
      cuerpoEnvio.append('datos', JSON.stringify(datos));
      camposDoc.forEach((input) => {
        if (input.closest('[data-solo-menor]') && !menor) return;
        const doc = docs.get(input.name);
        if (doc && doc.blob) cuerpoEnvio.append(input.name, doc.blob, `${input.name}.${doc.formato}`);
      });
      delete cabeceras['Content-Type']; // el navegador pone el multipart con su separador
      boton.textContent = 'Enviando documentos…';
    }
    try {
      const r = await fetch('/api/inscripciones', {
        method: 'POST',
        headers: cabeceras,
        credentials: 'same-origin',
        body: cuerpoEnvio,
      });
      const cuerpo = await r.json().catch(() => ({}));
      if (r.status === 201) {
        // cada verificación sirve una sola vez: se renueva por si la persona envía otra
        if (widgets.has(form) && window.turnstile) window.turnstile.reset(widgets.get(form));
        terminado(form, cuerpo.referencia || '');
        return;
      }
      if (cuerpo.errores) mostrarErrores(form, cuerpo.errores);
      avisar(cuerpo.error || 'No pudimos enviar el formulario. Intenta de nuevo.');
      if (widgets.has(form) && window.turnstile) window.turnstile.reset(widgets.get(form));
    } catch (err) {
      avisar('No pudimos enviar el formulario. Revisa tu conexión e intenta de nuevo.');
    } finally {
      boton.disabled = false;
      boton.innerHTML = textoBoton;
    }
  }
  Object.values(forms).forEach((form) => form.addEventListener('submit', (e) => { e.preventDefault(); mandar(form); }));

  /* ---------- arranque ---------- */
  if (location.protocol === 'file:') {
    avisar('Para enviar el formulario abre el sitio con "npm run dev" (http://127.0.0.1:8787) o en su dirección pública: desde un archivo local no hay servidor.');
  } else {
    fetch('/api/config', { credentials: 'omit' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('config'))))
      .then((c) => { config = c; if (c.turnstile) activarTurnstile(c.turnstile); })
      .catch(() => avisar('El formulario no está disponible en este momento. Escríbenos por WhatsApp mientras lo resolvemos.'));
  }
})();
