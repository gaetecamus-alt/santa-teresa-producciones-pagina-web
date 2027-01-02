// Los montos corresponden a propuestas del visitante y no se envían al cotizador.
const comparison = document.querySelector('.quote-compare');
if (comparison) {
  const fields = [...comparison.querySelectorAll('input')];
  const result = comparison.querySelector('output');
  const pesos = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 });
  function compareQuotes() {
    if (fields.some(field => !field.validity.valid)) {
      result.value = 'Ingresa de 1 a 500 invitados y dos totales positivos en pesos enteros, sin puntos.';
      return;
    }
    const [guests, a, b] = fields.map(field => field.valueAsNumber);
    const difference = a === b ? 'Ambas propuestas cuestan lo mismo.'
      : 'La propuesta ' + (a < b ? 'A' : 'B') + ' cuesta ' + pesos.format(Math.abs(a - b)) + ' menos en total.';
    result.value = 'Por invitado, A cuesta ' + pesos.format(a / guests) + ' y B cuesta ' + pesos.format(b / guests) + '. ' + difference;
  }
  comparison.addEventListener('input', compareQuotes);
  compareQuotes();
  comparison.hidden = false;
}
