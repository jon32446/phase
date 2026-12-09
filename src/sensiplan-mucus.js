export const MUCUS_SENSATIONS = Object.freeze({
  neutral: 'Nothing noticeable', dry: 'Dry or rough', damp: 'Damp', 'wet-slippery': 'Wet or slippery'
});
export const MUCUS_APPEARANCES = Object.freeze({
  none: 'No mucus seen', 'thick-sticky': 'Cloudy, milky, white, yellowish, thick, creamy, clumpy, sticky or non-stretchy',
  'clear-stretchy-watery': 'Clear, stretchy or watery', 'blood-tinged-mucus': 'Blood-tinged mucus', other: 'Hard to describe'
});

export function classifyMucus(observation) {
  if (observation == null) return null;
  if (typeof observation !== 'object' || Array.isArray(observation)) {
    throw new TypeError('Expected a daily mucus observation.');
  }
  const { sensation, appearance } = observation;
  if ((sensation != null && (typeof sensation !== 'string' || !Object.hasOwn(MUCUS_SENSATIONS, sensation))) ||
      (appearance != null && (typeof appearance !== 'string' || !Object.hasOwn(MUCUS_APPEARANCES, appearance)))) {
    throw new TypeError('Invalid mucus sensation or appearance.');
  }
  if (sensation === 'wet-slippery' || appearance === 'clear-stretchy-watery' ||
      appearance === 'blood-tinged-mucus') return 'S+';
  if (sensation == null || appearance == null || appearance === 'other') return null;
  if (appearance === 'thick-sticky') return 'S';
  return sensation === 'neutral' ? 'none' : sensation;
}
