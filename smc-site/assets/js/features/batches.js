// Class & batch registry, icon resolver, and drawer/category renderers (ES Module)
import { escapeHtml } from '../utils/dom.js?v=40';

export const SMC_BATCHES = [];

export function smcFillBatches(root) {
  Array.from((root || document).querySelectorAll('select[data-smc-batches]')).forEach((sel) => {
    const cur = sel.value;
    const opts = ['<option value="">ক্লাস / ব্যাচ বেছে নিন</option>'];
    SMC_BATCHES.forEach((b) => {
      const eb = escapeHtml(b);
      opts.push('<option value="' + eb + '">' + eb + '</option>');
    });
    sel.innerHTML = opts.join('');
    if (cur) sel.value = cur;
  });
}

export function smcBatchIcon(name) {
  return /HSC/i.test(name) ? 'mi-cap' : /SSC/i.test(name) ? 'mi-sigma' : /৯|9/.test(name) ? 'mi-calc' : 'mi-book';
}

export function smcRenderBatches() {
  const cat = document.getElementById('hcat');
  if (cat) {
    cat.innerHTML = SMC_BATCHES.map((b) => {
      const eb = escapeHtml(b);
      return '<a href="#courses" data-cat="' + eb + '"><i><svg><use href="#' + smcBatchIcon(b) + '"/></svg></i><b>' + eb + '</b></a>';
    }).join('');
  }
  const dr = document.getElementById('dr-batches');
  if (dr) {
    dr.innerHTML = SMC_BATCHES.length
      ? SMC_BATCHES.map((b) => {
          const eb = escapeHtml(b);
          return '<a href="#courses" data-cat="' + eb + '"><i><svg><use href="#' + smcBatchIcon(b) + '"/></svg></i>' + eb + '</a>';
        }).join('')
      : '';
  }
  smcFillBatches();
}

window.SMC_BATCHES = SMC_BATCHES;
/* support phone / hours: filled from the server contact settings (renderContact, dashboard); empty until then */
window.SMC_PH = window.SMC_PH || { phone: "", hours: "" };
window.smcFillBatches = smcFillBatches;
window.smcBatchIcon = smcBatchIcon;
window.smcRenderBatches = smcRenderBatches;
