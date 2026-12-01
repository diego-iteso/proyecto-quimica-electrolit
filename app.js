(() => {
  const form = document.querySelector('#balance-form');
  const $ = id => document.getElementById(id);
  const mass = new Intl.NumberFormat('es-MX', { minimumFractionDigits: 3, maximumFractionDigits: 6 });
  const plain = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 });
  const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
  const presets = { product: '0.1', feed: '0.109723684', budget: '1000', units: '1000' };
  const basisText = {
    product: ['Masa de suero deseada', 'kg/lote', 'El lote del documento contiene 0.100 kg de suero.'],
    feed: ['Masa total de ingredientes', 'kg/lote', 'Agua inicial + limón entero + azúcar + sal.'],
    budget: ['Presupuesto para ingredientes', 'MXN', 'Se muestran unidades completas y remanente.'],
    units: ['Unidades deseadas de 625 mL', 'unidades', 'El volumen se convierte a masa con la densidad indicada.']
  };
  let previous = 'product';

  function currentBasis() { return form.querySelector('input[name="basis"]:checked').value; }
  function setBasis(switched) {
    const key = currentBasis();
    if (switched && key !== previous) {
      presets[previous] = $('basisValue').value;
      $('basisValue').value = presets[key];
    }
    previous = key;
    [$('basis-label').textContent, $('basis-unit').textContent, $('basis-help').textContent] = basisText[key];
  }
  function read(id, label, min, max = Number.POSITIVE_INFINITY) {
    const field = $(id);
    const value = field.value.trim() === '' ? NaN : Number(field.value);
    if (!Number.isFinite(value) || value < min || value > max) {
      field.setAttribute('aria-invalid', 'true');
      throw new Error(`Revisa ${label}: debe ser un número entre ${min} y ${Number.isFinite(max) ? max : 'un valor positivo'}.`);
    }
    return value;
  }
  function result(id, value) { $(id).textContent = value; }
  function composition() {
    const ids = ['waterPct', 'lemonPct', 'sugarPct', 'saltPct'];
    const values = ids.map(id => Number($(id).value));
    const sum = values.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
    result('fractionTotal', `${plain.format(sum)} %`);
    const valid = values.every(v => Number.isFinite(v) && v >= 0 && v <= 100) && Math.abs(sum - 100) < 0.000001;
    result('fractionState', valid ? 'Cierra' : 'Revisar');
    $('fractionState').classList.toggle('bad', !valid);
    if (!valid) throw new Error('La composición del suero debe sumar 100 %.');
    return values.map(v => v / 100);
  }
  function calculate(event) {
    if (event) event.preventDefault();
    result('form-error', '');
    form.querySelectorAll('[aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
    try {
      const basis = currentBasis();
      const input = read('basisValue', 'la base de cálculo', 0.000001, 1e9);
      const [waterPart, juicePart, sugarPart, saltPart] = composition();
      const e = read('evapPct', 'el porcentaje de evaporación', 0, 99.9) / 100;
      const r = read('juiceYield', 'el rendimiento de jugo', 0.1, 100) / 100;
      const density = read('density', 'la densidad', 0.01, 1000);
      const prices = {
        water: read('waterPrice', 'el precio del agua', 0),
        lemon: read('lemonPrice', 'el precio del limón', 0),
        sugar: read('sugarPrice', 'el precio del azúcar', 0),
        salt: read('saltPrice', 'el precio de la sal', 0)
      };
      const waterFactor = waterPart / (1 - e);
      const lemonFactor = juicePart / r;
      const feedFactor = waterFactor + lemonFactor + sugarPart + saltPart;
      const costFactor = waterFactor * prices.water + lemonFactor * prices.lemon + sugarPart * prices.sugar + saltPart * prices.salt;
      const unitKg = 0.625 * density;
      if (basis === 'budget' && costFactor <= 0) throw new Error('Para calcular el presupuesto, asigna un precio positivo al menos a un ingrediente.');
      const product = basis === 'product' ? input : basis === 'feed' ? input / feedFactor : basis === 'budget' ? input / costFactor : input * unitKg;
      if (!Number.isFinite(product) || product > 1e12) throw new Error('El resultado excede el rango de la calculadora.');
      const waterMix = product * waterPart;
      const juice = product * juicePart;
      const sugar = product * sugarPart;
      const salt = product * saltPart;
      const waterIn = waterMix / (1 - e);
      const vapor = waterIn - waterMix;
      const lemonIn = juice / r;
      const lemonWaste = lemonIn - juice;
      const feed = waterIn + lemonIn + sugar + salt;
      const totalOut = product + vapor + lemonWaste;
      const costs = { water: waterIn * prices.water, lemon: lemonIn * prices.lemon, sugar: sugar * prices.sugar, salt: salt * prices.salt };
      const cost = costs.water + costs.lemon + costs.sugar + costs.salt;
      const volume = product / density;
      const unitsExact = volume / 0.625;
      const unitsWhole = Math.floor(unitsExact + 1e-9);
      const unitCost = costFactor * unitKg;
      const closure = Math.abs(feed - totalOut) / feed * 100;
      const flows = { waterIn, waterMix, vapor, lemonIn, juice, lemonWaste, sugarIn: sugar, saltIn: salt, totalIn: feed, totalOut };
      Object.entries(flows).forEach(([id, value]) => result(id, mass.format(value)));
      result('closureError', `${closure.toFixed(6)} %`);
      $('closureBadge').classList.toggle('bad', closure > 0.000001);
      result('productQuantity', `${mass.format(product)} kg`);
      result('volumeEstimate', `${mass.format(volume)} L de suero`);
      result('costTotal', money.format(cost));
      result('wholeUnits', plain.format(unitsWhole));
      result('fractionalUnits', `${plain.format(unitsExact)} unidades equivalentes`);
      result('costPerUnit', money.format(unitCost));
      result('markupPrice', money.format(unitCost * 1.3));
      Object.entries(costs).forEach(([key, value]) => result(`cost${key[0].toUpperCase()}${key.slice(1)}`, money.format(value)));
      result('costTotalTable', money.format(cost));
      const maxCost = Math.max(...Object.values(costs), 0.000001);
      Object.entries(costs).forEach(([key, value]) => {
        const bar = $(`bar${key[0].toUpperCase()}${key.slice(1)}`);
        bar.style.flexGrow = String(value / maxCost);
        bar.style.display = value ? '' : 'none';
      });
      result('thousandMass', `${mass.format(1000 * unitKg)} kg`);
      result('thousandCost', money.format(1000 * unitCost));
      const doubled = unitCost + lemonFactor * unitKg * prices.lemon;
      result('doubleLemonCost', money.format(doubled));
      result('doubleLemonPrice', money.format(doubled * 1.3));
      result('evapAnswer', `${plain.format(e * 100)} %`);
      $('budgetLine').hidden = basis !== 'budget';
      if (basis === 'budget') {
        const spend = unitsWhole * unitCost;
        result('budgetAmount', money.format(input));
        result('budgetWhole', plain.format(unitsWhole));
        result('budgetSpend', money.format(spend));
        result('budgetRemainder', money.format(Math.max(0, input - spend)));
      }
      if (event) {
        const heading = $('results-title');
        $('resultados').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
        setTimeout(() => heading.focus({ preventScroll: true }), 250);
      }
    } catch (error) {
      result('form-error', error.message);
      const invalid = form.querySelector('[aria-invalid]');
      if (invalid?.closest('details')) invalid.closest('details').open = true;
      if (event) { $('form-error').scrollIntoView({ block: 'center' }); $('form-error').focus({ preventScroll: true }); }
    }
  }
  form.addEventListener('submit', calculate);
  form.querySelectorAll('input[name="basis"]').forEach(el => el.addEventListener('change', () => setBasis(true)));
  ['waterPct', 'lemonPct', 'sugarPct', 'saltPct'].forEach(id => $(id).addEventListener('input', () => { try { composition(); } catch (_) {} }));
  form.addEventListener('reset', () => setTimeout(() => { Object.assign(presets, { product: '0.1', feed: '0.109723684', budget: '1000', units: '1000' }); previous = 'product'; form.querySelector('.advanced').open = false; setBasis(false); calculate(); }, 0));
  setBasis(false);
  calculate();
})();
