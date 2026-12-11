// ---------- exportação: diálogo, opções, pré-visualização e entrega ----------
const ExportUI = (() => {
  const $e = (selector) => document.querySelector(selector);
  const PREF_KEY = 'mundo-afora.export.v1';
  const PREF_VERSION = 2;
  const IMAGE_SIZES = [
    ['stories', 'Stories · 1080 × 1920'],
    ['feed', 'Feed 4:5 · 1080 × 1350'],
    ['long', 'Longo · largura 1080 px'],
    ['a4', 'A4'],
    ['letter', 'Carta'],
  ];
  const IMAGE_OPTIONS = [
    ['maps', 'Mapas', 'map'],
    ['photos', 'Fotos das atrações', 'photo_camera'],
  ];
  const CONTENT_OPTIONS = [
    ['times', 'Horários', 'schedule'],
    ['duration', 'Duração das visitas', 'timer'],
    ['legs', 'Deslocamentos e transporte', 'directions_walk'],
    ['accommodation', 'Hospedagem na visão geral e ida/volta', 'hotel'],
  ];
  const THUMBS = {
    elegante: '<svg viewBox="0 0 64 84"><rect width="64" height="84" rx="5" fill="#fbf9f5"/><rect x="8" y="10" width="12" height="2.5" fill="#b08a4f"/><rect x="8" y="17" width="38" height="5" fill="#24323f"/><rect x="8" y="27" width="48" height=".8" fill="#d6d0c2"/><rect x="8" y="34" width="24" height="3.5" fill="#24323f"/><rect x="8" y="40" width="30" height="2" fill="#b9b3a5"/><rect x="40" y="32" width="16" height="12" fill="#d6d0c2"/><rect x="8" y="50" width="48" height=".8" fill="#d6d0c2"/><rect x="8" y="57" width="26" height="3.5" fill="#24323f"/><rect x="40" y="55" width="16" height="12" fill="#d6d0c2"/></svg>',
    organizado: '<svg viewBox="0 0 64 84"><rect width="64" height="84" rx="5" fill="#f3f6f9"/><rect x="0" y="0" width="64" height="6" fill="#2f5d8a"/><rect x="6" y="11" width="52" height="12" rx="3" fill="#2f5d8a"/><rect x="6" y="27" width="16" height="9" rx="2" fill="#fff"/><rect x="24" y="27" width="16" height="9" rx="2" fill="#fff"/><rect x="42" y="27" width="16" height="9" rx="2" fill="#fff"/><rect x="12" y="41" width="1.5" height="38" fill="#c9d3dc"/><circle cx="12.7" cy="46" r="3" fill="#2f5d8a"/><circle cx="12.7" cy="62" r="3" fill="#2f5d8a"/><rect x="19" y="41" width="39" height="13" rx="3" fill="#fff"/><rect x="19" y="57" width="39" height="13" rx="3" fill="#fff"/></svg>',
    colorido: '<svg viewBox="0 0 64 84"><rect width="64" height="84" rx="5" fill="#fff8ee"/><rect x="5" y="6" width="54" height="22" rx="9" fill="#ff6b4a"/><circle cx="16" cy="17" r="6" fill="#fff"/><rect x="26" y="12" width="28" height="4" rx="2" fill="#fff"/><rect x="26" y="19" width="18" height="3" rx="1.5" fill="#ffd2c8"/><rect x="5" y="33" width="54" height="16" rx="8" fill="#fff" stroke="#2ec4b6" stroke-width="2"/><circle cx="15" cy="41" r="5" fill="#2ec4b6"/><rect x="5" y="54" width="54" height="16" rx="8" fill="#fff" stroke="#ffb703" stroke-width="2"/><circle cx="15" cy="62" r="5" fill="#ffb703"/><rect x="44" y="37" width="11" height="8" rx="3" fill="#2ec4b6" opacity=".5"/></svg>',
    diario: '<svg viewBox="0 0 64 84"><rect width="64" height="84" rx="5" fill="#f4ecd8"/><rect x="9" y="0" width="1" height="84" fill="#d99a8c"/><rect x="14" y="8" width="26" height="4" rx="1" fill="#5b4636"/><g transform="rotate(-4 24 30)"><rect x="12" y="17" width="26" height="26" fill="#fff"/><rect x="15" y="20" width="20" height="16" fill="#d8c9a8"/><rect x="19" y="14" width="12" height="4" fill="#ffd666" opacity=".9"/></g><rect x="44" y="24" width="14" height="2.5" fill="#5b4636"/><rect x="44" y="30" width="10" height="2" fill="#b3a58b"/><g transform="rotate(3 44 58)"><rect x="30" y="48" width="26" height="24" fill="#fff"/><rect x="33" y="51" width="20" height="14" fill="#d8c9a8"/></g><rect x="14" y="76" width="30" height=".8" fill="#c9bb9d"/></svg>',
  };

  let trip = null, state = null, previewDoc = null, renderToken = 0, timer = null;
  let lastPlan = null, lastTextPlan = null, previewPage = 0, running = null, offAssets = null, mounted = false;
  let pdfPreviewUrl = null;

  const defaults = () => ({
    format: 'images', imageSize: 'stories', delivery: 'zip', paper: 'a4', fontSize: '10', pdfColor: '#2f5d8a',
    scope: 'trip', oneDay: '', days: [], template: 'elegante', colorsBy: {}, previewKey: '',
    opts: { cover: true, overview: true, maps: true, photos: true, times: true, duration: true, legs: true, accommodation: true },
  });

  function loadPrefs() {
    const result = defaults();
    try {
      const saved = JSON.parse(localStorage.getItem(PREF_KEY) || 'null');
      if (!saved) return result;
      if (saved.version !== PREF_VERSION && saved.format === 'pdf') {
        // Preferência antiga: o PDF era visual. Migra para Imagens em A4, como solicitado.
        result.format = 'images';
        result.imageSize = 'a4';
      } else if (saved.version !== PREF_VERSION && saved.format === 'png') {
        result.format = 'images';
        result.imageSize = saved.png || saved.imageSize || 'stories';
      } else {
        if (['images', 'pdf', 'text', 'json'].includes(saved.format)) result.format = saved.format;
        if (saved.imageSize) result.imageSize = saved.imageSize;
      }
      if (saved.version === PREF_VERSION) {
        ['delivery', 'paper', 'fontSize', 'pdfColor', 'scope', 'oneDay', 'template'].forEach((key) => {
          if (saved[key] != null) result[key] = saved[key];
        });
      } else {
        if (saved.format === 'json') result.format = 'json';
        if (saved.scope && ['trip', 'overview', 'day', 'days'].includes(saved.scope)) result.scope = saved.scope;
        if (saved.oneDay) result.oneDay = saved.oneDay;
        if (saved.paper && saved.format !== 'pdf') result.paper = saved.paper;
        if (saved.template) result.template = saved.template;
      }
      if (saved.colorsBy && typeof saved.colorsBy === 'object') result.colorsBy = saved.colorsBy;
      if (Array.isArray(saved.days)) result.days = saved.days;
      if (saved.opts && typeof saved.opts === 'object') {
        Object.keys(result.opts).forEach((key) => {
          if (typeof saved.opts[key] === 'boolean') result.opts[key] = saved.opts[key];
        });
        if (typeof saved.opts.cover !== 'boolean') {
          const oldCover = saved.format === 'pdf' ? saved.opts.coverPdf : saved.opts.coverPng;
          if (typeof oldCover === 'boolean') result.opts.cover = oldCover;
        }
        if (typeof saved.opts.overview !== 'boolean') result.opts.overview = true;
      }
    } catch { /* preferências inválidas: utiliza os padrões */ }
    if (!IMAGE_SIZES.some(([key]) => key === result.imageSize)) result.imageSize = 'stories';
    if (!['zip', 'separate', 'pdf'].includes(result.delivery)) result.delivery = 'zip';
    if (!/^#[0-9a-f]{6}$/i.test(String(result.pdfColor))) result.pdfColor = '#2f5d8a';
    if (!['9', '10', '11', '12'].includes(String(result.fontSize))) result.fontSize = '10';
    return result;
  }

  function savePrefs() {
    if (!state) return;
    const saved = {
      version: PREF_VERSION, format: state.format, imageSize: state.imageSize, delivery: state.delivery,
      paper: state.paper, fontSize: state.fontSize, pdfColor: state.pdfColor, scope: state.scope,
      oneDay: state.oneDay, days: state.days, template: state.template, colorsBy: state.colorsBy, opts: state.opts,
    };
    try { localStorage.setItem(PREF_KEY, JSON.stringify(saved)); } catch { /* armazenamento indisponível */ }
  }

  const tpl = () => ExportTemplates.get(state.template);
  const colors = () => ({ ...tpl().palette, ...(state.colorsBy[state.template] || {}) });
  const view = () => ({ ...state, colors: colors() });
  const isDocument = () => state.format === 'pdf' || state.format === 'text';

  // ---------- montagem do formulário ----------
  function mount() {
    if (mounted) return;
    mounted = true;
    $e('#exOpts').innerHTML = `
      <div class="ex-group"><span class="label">Formato</span>
        <div class="ex-formats" role="group" aria-label="Formato da exportação">
          <button type="button" data-fmt="images"><span class="material-symbols-outlined" aria-hidden="true">image</span><b>Imagem</b><small>Modelos visuais</small></button>
          <button type="button" data-fmt="document"><span class="material-symbols-outlined" aria-hidden="true">description</span><b>PDF e Texto</b><small>Documento selecionável</small></button>
          <button type="button" data-fmt="json"><span class="material-symbols-outlined" aria-hidden="true">data_object</span><b>Backup</b><small>Restaurar viagem</small></button>
        </div>
        <div class="ex-variants" id="exDocVariants" role="group" aria-label="Tipo de documento">
          <button type="button" data-doc-kind="pdf">PDF</button>
          <button type="button" data-doc-kind="text">Texto copiável</button>
        </div>
      </div>

      <div class="ex-group" data-image-only>
        <div class="ex-delivery hidden" id="exDeliveryGroup">
          <span class="label">Opção de entrega</span>
          <div class="ex-variants" role="group" aria-label="Entrega das imagens">
            <button type="button" data-delivery="zip">ZIP</button>
            <button type="button" data-delivery="separate">Separadas</button>
            <button type="button" data-delivery="pdf">PDF único</button>
          </div>
          <p class="ex-delivery-note hidden" id="exDeliveryHint">O navegador pode pedir permissão para baixar vários arquivos. Em celulares, será usado o compartilhamento do sistema quando disponível.</p>
        </div>
        <label class="ex-inline" id="exImageSizeRow"><span>Tamanho da imagem</span><select id="exImageSize">${IMAGE_SIZES.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></label>
      </div>

      <div class="ex-group hidden" id="exDocSettings" data-doc-only>
        <div data-pdf-only>
          <label class="ex-inline"><span>Papel</span><select id="exPaper"><option value="a4">A4</option><option value="letter">Carta</option></select></label>
          <label class="ex-inline"><span>Tamanho da letra</span><select id="exFontSize"><option value="9">Pequena · 9 pt</option><option value="10">Normal · 10 pt</option><option value="11">Média · 11 pt</option><option value="12">Grande · 12 pt</option></select></label>
          <label class="ex-inline"><span>Cor de destaque</span><input type="color" id="exPdfColor" value="#2f5d8a" aria-label="Cor de destaque do PDF"></label>
        </div>
      </div>

      <div class="ex-group" data-not-json><span class="label">O que exportar</span>
        <div class="ex-scope" role="radiogroup" aria-label="Conteúdo">
          ${[['trip', 'Viagem completa'], ['overview', 'Resumo geral'], ['day', 'Apenas um dia'], ['days', 'Dias selecionados']].map(([value, label]) =>
            `<label class="ex-radio"><input type="radio" name="exScope" value="${value}"><span>${label}</span></label>`).join('')}
        </div>
        <label class="ex-inline hidden" id="exDayRow"><span>Dia</span><select id="exDay"></select></label>
        <div class="ex-days hidden" id="exDaysRow" role="group" aria-label="Dias a exportar"></div>
      </div>

      <div class="ex-group" data-not-json>
        <span class="label">Informações</span>
        <div class="ex-toggles ex-shared-toggles">
          <label class="ex-sw"><input type="checkbox" data-opt="cover"><span class="ex-knob"></span><span>Capa</span></label>
          <label class="ex-sw"><input type="checkbox" data-opt="overview"><span class="ex-knob"></span><span>Visão geral</span></label>
        </div>
        <div class="ex-toggles">
          ${CONTENT_OPTIONS.map(([key, label]) => `<label class="ex-sw"><input type="checkbox" data-opt="${key}"><span class="ex-knob"></span><span>${label}</span></label>`).join('')}
        </div>
      </div>

      <div class="ex-group" data-image-only>
        <span class="label">Modelos visuais</span>
        <div class="ex-tpls" role="radiogroup" aria-label="Modelo visual">
          ${ExportTemplates.list.map((template) => `<label class="ex-tpl"><input type="radio" name="exTpl" value="${template.id}"><span class="ex-thumb">${THUMBS[template.id]}</span><b>${template.name}</b><small>${template.blurb}</small></label>`).join('')}
        </div>
      </div>

      <div class="ex-group" data-image-only>
        <span class="label">Paleta de cores</span>
        <div class="ex-colors">
          ${[['main', 'Principal'], ['bg', 'Fundo'], ['accent', 'Destaque']].map(([key, label]) => `<label class="ex-color"><input type="color" data-color="${key}" aria-label="Cor ${label.toLowerCase()}"><span>${label}</span></label>`).join('')}
          <button type="button" class="btn sm ghost" id="exResetColors">Restaurar</button>
        </div>
      </div>

      <div class="ex-group" data-image-only>
        <span class="label">Recursos visuais</span>
        <div class="ex-toggles">
          ${IMAGE_OPTIONS.map(([key, label]) => `<label class="ex-sw"><input type="checkbox" data-opt="${key}"><span class="ex-knob"></span><span>${label}</span></label>`).join('')}
        </div>
      </div>

      <div class="ex-group ex-cover-media ex-cover-media-group hidden" id="exCoverMedia" data-image-only>
        <label class="ex-inline hidden" id="exCoverSelectRow"><span>Foto da capa</span><select id="exCoverSelect"></select></label>
        <label class="ex-cover-upload"><span>Enviar foto para a capa</span><input id="exCoverFile" type="file" accept="image/*"></label>
        <button type="button" class="btn sm ghost hidden" id="exRemoveCover">Remover foto enviada</button>
        <p class="ex-hint" id="exCoverNote"></p>
      </div>

      <p class="ex-note hidden" id="exJsonNote"><b>Backup completo.</b> Exporta os dados da viagem no formato JSON para guardar ou importar em outro aparelho.</p>`;
    bind();
  }

  function bind() {
    const options = $e('#exOpts');
    options.addEventListener('click', (event) => {
      const formatButton = event.target.closest('[data-fmt]');
      if (formatButton) {
        const choice = formatButton.dataset.fmt;
        state.format = choice === 'document' ? (state.format === 'text' ? 'text' : 'pdf') : choice;
        changed(); return;
      }
      const docButton = event.target.closest('[data-doc-kind]');
      if (docButton) { state.format = docButton.dataset.docKind; changed(); return; }
      const deliveryButton = event.target.closest('[data-delivery]');
      if (deliveryButton) { state.delivery = deliveryButton.dataset.delivery; changed(); return; }
      const dayButton = event.target.closest('[data-day]');
      if (dayButton) {
        const id = dayButton.dataset.day;
        state.days = state.days.includes(id) ? state.days.filter((value) => value !== id) : [...state.days, id];
        changed(); return;
      }
      if (event.target.closest('[data-alldays]')) {
        state.days = state.days.length === trip.days.length ? [] : trip.days.map((day) => day.id);
        changed(); return;
      }
      if (event.target.closest('#exResetColors')) { delete state.colorsBy[state.template]; changed(); }
      if (event.target.closest('#exRemoveCover')) { removeCoverPhoto(); }
    });
    options.addEventListener('change', (event) => {
      const target = event.target;
      if (target.name === 'exScope') state.scope = target.value;
      else if (target.name === 'exTpl') state.template = target.value;
      else if (target.id === 'exImageSize') state.imageSize = target.value;
      else if (target.id === 'exPaper') state.paper = target.value;
      else if (target.id === 'exFontSize') state.fontSize = target.value;
      else if (target.id === 'exDay') state.oneDay = target.value;
      else if (target.id === 'exCoverSelect') { trip.coverStopId = target.value; save(); changed(); return; }
      else if (target.id === 'exCoverFile') {
        const file = target.files?.[0]; target.value = '';
        if (file) uploadCoverPhoto(file);
        return;
      } else if (target.dataset.opt) state.opts[target.dataset.opt] = target.checked;
      changed();
    });
    options.addEventListener('input', (event) => {
      if (event.target.id === 'exPdfColor') { state.pdfColor = event.target.value; changed(true); return; }
      const colorKey = event.target.dataset?.color;
      if (!colorKey) return;
      state.colorsBy[state.template] = { ...colors(), [colorKey]: event.target.value };
      changed(true);
    });
    $e('#exTarget').addEventListener('change', (event) => navigatePreview(Number(event.target.value)));
    $e('#exPrevPage').addEventListener('click', () => navigatePreview(previewPage - 1));
    $e('#exNextPage').addEventListener('click', () => navigatePreview(previewPage + 1));
    $e('#exClose').onclick = () => closeDialog();
    $e('#exCancel').onclick = () => closeDialog();
    $e('#exGo').onclick = generate;
    document.querySelectorAll('[data-extab]').forEach((button) => { button.onclick = () => setTab(button.dataset.extab); });
    $e('#exportDlg').addEventListener('cancel', (event) => { if (running) { event.preventDefault(); running.abort(); } });
    $e('#exportDlg').addEventListener('close', cleanup);
  }

  function setTab(tab) {
    $e('#exBody').dataset.tab = tab;
    document.querySelectorAll('[data-extab]').forEach((button) => {
      const active = button.dataset.extab === tab;
      button.classList.toggle('on', active);
      button.setAttribute('aria-selected', String(active));
    });
    if (tab === 'preview') {
      if (state.format === 'images') paintPreview();
      else if (state.format === 'pdf' || state.format === 'text') paintTextPreview();
    }
  }

  // ---------- capa visual enviada pelo usuário ----------
  function coverChoices() {
    const choices = [];
    trip.days.forEach((day, dayIndex) => day.stops.forEach((stop) => {
      if (stop.photo) choices.push({ value: stop.id, label: `Dia ${dayIndex + 1} · ${stop.name || 'Parada'}` });
    }));
    if (trip.coverPhoto) choices.push({ value: 'uploaded', label: 'Foto enviada' });
    return choices;
  }

  function readCoverPhoto(file) {
    if (!file.type.startsWith('image/')) return Promise.reject(new Error('Escolha um arquivo de imagem.'));
    if (file.size > 15 * 1024 * 1024) return Promise.reject(new Error('A imagem deve ter no máximo 15 MB.'));
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file), image = new Image();
      const release = () => URL.revokeObjectURL(url);
      image.onerror = () => { release(); reject(new Error('Não foi possível abrir essa imagem.')); };
      image.onload = () => {
        try {
          if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 50000000) {
            throw new Error('A imagem tem dimensões grandes demais.');
          }
          const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
          const context = canvas.getContext('2d');
          if (!context) throw new Error('Não foi possível processar a imagem.');
          context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height);
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.86));
        } catch (error) { reject(error); }
        finally { release(); }
      };
      image.src = url;
    });
  }
  async function uploadCoverPhoto(file) {
    showError('');
    try {
      trip.coverPhoto = await readCoverPhoto(file);
      trip.coverStopId = 'uploaded'; save(); changed();
      toast('Foto da capa salva na viagem.', 'ok');
    } catch (error) { showError(`Não foi possível usar essa imagem: ${error.message}`); }
  }
  function removeCoverPhoto() {
    trip.coverPhoto = '';
    if (trip.coverStopId === 'uploaded') trip.coverStopId = coverChoices().find((choice) => choice.value !== 'uploaded')?.value || '';
    save(); changed();
  }

  // ---------- sincronização dos controles ----------
  function syncControls() {
    const options = $e('#exOpts');
    const json = state.format === 'json';
    const images = state.format === 'images';
    const pdf = state.format === 'pdf';
    const text = state.format === 'text';
    const document = pdf || text;
    $e('#exTargetRow').classList.add('hidden');
    options.querySelectorAll('[data-fmt]').forEach((button) => {
      const active = button.dataset.fmt === (document ? 'document' : state.format);
      button.classList.toggle('on', active); button.setAttribute('aria-pressed', String(active));
    });
    options.querySelectorAll('[data-doc-kind]').forEach((button) => {
      const active = button.dataset.docKind === state.format;
      button.classList.toggle('on', active); button.setAttribute('aria-pressed', String(active));
    });
    $e('#exDocVariants').classList.toggle('hidden', !document);
    options.querySelectorAll('[data-not-json]').forEach((group) => group.classList.toggle('hidden', json));
    options.querySelectorAll('[data-image-only]').forEach((group) => group.classList.toggle('hidden', !images));
    options.querySelectorAll('[data-doc-only]').forEach((group) => group.classList.toggle('hidden', !document));
    options.querySelectorAll('[data-pdf-only]').forEach((group) => group.classList.toggle('hidden', !pdf));
    $e('#exJsonNote').classList.toggle('hidden', !json);
    $e('#exPreviewCol').classList.toggle('is-json', json);
    $e('#exPreviewCol').classList.toggle('is-text', document);
    $e('#exPreviewCol').classList.toggle('is-pdf', pdf);

    $e('#exImageSize').value = state.imageSize;
    $e('#exPaper').value = state.paper;
    $e('#exFontSize').value = String(state.fontSize);
    $e('#exPdfColor').value = state.pdfColor;
    options.querySelectorAll('input[name="exScope"]').forEach((radio) => { radio.checked = radio.value === state.scope; });
    options.querySelectorAll('input[name="exTpl"]').forEach((radio) => { radio.checked = radio.value === state.template; });
    options.querySelectorAll('[data-delivery]').forEach((button) => {
      const active = button.dataset.delivery === state.delivery;
      button.classList.toggle('on', active);
      button.setAttribute('aria-pressed', String(active));
    });

    $e('#exDayRow').classList.toggle('hidden', state.scope !== 'day');
    $e('#exDaysRow').classList.toggle('hidden', state.scope !== 'days');
    $e('#exDay').innerHTML = trip.days.map((day, index) => `<option value="${esc(day.id)}">${esc(`Dia ${index + 1}${day.name && !/^dia\s*\d+$/i.test(day.name) ? ` · ${day.name}` : ''}`)}</option>`).join('');
    $e('#exDay').value = state.oneDay;
    $e('#exDaysRow').innerHTML = `<button type="button" class="ex-chip ex-all" data-alldays>${state.days.length === trip.days.length ? 'Limpar' : 'Todos'}</button>`
      + trip.days.map((day, index) => `<button type="button" class="ex-chip ${state.days.includes(day.id) ? 'on' : ''}" data-day="${esc(day.id)}" aria-pressed="${state.days.includes(day.id)}" style="--c:${day.color}"><i></i>${index + 1}${day.name && !/^dia\s*\d+$/i.test(day.name) ? ` · ${esc(ExportModel.truncate(day.name, 14))}` : ''}</button>`).join('');

    const palette = colors();
    options.querySelectorAll('[data-color]').forEach((input) => { input.value = palette[input.dataset.color]; });
    options.querySelectorAll('[data-opt]').forEach((input) => { input.checked = !!state.opts[input.dataset.opt]; });
    const coverSwitch = options.querySelector('[data-opt="cover"]');
    const overviewSwitch = options.querySelector('[data-opt="overview"]');
    coverSwitch.closest('.ex-sw').classList.toggle('hidden', state.scope !== 'trip' || text);
    overviewSwitch.closest('.ex-sw').classList.toggle('hidden', state.scope !== 'trip');
    const mediaVisible = images && state.scope === 'trip' && !!state.opts.cover;
    $e('#exCoverMedia').classList.toggle('hidden', !mediaVisible);
    const choices = coverChoices();
    const selected = choices.some((choice) => choice.value === trip.coverStopId)
      ? trip.coverStopId : (choices.find((choice) => choice.value !== 'uploaded') || choices[0])?.value || '';
    $e('#exCoverSelect').innerHTML = choices.map((choice) => `<option value="${esc(choice.value)}">${esc(choice.label)}</option>`).join('');
    $e('#exCoverSelect').value = selected;
    $e('#exCoverSelectRow').classList.toggle('hidden', !mediaVisible || !choices.length);
    $e('#exRemoveCover').classList.toggle('hidden', !mediaVisible || !trip.coverPhoto);
    $e('#exCoverNote').textContent = trip.coverPhoto
      ? 'A foto enviada fica salva nesta viagem; selecione-a acima para usar na capa.'
      : 'Escolha a foto de uma parada ou envie uma imagem. Se nenhuma for escolhida, será usada a primeira foto disponível.';
    $e('#exGo').innerHTML = text
      ? '<span class="material-symbols-outlined" aria-hidden="true">content_copy</span> Copiar texto'
      : pdf ? '<span class="material-symbols-outlined" aria-hidden="true">download</span> Baixar PDF'
        : '<span class="material-symbols-outlined" aria-hidden="true">download</span> Exportar';
  }

  function changed(colorOnly = false) {
    if (state.scope === 'day' && !trip.days.some((day) => day.id === state.oneDay)) state.oneDay = trip.days[0]?.id || '';
    savePrefs();
    if (!colorOnly) syncControls();
    schedule();
  }
  function schedule(delay = 140) {
    clearTimeout(timer);
    timer = setTimeout(refresh, delay);
  }

  // ---------- pré-visualização ----------
  async function ensurePreviewFrame() {
    $e('#exPreviewHost').replaceChildren();
    clearPdfPreviewUrl();
    previewDoc = null;
    const { doc } = await ExportAssets.createFrame({ visible: true });
    doc.head.insertAdjacentHTML('beforeend', `<style>
      html,body{background:#e9edf0} body{padding:18px 0 4px}
      .pv-item{margin:0 auto 22px;display:flex;flex-direction:column;align-items:center;gap:8px}
      .pvw{margin:0 auto;box-shadow:0 10px 30px rgba(20,40,60,.2);overflow:hidden;background:#fff}
      .pvi{transform-origin:0 0}
      .pv-download{border:1px solid #ccd4db;border-radius:999px;padding:7px 18px;background:#fff;color:#2f5d8a;font:600 13px Arial,sans-serif;cursor:pointer}
      .pv-download:hover{background:#eaf1f8}
      .pv-download:disabled{opacity:.5;cursor:wait}
    </style>`);
    doc.getElementById('root').addEventListener('click', (event) => {
      const button = event.target.closest('[data-download-page]');
      if (!button) return;
      event.preventDefault();
      downloadPreviewPage(Number(button.dataset.downloadPage), button);
    });
    ExportAssets.ensureFonts(doc);
    previewDoc = doc;
    return doc;
  }

  function navigatePreview(index) {
    if (!lastPlan?.pages.length) return;
    previewPage = Math.max(0, Math.min(lastPlan.pages.length - 1, index));
    const target = previewDoc?.getElementById(`pv-item-${previewPage}`);
    target?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    $e('#exTarget').value = String(previewPage);
    $e('#exPrevPage').disabled = previewPage === 0;
    $e('#exNextPage').disabled = previewPage === lastPlan.pages.length - 1;
  }

  function paintPreview() {
    if (!previewDoc || !lastPlan) return;
    const host = $e('#exPreviewHost');
    const pages = lastPlan.pages;
    const root = previewDoc.getElementById('root');
    if (!pages.length) { root.innerHTML = ''; return; }
    const available = Math.max(240, host.clientWidth - 36);
    const scale = Math.min(1, available / pages[0].w);
    root.innerHTML = pages.map((page, index) => `<div class="pv-item" id="pv-item-${index}" data-preview-page="${index}">
      <div class="pvw" style="width:${Math.round(page.w * scale)}px;height:${Math.round(page.height * scale)}px"><div class="pvi" style="width:${page.w}px;height:${page.height}px;transform:scale(${scale})">${page.html}</div></div>
      <button type="button" class="pv-download" data-download-page="${index}" aria-label="Baixar ${esc(page.label)}">Baixar</button>
    </div>`).join('');
    $e('#exTarget').innerHTML = pages.map((page, index) => `<option value="${index}">${esc(`Página ${index + 1} · ${page.label}`)}</option>`).join('');
    $e('#exTargetRow').classList.toggle('hidden', pages.length < 2);
    previewPage = Math.max(0, Math.min(previewPage, pages.length - 1));
    $e('#exTarget').value = String(previewPage);
    $e('#exPrevPage').disabled = previewPage === 0;
    $e('#exNextPage').disabled = previewPage === pages.length - 1;
    previewDoc.defaultView.onscroll = () => {
      const items = [...root.querySelectorAll('[data-preview-page]')];
      if (!items.length) return;
      let closest = 0, closestDistance = Infinity;
      items.forEach((item, index) => {
        const distance = Math.abs(item.getBoundingClientRect().top);
        if (distance < closestDistance) { closestDistance = distance; closest = index; }
      });
      previewPage = closest;
      $e('#exTarget').value = String(previewPage);
      $e('#exPrevPage').disabled = previewPage === 0;
      $e('#exNextPage').disabled = previewPage === pages.length - 1;
    };
  }

  function clearPdfPreviewUrl() {
    if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
    pdfPreviewUrl = null;
  }

  function paintTextPreview() {
    previewDoc?.defaultView?.frameElement?.remove();
    previewDoc = null;
    $e('#exTargetRow').classList.add('hidden');
    const host = $e('#exPreviewHost');
    if (state.format === 'pdf' && lastTextPlan?.blocks?.length) {
      clearPdfPreviewUrl();
      const result = ExportFiles.textPdf(lastTextPlan.blocks, {
        title: trip.name, paper: state.paper, fontSize: Number(state.fontSize), color: state.pdfColor,
      });
      pdfPreviewUrl = URL.createObjectURL(result.blob);
      const frame = document.createElement('iframe');
      frame.className = 'ex-pdf-frame';
      frame.title = 'Pré-visualização do PDF';
      frame.src = pdfPreviewUrl;
      frame.setAttribute('loading', 'eager');
      host.replaceChildren(frame);
      return;
    }
    clearPdfPreviewUrl();
    const content = lastTextPlan?.text || 'Selecione o conteúdo que deseja incluir no documento.';
    const preview = document.createElement('pre');
    preview.className = 'ex-text-preview';
    preview.textContent = content;
    host.replaceChildren(preview);
  }

  async function downloadPreviewPage(index, button) {
    if (!lastPlan?.pages[index] || running) return;
    button.disabled = true; button.textContent = 'Gerando…';
    try {
      const page = lastPlan.pages[index];
      const blob = await ExportEngine.renderImagePage(page, lastPlan.fmt, state.colorsBy[state.template]?.bg || tpl().palette.bg);
      const base = ExportModel.slug(trip.name);
      const suffix = page.section.kind === 'cover' ? 'capa'
        : page.section.kind === 'overview' ? 'visao-geral'
          : `dia-${page.section.day.number}`;
      ExportFiles.download(blob, `${base}-${suffix}${page.parts > 1 ? `-parte-${page.part}` : ''}.png`);
      toast('Imagem baixada.', 'ok');
    } catch (error) {
      console.error('[Mundo Afora] download da prévia:', error);
      toast(error?.message || 'Não foi possível baixar esta imagem.');
    } finally { button.disabled = false; button.textContent = 'Baixar'; }
  }

  function updateSummary() {
    const summary = $e('#exSummary'), go = $e('#exGo');
    const deliveryGroup = $e('#exDeliveryGroup');
    if (state.format === 'json') {
      const stops = trip.days.reduce((count, day) => count + stopCount(day.stops), 0);
      summary.textContent = `Backup JSON · ${trip.days.length} ${trip.days.length === 1 ? 'dia' : 'dias'} · ${stops} ${stops === 1 ? 'parada' : 'paradas'}`;
      go.disabled = false; deliveryGroup.classList.add('hidden'); return;
    }
    if (state.format === 'pdf' || state.format === 'text') {
      deliveryGroup.classList.add('hidden');
      if (!lastTextPlan?.text.trim()) {
        summary.textContent = 'Nada para exportar. Selecione ao menos um conteúdo.'; go.disabled = true; return;
      }
      go.disabled = false;
      summary.textContent = state.format === 'pdf'
        ? `PDF selecionável · ${state.paper === 'letter' ? 'Carta' : 'A4'} · ${lastTextPlan.count.toLocaleString('pt-BR')} caracteres`
        : `Texto copiável · ${lastTextPlan.count.toLocaleString('pt-BR')} caracteres`;
      return;
    }
    const count = lastPlan?.pages?.length || 0;
    deliveryGroup.classList.toggle('hidden', count <= 1);
    if (!count) {
      summary.textContent = state.scope === 'days' ? 'Selecione ao menos um dia para exportar.' : 'Nada para exportar.';
      go.disabled = true; return;
    }
    go.disabled = false;
    const deliveryLabels = { zip: 'em um ZIP', separate: 'em arquivos separados', pdf: 'em um PDF único' };
    summary.textContent = `Imagens · ${lastPlan.fmt.label} · ${count} ${count === 1 ? 'imagem' : 'imagens'}${count > 1 ? ` ${deliveryLabels[state.delivery]}` : ''}`;
    const split = [...new Set(lastPlan.pages.filter((page) => page.parts > 1).map((page) => page.section.label))];
    if (split.length) summary.textContent += ` · ${split.join(', ')} ocupa mais de uma imagem`;
    $e('#exDeliveryHint').classList.toggle('hidden', state.delivery !== 'separate' || count <= 1);
  }

  async function refresh() {
    if (!$e('#exportDlg').open || running) return;
    if (state.format === 'json') { lastPlan = null; lastTextPlan = null; updateSummary(); return; }
    const token = ++renderToken;
    try {
      if (state.format === 'images') {
        lastTextPlan = null;
        await ensurePreviewFrame();
        const sectionKeys = ExportEngine.sectionsFor(view(), ExportModel.build(trip, state.opts)).map((section) => section.key);
        const plan = await ExportEngine.plan(view(), trip, { activeKeys: new Set(sectionKeys) });
        if (token !== renderToken) return;
        lastPlan = plan;
        updateSummary();
        if (!navigator.onLine) $e('#exSummary').textContent += ' · offline: fotos e mapas ainda não salvos podem faltar';
        paintPreview();
      } else {
        lastPlan = null;
        lastTextPlan = ExportEngine.textPlan(state, trip);
        if (token !== renderToken) return;
        updateSummary();
        paintTextPreview();
      }
    } catch (error) {
      console.warn('[Mundo Afora] prévia da exportação:', error);
      $e('#exSummary').textContent = 'Não foi possível montar a prévia. Tente alterar as opções.';
    }
  }

  // ---------- geração e entrega ----------
  function setBusy(busy, text = '') {
    $e('#exportDlg').classList.toggle('is-busy', busy);
    $e('#exOpts').toggleAttribute('inert', busy);
    $e('#exProgress').classList.toggle('hidden', !busy);
    $e('#exSummary').classList.toggle('hidden', busy);
    $e('#exClose').disabled = false;
    $e('#exCancel').textContent = busy ? 'Cancelar geração' : 'Cancelar';
    $e('#exGo').disabled = busy;
    if (busy) $e('#exProgressText').textContent = text;
  }
  function progress(fraction, text) {
    $e('#exProgressBar').style.width = `${Math.round(Math.max(0, Math.min(1, fraction)) * 100)}%`;
    $e('#exProgressText').textContent = text;
  }
  function showError(message) {
    const element = $e('#exError');
    element.textContent = message || '';
    element.classList.toggle('hidden', !message);
  }
  async function copyText(text) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return;
      }
    } catch { /* tenta o método de compatibilidade */ }
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    textarea.remove();
    if (!copied) throw new Error('Não foi possível copiar automaticamente. Selecione o texto da prévia e copie manualmente.');
  }
  async function deliverSeparateFiles(files) {
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isMobile && typeof navigator.share === 'function' && typeof File !== 'undefined') {
      const shareFiles = files.map((file) => new File([file.data], file.name, { type: 'image/png' }));
      const canShare = typeof navigator.canShare !== 'function' || navigator.canShare({ files: shareFiles });
      if (canShare) {
        try {
          await navigator.share({ files: shareFiles, title: `${trip.name} — imagens` });
          return 'shared';
        } catch (error) {
          if (error?.name === 'AbortError') return 'cancelled';
          console.warn('[Mundo Afora] compartilhamento não disponível:', error);
        }
      }
    }
    for (const file of files) {
      ExportFiles.download(new Blob([file.data], { type: 'image/png' }), file.name);
      await new Promise((resolve) => setTimeout(resolve, 350));
    }
    return 'downloaded';
  }

  async function generate() {
    showError('');
    if (state.format === 'json') {
      exportTrip(); // mantém a exportação e a estrutura JSON originais
      closeDialog(); return;
    }
    if (state.format === 'text') {
      try {
        const document = lastTextPlan || ExportEngine.textPlan(state, trip);
        await copyText(document.text);
        toast('Texto copiado.');
      } catch (error) { showError(error?.message || 'Não foi possível copiar o texto.'); }
      return;
    }
    if (running) return;
    const controller = new AbortController();
    running = controller;
    setBusy(true, 'Preparando…'); progress(0.02, 'Preparando…');
    try {
      if (state.format === 'pdf') {
        const document = ExportEngine.textPlan(state, trip);
        const result = ExportFiles.textPdf(document.blocks, {
          title: trip.name, paper: state.paper, fontSize: Number(state.fontSize), color: state.pdfColor,
        });
        ExportFiles.download(result.blob, `${ExportModel.slug(trip.name)}-roteiro-texto.pdf`);
        running = null; setBusy(false);
        toast(`PDF textual exportado · ${result.pageCount} ${result.pageCount === 1 ? 'página' : 'páginas'}.`, 'ok');
        closeDialog(); return;
      }
      const result = await ExportEngine.run(view(), trip, { signal: controller.signal, onProgress: progress });
      if (result.kind === 'separate') {
        const delivery = await deliverSeparateFiles(result.files);
        running = null; setBusy(false);
        if (delivery === 'cancelled') { toast('Compartilhamento cancelado.'); refresh(); return; }
        toast(delivery === 'shared' ? `${result.count} imagens prontas para compartilhar.` : `${result.count} downloads iniciados.`, 'ok');
      } else {
        ExportFiles.download(result.blob, result.filename);
        running = null; setBusy(false);
        toast(result.kind === 'zip' ? `${result.count} imagens exportadas em um ZIP.`
          : result.kind === 'pdf' ? 'PDF visual exportado.' : 'Imagem exportada.', 'ok');
      }
      closeDialog();
    } catch (error) {
      running = null; setBusy(false);
      if (error?.name === 'AbortError') { toast('Exportação cancelada.'); refresh(); return; }
      console.error('[Mundo Afora] exportação:', error);
      showError(error?.message || 'Não foi possível gerar o arquivo. Tente novamente.');
      refresh();
    }
  }

  // ---------- abertura e fechamento ----------
  function open() {
    trip = cur();
    if (!trip) return;
    mount();
    state = loadPrefs();
    state.oneDay = !overview && trip.days[dayIdx] ? trip.days[dayIdx].id : trip.days[0]?.id || '';
    state.days = trip.days.map((day) => day.id);
    state.previewKey = '';
    previewPage = 0; lastPlan = null; lastTextPlan = null;
    $e('#exSub').textContent = trip.name;
    showError(''); setBusy(false); syncControls(); savePrefs(); setTab('opts');
    $e('#exportDlg').showModal();
    offAssets = ExportAssets.onChange(() => { if (state.format === 'images') schedule(300); });
    if (state.format === 'images') {
      const urls = trip.days.flatMap((day) => day.stops.map((stop) => stop.photo)).filter(Boolean);
      ExportAssets.preload(urls);
      ExportAssets.loadHtml2Canvas().catch(() => {});
    }
    refresh();
  }
  function closeDialog() {
    if (running) { running.abort(); return; }
    $e('#exportDlg').close();
  }
  function cleanup() {
    clearTimeout(timer); renderToken++;
    offAssets?.(); offAssets = null;
    previewDoc?.defaultView?.frameElement?.remove(); previewDoc = null;
    clearPdfPreviewUrl();
    lastPlan = null; lastTextPlan = null;
    ExportEngine.dispose();
  }
  window.addEventListener('resize', () => {
    if (previewDoc && $e('#exportDlg').open && state.format === 'images') paintPreview();
  });

  return { open };
})();
